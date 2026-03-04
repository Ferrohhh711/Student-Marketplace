const express = require('express');
const User = require('../models/User');
const Item = require('../models/Item');
const { protect } = require('../middleware/auth');

const router = express.Router();

// POST /api/favorites/:itemId — toggle favorite
router.post('/:itemId', protect, async (req, res) => {
    try {
        const item = await Item.findById(req.params.itemId);
        if (!item) {
            return res.status(404).json({ message: 'Item not found' });
        }

        const user = await User.findById(req.user._id);
        const index = user.favorites.indexOf(item._id);

        if (index > -1) {
            // Remove from favorites
            user.favorites.splice(index, 1);
            await user.save();
            res.json({ favorited: false, message: 'Removed from favorites' });
        } else {
            // Add to favorites
            user.favorites.push(item._id);
            await user.save();
            res.json({ favorited: true, message: 'Added to favorites' });
        }
    } catch (err) {
        res.status(500).json({ message: 'Server error' });
    }
});

// GET /api/favorites — get user's favorite items
router.get('/', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id).populate({
            path: 'favorites',
            populate: { path: 'seller', select: 'name phone location' }
        });
        res.json(user.favorites);
    } catch (err) {
        res.status(500).json({ message: 'Server error' });
    }
});

module.exports = router;
