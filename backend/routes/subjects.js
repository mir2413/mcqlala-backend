const express = require('express');
const { Types } = require('mongoose');
const router = express.Router();
const { Subject } = require('../models');
const { adminAuth } = require('../middleware/auth');
const { getDbStatus } = require('../config/database');
const { unescapeEntity, normalizeTopicName } = require('../utils/helpers');
const { getGuide, getTopicGuide, slugBase, topicGuideKey, validateGuide, validateTopicGuide } = require('../utils/subjectGuides');

router.get('/', async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    try {
        const subjects = await Subject.find();
        res.json(subjects);
    } catch (err) {
        res.status(500).json({ message: 'Could not load subjects.' });
    }
});

router.get('/:id/guide', adminAuth, async (req, res, next) => {
    if (!getDbStatus()) return res.status(503).json({ message: 'Database not connected' });
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(404).json({ message: 'Subject not found' });
    try {
        const subject = await Subject.findById(req.params.id, 'name topics guideDraft guidePublished').lean();
        if (!subject) return res.status(404).json({ message: 'Subject not found' });
        const published = getGuide({ ...subject, slug: slugBase(subject.name) });
        res.set('Cache-Control', 'no-store').json({
            name: subject.name,
            topics: (subject.topics || []).map(topic => typeof topic === 'string' ? topic : topic?.name)
                .filter(name => typeof name === 'string' && name.trim()),
            draft: subject.guideDraft, published
        });
    } catch (error) {
        next(error);
    }
});

router.put('/:id/guide', adminAuth, async (req, res, next) => {
    if (!getDbStatus()) return res.status(503).json({ message: 'Database not connected' });
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(404).json({ message: 'Subject not found' });
    const { status, content } = req.body || {};
    if (!['draft', 'published'].includes(status)) return res.status(400).json({ message: 'Choose draft or published.' });

    try {
        const subject = await Subject.findById(req.params.id, 'topics').lean();
        if (!subject) return res.status(404).json({ message: 'Subject not found' });
        let guide;
        try {
            const topicNames = (subject.topics || []).map(topic => typeof topic === 'string' ? topic : topic?.name)
                .filter(name => typeof name === 'string' && name.trim());
            guide = validateGuide(content, status, topicNames);
        } catch (error) {
            return res.status(400).json({ message: error.message });
        }
        const changes = status === 'published'
            ? { $set: { guidePublished: guide }, $unset: { guideDraft: '' } }
            : { $set: { guideDraft: guide } };
        const filter = { _id: subject._id };
        if (status === 'published') filter.topics = subject.topics === undefined ? { $exists: false } : subject.topics;
        const result = await Subject.updateOne(filter, changes);
        if (!result.matchedCount) {
            return res.status(409).json({ message: 'The subject changed while saving. Reopen the guide and try again.' });
        }
        res.json({ status, content: guide });
    } catch (error) {
        next(error);
    }
});

async function findTopicForGuide(subjectId, topicId) {
    if (!/^[a-f\d]{24}$/i.test(subjectId)) return {};
    const subject = await Subject.findById(subjectId, 'name topics guidePublished topicGuideDrafts topicGuidesPublished').lean();
    if (!subject) return {};
    const topics = subject.topics || [];
    const match = topics.find(topic => topic?._id?.toString() === topicId)
        ?? topics.find(topic => (typeof topic === 'string' ? topic : topic?.name) === topicId);
    const topic = typeof match === 'string' ? { name: match } : match;
    return { subject, topic };
}

router.get('/:id/topics/:topicId/guide', adminAuth, async (req, res, next) => {
    if (!getDbStatus()) return res.status(503).json({ message: 'Database not connected' });
    try {
        const { subject, topic } = await findTopicForGuide(req.params.id, req.params.topicId);
        if (!topic) return res.status(404).json({ message: 'Topic not found' });
        const guide = getGuide({ ...subject, slug: slugBase(subject.name) });
        res.set('Cache-Control', 'no-store').json({
            name: topic.name,
            subjectName: subject.name,
            draft: subject.topicGuideDrafts?.[topicGuideKey(topic)],
            published: getTopicGuide(guide, topic, subject.topicGuidesPublished)
        });
    } catch (error) {
        next(error);
    }
});

router.put('/:id/topics/:topicId/guide', adminAuth, async (req, res, next) => {
    if (!getDbStatus()) return res.status(503).json({ message: 'Database not connected' });
    const { status, content } = req.body || {};
    if (!['draft', 'published'].includes(status)) return res.status(400).json({ message: 'Choose draft or published.' });
    try {
        const { subject, topic } = await findTopicForGuide(req.params.id, req.params.topicId);
        if (!topic) return res.status(404).json({ message: 'Topic not found' });
        let guide;
        try {
            guide = validateTopicGuide(content, status);
        } catch (error) {
            return res.status(400).json({ message: error.message });
        }
        const key = topicGuideKey(topic);
        const draftPath = `topicGuideDrafts.${key}`;
        const changes = status === 'published'
            ? { $set: { [`topicGuidesPublished.${key}`]: guide }, $unset: { [draftPath]: '' } }
            : { $set: { [draftPath]: guide } };
        const filter = topic._id
            ? { _id: subject._id, 'topics._id': topic._id }
            : { _id: subject._id, $expr: { $eq: ['$topics', { $literal: subject.topics }] } };
        const result = await Subject.updateOne(filter, changes);
        if (!result.matchedCount) {
            return res.status(409).json({ message: 'The topic changed while saving. Reopen the guide and try again.' });
        }
        res.json({ status, content: guide });
    } catch (error) {
        next(error);
    }
});

router.get('/:id', async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    try {
        const subject = await Subject.findById(req.params.id);
        if (!subject) {
            return res.status(404).json({ message: 'Subject not found' });
        }
        res.json(subject);
    } catch (err) {
        res.status(500).json({ message: 'Could not load the subject.' });
    }
});

router.post('/', adminAuth, async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    try {
        const { name, description } = req.body;
        if (!name) {
            return res.status(400).json({ message: 'Subject name is required.' });
        }
        const newSubject = await Subject.create({
            name: String(name).substring(0, 200),
            description: String(description || '').substring(0, 1000),
            topics: []
        });
        res.json(newSubject);
    } catch (err) {
        res.status(500).json({ message: 'Failed to create subject.' });
    }
});

router.put('/:id', adminAuth, async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    try {
        const { name, description } = req.body;
        const allowedFields = {};
        if (name !== undefined) allowedFields.name = String(name).substring(0, 200);
        if (description !== undefined) allowedFields.description = String(description).substring(0, 1000);
        const subject = await Subject.findByIdAndUpdate(req.params.id, allowedFields, { new: true });
        if (!subject) {
            return res.status(404).json({ message: 'Subject not found' });
        }
        res.json(subject);
    } catch (err) {
        res.status(500).json({ message: 'Failed to update subject.' });
    }
});

router.delete('/:id', adminAuth, async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    try {
        await Subject.findByIdAndDelete(req.params.id);
        res.json({ message: 'Deleted' });
    } catch (err) {
        res.status(500).json({ message: 'Failed to delete subject.' });
    }
});

router.post('/:id/topics', adminAuth, async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    try {
        const { name } = req.body;
        if (!name || typeof name !== 'string') {
            return res.status(400).json({ message: 'Topic name is required.' });
        }
        const subject = await Subject.findById(req.params.id);
        if (!subject) {
            return res.status(404).json({ message: 'Subject not found' });
        }
        subject.topics.push({ _id: new Types.ObjectId(), name: String(name).substring(0, 200) });
        await subject.save();
        res.json(subject.topics[subject.topics.length - 1]);
    } catch (err) {
        res.status(500).json({ message: 'Failed to add topic.' });
    }
});

router.put('/:subjectId/topics/:topicId', adminAuth, async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    try {
        const subject = await Subject.findById(req.params.subjectId);
        if (!subject) {
            return res.status(404).json({ message: 'Subject not found' });
        }
        const topicId = req.params.topicId.trim();
        let topic = subject.topics.id(topicId);
        if (!topic) {
            topic = subject.topics.find(t => (typeof t === 'string' && t.trim() === topicId) || (t.name && t.name.trim() === topicId));
        }
        if (!topic) {
            return res.status(404).json({ message: 'Topic not found' });
        }
        if (typeof topic === 'string') {
            const idx = subject.topics.indexOf(topic);
            subject.topics[idx] = { name: req.body.name || topic };
        } else {
            topic.name = req.body.name || topic.name;
        }
        await subject.save();
        res.json(topic);
    } catch (err) {
        res.status(500).json({ message: 'Could not update the topic.' });
    }
});

router.delete('/:subjectId/topics/:topicId', adminAuth, async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    try {
        const subject = await Subject.findById(req.params.subjectId);
        if (!subject) {
            return res.status(404).json({ message: 'Subject not found' });
        }

        const topicParam = decodeURIComponent(req.params.topicId).trim();
        if (!topicParam) {
            return res.status(400).json({ error: 'Invalid topic identifier' });
        }

        const normalizedParam = normalizeTopicName(topicParam);

        // Build list of topics to keep (those that DON'T match the delete target)
        const originalLength = subject.topics.length;
        subject.topics = subject.topics.filter(t => {
            // Match by _id (if it's a valid ObjectId string)
            if (t._id && t._id.toString() === topicParam) {
                return false;
            }

            // Match by name (normalized comparison)
            const topicName = typeof t === 'string' ? t : t.name;
            if (!topicName) {
                return true;
            }

            const normalized = normalizeTopicName(topicName);
            if (normalized === normalizedParam) {
                return false;
            }

            // Also check unescaped version for legacy data
            const unescaped = normalizeTopicName(unescapeEntity(topicName));
            if (unescaped === normalizedParam) {
                return false;
            }

            // Case-insensitive fallback
            if (normalized.toLowerCase() === normalizedParam.toLowerCase()) {
                return false;
            }
            if (unescaped.toLowerCase() === normalizedParam.toLowerCase()) {
                return false;
            }

            return true;
        });

        if (subject.topics.length === originalLength) {
            return res.status(404).json({ message: 'Topic not found' });
        }

        await subject.save();
        res.json({ message: 'Topic deleted' });
    } catch (err) {
        res.status(500).json({ message: 'Could not delete the topic.' });
    }
});

module.exports = router;
