const express = require('express');
const router = express.Router();
const { NavItem } = require('../models');
const { adminAuth } = require('../middleware/auth');
const { getDbStatus } = require('../config/database');
const { publicLink } = require('../config/site-settings');

function navFields(body = {}, editing = false) {
    const fields = {};
    const name = body.name ?? body.text;
    const path = body.path ?? body.link;
    if (!editing || name !== undefined) {
        if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
            throw new Error('Enter a link label of up to 100 characters.');
        }
        fields.name = name.trim();
    }
    if (!editing || path !== undefined) {
        const link = publicLink(path, true);
        if (!link || link.length > 200) {
            throw new Error('Enter a valid link destination of up to 200 characters.');
        }
        fields.path = link;
    }
    if (body.icon !== undefined) {
        if (typeof body.icon !== 'string' || body.icon.trim().length > 100 || !/^[\w -]*$/.test(body.icon.trim())) {
            throw new Error('Enter valid icon class names.');
        }
        fields.icon = body.icon.trim();
    }
    if (body.order !== undefined) {
        if (!Number.isSafeInteger(body.order)) throw new Error('Order must be a whole number.');
        fields.order = body.order;
    }
    return fields;
}

router.get('/', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!getDbStatus()) return res.json([]);
    try {
        const items = await NavItem.aggregate([
            { $addFields: { order: { $ifNull: ['$order', 0] } } },
            { $sort: { order: 1, _id: 1 } }
        ]);
        res.json(items);
    } catch (err) {
        res.status(503).json({ message: 'Could not load navigation links.' });
    }
});

router.post('/', adminAuth, async (req, res) => {
    if (!getDbStatus()) return res.status(503).json({ message: 'Database not connected' });
    let fields;
    try {
        fields = navFields(req.body);
    } catch (err) {
        return res.status(400).json({ message: err.message });
    }
    try {
        res.json(await NavItem.create(fields));
    } catch (err) {
        res.status(500).json({ message: 'Failed to create navigation link.' });
    }
});

router.put('/:id', adminAuth, async (req, res) => {
    if (!getDbStatus()) return res.status(503).json({ message: 'Database not connected' });
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(404).json({ message: 'Navigation link not found.' });
    let fields;
    try {
        fields = navFields(req.body, true);
    } catch (err) {
        return res.status(400).json({ message: err.message });
    }
    try {
        const item = await NavItem.findByIdAndUpdate(req.params.id, fields, { new: true, runValidators: true });
        if (!item) return res.status(404).json({ message: 'Navigation link not found.' });
        res.json(item);
    } catch (err) {
        res.status(500).json({ message: 'Failed to update navigation link.' });
    }
});

router.delete('/:id', adminAuth, async (req, res) => {
    if (!getDbStatus()) return res.status(503).json({ message: 'Database not connected' });
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(404).json({ message: 'Navigation link not found.' });
    try {
        const item = await NavItem.findByIdAndDelete(req.params.id);
        if (!item) return res.status(404).json({ message: 'Navigation link not found.' });
        res.json({ message: 'Deleted' });
    } catch (err) {
        res.status(500).json({ message: 'Failed to delete navigation link.' });
    }
});

module.exports = router;
