const express = require('express');
const request = require('supertest');
const guides = require('../content/subject-guides.json');
const topicDetails = require('../content/topic-details.json');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'subject-guide-test-secret';

jest.mock('../models', () => ({
    User: { findById: jest.fn(async () => ({ isAdmin: true })) },
    Subject: { find: jest.fn(), findById: jest.fn(), updateOne: jest.fn() },
    MCQ: { aggregate: jest.fn(), find: jest.fn(), countDocuments: jest.fn(async () => 0) }
}));
jest.mock('../config/database', () => ({ getDbStatus: () => true }));

const { Subject, MCQ } = require('../models');
const { validateGuide } = require('../utils/subjectGuides');
const discovery = require('../routes/discovery');
const subjectRouter = require('../routes/subjects');
const { csrfSecretMiddleware, csrfProtection, csrfTokens } = require('../middleware/auth');

const app = express();
app.use(express.json(), require('cookie-parser')(), csrfSecretMiddleware, csrfProtection);
app.get('/csrf', (req, res) => res.send(csrfTokens.create(req.csrfSecret)));
app.use('/api/subjects', subjectRouter);
app.use(discovery);

const names = ['Ancient History', 'Aptitude', 'Computer', 'English', 'Geography', 'History', 'J&K GK', 'Medieval History', 'Reasoning'];
const catalog = guides.map((guide, index) => ({
    _id: String(index + 1).padStart(24, '0'),
    name: names[index],
    topics: guide.topics.map(([name]) => ({ name }))
}));
const future = { _id: '100000000000000000000000', name: 'Future Subject', description: 'New category', topics: [{ name: 'New Topic' }] };
future.topics[0]._id = '200000000000000000000000';
const ancient = catalog[0];
let published;
let draft;
let topicGuideDrafts;
let topicGuidesPublished;

function query(value) {
    const chain = { lean: async () => value };
    for (const method of ['sort', 'limit', 'skip']) chain[method] = () => chain;
    return chain;
}

beforeEach(() => {
    jest.clearAllMocks();
    published = undefined;
    draft = undefined;
    topicGuideDrafts = {};
    topicGuidesPublished = {};
    Subject.find.mockImplementation(() => query([...catalog, future]));
    Subject.findById.mockImplementation(id => {
        const subject = [...catalog, future].find(item => item._id === id);
        return query(subject && { ...subject, guidePublished: published, guideDraft: draft, topicGuideDrafts, topicGuidesPublished });
    });
    Subject.updateOne.mockImplementation(async (filter, changes) => {
        if (changes.$set.guideDraft) draft = changes.$set.guideDraft;
        if (changes.$set.guidePublished) {
            published = changes.$set.guidePublished;
            draft = undefined;
        }
        const topicId = future.topics[0]._id;
        if (changes.$set[`topicGuideDrafts.${topicId}`]) topicGuideDrafts[topicId] = changes.$set[`topicGuideDrafts.${topicId}`];
        if (changes.$set[`topicGuidesPublished.${topicId}`]) {
            topicGuidesPublished[topicId] = changes.$set[`topicGuidesPublished.${topicId}`];
            delete topicGuideDrafts[topicId];
        }
        return { matchedCount: 1 };
    });
    MCQ.aggregate.mockImplementation(pipeline => {
        const category = pipeline[0].$match.category;
        if (pipeline.length === 2) {
            return Promise.resolve([...catalog, future].find(subject => subject.name === category).topics.map(({ name }) => ({ _id: name, total: 20 })));
        }
        const groups = [...catalog, future].filter(subject => !category || subject.name === category)
            .flatMap(subject => subject.topics.map(({ name }) => ({ _id: { category: subject.name, topic: name } })));
        return { allowDiskUse: async () => groups };
    });
    MCQ.find.mockImplementation(() => query([]));
    MCQ.countDocuments.mockResolvedValue(0);
});

function countWords(markup) {
    const prose = markup.replace(/<[^>]*>/g, ' ').replace(/&(?:#\d+|amp|lt|gt|quot);/g, ' ');
    return (prose.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || []).length;
}

test('renders distinct metadata, educational content and canonical practice links for the catalog', async () => {
    const directory = await request(app).get('/api/discovery/catalog').expect(200);
    const titles = new Set();
    const descriptions = new Set();
    for (const guide of guides) {
        const subject = directory.body.find(item => item.slug === guide.slug);
        const page = await request(app).get(subject.href + '?utm_source=fixture').expect(200);
        expect((page.text.match(/<h1>/g) || []).length).toBe(1);
        expect(page.text).toContain('<h1>' + guide.h1 + '</h1>');
        expect(page.text).toContain('href="https://www.mcqlala.in' + subject.href + '"');
        expect(page.text).toContain('name="robots" content="index, follow"');
        expect(page.text).toContain('name="twitter:card" content="summary"');
        expect(page.text).toContain('property="og:title"');
        expect(page.text).toContain(20 * subject.topics.length + ' MCQs');
        expect(page.text).toContain('20 questions');
        expect(page.text.indexOf('id="practice-topics"')).toBeLessThan(page.text.indexOf('id="about-subject"'));
        const about = page.text.match(/aria-labelledby="about-subject"><h2[^>]*>[^<]*<\/h2>(.*?)<\/section>/s)[1];
        expect(countWords(about)).toBeGreaterThanOrEqual(200);
        expect(page.text.match(/<summary>/g)).toHaveLength(6);
        for (const topic of subject.topics) {
            expect(page.text).toContain('href="' + topic.href + '"');
        }

        const schema = JSON.parse(page.text.match(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/s)[1]);
        const [breadcrumb, collection] = schema['@graph'];
        expect(breadcrumb.itemListElement.at(-1).item).toBe(collection.url);
        expect(collection.mainEntity.itemListElement.map(item => item.url)).toEqual(
            subject.topics.map(topic => 'https://www.mcqlala.in' + topic.href)
        );
        expect(validateGuide(guide, 'published', subject.topics.map(topic => topic.name)).status).toBe('published');
        titles.add(page.text.match(/<title>([^<]+)<\/title>/)[1]);
        descriptions.add(page.text.match(/name="description" content="([^"]+)"/)[1]);
    }
    expect(titles.size).toBe(guides.length);
    expect(descriptions.size).toBe(guides.length);

    const sitemap = await request(app).get('/sitemap-catalog.xml').expect(200);
    for (const subject of directory.body) expect(sitemap.text).toContain(subject.href + '</loc>');
    await request(app).get('/mcqs/ancient-history/stone-age').expect(200);
    await request(app).get('/subjects/invalid-slug').expect(404);
});

test('every published topic has at least 200 words of study content on its first practice page', async () => {
    MCQ.countDocuments.mockResolvedValue(20);
    const directory = await request(app).get('/api/discovery/catalog').expect(200);
    const subjects = directory.body.filter(subject => subject.slug in topicDetails);
    const topicTotal = subjects.reduce((total, subject) => total + subject.topics.length, 0);
    expect(topicTotal).toBe(67);

    for (const subject of subjects) {
        expect(topicDetails[subject.slug].map(([name]) => name)).toEqual(subject.topics.map(topic => topic.name));
        for (const topic of subject.topics) {
            const page = await request(app).get(topic.href).expect(200);
            const article = page.text.match(/aria-labelledby="topic-study">\s*<h2[^>]*>[^<]*<\/h2>(.*?)<div class="practice-actions">/s)[1];
            expect(countWords(article)).toBeGreaterThanOrEqual(200);
            expect(page.text).toContain('href="#topic-study"');
            expect(page.text.indexOf('id="topic-questions"')).toBeLessThan(page.text.indexOf('id="topic-study"'));
        }
    }

    const laterSection = await request(app).get('/mcqs/history/british-rule-in-india?section=2').expect(200);
    expect(laterSection.text).not.toContain('id="topic-study"');
});

test('topic practice displays progress controls and the exact size of the next set', async () => {
    const bank = Array.from({ length: 12 }, (_, index) => ({
        _id: String(index + 1).padStart(24, '0'), question: `Question ${index + 1}`,
        options: ['First', 'Second'], correctAnswer: 0
    }));
    MCQ.countDocuments.mockResolvedValue(bank.length);
    MCQ.find.mockImplementation(() => ({
        sort: () => ({ skip: offset => query(bank.slice(offset, offset + 10)) })
    }));
    const topic = '/mcqs/ancient-history/stone-age';
    const first = await request(app).get(topic).expect(200);
    expect(first.text).toContain('data-section="1" data-section-count="2" data-total="12"');
    expect(first.text).toContain('data-practice-meter max="12"');
    expect(first.text).toContain('data-next-section>Next 2 questions</a>');
    expect(first.text).toContain('data-restart-practice hidden>Reset progress</button>');
    const last = await request(app).get(topic + '?section=2').expect(200);
    expect(last.text).toContain('data-section="2" data-section-count="2"');
    expect(last.text).not.toContain('data-next-section');
});

test('only presents reviewed public question samples and escapes their text', async () => {
    published = { ...guides[0], sampleQuestionIds: [], sampleQuestionReviews: [] };
    const findFilter = MCQ.find;
    const review = { editorialStatus: 'published', reviewedAt: new Date(0) };
    findFilter.mockImplementation(() => query([
        { ...review, topic: 'Stone Age', question: '<Prompt>', options: ['First', 'Second'], correctAnswer: 1, explanation: 'Reviewed explanation' },
        { ...review, topic: 'Stone Age', question: '<Prompt>', options: ['First', 'Second'], correctAnswer: 1 },
        { ...review, topic: 'Stone Age', question: 'Broken answer', options: ['First', 'Second'], correctAnswer: 4 }
    ]));
    const result = await request(app).get('/subjects/ancient-history').expect(200);
    expect(findFilter).toHaveBeenCalledWith(expect.objectContaining({
        category: 'Ancient History', editorialStatus: 'published', examOnly: { $ne: true }, reviewedAt: { $type: 'date' }
    }), expect.any(String));
    expect(result.text.match(/&lt;Prompt&gt;/g)).toHaveLength(1);
    expect(result.text).toContain('Answer B</strong> Second');
    expect(result.text).toContain('Reviewed explanation');
    expect(result.text).not.toContain('Broken answer');
});

test('reviewed guide samples use existing bank text and reject changed answers', async () => {
    const [_id] = guides[0].sampleQuestionIds;
    const sample = {
        _id, topic: 'Stone Age', question: 'Humans in Paleolithic Age were mainly:',
        options: ['Farmers', 'Hunters and gatherers', 'Traders', 'Builders'], correctAnswer: 1,
        explanation: 'Unreviewed legacy explanation'
    };
    MCQ.find.mockImplementation(() => query([sample]));
    const reviewed = await request(app).get('/subjects/ancient-history').expect(200);
    expect(reviewed.text).toContain('Answer B</strong> Hunters and gatherers');
    expect(reviewed.text).not.toContain(sample.explanation);
    sample.correctAnswer = 0;
    const changed = await request(app).get('/subjects/ancient-history').expect(200);
    expect(changed.text).not.toContain('id="sample-mcqs"');
});

test('new subjects retain practice and metadata while a full guide awaits review', async () => {
    const page = await request(app).get('/subjects/future-subject').expect(200);
    expect(page.text).toContain('Future Subject MCQs');
    expect(page.text).toContain('href="/mcqs/future-subject/new-topic"');
    expect(page.text).not.toContain('id="about-subject"');
    expect(page.text).not.toContain('id="sample-mcqs"');
});

test('sample fingerprints match legacy numeric options rendered as text', async () => {
    const { sampleQuestionIds: [_id] } = guides.find(guide => guide.slug === 'aptitude');
    MCQ.find.mockImplementation(() => query([{
        _id, topic: 'Average',
        question: 'The average of 5 numbers is 28. If one number is excluded, average becomes 26. Excluded number is?',
        options: [40, 36, 38, 34], correctAnswer: 1
    }]));
    const page = await request(app).get('/subjects/aptitude').expect(200);
    expect(page.text).toContain('Answer B</strong> 36');
});

test('unreviewed guide edits can be saved privately and cannot replace public content until published', async () => {
    const route = '/api/subjects/' + ancient._id + '/guide';
    await request(app).get(route).expect(401);

    const token = jwt.sign({ userId: ancient._id }, process.env.JWT_SECRET);
    const csrf = await request(app).get('/csrf').expect(200);
    const cookies = ['jwt=' + token, csrf.headers['set-cookie'][0].split(';')[0]];
    const save = (status, content) => request(app).put(route).set('Cookie', cookies)
        .set('X-CSRF-Token', csrf.text).send({ status, content });

    await save('draft', { intro: 'Draft introduction' }).expect(200);
    const draftPage = await request(app).get('/subjects/ancient-history').expect(200);
    expect(draftPage.text).not.toContain('Draft introduction');
    const update = { ...guides[0], intro: 'Reviewed introduction' };
    await save('published', { ...update, lastReviewed: '' }).expect(400);
    await save('published', update).expect(200);
    const publishedPage = await request(app).get('/subjects/ancient-history').expect(200);
    expect(publishedPage.text).toContain('Reviewed introduction');
    expect(draft).toBeUndefined();
});

test('new topics have private drafts and can publish a guide without publishing their subject guide', async () => {
    const topicId = future.topics[0]._id;
    const route = `/api/subjects/${future._id}/topics/${topicId}/guide`;
    const topicPath = '/mcqs/future-subject/new-topic';
    await request(app).get(route).expect(401);

    const token = jwt.sign({ userId: ancient._id }, process.env.JWT_SECRET);
    const csrf = await request(app).get('/csrf').expect(200);
    const cookies = ['jwt=' + token, csrf.headers['set-cookie'][0].split(';')[0]];
    const save = (status, content) => request(app).put(route).set('Cookie', cookies)
        .set('X-CSRF-Token', csrf.text).send({ status, content });
    const paragraph = 'A separate study guide paragraph. '.repeat(42).trim();
    const content = { summary: 'A new topic summary.', paragraphs: [paragraph], lastReviewed: '2026-12-09', seoDescription: 'A unique search description.' };
    await save('draft', content).expect(200);
    const draftGuide = await request(app).get(route).set('Cookie', cookies).expect(200);
    expect(draftGuide.body.draft.summary).toBe(content.summary);
    expect((await request(app).get(topicPath).expect(200)).text).not.toContain(content.summary);
    await save('published', { ...content, paragraphs: ['Too short.'] }).expect(400);
    await save('published', content).expect(200);
    const topicPage = await request(app).get(topicPath).expect(200);
    expect(topicPage.text).toContain(content.summary);
    expect(topicPage.text).toContain(paragraph);
    expect(topicPage.text).toContain(`content="${content.seoDescription}"`);
    expect(Subject.updateOne).toHaveBeenLastCalledWith(
        { _id: future._id, 'topics._id': topicId },
        expect.objectContaining({ $unset: { [`topicGuideDrafts.${topicId}`]: '' } })
    );
    expect((await request(app).get('/subjects/future-subject').expect(200)).text).toContain(content.summary);
    await save('draft', { summary: 'A private revision.' }).expect(200);
    expect((await request(app).get(topicPath).expect(200)).text).not.toContain('A private revision.');
});

test('a new subject can publish its introduction and overview before its topics are written', async () => {
    const token = jwt.sign({ userId: ancient._id }, process.env.JWT_SECRET);
    const csrf = await request(app).get('/csrf').expect(200);
    const cookies = ['jwt=' + token, csrf.headers['set-cookie'][0].split(';')[0]];
    const content = { intro: 'New subject introduction.', overview: guides[0].overview, lastReviewed: '2026-12-09' };
    await request(app).put('/api/subjects/' + future._id + '/guide').set('Cookie', cookies)
        .set('X-CSRF-Token', csrf.text).send({ status: 'published', content }).expect(200);
    const page = await request(app).get('/subjects/future-subject').expect(200);
    expect(page.text).toContain(content.intro);
    expect(page.text).toContain('id="about-subject"');
});
