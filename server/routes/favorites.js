const express = require('express');
const { z } = require('zod');
const User = require('../models/User');
const Item = require('../models/Item');
const HttpError = require('../utils/httpError');
const { validate, objectId } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { publicItem } = require('../utils/format');

const router = express.Router();
router.use(requireAuth);
const params = validate({ params: z.object({ itemId: objectId }) });

router.get('/', async (req, res) => {
    const user = await User.findById(req.user._id).populate({ path: 'favorites', populate: { path: 'seller' } });
    res.json(user.favorites.filter(Boolean).map(i => publicItem(i)));
});

// PUT = save, DELETE = unsave. Each is safe to repeat ($addToSet never duplicates).
router.put('/:itemId', params, async (req, res) => {
    if (!(await Item.exists({ _id: req.valid.params.itemId }))) throw new HttpError(404, 'Item not found');
    await User.updateOne({ _id: req.user._id }, { $addToSet: { favorites: req.valid.params.itemId } });
    res.status(204).end();
});

router.delete('/:itemId', params, async (req, res) => {
    await User.updateOne({ _id: req.user._id }, { $pull: { favorites: req.valid.params.itemId } });
    res.status(204).end();
});

module.exports = router;
