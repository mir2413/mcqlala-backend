const express = require('express');
const router = express.Router();
const DatabaseBackup = require('../backup');
const { adminAuth } = require('../middleware/auth');
const { getDbStatus } = require('../config/database');

const backupManager = new DatabaseBackup();

router.post('/create', adminAuth, async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    try {
        const result = await backupManager.exportDatabase();
        if (result.success) {
            res.json({ message: 'Backup created successfully', filename: result.filename });
        } else {
            res.status(500).json({ message: 'Backup failed.' });
        }
    } catch (err) {
        res.status(500).json({ message: 'Backup failed.' });
    }
});

router.get('/list', adminAuth, (req, res) => {
    const backups = backupManager.listBackups();
    res.json({ backups });
});

router.post('/restore/:filename', adminAuth, async (req, res) => {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DATABASE_RESTORE !== 'true') {
        return res.status(403).json({ message: 'Database restore is disabled outside a recovery window.' });
    }
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    try {
        const filename = req.params.filename;
        if (!backupManager.getBackupPath(filename)) return res.status(404).json({ message: 'Backup file not found.' });
        const result = await backupManager.restoreDatabase(filename);
        if (result.success) {
            res.json({ message: 'Database restored successfully', filename });
        } else {
            res.status(500).json({ message: 'Restore failed.' });
        }
    } catch (err) {
        res.status(500).json({ message: 'Restore failed.' });
    }
});

router.get('/download/:filename', adminAuth, (req, res) => {
    const filepath = backupManager.getBackupPath(req.params.filename);
    if (!filepath) return res.status(404).json({ message: 'Backup file not found.' });
    return res.download(filepath, { cacheControl: false });
});

module.exports = router;
