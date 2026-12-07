// Builds the Express app (without starting it), so tests can use it directly.
const express = require('express');
const path = require('path');
const fs = require('fs');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');
const env = require('./config/env');
const { limits, originCheck } = require('./middleware/security');
const { notFound, errorHandler } = require('./middleware/errors');
const { LOCAL_DIR } = require('./services/images');

const app = express();
app.disable('x-powered-by');               // don't advertise that we run Express
app.set('trust proxy', env.TRUST_PROXY);

// helmet sets security headers. The Content-Security-Policy tells the browser
// to only run scripts that come from our own site, which blocks most XSS attacks.
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            imgSrc: ["'self'", 'data:', 'blob:', 'https://res.cloudinary.com'],
            styleSrc: ["'self'", 'https://fonts.googleapis.com'],
            fontSrc: ["'self'", 'https://fonts.gstatic.com'],
            connectSrc: ["'self'", ...env.clientOrigins.map(o => o.replace(/^http/, 'ws'))],
            objectSrc: ["'none'"],
            frameAncestors: ["'none'"],
            // Force https only in production; local development runs on plain http.
            upgradeInsecureRequests: env.isProd ? [] : null,
        },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
}));

app.use(cors({ origin: env.clientOrigins, credentials: true }));
app.use(express.json({ limit: '100kb' }));  // photos go through /api/uploads, so JSON stays small
app.use(cookieParser());

app.get('/api/health', (req, res) => {
    res.json({ ok: true, db: mongoose.connection.readyState === 1 ? 'up' : 'down' });
});

app.use('/api', limits.general, originCheck);

// Settings the app needs to know about (nothing secret here).
app.get('/api/config', (req, res) => {
    res.json({ commitmentMode: env.COMMITMENT_MODE, commitWindowHours: 24, strikeLimit: 2 });
});
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/uploads', require('./routes/uploads'));
app.use('/api/items/:itemId/bids', require('./routes/bids'));
app.use('/api/items', require('./routes/items'));
app.use('/api/bids', require('./routes/myBids'));
app.use('/api/favorites', require('./routes/favorites'));
app.use('/api/conversations', require('./routes/messages'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/payments', require('./routes/payments'));
app.use('/api', notFound);

// Locally stored photos (development only — production uses Cloudinary).
app.use('/uploads', express.static(LOCAL_DIR, { maxAge: '30d', immutable: true, fallthrough: false }));

// The built frontend (added in the redesign phase) is served from web/dist.
const webDist = path.join(__dirname, '..', 'web', 'dist');
if (fs.existsSync(webDist)) {
    app.use(express.static(webDist, { index: false, maxAge: '1h' }));
    app.get('*path', (req, res) => res.sendFile(path.join(webDist, 'index.html')));
}

app.use(notFound);
app.use(errorHandler);

module.exports = app;
