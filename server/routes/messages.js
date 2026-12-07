// In-app messaging between buyers and sellers.
// Messages are plain text only; the frontend renders them as text, never HTML.
const express = require('express');
const { z } = require('zod');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const Item = require('../models/Item');
const HttpError = require('../utils/httpError');
const { validate, objectId } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { limits } = require('../middleware/security');
const { publicUser } = require('../utils/format');
const { toUser } = require('../services/realtime');
const { notify } = require('../services/notify');

const router = express.Router();
router.use(requireAuth);

const body = z.string().trim().min(1, 'Message is empty').max(1000, 'Keep it under 1000 characters');

function roleIn(convo, userId) {
    if (convo.buyer._id?.equals?.(userId) || convo.buyer.equals?.(userId)) return 'buyer';
    if (convo.seller._id?.equals?.(userId) || convo.seller.equals?.(userId)) return 'seller';
    return null;
}

async function loadConvo(id, userId) {
    const convo = await Conversation.findById(id);
    // Same 404 for "doesn't exist" and "not yours", so ids can't be probed.
    if (!convo || !roleIn(convo, userId)) throw new HttpError(404, 'Conversation not found');
    return convo;
}

function shapeConvo(c, userId) {
    const role = roleIn(c, userId);
    return {
        _id: c._id,
        item: c.item && c.item._id ? { _id: c.item._id, name: c.item.name, images: c.item.images, price: c.item.price, status: c.item.status } : c.item,
        with: publicUser(role === 'buyer' ? c.seller : c.buyer),
        role,
        lastMessage: c.lastMessage?.at ? { body: c.lastMessage.body, at: c.lastMessage.at, mine: c.lastMessage.sender?.equals(userId) } : null,
        unread: role === 'buyer' ? c.unreadBuyer : c.unreadSeller,
        updatedAt: c.updatedAt,
    };
}

async function addMessage(convo, sender, text) {
    const msg = await Message.create({ conversation: convo._id, sender, body: text });
    const senderIsBuyer = convo.buyer.equals(sender);
    await Conversation.updateOne({ _id: convo._id }, {
        $set: { lastMessage: { body: text.slice(0, 140), sender, at: msg.createdAt } },
        $inc: senderIsBuyer ? { unreadSeller: 1 } : { unreadBuyer: 1 },
    });
    const recipient = senderIsBuyer ? convo.seller : convo.buyer;
    const payload = { _id: msg._id, conversation: convo._id, body: msg.body, createdAt: msg.createdAt, sender };
    toUser(recipient, 'message', payload);
    toUser(sender, 'message', payload); // the sender's other devices
    return msg;
}

// POST /api/conversations  { itemId, body } — start (or continue) a chat about an item
router.post('/', limits.bids, validate({ body: z.object({ itemId: objectId, body }).strict() }), async (req, res) => {
    const item = await Item.findById(req.valid.body.itemId);
    if (!item) throw new HttpError(404, 'Item not found');
    if (item.seller.equals(req.user._id)) throw new HttpError(400, "You can't message yourself");

    const convo = await Conversation.findOneAndUpdate(
        { item: item._id, buyer: req.user._id },
        { $setOnInsert: { seller: item.seller } },
        { upsert: true, returnDocument: 'after' }
    );
    const isNewThread = !convo.lastMessage?.at;
    await addMessage(convo, req.user._id, req.valid.body.body);
    if (isNewThread) {
        notify(item.seller, { type: 'message', item: item._id, link: `/messages/${convo._id}`,
            text: `${req.user.name.split(' ')[0]} sent you a message about ${item.name}` }).catch(() => {});
    }
    res.status(201).json({ conversationId: convo._id });
});

// GET /api/conversations — my inbox
router.get('/', async (req, res) => {
    const me = req.user._id;
    const convos = await Conversation.find({ $or: [{ buyer: me }, { seller: me }] })
        .populate('item', 'name images price status').populate('buyer').populate('seller')
        .sort({ updatedAt: -1 }).limit(100);
    res.json(convos.map(c => shapeConvo(c, me)));
});

// GET /api/conversations/:id/messages?before=<iso date> — thread, newest 50 at a time
router.get('/:id/messages', validate({
    params: z.object({ id: objectId }),
    query: z.object({ before: z.coerce.date().optional() }),
}), async (req, res) => {
    const convo = await loadConvo(req.valid.params.id, req.user._id);
    const filter = { conversation: convo._id };
    if (req.valid.query.before) filter.createdAt = { $lt: req.valid.query.before };
    const msgs = await Message.find(filter).sort({ createdAt: -1 }).limit(50);
    await convo.populate(['item', 'buyer', 'seller']);
    res.json({
        conversation: shapeConvo(convo, req.user._id),
        messages: msgs.reverse().map(m => ({ _id: m._id, body: m.body, createdAt: m.createdAt, mine: m.sender.equals(req.user._id) })),
    });
});

// POST /api/conversations/:id/messages { body }
router.post('/:id/messages', limits.bids, validate({
    params: z.object({ id: objectId }),
    body: z.object({ body }).strict(),
}), async (req, res) => {
    const convo = await loadConvo(req.valid.params.id, req.user._id);
    const msg = await addMessage(convo, req.user._id, req.valid.body.body);
    res.status(201).json({ _id: msg._id, body: msg.body, createdAt: msg.createdAt, mine: true });
});

// POST /api/conversations/:id/read — mark my side as read
router.post('/:id/read', validate({ params: z.object({ id: objectId }) }), async (req, res) => {
    const convo = await loadConvo(req.valid.params.id, req.user._id);
    const field = roleIn(convo, req.user._id) === 'buyer' ? 'unreadBuyer' : 'unreadSeller';
    await Conversation.updateOne({ _id: convo._id }, { $set: { [field]: 0 } });
    res.status(204).end();
});

module.exports = router;
