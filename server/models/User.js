const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 80 },
    // Stored in international format: 2547XXXXXXXX / 2541XXXXXXXX
    phone: { type: String, required: true, unique: true, trim: true, match: /^254[17]\d{8}$/ },
    // `select: false` means the password hash is never loaded unless we ask for it explicitly.
    password: { type: String, required: true, select: false },
    location: { type: String, trim: true, maxlength: 80, default: '' },
    favorites: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Item' }],
    // Bumped on logout-everywhere / password change: every older session token stops working.
    tokenVersion: { type: Number, default: 0, select: false },
}, { timestamps: true });

// Passwords are hashed with bcrypt before saving. A hash is one-way: even if the
// database leaked, the original passwords can't be read back out of it.
// Cost 12 = each guess takes ~quarter of a second, which makes brute force impractical.
userSchema.pre('save', async function () {
    if (!this.isModified('password')) return;
    this.password = await bcrypt.hash(this.password, 12);
});

userSchema.methods.matchPassword = function (candidate) {
    return bcrypt.compare(candidate, this.password);
};

module.exports = mongoose.model('User', userSchema);
