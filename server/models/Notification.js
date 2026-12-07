const mongoose = require('mongoose');

// In-app alerts ("You've been outbid", "You won!"). Kept for 60 days.
const notificationSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, required: true, enum: ['outbid', 'won', 'sold', 'expired', 'message', 'committed', 'collected', 'second-chance', 'strike', 'new-bid'] },
    text: { type: String, required: true, maxlength: 300 },
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item' },
    link: { type: String, default: '' },
    read: { type: Boolean, default: false },
}, { timestamps: true });

notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 24 * 60 * 60 });

module.exports = mongoose.model('Notification', notificationSchema);
