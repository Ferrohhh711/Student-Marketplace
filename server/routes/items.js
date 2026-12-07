const express = require('express');
const { z } = require('zod');
const Item = require('../models/Item');
const Bid = require('../models/Bid');
const User = require('../models/User');
const HttpError = require('../utils/httpError');
const { validate, objectId } = require('../middleware/validate');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { publicItem, escapeRegex } = require('../utils/format');
const { isOurImageUrl } = require('../services/images');

const { CATEGORIES, CONDITIONS, AUCTION_DURATION_MS } = Item;
const router = express.Router();
const idParams = { params: z.object({ id: objectId }) };

const itemFields = {
    name: z.string().trim().min(3, 'Name is too short').max(120),
    description: z.string().trim().max(2000),
    location: z.string().trim().min(2, 'Add a location').max(80),
    category: z.enum(CATEGORIES),
    condition: z.enum(CONDITIONS),
    images: z.array(z.string().refine(isOurImageUrl, 'Photos must be uploaded through the app')).min(1, 'Add at least one photo').max(6),
    tradeIn: z.boolean(),
    startingPrice: z.number().int('Use whole shillings').min(0).max(10_000_000),
};

// GET /api/items — browse live auctions
router.get('/', validate({
    query: z.object({
        search: z.string().trim().max(60).optional(),
        category: z.enum(CATEGORIES).optional(),
        condition: z.enum(CONDITIONS).optional(),
        sort: z.enum(['newest', 'ending-soon', 'price-asc', 'price-desc']).default('newest'),
        page: z.coerce.number().int().min(1).max(500).default(1),
        limit: z.coerce.number().int().min(1).max(50).default(20),
    }),
}), async (req, res) => {
    const { search, category, condition, sort, page, limit } = req.valid.query;
    const query = { status: 'active', expiresAt: { $gt: new Date() } };
    if (category) query.category = category;
    if (condition) query.condition = condition;
    if (search) {
        const rx = new RegExp(escapeRegex(search), 'i');
        query.$or = [{ name: rx }, { location: rx }, { description: rx }];
    }
    const sortBy = {
        newest: { createdAt: -1 },
        'ending-soon': { expiresAt: 1 },
        'price-asc': { price: 1 },
        'price-desc': { price: -1 },
    }[sort];

    const [total, items] = await Promise.all([
        Item.countDocuments(query),
        Item.find(query).populate('seller').sort(sortBy).skip((page - 1) * limit).limit(limit),
    ]);
    res.json({ items: items.map(i => publicItem(i)), page, totalPages: Math.max(1, Math.ceil(total / limit)), total });
});

// GET /api/items/mine — everything I've listed, any status
router.get('/mine', requireAuth, async (req, res) => {
    const items = await Item.find({ seller: req.user._id }).populate('seller').sort({ createdAt: -1 });
    res.json(items.map(i => publicItem(i)));
});

// GET /api/items/won — auctions I won, with the seller's contact so we can arrange pickup
router.get('/won', requireAuth, async (req, res) => {
    const items = await Item.find({ winner: req.user._id }).populate('seller').sort({ closedAt: -1 });
    res.json(items.map(i => publicItem(i, { includeContact: true })));
});

// GET /api/items/:id — one item. Seller's phone is only shown to signed-in users.
router.get('/:id', optionalAuth, validate(idParams), async (req, res) => {
    const item = await Item.findById(req.valid.params.id).populate('seller', '+phone');
    if (!item) throw new HttpError(404, 'Item not found');
    const viewerId = req.user?._id?.toString();
    if (viewerId !== item.seller?._id.toString()) {
        await Item.updateOne({ _id: item._id }, { $inc: { views: 1 } });
    }
    const out = publicItem(item, { includeContact: Boolean(req.user) });
    out.youAreHighestBidder = Boolean(viewerId && item.highestBidder?.toString() === viewerId);
    res.json(out);
});

// POST /api/items — create a listing
router.post('/', requireAuth, validate({
    body: z.object({
        ...itemFields,
        description: itemFields.description.default(''),
        tradeIn: itemFields.tradeIn.default(false),
    }).strict(),
}), async (req, res) => {
    const data = req.valid.body;
    const item = await Item.create({
        ...data,
        seller: req.user._id,
        price: data.startingPrice,
        expiresAt: new Date(Date.now() + AUCTION_DURATION_MS),
    });
    await item.populate('seller');
    res.status(201).json(publicItem(item));
});

// PATCH /api/items/:id — edit my listing.
// Only listed fields can change — never price, status, expiry, or the seller.
// Once someone has bid, only the description, location and trade-in flag can
// change, so a seller can't swap the photos or details after people commit money.
router.patch('/:id', requireAuth, validate({
    ...idParams,
    body: z.object(itemFields).partial().strict(),
}), async (req, res) => {
    const item = await Item.findById(req.valid.params.id);
    if (!item) throw new HttpError(404, 'Item not found');
    if (!item.seller.equals(req.user._id)) throw new HttpError(403, 'You can only edit your own listings');
    if (item.status !== 'active') throw new HttpError(409, 'This auction has closed');

    const updates = req.valid.body;
    if (item.bidCount > 0) {
        const locked = Object.keys(updates).filter(k => !['description', 'location', 'tradeIn'].includes(k));
        if (locked.length) throw new HttpError(409, `Can't change ${locked.join(', ')} after bidding has started`);
    } else if (updates.startingPrice !== undefined) {
        updates.price = updates.startingPrice;
    }
    Object.assign(item, updates);
    await item.save();
    await item.populate('seller');
    res.json(publicItem(item));
});

// DELETE /api/items/:id — only allowed before anyone has bid
router.delete('/:id', requireAuth, validate(idParams), async (req, res) => {
    const item = await Item.findById(req.valid.params.id);
    if (!item) throw new HttpError(404, 'Item not found');
    if (!item.seller.equals(req.user._id)) throw new HttpError(403, 'You can only delete your own listings');
    if (item.bidCount > 0) throw new HttpError(409, "Can't delete an auction that already has bids");
    await Promise.all([
        item.deleteOne(),
        Bid.deleteMany({ item: item._id }),
        User.updateMany({ favorites: item._id }, { $pull: { favorites: item._id } }),
    ]);
    res.status(204).end();
});

module.exports = router;
