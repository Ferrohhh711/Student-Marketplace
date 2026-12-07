const express = require('express');
const { z } = require('zod');
const Item = require('../models/Item');
const Bid = require('../models/Bid');
const HttpError = require('../utils/httpError');
const { validate, objectId } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { limits } = require('../middleware/security');
const { maskedName } = require('../utils/format');
const { toItem, toAll } = require('../services/realtime');
const { notify } = require('../services/notify');

const { minNextBid, SNIPE_WINDOW_MS } = Item;
const router = express.Router({ mergeParams: true });
const itemParams = z.object({ itemId: objectId });

// POST /api/items/:itemId/bids — place a bid
//
// The race-condition fix: two people bidding at the same instant used to both
// "win", because we checked the price and then saved in two separate steps.
// Now the save itself only succeeds if the price is still exactly what we
// checked against (`price: item.price` in the filter). MongoDB applies that
// check-and-update as one atomic operation, so only one of two simultaneous
// bids can land; the other is told it was outbid.
router.post('/', requireAuth, limits.bids, validate({
    params: itemParams,
    body: z.object({ amount: z.number().int('Bid in whole shillings').positive().max(10_000_000) }).strict(),
}), async (req, res) => {
    const { itemId } = req.valid.params;
    const { amount } = req.valid.body;
    const me = req.user._id;

    const item = await Item.findById(itemId);
    if (!item) throw new HttpError(404, 'Item not found');
    if (item.status !== 'active' || item.expiresAt <= new Date()) throw new HttpError(409, 'This auction has ended');
    if (item.seller.equals(me)) throw new HttpError(403, "You can't bid on your own item");
    if (item.highestBidder?.equals(me)) throw new HttpError(409, "You're already the highest bidder");
    if (!req.user.canBid()) throw new HttpError(403, 'Bidding is paused on your account after two missed collections. It reopens 6 months after your first strike.');

    const min = minNextBid(item);
    if (amount < min) throw new HttpError(400, `Bid at least KES ${min.toLocaleString()}`, { minNextBid: min });

    const now = Date.now();
    const updated = await Item.findOneAndUpdate(
        { _id: item._id, status: 'active', expiresAt: { $gt: new Date(now) }, price: item.price, bidCount: item.bidCount },
        {
            $set: { price: amount, highestBidder: me },
            $inc: { bidCount: 1 },
            // Anti-sniping: $max only ever moves the end time later, never earlier.
            $max: { expiresAt: new Date(now + SNIPE_WINDOW_MS) },
        },
        { returnDocument: 'after' }
    );
    if (!updated) throw new HttpError(409, 'Someone just outbid you. Refresh to see the new price', { minNextBid: null });

    const bid = await Bid.create({ item: item._id, bidder: me, amount });
    const summary = {
        _id: updated._id, price: updated.price, bidCount: updated.bidCount,
        minNextBid: minNextBid(updated), expiresAt: updated.expiresAt,
        extended: updated.expiresAt.getTime() > item.expiresAt.getTime(),
    };

    // Push the new price to everyone watching this item, right now.
    toItem(item._id, 'bid', {
        item: summary,
        bid: { _id: bid._id, amount, createdAt: bid.createdAt, bidder: maskedName(req.user.name) },
    });
    toAll('activity', {
        itemId: item._id, name: item.name, category: item.category, amount,
        bidder: maskedName(req.user.name), at: bid.createdAt, expiresAt: updated.expiresAt,
    });
    const link = `/items/${item._id}`;
    if (item.highestBidder) {
        notify(item.highestBidder, { type: 'outbid', item: item._id, link,
            text: `You've been outbid on ${item.name}. New price: KES ${amount.toLocaleString()}` }).catch(() => {});
    }
    notify(item.seller, { type: 'new-bid', item: item._id, link,
        text: `New bid of KES ${amount.toLocaleString()} on ${item.name}` }).catch(() => {});

    res.status(201).json({ bid: { _id: bid._id, amount, createdAt: bid.createdAt }, item: summary });
});

// GET /api/items/:itemId/bids — bid history, with bidder names masked ("Brian K.")
router.get('/', validate({ params: itemParams }), async (req, res) => {
    const bids = await Bid.find({ item: req.valid.params.itemId })
        .populate('bidder', 'name').sort({ createdAt: -1 }).limit(50);
    res.json(bids.map(b => ({ _id: b._id, amount: b.amount, createdAt: b.createdAt, bidder: maskedName(b.bidder?.name) })));
});

module.exports = router;
