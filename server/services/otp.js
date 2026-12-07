// SMS one-time codes for proving you own a phone number.
//
// Protections:
//  - 6 random digits from a cryptographic generator (not Math.random)
//  - stored as a keyed hash: a database leak doesn't reveal live codes
//  - valid 10 minutes, single use, 5 wrong guesses and it's dead
//  - one SMS per number per minute, max 5 per hour (SMS costs money and
//    attackers love using signup forms to spam people)
const crypto = require('crypto');
const env = require('../config/env');
const Otp = require('../models/Otp');
const HttpError = require('../utils/httpError');
const { sendSms } = require('./sms');

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

const hashCode = (phone, purpose, code) =>
    crypto.createHmac('sha256', env.JWT_SECRET).update(`${phone}:${purpose}:${code}`).digest('hex');

async function sendCode(phone, purpose) {
    const now = Date.now();
    const recent = await Otp.find({ phone, createdAt: { $gt: new Date(now - 60 * 60 * 1000) } }).sort({ createdAt: -1 });
    if (recent[0] && now - recent[0].createdAt.getTime() < 60 * 1000) {
        throw new HttpError(429, 'Wait a minute before requesting another code');
    }
    if (recent.length >= 5) throw new HttpError(429, 'Too many codes requested. Try again in an hour');

    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    await Otp.create({
        phone, purpose,
        codeHash: hashCode(phone, purpose, code),
        expiresAt: new Date(now + CODE_TTL_MS),
        purgeAt: new Date(now + 60 * 60 * 1000),
    });
    await sendSms(phone, `${code} is your Nairobi Auction code. It expires in 10 minutes. Never share it with anyone.`);
}

// Throws unless `code` is the current valid code. Consumes it on success.
async function checkCode(phone, purpose, code) {
    const otp = await Otp.findOneAndUpdate(
        { phone, purpose, consumedAt: null, expiresAt: { $gt: new Date() }, attempts: { $lt: MAX_ATTEMPTS } },
        { $inc: { attempts: 1 } },
        { sort: { createdAt: -1 }, returnDocument: 'after' }
    );
    const expected = Buffer.from(otp?.codeHash || '0'.repeat(64), 'hex');
    const given = Buffer.from(hashCode(phone, purpose, String(code)), 'hex');
    // timingSafeEqual: comparison takes the same time whether the first digit or the last is wrong.
    if (!otp || !crypto.timingSafeEqual(expected, given)) {
        throw new HttpError(400, 'That code is wrong or has expired');
    }
    otp.consumedAt = new Date();
    await otp.save();
}

module.exports = { sendCode, checkCode };
