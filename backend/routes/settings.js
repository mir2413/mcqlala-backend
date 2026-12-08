const express = require('express');
const router = express.Router();
const { Setting } = require('../models');
const { adminAuth } = require('../middleware/auth');
const { getDbStatus } = require('../config/database');
const { siteDefaults, siteFieldLimits, publicLink } = require('../config/site-settings');

const defaultSettingsId = '000000000000000000000001';

function publicSettings(settings) {
    const fields = { ...siteDefaults };
    for (const key of Object.keys(siteDefaults)) {
        const value = settings?.[key];
        if (typeof value !== 'string') continue;
        if (key.endsWith('Path')) {
            fields[key] = publicLink(value) || fields[key];
        } else if (key === 'footer') {
            fields[key] = value === '\u00c2\u00a9 2026 MCQLala' ? siteDefaults.footer : value;
        } else if (value.trim()) {
            fields[key] = value;
        }
    }
    return fields;
}

router.get('/', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!getDbStatus()) return res.json(siteDefaults);
    try {
        const settings = await Setting.findOne().sort({ _id: 1 }).lean();
        res.json(publicSettings(settings));
    } catch (err) {
        res.status(503).json({ message: 'Could not load website settings.' });
    }
});

router.post('/', adminAuth, async (req, res) => {
    if (!getDbStatus()) return res.status(503).json({ message: 'Database not connected' });

    const fields = {};
    for (const [key, limit] of Object.entries(siteFieldLimits)) {
        const value = req.body?.[key];
        if (value === undefined) continue;
        if (typeof value !== 'string' || value.trim().length > limit) {
            return res.status(400).json({ message: 'A website setting exceeds its field limit or is invalid.' });
        }
        if (key.endsWith('Path')) {
            const link = publicLink(value);
            if (value.trim() && !link) {
                return res.status(400).json({ message: 'Enter a site path starting with /, a page anchor, or an HTTP(S) URL.' });
            }
            fields[key] = link || siteDefaults[key];
        } else {
            fields[key] = value.trim() || (key === 'footer' ? '' : siteDefaults[key]);
        }
    }
    if (!Object.keys(fields).length) {
        return res.status(400).json({ message: 'No website settings were provided.' });
    }

    try {
        const existing = await Setting.findOne().sort({ _id: 1 }).select('_id').lean();
        const settings = await Setting.findByIdAndUpdate(existing?._id || defaultSettingsId, {
            $set: fields,
            ...(existing ? {} : { $setOnInsert: Object.fromEntries(
                Object.entries(siteDefaults).filter(([key]) => !(key in fields))
            ) })
        }, { upsert: !existing, new: true, runValidators: true });
        res.json(publicSettings(settings));
    } catch (err) {
        res.status(500).json({ message: 'Failed to update website settings.' });
    }
});

module.exports = router;
