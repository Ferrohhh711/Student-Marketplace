const { test } = require('node:test');
const assert = require('node:assert/strict');
const { signUp, createItem } = require('./helpers');
const Item = require('../server/models/Item');
const Notification = require('../server/models/Notification');
const { bus } = require('../server/services/realtime');
const { closeDueAuctions } = require('../server/services/auctionCloser');

const capture = event => {
    const seen = [];
    const fn = e => seen.push(e);
    bus.on(event, fn);
    return { seen, stop: () => bus.off(event, fn) };
};

test('anti-sniping: a bid in the last 2 minutes extends the auction', async () => {
    const { agent: seller } = await signUp();
    const item = await createItem(seller);
    await Item.updateOne({ _id: item._id }, { expiresAt: new Date(Date.now() + 30 * 1000) });
    const { agent: buyer } = await signUp();
    const res = await buyer.post(`/api/items/${item._id}/bids`).send({ amount: 1000 }).expect(201);
    assert.equal(res.body.item.extended, true);
    const left = new Date(res.body.item.expiresAt) - Date.now();
    assert.ok(left > 110 * 1000 && left <= 120 * 1000, `expected ~2 minutes left, got ${left}ms`);
});

test('a bid far from the end does not change the end time', async () => {
    const { agent: seller } = await signUp();
    const item = await createItem(seller);
    const { agent: buyer } = await signUp();
    const res = await buyer.post(`/api/items/${item._id}/bids`).send({ amount: 1000 }).expect(201);
    assert.equal(res.body.item.extended, false);
    assert.equal(res.body.item.expiresAt, item.expiresAt);
});

test('bids are broadcast live, and the previous leader is notified they were outbid', async () => {
    const { agent: seller } = await signUp();
    const item = await createItem(seller);
    const { agent: first, user: firstUser } = await signUp();
    const { agent: second } = await signUp({ name: 'Wanjiru Njeri' });

    const bids = capture('bid');
    const notes = capture('notification');
    await first.post(`/api/items/${item._id}/bids`).send({ amount: 1000 }).expect(201);
    await second.post(`/api/items/${item._id}/bids`).send({ amount: 1100 }).expect(201);
    await new Promise(r => setTimeout(r, 50));
    bids.stop(); notes.stop();

    assert.equal(bids.seen.length, 2);
    assert.equal(bids.seen[1].room, `item:${item._id}`);
    assert.equal(bids.seen[1].data.bid.bidder, 'Wanjiru N.');
    const outbid = notes.seen.find(n => n.data.type === 'outbid');
    assert.equal(outbid.room, `user:${firstUser._id}`);

    const res = await first.get('/api/notifications').expect(200);
    assert.equal(res.body.unread, 1);
    await first.post('/api/notifications/read-all').expect(204);
    assert.equal((await first.get('/api/notifications')).body.unread, 0);
});

test('closing an auction notifies winner and seller and starts the 24h commit window', async () => {
    const { agent: seller, user: sellerUser } = await signUp();
    const item = await createItem(seller, { startingPrice: 15000 });
    const { agent: buyer, user: buyerUser } = await signUp();
    await buyer.post(`/api/items/${item._id}/bids`).send({ amount: 15000 }).expect(201);
    await Item.updateOne({ _id: item._id }, { expiresAt: new Date(Date.now() - 1000) });
    await closeDueAuctions();

    const closed = await Item.findById(item._id);
    assert.ok(closed.commitDueAt > new Date());
    assert.equal(closed.committedAt, null);
    assert.equal(await Notification.countDocuments({ user: buyerUser._id, type: 'won' }), 1);
    assert.equal(await Notification.countDocuments({ user: sellerUser._id, type: 'sold' }), 1);

    // Running the closer again does nothing (no duplicate notifications).
    assert.deepEqual(await closeDueAuctions(), { sold: 0, expired: 0, lapsed: 0 });
});

test('my bids shows best bid and winning state', async () => {
    const { agent: seller } = await signUp();
    const item = await createItem(seller);
    const { agent: a } = await signUp();
    const { agent: b } = await signUp();
    await a.post(`/api/items/${item._id}/bids`).send({ amount: 1000 }).expect(201);
    await b.post(`/api/items/${item._id}/bids`).send({ amount: 1050 }).expect(201);
    await a.post(`/api/items/${item._id}/bids`).send({ amount: 1110 }).expect(201);
    const mine = (await a.get('/api/bids/mine').expect(200)).body;
    assert.equal(mine.length, 1);
    assert.equal(mine[0].myTopBid, 1110);
    assert.equal(mine[0].winning, true);
    assert.equal((await b.get('/api/bids/mine')).body[0].winning, false);
});
