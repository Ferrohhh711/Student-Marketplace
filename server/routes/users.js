const express = require('express');
const User = require('../models/User');
const Item = require('../models/Item');
const HttpError = require('../utils/httpError');
const { validate, objectId } = require('../middleware/validate');
const { publicUser, publicItem } = require('../utils/format');
const { z } = require('zod');

const router = express.Router();

// Public seller profile: name, area, member-since and their listings. No phone number.
router.get('/:id', validate({ params: z.object({ id: objectId }) }), async (req, res) => {
    const user = await User.findById(req.valid.params.id);
    if (!user) throw new HttpError(404, 'User not found');
    const items = await Item.find({ seller: user._id, status: { $in: ['active', 'sold'] } })
        .populate('seller').sort({ createdAt: -1 }).limit(100);
    res.json({ user: publicUser(user), items: items.map(i => publicItem(i)) });
});

module.exports = router;
