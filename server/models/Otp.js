const mongoose = require('mongoose');

// One-time SMS codes. We store only a keyed hash of the code, never the code itself.
const otpSchema = new mongoose.Schema({
    phone: { type: String, required: true },
    purpose: { type: String, required: true, enum: ['register', 'reset'] },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    consumedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },   // code is valid for 10 minutes
    purgeAt: { type: Date, required: true },     // record kept 1 hour for send-rate limiting
}, { timestamps: true });

otpSchema.index({ phone: 1, purpose: 1, createdAt: -1 });
otpSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 }); // MongoDB deletes it automatically

module.exports = mongoose.model('Otp', otpSchema);
