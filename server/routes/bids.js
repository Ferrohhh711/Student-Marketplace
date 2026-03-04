const express = require('express');
const Bid = require('../models/Bid');
const Item = require('../models/Item');
const { protect } = require('../middleware/auth');

const router = express.Router();

// POST /api/bids/:itemId — place a bid
router.post('/:itemId', protect, async (req, res) => {
    try {
        const { amount } = req.body;
        const item = await Item.findById(req.params.itemId);

        if (!item) {
            return res.status(404).json({ message: 'Item not found' });
        }

        if (item.status !== 'active') {
            return res.status(400).json({ message: 'This auction has ended' });
        }

        if (new Date() > item.expiresAt) {
            await Item.findByIdAndUpdate(item._id, { status: 'expired' });
            return res.status(400).json({ message: 'This auction has expired' });
        }

        if (item.seller.toString() === req.user._id.toString()) {
            return res.status(400).json({ message: 'You cannot bid on your own item' });
        }

        if (amount <= item.price) {
            return res.status(400).json({
                message: `Bid must be higher than current price (KES ${item.price.toLocaleString()})`
            });
        }

        // Create the bid
        const bid = await Bid.create({
            item: item._id,
            bidder: req.user._id,
            amount
        });

        // Update item's current price
        await Item.findByIdAndUpdate(item._id, { price: amount });

        const populated = await bid.populate('bidder', 'name phone');
        res.status(201).json(populated);
    } catch (err) {
        res.status(500).json({ message: 'Server error', error: err.message });
    }
});

// GET /api/bids/:itemId — get bid history for an item
router.get('/:itemId', async (req, res) => {
    try {
        const bids = await Bid.find({ item: req.params.itemId })
            .populate('bidder', 'name phone')
            .sort({ createdAt: -1 });
        res.json(bids);
    } catch (err) {
        res.status(500).json({ message: 'Server error' });
    }
});

module.exports = router;
