const rateLimit = require('express-rate-limit');
const env = require('../config/env');

// Rate limiters stop one person (or bot) from hammering the API —
// e.g. guessing passwords thousands of times a minute.
const limiter = (windowMs, limit, message) => rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => env.isTest && !process.env.TEST_RATE_LIMITS,
    message: { message },
});

const limits = {
    general: limiter(15 * 60 * 1000, 600, 'Too many requests, slow down a little'),
    auth: limiter(15 * 60 * 1000, 10, 'Too many login attempts. Try again in 15 minutes'),
    bids: limiter(60 * 1000, 20, 'You are bidding too fast'),
    uploads: limiter(60 * 60 * 1000, 40, 'Upload limit reached, try again later'),
};

// Cross-site request forgery (CSRF) guard. Because login lives in a cookie,
// a malicious site could try to make your browser submit a bid for you.
// Browsers send an Origin header with such requests; we reject any
// state-changing request whose Origin isn't one of ours.
function originCheck(req, res, next) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    if (!origin) return next(); // non-browser clients (curl, tests) don't send it; SameSite cookies still apply
    const self = `${req.protocol}://${req.get('host')}`;
    if (origin === self || env.clientOrigins.includes(origin)) return next();
    return res.status(403).json({ message: 'Origin not allowed' });
}

module.exports = { limits, originCheck };
