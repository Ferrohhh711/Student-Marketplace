const express = require('express');
const Notification = require('../models/Notification');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
    const [items, unread] = await Promise.all([
        Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(50),
        Notification.countDocuments({ user: req.user._id, read: false }),
    ]);
    res.json({ items, unread });
});

router.post('/read-all', async (req, res) => {
    await Notification.updateMany({ user: req.user._id, read: false }, { $set: { read: true } });
    res.status(204).end();
});

module.exports = router;
