const mongoose = require('mongoose');

// One M-Pesa payment attempt. Money state lives here, never only in the item.
const paymentSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true },
    purpose: { type: String, enum: ['commitment-fee'], default: 'commitment-fee' },
    amount: { type: Number, required: true, min: 1 },
    phone: { type: String, required: true },
    status: { type: String, enum: ['pending', 'paid', 'failed'], default: 'pending' },
    checkoutRequestId: { type: String, unique: true, sparse: true },
    merchantRequestId: { type: String },
    mpesaReceipt: { type: String, default: '' },
    resultCode: { type: Number },
    resultDesc: { type: String, default: '' },
    paidAt: { type: Date },
}, { timestamps: true });

paymentSchema.index({ item: 1, user: 1, createdAt: -1 });

module.exports = mongoose.model('Payment', paymentSchema);
