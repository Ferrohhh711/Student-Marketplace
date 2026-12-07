const express = require('express');
const Bid = require('../models/Bid');
const Item = require('../models/Item');
const { requireAuth } = require('../middleware/auth');
const { publicItem } = require('../utils/format');

const router = express.Router();

// GET /api/bids/mine — every item I've bid on, my best bid, and whether I'm winning.
router.get('/mine', requireAuth, async (req, res) => {
    const mine = await Bid.aggregate([
        { $match: { bidder: req.user._id } },
        { $group: { _id: '$item', myTopBid: { $max: '$amount' }, lastBidAt: { $max: '$createdAt' } } },
        { $sort: { lastBidAt: -1 } },
        { $limit: 100 },
    ]);
    const items = await Item.find({ _id: { $in: mine.map(m => m._id) } }).populate('seller');
    const byId = new Map(items.map(i => [String(i._id), i]));
    res.json(mine.filter(m => byId.has(String(m._id))).map(m => {
        const item = byId.get(String(m._id));
        return {
            ...publicItem(item),
            myTopBid: m.myTopBid,
            winning: item.highestBidder?.equals(req.user._id) ?? false,
            won: item.winner?.equals(req.user._id) ?? false,
        };
    }));
});

module.exports = router;
