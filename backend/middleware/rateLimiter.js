const rateLimit = require('express-rate-limit');

function proxyHops(value) {
    if (value === undefined || value === '') return 0;
    if (!/^[0-5]$/.test(value)) throw new Error('TRUST_PROXY_HOPS must be an integer from 0 to 5.');
    return Number(value);
}

const limiter = rateLimit({
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 60 * 1000,
    max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,
    message: { message: 'Too many requests from this IP, please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'development' && process.env.SKIP_RATE_LIMIT === 'true'
});

const loginLimiter = rateLimit({
    windowMs: parseInt(process.env.LOGIN_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
    max: parseInt(process.env.LOGIN_RATE_LIMIT_MAX_REQUESTS) || 10,
    message: { message: 'Too many login attempts, please try again later.' },
    skipSuccessfulRequests: true
});

module.exports = { limiter, loginLimiter, proxyHops };
