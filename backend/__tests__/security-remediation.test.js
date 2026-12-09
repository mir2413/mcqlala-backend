const express = require('express');
const cookieParser = require('cookie-parser');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createHash } = require('node:crypto');

process.env.JWT_SECRET = 'synthetic-security-regression-test-key';

jest.mock('../config/database', () => ({ getDbStatus: () => true }));
jest.mock('../models', () => ({
    User: { findById: jest.fn(), findOneAndUpdate: jest.fn(), exists: jest.fn() },
    Score: { create: jest.fn(), findOne: jest.fn() }
}));
jest.mock('../utils/email', () => ({ isEmailReady: () => true, sendResetEmail: jest.fn(async () => ({ success: true })) }));
jest.mock('bcryptjs', () => ({
    hashSync: jest.fn(() => 'synthetic-placeholder-hash'),
    hash: jest.fn(async () => 'synthetic-replacement-hash')
}));

const { User, Score } = require('../models');
const { sendResetEmail } = require('../utils/email');
const { auth, adminAuth } = require('../middleware/auth');
const { errorHandler, apiCacheControl } = require('../middleware/security');
const { proxyHops } = require('../middleware/rateLimiter');
const authRoutes = require('../routes/auth');
const scoreRoutes = require('../routes/scores');

const app = express();
app.use(apiCacheControl);
app.use(express.json({ limit: '2kb' }), cookieParser());
app.use('/api', authRoutes, scoreRoutes);
app.get('/api/account-fixture', auth, (req, res) => res.sendStatus(204));
app.get('/api/admin-fixture', adminAuth, (req, res) => res.sendStatus(204));
app.use(errorHandler);

const userId = '66b00107ca0288a87812d4ce';
const sessionCookie = claims => 'jwt=' + jwt.sign({ userId, ...claims }, process.env.JWT_SECRET, { expiresIn: '1d' });
const resetEndpoint = '/api/users/reset-password';

beforeEach(() => jest.clearAllMocks());

test('password reset issuance stores only a digest and keeps responses consistent', async () => {
    User.findOneAndUpdate.mockResolvedValueOnce({ _id: userId }).mockResolvedValueOnce(null);
    const first = await request(app).post('/api/users/forgot-password').send({ email: 'student@example.test' }).expect(200);
    const second = await request(app).post('/api/users/forgot-password').send({ email: 'another@example.test' }).expect(200);
    expect(first.body).toEqual(second.body);
    expect(sendResetEmail).toHaveBeenCalledTimes(1);
    const link = new URL(sendResetEmail.mock.calls[0][1]);
    const token = link.searchParams.get('token');
    const digest = createHash('sha256').update(token).digest('hex');
    expect(User.findOneAndUpdate.mock.calls[0][1].$set.resetToken).toBe(digest);
    expect(User.findOneAndUpdate.mock.calls[0][1].$set.resetToken).not.toBe(token);
});

test('reset rejects an invalid token format before querying the database', async () => {
    await request(app).post(resetEndpoint).send({ token: 'incomplete-link', password: 'New password here' }).expect(400);
    expect(User.exists).not.toHaveBeenCalled();
    expect(User.findOneAndUpdate).not.toHaveBeenCalled();
});

test('only one reset submission can consume a stored token and existing sessions are revoked', async () => {
    User.exists.mockResolvedValue({ _id: userId });
    User.findOneAndUpdate.mockResolvedValueOnce({ _id: userId }).mockResolvedValueOnce(null);
    const submit = () => request(app).post(resetEndpoint).send({ token: 'a'.repeat(48), password: 'New password here' });
    const results = await Promise.all([submit(), submit()]);
    expect(results.map(result => result.status).sort()).toEqual([200, 400]);
    expect(User.findOneAndUpdate.mock.calls[0][0].resetTokenExpiry.$gt).toEqual(expect.any(Number));
    expect(User.findOneAndUpdate.mock.calls[0][1]).toEqual({
        $set: { password: 'synthetic-replacement-hash' },
        $inc: { sessionVersion: 1 },
        $unset: { resetToken: '', resetTokenExpiry: '' }
    });

    User.findById.mockResolvedValue({ _id: userId, sessionVersion: 1, isAdmin: false });
    await request(app).get('/api/account-fixture').set('Cookie', sessionCookie({})).expect(401);
    await request(app).get('/api/account-fixture').set('Cookie', sessionCookie({ sessionVersion: 1 })).expect(204);
    await request(app).get('/api/admin-fixture').set('Cookie', sessionCookie({ sessionVersion: 1 })).expect(403);
});

test('legacy score endpoint requires question responses before any score write', async () => {
    User.findById.mockResolvedValue({ _id: userId, username: 'Student' });
    await request(app).post('/api/scores').set('Cookie', sessionCookie({})).send({ score: 8 }).expect(400);
    expect(Score.create).not.toHaveBeenCalled();
    expect(Score.findOne).not.toHaveBeenCalled();
});

test('oversized API requests preserve safety headers and a clear status', async () => {
    const response = await request(app).post(resetEndpoint).send({ token: 'a'.repeat(3000) }).expect(413);
    expect(response.headers['cache-control']).toContain('no-store');
    expect(response.body).toEqual({ message: 'Request is too large.' });
});

test('only explicitly configured proxy hops are trusted', () => {
    expect(proxyHops()).toBe(0);
    expect(proxyHops('1')).toBe(1);
    expect(() => proxyHops('automatic')).toThrow();
});
