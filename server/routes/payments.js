const crypto = require('crypto');
const express = require('express');
const { z } = require('zod');
const env = require('../config/env');
const Item = require('../models/Item');
const Payment = require('../models/Payment');
const HttpError = require('../utils/httpError');
const { validate, objectId } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { limits } = require('../middleware/security');
const mpesa = require('../services/mpesa');
const { notify } = require('../services/notify');
const { toUser } = require('../services/realtime');

const router = express.Router();

const shapePayment = p => ({ _id: p._id, item: p.item, amount: p.amount, status: p.status, mpesaReceipt: p.mpesaReceipt, resultDesc: p.resultDesc, createdAt: p.createdAt, paidAt: p.paidAt });

// POST /api/payments/deposit { itemId } — winner pays the deposit; their phone gets the PIN prompt.
router.post('/deposit', requireAuth, limits.bids, validate({ body: z.object({ itemId: objectId }).strict() }), async (req, res) => {
    const item = await Item.findById(req.valid.body.itemId);
    if (!item) throw new HttpError(404, 'Item not found');
    if (item.status !== 'sold' || !item.winner?.equals(req.user._id)) throw new HttpError(403, 'Only the auction winner can pay this deposit');
    if (item.depositPaid) throw new HttpError(409, 'Deposit already paid');
    if (item.depositDueAt && item.depositDueAt < new Date()) throw new HttpError(409, 'The deposit window has closed');

    const recent = await Payment.findOne({ item: item._id, user: req.user._id, status: 'pending', createdAt: { $gt: new Date(Date.now() - 2 * 60 * 1000) } });
    if (recent) throw new HttpError(409, 'Check your phone for the M-Pesa prompt', { paymentId: recent._id });

    const payment = await Payment.create({ user: req.user._id, item: item._id, amount: item.depositAmount, phone: req.user.phone });
    try {
        const ids = await mpesa.stkPush({ phone: req.user.phone, amount: item.depositAmount, reference: `NA${String(item._id).slice(-8)}`, description: 'Deposit' });
        payment.checkoutRequestId = ids.checkoutRequestId;
        payment.merchantRequestId = ids.merchantRequestId;
        await payment.save();
        // Development: pretend the buyer typed their PIN a few seconds later.
        if (env.MPESA_PROVIDER === 'mock' && !env.isTest) {
            setTimeout(() => processCallback(mpesa.mockCallbackBody(ids.checkoutRequestId)).catch(console.error), 4000).unref();
        }
    } catch {
        payment.status = 'failed';
        payment.resultDesc = 'Could not reach M-Pesa';
        await payment.save();
        throw new HttpError(502, 'M-Pesa is not responding. Try again in a moment');
    }
    res.status(202).json(shapePayment(payment));
});

// GET /api/payments/:id — check status (owner only)
router.get('/:id', requireAuth, validate({ params: z.object({ id: objectId }) }), async (req, res) => {
    const payment = await Payment.findOne({ _id: req.valid.params.id, user: req.user._id });
    if (!payment) throw new HttpError(404, 'Payment not found');
    res.json(shapePayment(payment));
});

const secretMatches = given => {
    const a = Buffer.from(String(given)), b = Buffer.from(env.MPESA_CALLBACK_SECRET || (env.MPESA_PROVIDER === 'mock' ? 'mock' : ''));
    return b.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
};

// Applies a Safaricom STK callback. Every check lives here, so real and simulated
// callbacks go through exactly the same rules.
async function processCallback(body) {
    const cb = body?.Body?.stkCallback;
    if (!cb || typeof cb.CheckoutRequestID !== 'string') return;

    const payment = await Payment.findOne({ checkoutRequestId: cb.CheckoutRequestID, status: 'pending' });
    if (!payment) return; // unknown or already handled: replaying a callback does nothing

    const meta = Object.fromEntries((cb.CallbackMetadata?.Item || []).map(i => [i.Name, i.Value]));
    const resultCode = Number(cb.ResultCode);
    let status = 'failed';
    if (resultCode === 0 && Number(meta.Amount) === payment.amount) {
        const confirmed = await mpesa.confirm(payment.checkoutRequestId).catch(() => null);
        if (confirmed === 0) status = 'paid';
    }

    const update = { status, resultCode, resultDesc: String(cb.ResultDesc || '').slice(0, 200) };
    if (status === 'paid') Object.assign(update, { mpesaReceipt: String(meta.MpesaReceiptNumber || '').slice(0, 20), paidAt: new Date() });
    const changed = await Payment.findOneAndUpdate({ _id: payment._id, status: 'pending' }, { $set: update }, { returnDocument: 'after' });
    if (!changed) return;

    toUser(payment.user, 'payment', shapePayment(changed));
    if (status !== 'paid') return;
    const item = await Item.findOneAndUpdate({ _id: payment.item, depositPaid: false }, { $set: { depositPaid: true } }, { returnDocument: 'after' });
    if (!item) return;
    const link = `/items/${item._id}`;
    await Promise.allSettled([
        notify(item.seller, { type: 'deposit-paid', item: item._id, link, text: `The buyer paid the deposit for ${item.name}. Arrange pickup in Messages.` }),
        notify(payment.user, { type: 'deposit-paid', item: item._id, link, text: `Deposit received for ${item.name}. Receipt ${changed.mpesaReceipt}.` }),
    ]);
}

// POST /api/payments/mpesa/callback/:secret — called by Safaricom, not by browsers.
// We always answer "Accepted" so an attacker probing this URL learns nothing.
router.post('/mpesa/callback/:secret', async (req, res) => {
    if (secretMatches(req.params.secret)) await processCallback(req.body);
    res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
});

module.exports = router;
module.exports.secretMatches = secretMatches;
