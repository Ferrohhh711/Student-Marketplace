const express = require('express');
const Item = require('../models/Item');
const { protect, optionalAuth } = require('../middleware/auth');
const { uploadImage, uploadMultipleImages, isConfigured: isCloudinaryConfigured } = require('../utils/cloudinary');

const router = express.Router();

// GET /api/items — list items with filters, search, sort, pagination
router.get('/', optionalAuth, async (req, res) => {
    try {
        const { search, category, condition, sort, page = 1, limit = 20 } = req.query;
        const query = { status: 'active' };

        // Search by name/location
        if (search) {
            query.$or = [
                { name: { $regex: search, $options: 'i' } },
                { location: { $regex: search, $options: 'i' } }
            ];
        }

        // Filter by category
        if (category && category !== 'all') {
            query.category = category;
        }

        // Filter by condition
        if (condition && condition !== 'any') {
            query.condition = condition;
        }

        // Sort options
        let sortObj = { createdAt: -1 }; // default: newest first
        if (sort === 'price-asc') sortObj = { price: 1 };
        else if (sort === 'price-desc') sortObj = { price: -1 };
        else if (sort === 'oldest') sortObj = { createdAt: 1 };

        const skip = (parseInt(page) - 1) * parseInt(limit);
        const total = await Item.countDocuments(query);
        const items = await Item.find(query)
            .populate('seller', 'name phone location')
            .sort(sortObj)
            .skip(skip)
            .limit(parseInt(limit));

        res.json({
            items,
            page: parseInt(page),
            totalPages: Math.ceil(total / parseInt(limit)),
            total
        });
    } catch (err) {
        res.status(500).json({ message: 'Server error', error: err.message });
    }
});

// GET /api/items/my — get current user's listings (auth required)
router.get('/my', protect, async (req, res) => {
    try {
        const items = await Item.find({ seller: req.user._id })
            .populate('seller', 'name phone location')
            .sort({ createdAt: -1 });
        res.json(items);
    } catch (err) {
        res.status(500).json({ message: 'Server error' });
    }
});

// GET /api/items/seller/:userId — get all items by a seller (public)
router.get('/seller/:userId', async (req, res) => {
    try {
        const items = await Item.find({ seller: req.params.userId })
            .populate('seller', 'name phone location')
            .sort({ createdAt: -1 });
        res.json(items);
    } catch (err) {
        res.status(500).json({ message: 'Server error' });
    }
});

// GET /api/items/:id — get single item (increments views)
router.get('/:id', optionalAuth, async (req, res) => {
    try {
        const item = await Item.findByIdAndUpdate(
            req.params.id,
            { $inc: { views: 1 } },
            { new: true }
        ).populate('seller', 'name phone location');

        if (!item) {
            return res.status(404).json({ message: 'Item not found' });
        }

        res.json(item);
    } catch (err) {
        res.status(500).json({ message: 'Server error' });
    }
});

// POST /api/items — create listing (auth required)
router.post('/', protect, async (req, res) => {
    try {
        const { name, description, location, price, category, condition, image, images, tradeIn } = req.body;

        const AUCTION_DURATION_MS = 48 * 60 * 60 * 1000;

        // Handle image uploads
        let finalImage = image || '';
        let finalImages = [];

        if (isCloudinaryConfigured()) {
            // Upload multiple images if provided
            if (images && images.length > 0) {
                finalImages = await uploadMultipleImages(images);
                finalImage = finalImages[0];
            } else if (image && image.startsWith('data:')) {
                // Single image upload
                const uploaded = await uploadImage(image);
                finalImage = uploaded.url;
                finalImages = [uploaded.url];
            }
        } else {
            // No Cloudinary — store as-is (base64 or URL)
            if (images && images.length > 0) {
                finalImages = images;
                finalImage = images[0];
            }
        }

        const item = await Item.create({
            seller: req.user._id,
            name,
            description,
            location,
            price,
            startingPrice: price,
            category,
            condition,
            image: finalImage,
            images: finalImages.length > 0 ? finalImages : (finalImage ? [finalImage] : []),
            tradeIn: tradeIn || false,
            expiresAt: new Date(Date.now() + AUCTION_DURATION_MS)
        });

        const populated = await item.populate('seller', 'name phone location');
        res.status(201).json(populated);
    } catch (err) {
        if (err.name === 'ValidationError') {
            const messages = Object.values(err.errors).map(e => e.message);
            return res.status(400).json({ message: messages.join(', ') });
        }
        res.status(500).json({ message: 'Server error', error: err.message });
    }
});

// PUT /api/items/:id — update listing (owner only)
router.put('/:id', protect, async (req, res) => {
    try {
        const item = await Item.findById(req.params.id);
        if (!item) {
            return res.status(404).json({ message: 'Item not found' });
        }

        if (item.seller.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Not authorized — you can only edit your own listings' });
        }

        const updates = { ...req.body };
        delete updates.seller;
        delete updates._id;

        // Handle image uploads on update
        if (isCloudinaryConfigured()) {
            if (updates.images && updates.images.length > 0) {
                const hasNewImages = updates.images.some(img => img.startsWith('data:'));
                if (hasNewImages) {
                    updates.images = await uploadMultipleImages(updates.images);
                    updates.image = updates.images[0];
                }
            } else if (updates.image && updates.image.startsWith('data:')) {
                const uploaded = await uploadImage(updates.image);
                updates.image = uploaded.url;
                updates.images = [uploaded.url];
            }
        }

        const updated = await Item.findByIdAndUpdate(req.params.id, updates, {
            new: true,
            runValidators: true
        }).populate('seller', 'name phone location');

        res.json(updated);
    } catch (err) {
        res.status(500).json({ message: 'Server error' });
    }
});

// DELETE /api/items/:id — delete listing (owner only)
router.delete('/:id', protect, async (req, res) => {
    try {
        const item = await Item.findById(req.params.id);
        if (!item) {
            return res.status(404).json({ message: 'Item not found' });
        }

        if (item.seller.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Not authorized' });
        }

        await Item.findByIdAndDelete(req.params.id);
        res.json({ message: 'Item deleted' });
    } catch (err) {
        res.status(500).json({ message: 'Server error' });
    }
});

module.exports = router;
