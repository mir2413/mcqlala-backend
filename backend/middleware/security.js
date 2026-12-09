const helmet = require('helmet');
const { createHash, randomBytes } = require('node:crypto');

function securityHeaders(req, res, next) {
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    next();
}

function apiCacheControl(req, res, next) {
    if (/^\/api(?:\/|$)/i.test(req.path)) {
        res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.set('Pragma', 'no-cache');
        res.set('Expires', '0');
        res.set('Surrogate-Control', 'no-store');
    }
    next();
}

function nonceGenerator(req, res, next) {
    res.locals.nonce = randomBytes(16).toString('base64');
    next();
}

function helmetMiddleware(req, res, next) {
    return helmet({
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'", 'cdnjs.cloudflare.com', (req, res) => `'nonce-${res.locals.nonce}'`],
                styleSrc: ["'self'", 'cdnjs.cloudflare.com', 'fonts.googleapis.com', (req, res) => `'nonce-${res.locals.nonce}'`],
                fontSrc: ["'self'", 'cdnjs.cloudflare.com', 'fonts.gstatic.com'],
                imgSrc: ["'self'", 'data:', 'blob:'],
                connectSrc: ["'self'"],
                frameSrc: ["'none'"],
                objectSrc: ["'none'"],
                frameAncestors: ["'none'"]
            }
        },
        crossOriginEmbedderPolicy: false,
        crossOriginOpenerPolicy: false,
        crossOriginResourcePolicy: false,
        hsts: process.env.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains: true } : false,
        xContentTypeOptions: false,
        referrerPolicy: false,
        xFrameOptions: false,
        xPermittedCrossDomainPolicies: false,
        xDnsPrefetchControl: false,
        permissionsPolicy: false
    })(req, res, next);
}

function sensitiveFileBlock(req, res, next) {
    const forbiddenPatterns = ['/server.js', '/database.json', '/.env', '/migrate.js', '/package.json', '/package-lock.json', '/TODO.md', '/.gitignore', '/.env.example'];
    const forbiddenDirs = ['/backups', '/config', '/utils', '/__tests__', '/middleware', '/.git'];
    const requestPath = req.path.toLowerCase();
    if (forbiddenPatterns.some(value => value.toLowerCase() === requestPath) ||
        forbiddenDirs.some(dir => requestPath === dir || requestPath.startsWith(dir + '/'))) {
        return res.status(403).json({ message: 'Forbidden' });
    }
    next();
}

function securityLogger(req, res, next) {
    const startTime = Date.now();
    res.on('finish', () => {
        const duration = Date.now() - startTime;
        const event = { method: req.method, route: req.route?.path || 'unmatched', status: res.statusCode };
        if (req.adminAction && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
            const actor = createHash('sha256').update(String(req.user._id)).digest('hex').slice(0, 16);
            console.info(JSON.stringify({ type: 'admin-write', ...event, actor }));
        }
        if ([401, 403, 429].includes(res.statusCode)) console.warn(JSON.stringify({ type: 'access-denied', ...event }));
        if (res.statusCode >= 500) console.error(JSON.stringify({ type: 'server-error', ...event }));
        if (duration > 1000) {
            console.warn(JSON.stringify({ type: 'slow-request', ...event, duration }));
        }
    });
    next();
}

function errorHandler(err, req, res, next) {
    if (res.headersSent) return next(err);
    const messages = new Map([
        [400, 'Invalid request.'], [403, 'Request forbidden.'], [404, 'Resource not found.'],
        [413, 'Request is too large.'], [415, 'Unsupported content type.'], [429, 'Too many requests.']
    ]);
    const status = messages.has(err.status) ? err.status : 500;
    return res.status(status).json({ message: messages.get(status) || 'Internal server error' });
}

module.exports = { securityHeaders, apiCacheControl, nonceGenerator, helmetMiddleware, sensitiveFileBlock, securityLogger, errorHandler };
