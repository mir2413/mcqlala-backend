const express = require('express');
const { createHash, randomBytes } = require('crypto');
const { Attempt, MCQ } = require('../models');
const { getDbStatus } = require('../config/database');
const { auth } = require('../middleware/auth');
const { testConfig, eligibleQuestions, inventoryPipeline, balancedQuestions, allocateQuestions, topicKey, summarize, attemptView } = require('../utils/questionBank');

const router = express.Router();
const guestRetention = 7 * 24 * 60 * 60 * 1000;
const hash = token => createHash('sha256').update(token).digest('hex');

router.use((req, res, next) => {
    res.set('X-Robots-Tag', 'noindex');
    if (process.env.CUSTOM_TESTS_ENABLED === 'false') {
        return res.status(503).json({ message: 'Custom tests are currently unavailable.' });
    }
    if (!getDbStatus()) return res.status(503).json({ message: 'The question bank is temporarily unavailable.' });
    next();
});

function handle(handler) {
    return (req, res, next) => handler(req, res).catch(next);
}

router.get('/catalog', handle(async (req, res) => {
    const mode = req.query.mode === 'exam' ? 'exam' : 'practice';
    const topics = await MCQ.aggregate([
        { $match: eligibleQuestions(mode) },
        { $group: { _id: { category: '$category', topic: '$topic' }, count: { $sum: 1 } } },
        { $sort: { '_id.category': 1, '_id.topic': 1 } }
    ]);
    if (mode === 'exam' && topics.reduce((total, topic) => total + topic.count, 0) < 10) return res.json([]);
    res.json(topics.map(topic => topic._id));
}));

router.get('/history', auth, handle(async (req, res) => {
    const attempts = await Attempt.find({ userId: req.user._id })
        .select('config.mode config.penalty questions.category questions.topic questions.correctAnswer answers.choice startedAt expiresAt submittedAt')
        .sort({ startedAt: -1, _id: -1 }).limit(30).lean();
    res.json(attempts.map(attempt => ({
        id: String(attempt._id),
        mode: attempt.config.mode,
        count: attempt.questions.length,
        startedAt: attempt.startedAt,
        expiresAt: attempt.expiresAt,
        submittedAt: attempt.submittedAt,
        result: attempt.submittedAt ? summarize(attempt) : null
    })));
}));

router.post('/:id/save', auth, handle(async (req, res) => {
    const { id } = req.params;
    if (!/^[a-f\d]{24}$/i.test(id)) return res.status(404).json({ message: 'Test attempt not found.' });

    const owner = { _id: id, userId: req.user._id };
    const token = req.cookies['mcqlala-attempt'];
    const saved = token && await Attempt.findOneAndUpdate({
        _id: id,
        userId: null,
        guestHash: hash(token),
        submittedAt: { $ne: null },
        removeAt: { $gt: new Date() }
    }, { $set: { userId: owner.userId }, $unset: { guestHash: '', removeAt: '' } });

    if (!saved && !await Attempt.exists(owner)) {
        return res.status(404).json({ message: 'This completed guest test is unavailable in this browser.' });
    }
    res.clearCookie('mcqlala-attempt', {
        httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
        path: `/api/attempts/${id}`
    });
    res.json({ saved: true });
}));

router.post('/', (req, res, next) => req.cookies.jwt ? auth(req, res, next) : next(), handle(async (req, res) => {
    const config = testConfig(req.body);
    if (!config) return res.status(400).json({ message: 'Choose valid topics, question count, duration, difficulty and marking rules.' });

    const byTopic = new Map();
    const manual = config.topics[0].count !== undefined;
    // Randomize the deduplicated candidates before keeping at most one test's worth per topic.
    const cursor = MCQ.aggregate([
        ...inventoryPipeline(config),
        { $set: { randomOrder: { $rand: {} } } },
        { $sort: { randomOrder: 1 } }
    ]).allowDiskUse(true).cursor();
    for await (const question of cursor) {
        const key = topicKey(question);
        if (!byTopic.has(key)) byTopic.set(key, []);
        const pool = byTopic.get(key);
        if (pool.length < config.count) pool.push(question);
    }
    if (manual) {
        const shortages = config.topics.flatMap(topic => {
            const available = byTopic.get(topicKey(topic))?.length || 0;
            return available < topic.count ? [{ ...topic, available }] : [];
        });
        if (shortages.length) {
            const { category, topic, count, available } = shortages[0];
            return res.status(422).json({
                shortages,
                message: `${category} / ${topic} has ${available} matching questions. You requested ${count}.${shortages.length > 1 ? ' Other topics also have too few matching questions.' : ''} Lower the counts or change the difficulty.`
            });
        }
    }
    const selected = manual ? allocateQuestions(byTopic, config.topics)
        : balancedQuestions([...byTopic.values()].flat(), config.count);
    if (selected.length < config.count) {
        return res.status(422).json({
            available: selected.length,
            message: manual
                ? `Some topics share questions. Only ${selected.length} unique questions fit these counts. Lower a count, change a topic or change the difficulty.`
                : `Only ${selected.length} unique questions match. Choose more topics, a different difficulty or a smaller test.`
        });
    }

    const questions = selected.map(question => ({
        questionId: question._id,
        version: question.__v || 0,
        category: question.category,
        topic: question.topic,
        question: question.question,
        options: question.options,
        correctAnswer: question.correctAnswer,
        explanation: question.explanation
    }));
    const startedAt = new Date();
    const guestToken = req.user ? null : randomBytes(32).toString('hex');
    const attempt = await Attempt.create({
        userId: req.user?._id,
        guestHash: guestToken ? hash(guestToken) : undefined,
        config,
        questions,
        answers: questions.map(() => ({ choice: -1, review: false, revision: 0 })),
        startedAt,
        expiresAt: new Date(+startedAt + config.minutes * 60000),
        removeAt: guestToken ? new Date(+startedAt + guestRetention) : undefined
    });
    if (guestToken) {
        res.cookie('mcqlala-attempt', guestToken, {
            httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
            maxAge: guestRetention, path: `/api/attempts/${attempt.id}`
        });
    }
    res.status(201).json(attemptView(attempt));
}));

router.use('/:id', (req, res, next) => {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(404).json({ message: 'Test attempt not found.' });
    const guestToken = req.cookies['mcqlala-attempt'];
    req.attemptFilter = { _id: req.params.id };
    if (guestToken) {
        req.attemptFilter.guestHash = hash(guestToken);
        return next();
    }
    return auth(req, res, () => {
        req.attemptFilter.userId = req.user._id;
        next();
    });
});

async function readAttempt(req, submit = false) {
    const now = new Date();
    const submitted = await Attempt.findOneAndUpdate({
        ...req.attemptFilter,
        submittedAt: null,
        ...(submit ? {} : { expiresAt: { $lte: now } })
    }, [{ $set: { submittedAt: { $min: [now, '$expiresAt'] } } }], { new: true }).lean();
    return submitted || Attempt.findOne(req.attemptFilter).lean();
}

function sendAttempt(res, attempt) {
    if (!attempt) return res.status(404).json({ message: 'Test attempt not found.' });
    return res.json(attemptView(attempt));
}

router.get('/:id', handle(async (req, res) => sendAttempt(res, await readAttempt(req))));
router.post('/:id/submit', handle(async (req, res) => sendAttempt(res, await readAttempt(req, true))));

router.put('/:id/answer', handle(async (req, res) => {
    const { index, choice, review, revision } = req.body || {};
    if (!Number.isInteger(index) || index < 0 || index >= 100 || !Number.isInteger(choice) ||
        choice < -1 || choice >= 6 || typeof review !== 'boolean' || !Number.isSafeInteger(revision) || revision < 0) {
        return res.status(400).json({ message: 'Invalid answer.' });
    }
    const attempt = await readAttempt(req);
    if (!attempt || attempt.submittedAt) return sendAttempt(res, attempt);
    if (!attempt.questions[index] || choice >= attempt.questions[index].options.length) {
        return res.status(400).json({ message: 'This answer does not match the question.' });
    }
    const current = attempt.answers[index];
    if (current.choice === choice && current.review === review) return sendAttempt(res, attempt);
    const field = `answers.${index}`;
    const updated = await Attempt.findOneAndUpdate({
        ...req.attemptFilter,
        submittedAt: null,
        expiresAt: { $gt: new Date() },
        [`${field}.revision`]: revision,
        ...(attempt.config.mode === 'practice' ? { [`${field}.choice`]: { $in: [-1, choice] } } : {})
    }, { $set: { [field]: { choice, review, revision: revision + 1 } } }, { new: true }).lean();
    if (updated) return sendAttempt(res, updated);
    const latest = await readAttempt(req);
    if (!latest || latest.submittedAt) return sendAttempt(res, latest);
    return res.status(409).json({ message: 'This answer changed in another tab or is already locked.', attempt: attemptView(latest) });
}));

module.exports = router;
