const express = require('express');
const { z } = require('zod');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const HttpError = require('../utils/httpError');
const { validate } = require('../middleware/validate');
const { limits } = require('../middleware/security');
const { requireAuth, setSessionCookie, clearSessionCookie } = require('../middleware/auth');

const router = express.Router();

// Accepts 0712345678, +254712345678, 254712345678 (spaces/dashes allowed) and
// normalises everything to 254712345678.
const phone = z.string().trim()
    .transform(v => v.replace(/[\s-]/g, '').replace(/^\+/, '').replace(/^0(?=[17]\d{8}$)/, '254'))
    .refine(v => /^254[17]\d{8}$/.test(v), 'Enter a valid Kenyan phone number, e.g. 0712 345 678');

// bcrypt only uses the first 72 bytes of a password, hence the max.
const password = z.string().min(8, 'Password must be at least 8 characters').max(72, 'Password is too long');
const name = z.string().trim().min(2, 'Name is too short').max(80);
const location = z.string().trim().max(80);

// Fake hash used when a phone number isn't registered, so a failed login
// takes the same time either way and attackers can't probe which numbers exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

function me(user) {
    return { _id: user._id, name: user.name, phone: user.phone, location: user.location, createdAt: user.createdAt };
}

router.post('/register', limits.auth,
    validate({ body: z.object({ name, phone, password, location: location.optional().default('') }) }),
    async (req, res) => {
        const { name, phone, password, location } = req.valid.body;
        if (await User.exists({ phone })) throw new HttpError(409, 'An account with this phone number already exists');
        const user = await User.create({ name, phone, password, location });
        setSessionCookie(res, user);
        res.status(201).json(me(user));
    });

router.post('/login', limits.auth,
    validate({ body: z.object({ phone, password: z.string().max(72) }) }),
    async (req, res) => {
        const { phone, password } = req.valid.body;
        const user = await User.findOne({ phone }).select('+password +tokenVersion');
        const ok = user
            ? await user.matchPassword(password)
            : await bcrypt.compare(password, DUMMY_HASH);
        if (!user || !ok) throw new HttpError(401, 'Wrong phone number or password');
        setSessionCookie(res, user);
        res.json(me(user));
    });

router.post('/logout', (req, res) => {
    clearSessionCookie(res);
    res.status(204).end();
});

// Signs the user out on every device by invalidating all existing tokens.
router.post('/logout-all', requireAuth, async (req, res) => {
    await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
    clearSessionCookie(res);
    res.status(204).end();
});

router.get('/me', requireAuth, (req, res) => {
    res.json({ ...me(req.user), favorites: req.user.favorites });
});

router.patch('/me', requireAuth,
    validate({ body: z.object({ name: name.optional(), location: location.optional() }).strict() }),
    async (req, res) => {
        const user = await User.findByIdAndUpdate(req.user._id, req.valid.body, { returnDocument: 'after', runValidators: true });
        res.json(me(user));
    });

router.post('/change-password', requireAuth, limits.auth,
    validate({ body: z.object({ currentPassword: z.string().max(72), newPassword: password }) }),
    async (req, res) => {
        const user = await User.findById(req.user._id).select('+password +tokenVersion');
        if (!(await user.matchPassword(req.valid.body.currentPassword))) {
            throw new HttpError(401, 'Current password is wrong');
        }
        user.password = req.valid.body.newPassword;
        user.tokenVersion += 1; // kick out every other session
        await user.save();
        setSessionCookie(res, user); // keep this device signed in
        res.status(204).end();
    });

module.exports = router;
