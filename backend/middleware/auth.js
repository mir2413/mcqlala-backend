const jwt = require('jsonwebtoken');
const Tokens = require('csrf');
const csrfTokens = new Tokens();
const { User } = require('../models');
const { getDbStatus } = require('../config/database');

const JWT_SECRET = process.env.JWT_SECRET;

const objectId = /^[a-f\d]{24}$/i;

function authorize(requireAdmin) {
    return async (req, res, next) => {
        const token = req.cookies?.jwt;
        if (!token) return res.status(401).json({ message: 'Unauthorized: Missing token.' });
        let decoded;
        try {
            decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
        } catch {
            return res.status(requireAdmin ? 403 : 401).json({ message: 'Unauthorized: Invalid token.' });
        }
        const version = decoded?.sessionVersion ?? 0;
        if (typeof decoded?.userId !== 'string' || !objectId.test(decoded.userId) ||
            !Number.isSafeInteger(version) || version < 0) {
            return res.status(requireAdmin ? 403 : 401).json({ message: 'Unauthorized: Invalid token.' });
        }
        if (!getDbStatus()) return res.status(503).json({ message: 'Database not connected' });
        try {
            const user = await User.findById(decoded.userId, 'username email isAdmin +sessionVersion');
            if (!user || version !== (user.sessionVersion ?? 0) || (requireAdmin && !user.isAdmin)) {
                return res.status(requireAdmin ? 403 : 401).json({ message: 'Unauthorized: Session or permissions are no longer valid.' });
            }
            req.user = user;
            req.adminAction = requireAdmin;
            next();
        } catch (error) {
            next(error);
        }
    };
}

const auth = authorize(false);
const adminAuth = authorize(true);

function csrfSecretMiddleware(req, res, next) {
    let secret = req.cookies?.['csrf-secret'];
    if (!secret) {
        secret = csrfTokens.secretSync();
        const isProduction = process.env.NODE_ENV === 'production';
        res.cookie('csrf-secret', secret, {
            httpOnly: true,
            secure: isProduction,
            sameSite: isProduction ? 'none' : 'lax',
            maxAge: 24 * 60 * 60 * 1000
        });
    }
    req.csrfSecret = secret;
    next();
}

function csrfProtection(req, res, next) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
        return next();
    }
    const skipPaths = ['/api/users/login', '/api/users/register', '/api/users/forgot-password', '/api/users/reset-password'];
    if (skipPaths.includes(req.path)) {
        return next();
    }
    const token = req.headers['x-csrf-token'] || req.body?._csrf;
    if (typeof token !== 'string' || token.length > 128 || !csrfTokens.verify(req.csrfSecret, token)) {
        return res.status(403).json({ message: 'Invalid CSRF token' });
    }
    next();
}

function sanitizeInput(req, res, next) {
    const skipFields = ['password', 'newPassword'];
    const sanitize = (obj) => {
        if (typeof obj !== 'object' || obj === null) {
            return obj;
        }
        for (const key of Object.keys(obj)) {
            if (skipFields.includes(key)) {
                continue;
            }
            if (typeof obj[key] === 'string') {
                obj[key] = obj[key].replace(/<[^>]*>/g, '').trim();
            } else if (typeof obj[key] === 'object') {
                sanitize(obj[key]);
            }
        }
        return obj;
    };
    if (req.body && typeof req.body === 'object') {
        req.body = sanitize(req.body);
    }
    next();
}

module.exports = { auth, adminAuth, csrfTokens, csrfSecretMiddleware, csrfProtection, sanitizeInput };
