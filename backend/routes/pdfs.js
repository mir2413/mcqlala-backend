const express = require('express');
const router = express.Router();
const fs = require('fs/promises');
const path = require('path');
const multer = require('multer');
const { PDF } = require('../models');
const { adminAuth } = require('../middleware/auth');
const { getDbStatus } = require('../config/database');
const { pdfStorageDir } = require('../config/constants');

const maxPdfSize = 10 * 1024 * 1024;
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxPdfSize, files: 1, fields: 0 }
}).single('pdf');

function requireDatabase(req, res, next) {
    if (!getDbStatus()) return res.status(503).json({ message: 'Database not connected' });
    next();
}

function legacyFilePath(filename) {
    if (!filename || filename === '.' || filename === '..' || /[:\0]/.test(filename) || filename !== path.win32.basename(filename)) return null;
    return path.join(pdfStorageDir, filename);
}

function pdfId(req, res, next) {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(404).json({ message: 'PDF not found' });
    next();
}

router.get('/', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!getDbStatus()) return res.json([]);
    try {
        const pdfs = await PDF.find().select('name size uploadedAt').sort({ uploadedAt: -1 }).lean();
        res.json(pdfs.map(p => ({
            _id: p._id, name: p.name, url: '/api/pdfs/file/' + p._id,
            size: p.size, uploadedAt: p.uploadedAt
        })));
    } catch (err) {
        res.status(503).json({ message: 'Could not load PDFs' });
    }
});

router.get('/file/:id', pdfId, requireDatabase, async (req, res, next) => {
    try {
        const pdf = await PDF.findById(req.params.id).select('+data');
        if (!pdf) return res.status(404).json({ message: 'PDF not found' });
        const filePath = legacyFilePath(pdf.filename);
        if (!pdf.data?.length && !filePath) return res.status(404).json({ message: 'PDF file not found' });
        if (!pdf.data?.length && !await fs.lstat(filePath).then(file => file.isFile(), () => false)) {
            return res.status(404).json({ message: 'PDF file not found' });
        }

        res.attachment(pdf.name || 'document.pdf').type('application/pdf');
        res.set('Content-Disposition', res.get('Content-Disposition').replace(/^attachment/, 'inline'));
        res.set('Cache-Control', 'no-store');
        if (pdf.data?.length) return res.send(pdf.data);

        res.sendFile(filePath, { cacheControl: false }, err => {
            if (!err) return;
            if (res.headersSent) return next(err);
            res.removeHeader('Content-Disposition');
            res.status(err.status === 404 ? 404 : 500).json({ message: 'Could not load PDF file' });
        });
    } catch (err) {
        res.removeHeader('Content-Disposition');
        res.status(500).json({ message: 'Error loading PDF' });
    }
});

router.post('/', adminAuth, requireDatabase, (req, res, next) => {
    upload(req, res, err => {
        if (err?.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({ message: 'PDFs must be 10 MB or smaller.' });
        }
        if (err) return res.status(400).json({ message: 'Upload one PDF file at a time.' });
        next();
    });
}, async (req, res) => {
    if (!req.file) return res.status(400).json({ message: 'Choose a PDF file to upload.' });
    if (req.file.buffer.toString('ascii', 0, 5) !== '%PDF-') {
        return res.status(400).json({ message: 'The selected file is not a PDF.' });
    }
    try {
        const pdf = await PDF.create({
            name: req.file.originalname,
            contentType: 'application/pdf',
            size: req.file.size,
            data: req.file.buffer
        });
        res.json({ message: 'PDF uploaded successfully', id: pdf._id, name: pdf.name });
    } catch (err) {
        res.status(500).json({ message: 'Failed to save PDF' });
    }
});

router.delete('/:id', adminAuth, pdfId, requireDatabase, async (req, res) => {
    try {
        const pdf = await PDF.findByIdAndDelete(req.params.id);
        if (!pdf) return res.status(404).json({ message: 'PDF not found' });
        const filePath = legacyFilePath(pdf.filename);
        if (filePath) {
            await fs.unlink(filePath).catch(err => {
                if (err.code !== 'ENOENT') console.error('Could not remove legacy PDF file:', err.code);
            });
        }
        res.json({ message: 'PDF deleted' });
    } catch (err) {
        res.status(500).json({ message: 'Error deleting PDF' });
    }
});

router.post('/migrate', adminAuth, requireDatabase, async (req, res) => {
    let migrated = 0;
    let errors = 0;
    try {
        const onDisk = { filename: { $type: 'string' }, data: { $exists: false } };
        for await (const pdf of PDF.find(onDisk).select('filename').cursor()) {
            try {
                const filePath = legacyFilePath(pdf.filename);
                const file = filePath && await fs.lstat(filePath);
                if (!file || !file.isFile() || file.size > maxPdfSize) {
                    errors++;
                    continue;
                }
                const data = await fs.readFile(filePath);
                if (data.toString('ascii', 0, 5) !== '%PDF-' || data.length > maxPdfSize) {
                    errors++;
                    continue;
                }
                const result = await PDF.updateOne({ _id: pdf._id, ...onDisk }, { $set: { data, size: data.length } });
                migrated += result.modifiedCount;
            } catch (err) {
                errors++;
            }
        }
        res.json({ message: 'PDF migration complete', migrated, errors });
    } catch (err) {
        res.status(500).json({ message: 'PDF migration failed', migrated, errors });
    }
});

module.exports = router;
