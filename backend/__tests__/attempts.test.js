const express = require('express');
const cookieParser = require('cookie-parser');
const request = require('supertest');
const { createHash } = require('crypto');

jest.mock('../config/database', () => ({ getDbStatus: () => true }));
jest.mock('../models', () => ({
    MCQ: { aggregate: jest.fn(), findOne: jest.fn() },
    Attempt: { create: jest.fn(), findOne: jest.fn(), findOneAndUpdate: jest.fn() },
    User: { findById: jest.fn() }
}));

const { MCQ, Attempt } = require('../models');
const { csrfSecretMiddleware, csrfProtection, csrfTokens } = require('../middleware/auth');
const attemptRouter = require('../routes/attempts');
const questionRouter = require('../routes/mcqs');

const id = '66b00107ca0288a87812d4ce';
const url = `/api/attempts/${id}`;
const app = express();
app.use(express.json(), cookieParser(), csrfSecretMiddleware, csrfProtection);
app.get('/api/csrf-token', (req, res) => res.json({ csrfToken: csrfTokens.create(req.csrfSecret) }));
app.use('/api/attempts', attemptRouter);
app.use('/api/mcqs', questionRouter);

const config = {
    count: 10, minutes: 15, difficulty: 'mixed', mode: 'exam', penalty: 0.25,
    topics: [{ category: 'Fixture Subject', topic: 'Fixture Topic' }, { category: 'Fixture Subject', topic: 'Other Fixture Topic' }]
};
const hash = token => createHash('sha256').update(token).digest('hex');

function fixtures(count) {
    return Array.from({ length: count }, (_, index) => ({
        _id: String(index),
        question: `Fixture question ${index}`, options: ['First', 'Second'], correctAnswer: 0,
        explanation: 'Fixture explanation.',
        category: config.topics[index % 2].category, topic: config.topics[index % 2].topic
    }));
}

function connectStore(questions = fixtures(10)) {
    let record;
    MCQ.aggregate.mockImplementation(() => ({
        allowDiskUse: () => ({ cursor: () => questions })
    }));
    Attempt.create.mockImplementation(async fields => {
        record = { ...fields, _id: id, id, submittedAt: null };
        return structuredClone(record);
    });
    const owns = filter => record && filter._id === id && filter.guestHash === record.guestHash;
    Attempt.findOne.mockImplementation(filter => ({ lean: async () => owns(filter) ? structuredClone(record) : null }));
    Attempt.findOneAndUpdate.mockImplementation((filter, update) => ({
        lean: async () => {
            if (!owns(filter) || record.submittedAt) return null;
            if (Array.isArray(update)) {
                if (filter.expiresAt?.$lte < record.expiresAt) return null;
                record.submittedAt = new Date(Math.min(+update[0].$set.submittedAt.$min[0], +record.expiresAt));
            } else {
                const [field, value] = Object.entries(update.$set)[0];
                const index = Number(field.split('.')[1]);
                if (record.expiresAt <= filter.expiresAt.$gt ||
                    record.answers[index].revision !== filter[`${field}.revision`]) return null;
                record.answers[index] = value;
            }
            return structuredClone(record);
        }
    }));
    return () => record;
}

async function guest() {
    const client = request.agent(app);
    const { body } = await client.get('/api/csrf-token').expect(200);
    return { client, token: body.csrfToken };
}

beforeEach(() => jest.clearAllMocks());

test('exam attempts hide keys, resume saved answers and submit exactly once', async () => {
    const getRecord = connectStore();
    const { client, token } = await guest();
    const start = await client.post('/api/attempts').set('X-CSRF-Token', token).send(config).expect(201);
    expect(start.body.questions).toHaveLength(10);
    expect(start.body.questions[0]).not.toHaveProperty('correctAnswer');
    expect(start.body.questions[0]).not.toHaveProperty('explanation');
    expect(MCQ.aggregate.mock.calls[0][0][0].$match.editorialStatus).toBe('exam');
    const cookie = start.headers['set-cookie'].find(value => value.startsWith('mcqlala-attempt='));
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain(`Path=${url}`);
    expect(getRecord().guestHash).toBe(hash(cookie.split(/[=;]/)[1]));
    await request(app).get(url).expect(401);
    await client.put(`${url}/answer`).send({ index: 0, choice: 1, review: true, revision: 0 }).expect(403);
    await client.put(`${url}/answer`).set('X-CSRF-Token', token)
        .send({ index: 0, choice: 1, review: true, revision: 0 }).expect(200);
    const resumed = await client.get(url).expect(200);
    expect(resumed.body.answers[0]).toEqual({ choice: 1, review: true, revision: 1 });
    expect(resumed.body.questions[0]).not.toHaveProperty('correctAnswer');
    await client.put(`${url}/answer`).set('X-CSRF-Token', token)
        .send({ index: 0, choice: 0, review: false, revision: 0 }).expect(409);
    const first = await client.post(`${url}/submit`).set('X-CSRF-Token', token).expect(200);
    const retry = await client.post(`${url}/submit`).set('X-CSRF-Token', token).expect(200);
    expect(first.body.questions[0].correctAnswer).toBe(0);
    expect(first.body.result).toMatchObject({ score: -0.25, correct: 0, incorrect: 1, unattempted: 9 });
    expect(retry.body.submittedAt).toBe(first.body.submittedAt);
    expect(retry.body.result).toEqual(first.body.result);
});

test('custom practice saves editable answers and reveals feedback only after submission', async () => {
    connectStore();
    const { client, token } = await guest();
    await client.post('/api/attempts').set('X-CSRF-Token', token).send({ ...config, mode: 'practice' }).expect(201);
    const answer = (choice, revision) => client.put(`${url}/answer`).set('X-CSRF-Token', token)
        .send({ index: 0, choice, review: false, revision }).expect(200);
    const saved = await answer(1, 0);
    expect(saved.body.answers[0].choice).toBe(1);
    const cleared = await answer(-1, 1);
    expect(cleared.body.answers[0].choice).toBe(-1);
    const changed = await answer(0, 2);
    const resumed = await client.get(url).expect(200);
    expect(resumed.body.answers[0]).toEqual({ choice: 0, review: false, revision: 3 });
    for (const response of [saved, cleared, changed, resumed]) {
        expect(response.body).not.toHaveProperty('result');
        expect(response.body.questions[0]).not.toHaveProperty('correctAnswer');
        expect(response.body.questions[0]).not.toHaveProperty('explanation');
    }
    const submitted = await client.post(`${url}/submit`).set('X-CSRF-Token', token).expect(200);
    expect(submitted.body.result).toMatchObject({ correct: 1, incorrect: 0, unattempted: 9 });
    expect(submitted.body.questions[0]).toMatchObject({ correctAnswer: 0, explanation: 'Fixture explanation.' });
});

test('rejects malformed configuration and reports matching inventory', async () => {
    connectStore(fixtures(4));
    const { client, token } = await guest();
    await client.post('/api/attempts').set('X-CSRF-Token', token).send({ ...config, count: '10' }).expect(400);
    const response = await client.post('/api/attempts').set('X-CSRF-Token', token).send(config).expect(422);
    expect(response.body.available).toBe(4);
    expect(Attempt.create).not.toHaveBeenCalled();
});

test('per-topic counts build an exact four-question test with no repeated prompt', async () => {
    const questionBank = fixtures(7);
    questionBank[1].question = questionBank[0].question.toUpperCase();
    const getRecord = connectStore(questionBank.slice(0, 7).filter((_, index) => index !== 3 && index !== 5));
    const { client, token } = await guest();
    const topics = [{ ...config.topics[0], count: 3 }, { ...config.topics[1], count: 1 }];
    const response = await client.post('/api/attempts').set('X-CSRF-Token', token)
        .send({ ...config, count: 4, topics }).expect(201);
    expect(response.body.config).toMatchObject({ count: 4, topics });
    expect(response.body.questions.filter(question => question.topic === topics[0].topic)).toHaveLength(3);
    expect(response.body.questions.filter(question => question.topic === topics[1].topic)).toHaveLength(1);
    expect(new Set(response.body.questions.map(question => question.question.toLowerCase())).size).toBe(4);
    expect(getRecord().answers).toHaveLength(4);
    const pipeline = MCQ.aggregate.mock.calls[0][0];
    expect(pipeline[0].$match.$or).toEqual(config.topics);
    expect(pipeline[2].$group._id).toMatchObject({ category: '$category', topic: '$topic' });
});

test('per-topic counts reject invalid allocations and give specific shortages', async () => {
    connectStore(fixtures(4));
    const { client, token } = await guest();
    const topics = [{ ...config.topics[0], count: 3 }, { ...config.topics[1], count: 1 }];
    const send = overrides => client.post('/api/attempts').set('X-CSRF-Token', token)
        .send({ ...config, count: 4, topics, ...overrides });
    await send({ count: 10 }).expect(400);
    await send({ topics: [topics[0], config.topics[1]] }).expect(400);
    await send({ topics: [topics[0], { ...topics[0], count: 1 }] }).expect(400);
    await send({ topics: [{ ...topics[0], count: 100 }, topics[1]], count: 101 }).expect(400);
    const response = await send({}).expect(422);
    expect(response.body.shortages).toEqual([{ ...topics[0], available: 2 }]);
    expect(Attempt.create).not.toHaveBeenCalled();
});

test('per-topic requests with overlapping inventory fail if unique questions cannot cover the counts', async () => {
    const firstTwo = fixtures(2);
    firstTwo[1].question = firstTwo[0].question;
    connectStore(firstTwo);
    const { client, token } = await guest();
    const response = await client.post('/api/attempts').set('X-CSRF-Token', token)
        .send({ ...config, count: 2, topics: config.topics.map(topic => ({ ...topic, count: 1 })) }).expect(422);
    expect(response.body.available).toBe(1);
    expect(response.body.message).toMatch(/share questions/);
    expect(Attempt.create).not.toHaveBeenCalled();
});

test('expires a timed attempt and keeps protected records out of public question lookup', async () => {
    const getRecord = connectStore();
    const { client, token } = await guest();
    await client.post('/api/attempts').set('X-CSRF-Token', token).send(config).expect(201);
    getRecord().expiresAt = new Date(Date.now() - 1000);
    const result = await client.get(url).expect(200);
    expect(result.body.submittedAt).toBe(getRecord().expiresAt.toISOString());
    expect(result.body.result.unattempted).toBe(10);
    MCQ.findOne.mockResolvedValue(null);
    await client.get(`/api/mcqs/${id}`).expect(404);
    expect(MCQ.findOne).toHaveBeenCalledWith({
        _id: id, editorialStatus: { $nin: ['draft', 'exam'] }, examOnly: { $ne: true }
    }, '-reviewedBy -editorialKey');
});
