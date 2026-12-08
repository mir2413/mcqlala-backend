const express = require('express');
const router = express.Router();
const { Score, Badge, MCQ } = require('../models');
const { getDbStatus } = require('../config/database');
const { auth } = require('../middleware/auth');
const { publicQuestions } = require('../utils/questionBank');

const topicPracticeMode = 'topic-practice';

function practiceResult(score) {
    return { score: score.score, totalQuestions: score.totalQuestions, percentage: score.percentage };
}

router.post('/scores/practice', auth, async (req, res) => {
    const { completionId, answers } = req.body || {};
    const validId = typeof completionId === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(completionId);
    if (!validId || !Array.isArray(answers) || !answers.length || answers.length > 5000 ||
        answers.some(answer => typeof answer?.id !== 'string' || !/^[a-f\d]{24}$/i.test(answer.id) ||
            !Number.isInteger(answer.choice) || answer.choice < -1)) {
        return res.status(400).json({ message: 'Invalid quiz responses.' });
    }

    const ids = answers.map(answer => answer.id.toLowerCase());
    if (new Set(ids).size !== ids.length) return res.status(400).json({ message: 'Quiz responses must have distinct questions.' });

    const userId = String(req.user._id);
    const practiceKey = userId + ':' + completionId.toLowerCase();
    try {
        const existing = await Score.findOne({ practiceKey }).lean();
        if (existing) return res.json(practiceResult(existing));
        const questions = await MCQ.find({ ...publicQuestions, _id: { $in: ids } })
            .select('category topic options correctAnswer').lean();
        const inventory = new Map(questions.map(question => [String(question._id), question]));
        if (questions.length !== answers.length || answers.some(({ choice }, index) => choice >= inventory.get(ids[index]).options.length)) {
            return res.status(409).json({ message: 'Some quiz questions changed. Reload the quiz to try again.' });
        }

        const score = answers.reduce((correct, { choice }, index) => correct + Number(choice === inventory.get(ids[index]).correctAnswer), 0);
        const first = questions[0];
        const mixed = questions.some(question => question.category !== first.category || question.topic !== first.topic);
        const record = {
            userId, username: req.user.username,
            topic: mixed ? 'Mixed-topic quiz' : first.topic,
            category: mixed ? '' : first.category,
            score, totalQuestions: answers.length, percentage: 100 * score / answers.length,
            examMode: topicPracticeMode
        };
        const saved = await Score.findOneAndUpdate({ practiceKey }, { $setOnInsert: record }, {
            upsert: true, new: true, runValidators: true
        }).lean();
        res.json(practiceResult(saved));
    } catch (error) {
        res.status(500).json({ message: 'Could not save your quiz. You can submit it again.' });
    }
});

router.post('/scores', auth, async (req, res) => {
    const { topic, score, totalQuestions, percentage } = req.body;
    if (topic === undefined || score === undefined || totalQuestions === undefined || percentage === undefined) {
        return res.status(400).json({ message: 'Missing required score fields.' });
    }
    if (typeof score !== 'number' || typeof totalQuestions !== 'number' || typeof percentage !== 'number') {
        return res.status(400).json({ message: 'Invalid score data types.' });
    }
    if (score < 0 || totalQuestions < 0 || percentage < 0 || percentage > 100) {
        return res.status(400).json({ message: 'Invalid score values.' });
    }
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }

    try {
        const scoreData = await Score.create({
            userId: req.user._id.toString(),
            username: req.user.username,
            topic: String(topic).substring(0, 200),
            category: String(req.body.category || '').substring(0, 200),
            score,
            totalQuestions,
            percentage,
            answers: Array.isArray(req.body.answers) ? req.body.answers.slice(0, 1000) : [],
            timeTaken: typeof req.body.timeTaken === 'number' ? req.body.timeTaken : null,
            examMode: String(req.body.examMode || 'none').substring(0, 50)
        });
        res.json(scoreData);
    } catch (err) {
        res.status(500).json({ message: 'Failed to save score.' });
    }
});

router.get('/scores/user/:userId', auth, async (req, res) => {
    if (String(req.user._id) !== req.params.userId) return res.status(403).json({ message: 'Access denied.' });
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Quiz history is temporarily unavailable.' });
    }
    try {
        const userScores = await Score.find({ userId: req.params.userId }).sort({ createdAt: -1 }).limit(100);
        res.json(userScores);
    } catch (err) {
        res.status(503).json({ message: 'Quiz history is temporarily unavailable.' });
    }
});

router.post('/badges', auth, async (req, res) => {
    if (!getDbStatus()) {
        return res.json({ success: true });
    }
    try {
        const { badges } = req.body;
        if (!Array.isArray(badges) || badges.length === 0) {
            return res.status(400).json({ message: 'Invalid badges data.' });
        }
        const sanitizedBadges = badges.map(b => String(b).substring(0, 50)).filter(Boolean).slice(0, 50);
        const userId = req.user._id.toString();
        const userBadge = await Badge.findOne({ userId });
        if (userBadge) {
            const newBadges = sanitizedBadges.filter(b => !userBadge.badges.includes(b));
            if (newBadges.length > 0) {
                userBadge.badges.push(...newBadges);
                userBadge.earnedAt = new Date();
                await userBadge.save();
            }
        } else {
            await Badge.create({ userId, badges: sanitizedBadges });
        }
        res.json({ success: true });
    } catch (err) {
        res.json({ success: false });
    }
});

router.get('/badges/:userId', auth, async (req, res) => {
    if (String(req.user._id) !== req.params.userId) return res.status(403).json({ message: 'Access denied.' });
    if (!getDbStatus()) {
        return res.json({ badges: [] });
    }
    try {
        const userBadge = await Badge.findOne({ userId: req.params.userId });
        res.json({ badges: userBadge ? userBadge.badges : [] });
    } catch (err) {
        res.json({ badges: [] });
    }
});

router.get('/leaderboard/:topic', async (req, res) => {
    if (!getDbStatus()) {
        return res.json([]);
    }
    try {
        const topic = decodeURIComponent(req.params.topic);
        const topicScores = await Score.find({ topic, examMode: { $ne: topicPracticeMode } })
            .sort({ percentage: -1 }).limit(10)
            .select('username score totalQuestions percentage createdAt');
        const formattedScores = topicScores.map(s => ({
            _id: s._id, score: s.score, totalQuestions: s.totalQuestions,
            percentage: s.percentage, user: { username: s.username }, submittedAt: s.createdAt
        }));
        res.json(formattedScores);
    } catch (err) {
        res.json([]);
    }
});

module.exports = router;
