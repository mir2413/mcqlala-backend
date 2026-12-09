const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const bcryptjs = require('bcryptjs');
const { User } = require('../models');
const { auth, adminAuth } = require('../middleware/auth');
const { loginLimiter } = require('../middleware/rateLimiter');
const { getDbStatus } = require('../config/database');
const { sendResetEmail, isEmailReady } = require('../utils/email');
const crypto = require('crypto');

const JWT_SECRET = process.env.JWT_SECRET;
const emailPattern = /^[^\s@<>()\[\]:;,"\\]+@[^\s@<>()\[\]:;,"\\]+\.[^\s@<>()\[\]:;,"\\]+$/;
const resetResponse = 'If an account matches, a password reset link will be sent. Check your inbox and spam folder.';
const validEmail = value => typeof value === 'string' && value.length <= 254 && emailPattern.test(value);
const validPassword = value => typeof value === 'string' && value.length >= 8 && Buffer.byteLength(value) <= 72;
const hashResetToken = token => crypto.createHash('sha256').update(token).digest('hex');
const dummyPasswordHash = bcryptjs.hashSync('Password comparison placeholder', 12);

function changePassword(password) {
    return {
        $set: { password },
        $inc: { sessionVersion: 1 },
        $unset: { resetToken: '', resetTokenExpiry: '' }
    };
}

router.get('/users/me', auth, (req, res) => {
    res.json({
        userId: req.user._id,
        username: req.user.username,
        email: req.user.email,
        isAdmin: req.user.isAdmin
    });
});

router.post('/users/logout', (req, res) => {
    const isProduction = process.env.NODE_ENV === 'production';
    res.clearCookie('jwt', {
        httpOnly: true,
        secure: isProduction,
        sameSite: isProduction ? 'none' : 'lax'
    });
    res.json({ message: 'Logged out successfully' });
});

router.get('/auth/check', auth, (req, res) => {
    res.json({
        authenticated: true,
        userId: req.user._id,
        username: req.user.username,
        email: req.user.email,
        isAdmin: req.user.isAdmin
    });
});

router.post('/users/login', loginLimiter, async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
        return res.status(400).json({ message: 'Invalid input: email and password required.' });
    }
    if (email.length > 254 || password.length > 128) {
        return res.status(400).json({ message: 'Invalid input: email or password too long.' });
    }
    if (/[${}]/.test(email)) {
        return res.status(400).json({ message: 'Invalid input: email contains invalid characters.' });
    }
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }

    try {
        const user = await User.findOne({ $or: [{ email }, { username: email }] }, 'username email password isAdmin +sessionVersion');
        const isMatch = await bcryptjs.compare(password, user?.password || dummyPasswordHash);
        if (!user || !isMatch) {
            return res.status(401).json({ message: 'Invalid credentials.' });
        }

        const token = jwt.sign({ userId: String(user._id), sessionVersion: user.sessionVersion ?? 0 }, JWT_SECRET, {
            algorithm: 'HS256', expiresIn: '1d'
        });
        const isProduction = process.env.NODE_ENV === 'production';
        res.cookie('jwt', token, {
            httpOnly: true,
            secure: isProduction,
            sameSite: isProduction ? 'none' : 'lax',
            maxAge: 24 * 60 * 60 * 1000
        });

        res.json({
            userId: user._id,
            username: user.username,
            email: user.email,
            isAdmin: user.isAdmin
        });
    } catch (err) {
        res.status(500).json({ message: 'Login failed.' });
    }
});

router.post('/users/register', loginLimiter, async (req, res) => {
    const { username, email, password } = req.body;
    if (!username || !email || !password) {
        return res.status(400).json({ message: 'Missing required fields.' });
    }
    if (typeof username !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
        return res.status(400).json({ message: 'Invalid input format.' });
    }
    if (username.length < 3 || username.length > 50) {
        return res.status(400).json({ message: 'Username must be 3-50 characters.' });
    }
    if (!validEmail(email)) {
        return res.status(400).json({ message: 'Invalid email format.' });
    }
    if (!validPassword(password)) {
        return res.status(400).json({ message: 'Use at least 8 characters and at most 72 bytes for the password.' });
    }
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }

    try {
        const existingUser = await User.findOne({ $or: [{ email }, { username }] });
        if (existingUser) {
            return res.status(400).json({ message: 'An account with that email or username already exists.' });
        }
        const hashedPassword = await bcryptjs.hash(password, 12);
        await User.create({ username, email, password: hashedPassword, isAdmin: false });
        res.status(201).json({ message: 'User registered successfully.' });
    } catch (err) {
        res.status(500).json({ message: 'Registration failed.' });
    }
});

router.get('/users', adminAuth, async (req, res) => {
    if (!getDbStatus()) {
        return res.json({ users: [], currentPage: 1, totalPages: 0 });
    }
    try {
        const page = Math.min(10000, Math.max(1, parseInt(req.query.page, 10) || 1));
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
        const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 254) : '';
        let query = {};
        if (search) {
            const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            query = { $or: [{ username: { $regex: escapedSearch, $options: 'i' } }, { email: { $regex: escapedSearch, $options: 'i' } }] };
        }
        const totalUsers = await User.countDocuments(query);
        const users = await User.find(query).skip((page - 1) * limit).limit(limit).select('username email isAdmin createdAt');
        res.json({ users, currentPage: page, totalPages: Math.ceil(totalUsers / limit) });
    } catch (err) {
        res.json({ users: [], currentPage: 1, totalPages: 0 });
    }
});

router.post('/users/promote', adminAuth, async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    if (!validEmail(req.body?.email)) return res.status(400).json({ message: 'Enter a valid email address.' });
    try {
        // An existing user session must not acquire elevated permissions.
        const user = await User.findOneAndUpdate({ email: req.body.email, isAdmin: { $ne: true } }, {
            $set: { isAdmin: true }, $inc: { sessionVersion: 1 }
        }, { returnDocument: 'after' }) || await User.exists({ email: req.body.email, isAdmin: true });
        if (user) {
            res.json({ message: 'User promoted' });
        } else {
            res.status(404).json({ message: 'User not found' });
        }
    } catch (err) {
        res.status(500).json({ message: 'Could not update user permissions.' });
    }
});

router.post('/users/change-password', adminAuth, async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    const { userId, newPassword } = req.body || {};
    if (typeof userId !== 'string' || !/^[a-f\d]{24}$/i.test(userId)) {
        return res.status(400).json({ message: 'Choose a valid user.' });
    }
    if (!validPassword(newPassword)) {
        return res.status(400).json({ message: 'Use at least 8 characters and at most 72 bytes for the password.' });
    }
    try {
        const hashedPassword = await bcryptjs.hash(newPassword, 12);
        const user = await User.findByIdAndUpdate(userId, changePassword(hashedPassword));
        if (!user) {
            return res.status(404).json({ message: 'User not found.' });
        }
        res.json({ message: 'Password updated successfully.' });
    } catch (err) {
        res.status(500).json({ message: 'Error updating password.' });
    }
});

router.post('/users/forgot-password', loginLimiter, async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    const { email } = req.body || {};
    if (!validEmail(email)) return res.status(400).json({ message: 'Valid email required' });

    try {
        if (isEmailReady()) {
            const token = crypto.randomBytes(24).toString('hex');
            const resetUrl = new URL('/reset-password.html', process.env.FRONTEND_URL || 'https://www.mcqlala.in');
            if (process.env.NODE_ENV === 'production' && resetUrl.protocol !== 'https:') {
                throw new Error('Password reset needs a secure frontend origin.');
            }
            resetUrl.searchParams.set('token', token);
            const user = await User.findOneAndUpdate({ email }, {
                $set: { resetToken: hashResetToken(token), resetTokenExpiry: Date.now() + 60 * 60 * 1000 }
            });
            if (user) await sendResetEmail(email, resetUrl.href);
        }
        res.json({ message: resetResponse });
    } catch (err) {
        res.status(500).json({ message: 'Error processing request' });
    }
});

router.post('/users/reset-password', loginLimiter, async (req, res) => {
    if (!getDbStatus()) {
        return res.status(503).json({ message: 'Database not connected' });
    }
    const { token, password } = req.body || {};
    if (typeof token !== 'string' || !/^[a-f\d]{48}$/.test(token) || !validPassword(password)) {
        return res.status(400).json({ message: 'Invalid token or password' });
    }

    try {
        // Previously issued links remain valid through their original expiry.
        const match = { resetToken: { $in: [hashResetToken(token), token] } };
        if (!await User.exists({ ...match, resetTokenExpiry: { $gt: Date.now() } })) {
            return res.status(400).json({ message: 'Invalid or expired token' });
        }
        const hashedPassword = await bcryptjs.hash(password, 12);
        const user = await User.findOneAndUpdate({ ...match, resetTokenExpiry: { $gt: Date.now() } }, changePassword(hashedPassword));
        if (!user) return res.status(400).json({ message: 'Invalid or expired token' });
        res.json({ message: 'Password reset successful! You can now login.' });
    } catch (err) {
        res.status(500).json({ message: 'Operation failed.' });
    }
});

module.exports = router;
