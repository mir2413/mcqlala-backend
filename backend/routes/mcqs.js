const express = require('express');
const { createHash } = require('crypto');
const router = express.Router();
const { MCQ } = require('../models');
const { adminAuth } = require('../middleware/auth');
const { getDbStatus } = require('../config/database');
const { publicQuestions } = require('../utils/questionBank');

function listQuestions(admin) {
    return async (req, res) => {
        if (!getDbStatus()) {
            if (req.query.page) return res.json({ mcqs: [], currentPage: 1, totalPages: 0, total: 0 });
            return res.json([]);
        }
        try {
            const query = admin ? {} : { ...publicQuestions };
            const projection = admin ? undefined : '-reviewedBy -editorialKey';
            const page = Number.parseInt(req.query.page, 10);
            if (!page) return res.json(await MCQ.find(query, projection));
            const currentPage = Math.min(10000, Math.max(1, page));
            const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
            const { category, topic, status, search } = req.query;
            if (typeof search === 'string' && search) {
                const pattern = search.slice(0, 200).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                query.$or = ['question', 'category', 'topic'].map(field => ({
                    [field]: { $regex: pattern, $options: 'i' }
                }));
            }
            if (typeof category === 'string' && category) query.category = category;
            if (typeof topic === 'string' && topic) query.topic = topic;
            if (admin && ['draft', 'published', 'exam'].includes(status)) query.editorialStatus = status;
            const [total, mcqs] = await Promise.all([
                MCQ.countDocuments(query),
                MCQ.find(query, projection).sort({ _id: admin ? -1 : 1 }).skip((currentPage - 1) * limit).limit(limit)
            ]);
            return res.json({ mcqs, currentPage, totalPages: Math.ceil(total / limit), total });
        } catch (err) {
            if (req.query.page) return res.json({ mcqs: [], currentPage: 1, totalPages: 0, total: 0 });
            return res.json([]);
        }
    };
}

router.get('/all', listQuestions(false));
router.get('/admin/all', adminAuth, listQuestions(true));
router.get('/admin/:id', adminAuth, async (req, res) => {
    try {
        const question = await MCQ.findById(req.params.id);
        if (!question) return res.status(404).json({ message: 'MCQ not found.' });
        res.json(question);
    } catch (error) {
        res.status(400).json({ message: 'Could not load this question.' });
    }
});

router.get('/stats', async (req, res) => {
    if (!getDbStatus()) {
        return res.json({ error: 'Database not connected' });
    }
    try {
        const stats = await MCQ.aggregate([
            { $match: publicQuestions },
            { $group: { _id: { topic: '$topic', category: '$category' }, count: { $sum: 1 } } },
            { $sort: { '_id.category': 1, '_id.topic': 1 } }
        ]);
        res.json(stats);
    } catch (err) {
        res.status(500).json({ message: 'Failed to fetch stats.' });
    }
});

router.get('/', async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    try {
        const { topic, category } = req.query;
        const query = { ...publicQuestions };
        if (typeof category === 'string' && category) {
            query.category = category;
        }
        if (typeof topic === 'string' && topic) {
            query.topic = topic;
        }
        const results = await MCQ.find(query, '-reviewedBy -editorialKey');
        res.json(results);
    } catch (err) {
        res.status(500).json({ message: 'Could not load questions.' });
    }
});

router.get('/:id', async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    try {
        const mcq = await MCQ.findOne({ _id: req.params.id, ...publicQuestions }, '-reviewedBy -editorialKey');
        if (!mcq) {
            return res.status(404).json({ message: 'MCQ not found' });
        }
        res.json(mcq);
    } catch (err) {
        res.status(500).json({ message: 'Failed to fetch MCQ.' });
    }
});

router.put('/:id', adminAuth, async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    try {
        const { category, topic, question, options, correctAnswer, explanation, difficulty, source, editorialStatus } = req.body;
        const allowedFields = {};
        if (category !== undefined) allowedFields.category = String(category).substring(0, 200);
        if (topic !== undefined) allowedFields.topic = String(topic).substring(0, 200);
        if (question !== undefined) allowedFields.question = String(question).substring(0, 2000);
        if (options !== undefined && Array.isArray(options)) allowedFields.options = options.map(o => String(o).substring(0, 500)).slice(0, 6);
        if (correctAnswer !== undefined) allowedFields.correctAnswer = Number(correctAnswer);
        if (explanation !== undefined) allowedFields.explanation = String(explanation).substring(0, 2000);
        if (difficulty !== undefined) allowedFields.difficulty = ['easy', 'medium', 'hard'].includes(difficulty) ? difficulty : 'medium';
        const mcq = await MCQ.findById(req.params.id);
        if (!mcq) {
            return res.status(404).json({ message: 'MCQ not found' });
        }
        if (req.body.version !== undefined && req.body.version !== (mcq.__v || 0)) {
            return res.status(409).json({ message: 'This question has changed. Reopen it and retry.' });
        }
        mcq.set(allowedFields);
        if (source !== undefined) mcq.source = String(source).substring(0, 1000);
        if (!validAnswer(mcq.options, mcq.correctAnswer)) {
            return res.status(400).json({ message: 'Provide two to six distinct options and a valid correct answer.' });
        }
        if (editorialStatus === 'draft' || (editorialStatus === undefined && mcq.modifiedPaths().length && mcq.editorialStatus)) {
            mcq.editorialStatus = 'draft';
            mcq.reviewedBy = undefined;
            mcq.reviewedAt = undefined;
            mcq.editorialKey = undefined;
        }
        if (editorialStatus === 'published') {
            if (!mcq.explanation?.trim() || !mcq.source?.trim()) {
                return res.status(400).json({ message: 'Add an explanation and a source or rights note before approving.' });
            }
            const key = mcq.question.trim().toLowerCase();
            const duplicate = await MCQ.exists({
                _id: { $ne: mcq._id },
                editorialStatus: { $ne: 'draft' },
                $expr: { $eq: [{ $toLower: { $trim: { input: '$question' } } }, { $literal: key }] }
            });
            if (duplicate) return res.status(409).json({ message: 'An equivalent question is already available.' });
            mcq.editorialKey = createHash('sha256').update(key).digest('hex');
            mcq.editorialStatus = mcq.examOnly ? 'exam' : 'published';
            mcq.reviewedAt = new Date();
            mcq.reviewedBy = req.user._id;
        }
        await mcq.save();
        res.json(mcq);
    } catch (err) {
        if (err.name === 'VersionError' || err.code === 11000) {
            return res.status(409).json({ message: 'The bank changed. Check for duplicates and reopen the question.' });
        }
        if (err.name === 'ValidationError') return res.status(400).json({ message: 'Review the question fields and try again.' });
        res.status(500).json({ message: 'Failed to update MCQ.' });
    }
});

router.post('/', adminAuth, async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    try {
        const { category, topic, question, options, correctAnswer, explanation, difficulty, examOnly, source } = req.body;
        if (![category, topic, question].every(value => typeof value === 'string' && value.trim()) || !validAnswer(options, correctAnswer)) {
            return res.status(400).json({ message: 'Provide a question, category, topic, distinct options and a valid correct answer.' });
        }
        const newMcq = await MCQ.create({
            category: String(category).substring(0, 200),
            topic: String(topic).substring(0, 200),
            question: String(question).substring(0, 2000),
            options,
            correctAnswer,
            explanation: String(explanation || '').substring(0, 2000),
            source: typeof source === 'string' ? source.substring(0, 1000) : undefined,
            editorialStatus: 'draft',
            examOnly: examOnly === true,
            difficulty: ['easy', 'medium', 'hard'].includes(difficulty) ? difficulty : 'medium'
        });
        res.json(newMcq);
    } catch (err) {
        res.status(500).json({ message: 'Failed to create MCQ.' });
    }
});

function validAnswer(options, answer) {
    return Array.isArray(options) && options.length >= 2 && options.length <= 6 &&
        options.every(option => typeof option === 'string' && option.trim() && option.length <= 500) &&
        new Set(options.map(option => option.trim().toLowerCase())).size === options.length &&
        Number.isInteger(answer) && answer >= 0 && answer < options.length;
}

router.delete('/:id', adminAuth, async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    try {
        const result = await MCQ.findByIdAndDelete(req.params.id);
        if (!result) {
            return res.status(404).json({ message: 'MCQ not found' });
        }
        res.json({ message: 'Deleted successfully' });
    } catch (err) {
        res.status(500).json({ message: 'Failed to delete MCQ.' });
    }
});

router.post('/bulk-delete', adminAuth, async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    try {
        const { ids } = req.body;
        if (!Array.isArray(ids) || ids.length === 0 || ids.length > 500) {
            return res.status(400).json({ message: 'Invalid request' });
        }
        const result = await MCQ.deleteMany({ _id: { $in: ids } });
        res.json({ message: `${result.deletedCount} questions deleted`, deletedCount: result.deletedCount });
    } catch (err) {
        res.status(500).json({ message: 'Failed to delete MCQs.' });
    }
});

module.exports = router;
