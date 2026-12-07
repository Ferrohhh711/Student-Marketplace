// Login sessions.
//
// After login we put a signed token (JWT) in an "httpOnly" cookie.
//  - httpOnly: JavaScript in the page cannot read it, so even if an attacker
//    sneaks a script onto the site, they can't steal the session.
//  - secure (in production): only sent over HTTPS.
//  - sameSite=lax: the browser won't attach it to forms posted from other sites.
// The old version stored the token in localStorage, readable by any script.
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');
const HttpError = require('../utils/httpError');

const COOKIE = 'na_session';
const SESSION_DAYS = 7;

function setSessionCookie(res, user) {
    const token = jwt.sign({ v: user.tokenVersion || 0 }, env.JWT_SECRET, {
        subject: String(user._id),
        expiresIn: `${SESSION_DAYS}d`,
        algorithm: 'HS256',
    });
    res.cookie(COOKIE, token, {
        httpOnly: true,
        secure: env.isProd,
        sameSite: 'lax',
        maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
        path: '/',
    });
}

function clearSessionCookie(res) {
    res.clearCookie(COOKIE, { httpOnly: true, secure: env.isProd, sameSite: 'lax', path: '/' });
}

async function userFromRequest(req) {
    return userFromToken(req.cookies?.[COOKIE]);
}

async function userFromToken(token) {
    if (!token) return null;
    try {
        const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
        const user = await User.findById(payload.sub).select('+tokenVersion');
        if (!user || user.tokenVersion !== payload.v) return null; // revoked session
        return user;
    } catch {
        return null; // expired or tampered token
    }
}

async function requireAuth(req, res, next) {
    req.user = await userFromRequest(req);
    if (!req.user) return next(new HttpError(401, 'Please sign in'));
    next();
}

async function optionalAuth(req, res, next) {
    req.user = await userFromRequest(req);
    next();
}

module.exports = { requireAuth, optionalAuth, setSessionCookie, clearSessionCookie, userFromToken, COOKIE };
