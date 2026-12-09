/**
 * @jest-environment ./__tests__/support/local-mongo-environment.js
 */

jest.mock('mongoose', () => global.nativeMongoose || jest.requireActual('mongoose'));

const express = require('express');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');
const request = require('supertest');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'mcqlala-local-smoke-secret';

const { MCQ, Subject, User, Attempt, Score } = require('../models');
const { connectDB, getDbStatus } = require('../config/database');
const { csrfSecretMiddleware, csrfProtection, csrfTokens, sanitizeInput } = require('../middleware/auth');
const attemptRouter = require('../routes/attempts');
const discoveryRouter = require('../routes/discovery');
const mcqRouter = require('../routes/mcqs');
const scoreRouter = require('../routes/scores');
const mongoUri = process.env.MCQLALA_TEST_MONGO_URI;

(mongoUri ? describe : describe.skip)('Blueprint smoke tests with a local MongoDB fixture', () => {
    const app = express();
    app.use(express.json(), cookieParser(), csrfSecretMiddleware, csrfProtection, sanitizeInput);
    app.get('/api/csrf-token', (req, res) => res.json({ csrfToken: csrfTokens.create(req.csrfSecret) }));
    app.use('/api/mcqs', mcqRouter);
    app.use('/api/attempts', attemptRouter);
    app.use('/api', scoreRouter);
    app.use(discoveryRouter);
    const options = {
        mode: 'exam', count: 10, minutes: 15, difficulty: 'mixed', penalty: 0.25,
        topics: [{ category: 'Fixture History', topic: 'Fixture Topic' }]
    };
    let member;
    let anotherMember;
    let admin;
    let reserved;
    let draft;

    function session(user) {
        const agent = request.agent(app);
        if (user) agent.set('Cookie', `jwt=${jwt.sign({ userId: String(user._id) }, process.env.JWT_SECRET)}`);
        return agent;
    }

    const question = (text, status, examOnly = false) => ({
        ...options.topics[0], question: text, options: ['One', 'Two'], correctAnswer: 1, explanation: 'Fixture explanation.',
        source: 'Synthetic local fixture', editorialStatus: status, examOnly, reviewedAt: new Date(0)
    });

    beforeAll(async () => {
        if (!/^mongodb:\/\/127\.0\.0\.1:\d+$/.test(mongoUri)) throw new Error('Use a dedicated loopback MongoDB server.');
        process.env.MONGODB_URI = `${mongoUri}/mcqlala_fixture_${new mongoose.Types.ObjectId()}?serverSelectionTimeoutMS=3000`;
        process.env.CUSTOM_TESTS_ENABLED = 'true';
        await connectDB();
        if (!getDbStatus()) throw new Error('The local MongoDB fixture could not initialize.');
        await Promise.all([MCQ.init(), Attempt.init(), User.init(), Score.init()]);
        [member, anotherMember, admin] = await User.create([
            { username: 'learner', email: 'learner@example.test', password: 'fixture' },
            { username: 'another', email: 'another@example.test', password: 'fixture' },
            { username: 'reviewer', email: 'reviewer@example.test', password: 'fixture', isAdmin: true }
        ]);
        await Subject.create({ name: 'Fixture History', topics: [{ name: 'Fixture Topic' }] });
        const exam = await MCQ.insertMany(Array.from({ length: 10 }, (_, index) => question(`Private fixture ${index}`, 'exam', true)));
        reserved = exam[0];
        draft = await MCQ.create(question('Draft fixture', 'draft'));
        await MCQ.insertMany(Array.from({ length: 23 }, (_, index) => question(`Public fixture ${index}`, 'published')));
    });

    afterAll(async () => {
        await mongoose.disconnect();
    });

    test('saves guest responses against MongoDB, preserves snapshots and grades once', async () => {
        const guest = session();
        const { body } = await guest.get('/api/csrf-token').expect(200);
        const token = body.csrfToken;
        const { body: started } = await guest.post('/api/attempts').set('X-CSRF-Token', token).send(options).expect(201);
        expect(started.questions).toHaveLength(10);
        expect(started.questions.every(item => item.correctAnswer === undefined)).toBe(true);
        const path = `/api/attempts/${started.id}`;
        await guest.put(`${path}/answer`).set('X-CSRF-Token', token).send({ index: 0, choice: 1, review: true, revision: 0 }).expect(200);
        await request(app).get(path).expect(401);
        const resumed = await guest.get(path).expect(200);
        expect(resumed.body.answers[0]).toEqual({ choice: 1, review: true, revision: 1 });
        const original = started.questions[0].question;
        await MCQ.updateOne({ question: original }, { $set: { correctAnswer: 0 } });
        const first = await guest.post(`${path}/submit`).set('X-CSRF-Token', token).expect(200);
        const second = await guest.post(`${path}/submit`).set('X-CSRF-Token', token).expect(200);
        expect(first.body.result).toMatchObject({ score: 1, correct: 1, unattempted: 9 });
        expect(second.body.submittedAt).toBe(first.body.submittedAt);
    });

    test('enforces authenticated history ownership and editorial visibility', async () => {
        const learner = session(member);
        const { body: csrf } = await learner.get('/api/csrf-token').expect(200);
        const { body: attempt } = await learner.post('/api/attempts').set('X-CSRF-Token', csrf.csrfToken)
            .send({ ...options, mode: 'practice' }).expect(201);
        await session(anotherMember).get(`/api/attempts/${attempt.id}`).expect(404);
        await learner.put(`/api/attempts/${attempt.id}/answer`).set('X-CSRF-Token', csrf.csrfToken)
            .send({ index: 0, choice: 1, review: false, revision: 0 }).expect(200);
        await learner.post(`/api/attempts/${attempt.id}/submit`).set('X-CSRF-Token', csrf.csrfToken).expect(200);
        const history = await learner.get('/api/attempts/history').expect(200);
        expect(history.body[0].id).toBe(attempt.id);
        expect(history.body[0].result.correct + history.body[0].result.incorrect).toBe(1);
        await request(app).get(`/api/mcqs/${reserved.id}`).expect(404);
        await request(app).get(`/api/mcqs/${draft.id}`).expect(404);
        const reviewer = session(admin);
        const { body } = await reviewer.get('/api/csrf-token').expect(200);
        await reviewer.put(`/api/mcqs/${draft.id}`).set('X-CSRF-Token', body.csrfToken)
            .send({ version: 0, editorialStatus: 'published' }).expect(200);
        await request(app).get(`/api/mcqs/${draft.id}`).expect(200);
    });

    test('moves a completed guest test to the signed-in account only from its original browser', async () => {
        const guest = session();
        const { body: csrf } = await guest.get('/api/csrf-token').expect(200);
        const token = csrf.csrfToken;
        const { body: attempt } = await guest.post('/api/attempts').set('X-CSRF-Token', token).send(options).expect(201);
        const path = `/api/attempts/${attempt.id}`;
        expect(attempt.guest).toBe(true);
        await guest.post(path + '/submit').set('X-CSRF-Token', token).expect(200);
        await guest.post(path + '/save').set('X-CSRF-Token', token).expect(401);

        const stranger = session(anotherMember);
        const { body: strangerCsrf } = await stranger.get('/api/csrf-token').expect(200);
        await stranger.post(path + '/save').set('X-CSRF-Token', strangerCsrf.csrfToken).expect(404);

        const ownerJwt = jwt.sign({ userId: String(anotherMember._id) }, process.env.JWT_SECRET);
        guest.set('Cookie', 'jwt=' + ownerJwt);
        await guest.post(path + '/save').set('X-CSRF-Token', token).expect(200);
        await guest.post(path + '/save').set('X-CSRF-Token', token).expect(200);
        await session(member).get(path).expect(404);
        const saved = await Attempt.findById(attempt.id).lean();
        expect(String(saved.userId)).toBe(String(anotherMember._id));
        expect(saved).not.toHaveProperty('removeAt');
        expect(saved).not.toHaveProperty('guestHash');
        const history = await guest.get('/api/attempts/history').expect(200);
        expect(history.body).toEqual([expect.objectContaining({ id: attempt.id, result: expect.any(Object) })]);
    });

    test('grades a submitted topic quiz once and keeps it in private history', async () => {
        const practiceQuestion = await MCQ.findOne({ question: 'Public fixture 0' }).lean();
        const learner = session(member);
        const { body: csrf } = await learner.get('/api/csrf-token').expect(200);
        const submit = body => learner.post('/api/scores/practice').set('X-CSRF-Token', csrf.csrfToken).send(body);
        const completionId = '15ee2f71-8720-4e5d-bed5-c06f20c7e0d8';
        const responses = [{ id: String(practiceQuestion._id), choice: practiceQuestion.correctAnswer }];
        const expected = { score: 1, totalQuestions: 1, percentage: 100 };
        await submit({ completionId, answers: responses, score: 999 }).expect(200, expected);
        await submit({ completionId, answers: responses }).expect(200, expected);
        await submit({ completionId: '25ee2f71-8720-4e5d-bed5-c06f20c7e0d8', answers: [{ id: String(reserved._id), choice: 1 }] }).expect(409);

        const path = '/api/scores/user/' + member._id;
        const history = await learner.get(path).expect(200);
        expect(history.body).toEqual([expect.objectContaining({ ...expected, topic: practiceQuestion.topic })]);
        await session(anotherMember).get(path).expect(403);
        const leaderboard = await request(app).get('/api/leaderboard/' + encodeURIComponent(practiceQuestion.topic)).expect(200);
        expect(leaderboard.body).toEqual([]);
    });

    test('renders canonical collections and the daily question from approved inventory', async () => {
        const html = await request(app).get('/mcqs/fixture-history/fixture-topic').expect(200);
        expect(html.text).toContain('https://www.mcqlala.in/mcqs/fixture-history/fixture-topic');
        expect(html.text).toContain('Public fixture 0');
        expect(html.text).not.toContain('Private fixture');
        await request(app).get('/subjects/fixture-history/fixture-topic').expect(301);
        await request(app).get('/mcqs/missing').expect(404);
        const sitemap = await request(app).get('/sitemap-catalog.xml').expect(200);
        expect(sitemap.text).toContain('/mcqs/fixture-history/fixture-topic');
        const daily = await request(app).get('/api/discovery/daily').expect(200);
        expect(daily.body.question).toMatch(/^Public fixture/);
        expect(daily.body).not.toHaveProperty('correctAnswer');
    });

    test('renders linked subject cards and counts only public questions on topic tiles', async () => {
        const category = 'Catalog & Review';
        const topic = 'Sources < Notes';
        await Subject.create({ name: category, description: 'Source & review practice', topics: [{ name: topic }, { name: 'Empty topic' }] });
        await MCQ.insertMany([
            { ...question('Catalog public', 'published'), category, topic },
            { ...question('Catalog draft', 'draft'), category, topic },
            { ...question('Catalog reserved', 'exam', true), category, topic }
        ]);

        const directory = await request(app).get('/subjects').expect(200);
        expect(directory.text).toContain('class="subject-tile-main" href="/subjects/catalog-review"');
        expect(directory.text).toContain('Catalog &amp; Review');
        const markup = await request(app).get('/api/discovery/catalog?view=cards').expect('Content-Type', /html/).expect(200);
        expect(markup.text).toContain('class="subject-grid"');
        const data = await request(app).get('/api/discovery/catalog').expect('Content-Type', /json/).expect(200);
        expect(data.body).toEqual(expect.arrayContaining([expect.objectContaining({ name: category })]));

        const subject = await request(app).get('/subjects/catalog-review').expect(200);
        expect(subject.text).toContain('class="subject-hero"');
        expect(subject.text).toContain('href="/mcqs/catalog-review/sources-notes"');
        expect(subject.text).toContain('Sources &lt; Notes');
        expect(subject.text).toContain('class="topic-tile-meta">1 question');
        expect(subject.text).toContain('No questions yet');
    });

    test('paginates public questions and resolves a question link to its section', async () => {
        const path = '/mcqs/fixture-history/fixture-topic';
        const first = await request(app).get(path).expect(200);
        expect(first.text).toContain('aria-current="page">Section 1');
        expect(first.text).toContain('type="radio"');
        expect(first.text).toContain('data-continue-practice hidden>Continue practice</a>');
        expect(first.text).toContain('data-next-section>Next 10 questions</a>');
        expect(first.text.match(/class="mcq-card"/g)).toHaveLength(10);
        expect(first.text).not.toContain('>Public fixture 15<');
        const second = await request(app).get(`${path}?section=2`).expect(200);
        expect(second.text).toContain('aria-current="page">Section 2');
        expect(second.text).toContain('data-restart-practice hidden>Reset progress</button>');
        expect(second.text).toContain('content="noindex, follow"');
        expect(second.text).toContain('>Public fixture 15<');
        expect(second.text).not.toContain('>Public fixture 0<');
        expect(second.text).not.toContain('Private fixture');
        const third = await request(app).get(`${path}?section=3`).expect(200);
        expect(third.text).toContain('>Public fixture 22<');
        expect(third.text).not.toContain('data-next-section');
        const focused = await MCQ.findOne({ question: 'Public fixture 15' });
        await request(app).get(`${path}?question=${focused.id}`).expect(302)
            .expect('Location', `${path}?section=2#q-${focused.id}`);
        await request(app).get(`${path}?section=1`).expect(301).expect('Location', path);
        await request(app).get(`${path}?section=4`).expect(404);
    });

    test('indexes substantial legacy practice topics and excludes thin, draft and reserved content', async () => {
        const category = 'Legacy indexing fixture';
        const subject = '/subjects/legacy-indexing-fixture';
        const topicUrl = '/mcqs/legacy-indexing-fixture/';
        await Subject.create({ name: category, topics: [{ name: 'Substantial' }, { name: 'Thin' }] });
        await MCQ.insertMany([
            ...Array.from({ length: 5 }, (_, i) => ({ ...question(`Legacy fixture ${i}`), category, topic: 'Substantial' })),
            ...Array.from({ length: 5 }, () => ({ ...question('Duplicate fixture'), category, topic: 'Thin' })),
            { ...question('Unpublished fixture', 'draft'), category, topic: 'Thin' },
            { ...question('Reserved fixture', 'exam', true), category, topic: 'Thin' }
        ]);
        expect((await request(app).get(subject).expect(200)).text).toContain('content="index, follow"');
        expect((await request(app).get(`${topicUrl}substantial`).expect(200)).text).toContain('content="index, follow"');
        expect((await request(app).get(`${topicUrl}thin`).expect(200)).text).toContain('content="noindex, follow"');
        const sitemap = await request(app).get('/sitemap-catalog.xml').expect(200);
        expect(sitemap.text).toContain(`${subject}</loc>`);
        expect(sitemap.text).toContain(`${topicUrl}substantial</loc>`);
        expect(sitemap.text).not.toContain(`${topicUrl}thin</loc>`);
    });
});
