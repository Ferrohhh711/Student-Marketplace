const { test } = require('node:test');
const assert = require('node:assert/strict');
const { request, app, signUp, createItem } = require('./helpers');
const Item = require('../server/models/Item');
const Bid = require('../server/models/Bid');
const { closeDueAuctions } = require('../server/services/auctionCloser');

async function setup() {
    const { agent: seller } = await signUp({ name: 'Seller Person' });
    const item = await createItem(seller, { startingPrice: 1000 });
    return { seller, item };
}

test('bids must meet the minimum increment', async () => {
    const { item } = await setup();
    const { agent: buyer } = await signUp();
    await buyer.post(`/api/items/${item._id}/bids`).send({ amount: 999 }).expect(400);
    const first = await buyer.post(`/api/items/${item._id}/bids`).send({ amount: 1000 }).expect(201);
    assert.equal(first.body.item.minNextBid, 1050);

    const { agent: rival } = await signUp();
    const low = await rival.post(`/api/items/${item._id}/bids`).send({ amount: 1010 }).expect(400);
    assert.equal(low.body.details.minNextBid, 1050);
    await rival.post(`/api/items/${item._id}/bids`).send({ amount: 1050 }).expect(201);
});

test('bid amount must be a real whole number', async () => {
    const { item } = await setup();
    const { agent: buyer } = await signUp();
    for (const amount of ['5000', 1000.5, -1, { $gt: 0 }]) {
        await buyer.post(`/api/items/${item._id}/bids`).send({ amount }).expect(400);
    }
});

test('cannot bid on own item, twice in a row, signed out, or after the end', async () => {
    const { seller, item } = await setup();
    await seller.post(`/api/items/${item._id}/bids`).send({ amount: 2000 }).expect(403);
    await request(app).post(`/api/items/${item._id}/bids`).send({ amount: 2000 }).expect(401);

    const { agent: buyer } = await signUp();
    await buyer.post(`/api/items/${item._id}/bids`).send({ amount: 2000 }).expect(201);
    await buyer.post(`/api/items/${item._id}/bids`).send({ amount: 3000 }).expect(409);

    await Item.updateOne({ _id: item._id }, { expiresAt: new Date(Date.now() - 1) });
    const { agent: late } = await signUp();
    await late.post(`/api/items/${item._id}/bids`).send({ amount: 9000 }).expect(409);
});

test('race condition: identical simultaneous bids, only one can land', async () => {
    const { item } = await setup();
    const bidders = await Promise.all(Array.from({ length: 8 }, () => signUp()));
    const results = await Promise.all(bidders.map(({ agent }) =>
        agent.post(`/api/items/${item._id}/bids`).send({ amount: 1000 })
    ));
    assert.equal(results.filter(r => r.status === 201).length, 1);
    const fresh = await Item.findById(item._id);
    assert.equal(fresh.bidCount, 1);
    assert.equal(await Bid.countDocuments({ item: item._id }), 1);
});

test('race condition: a burst of bids leaves price, count and history consistent', async () => {
    const { item } = await setup();
    const bidders = await Promise.all(Array.from({ length: 10 }, () => signUp()));
    const results = await Promise.all(bidders.map(({ agent }, i) =>
        agent.post(`/api/items/${item._id}/bids`).send({ amount: 1000 + i * 100 })
    ));
    const accepted = results.filter(r => r.status === 201).map(r => r.body.bid.amount);
    const fresh = await Item.findById(item._id);
    const history = await Bid.find({ item: item._id }).sort({ createdAt: 1, _id: 1 });
    assert.equal(fresh.bidCount, accepted.length);
    assert.equal(history.length, accepted.length);
    assert.equal(fresh.price, Math.max(...accepted));
    // Every accepted bid beat the one before it by at least the minimum step.
    const amounts = history.map(b => b.amount).sort((a, b) => a - b);
    for (let i = 1; i < amounts.length; i++) assert.ok(amounts[i] >= amounts[i - 1] + 50);
});

test('bid history masks names and never includes phone numbers', async () => {
    const { item } = await setup();
    const { agent: buyer, user } = await signUp({ name: 'Brian Otieno Kamau' });
    await buyer.post(`/api/items/${item._id}/bids`).send({ amount: 1000 }).expect(201);
    const res = await request(app).get(`/api/items/${item._id}/bids`).expect(200);
    assert.equal(res.body[0].bidder, 'Brian K.');
    assert.doesNotMatch(JSON.stringify(res.body), new RegExp(user.phone));
});

test('auction closer marks sold with winner, or expired with no bids', async () => {
    const { seller, item } = await setup();
    const quiet = await createItem(seller);
    const { agent: buyer, user } = await signUp();
    await buyer.post(`/api/items/${item._id}/bids`).send({ amount: 1200 }).expect(201);

    await Item.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
    const result = await closeDueAuctions();
    assert.deepEqual(result, { sold: 1, expired: 1, lapsed: 0 });

    const sold = await Item.findById(item._id);
    assert.equal(sold.status, 'sold');
    assert.equal(String(sold.winner), String(user._id));
    assert.equal((await Item.findById(quiet._id)).status, 'expired');

    // The winner can now see the seller's contact to arrange pickup.
    const won = await buyer.get('/api/items/won').expect(200);
    assert.equal(won.body.length, 1);
    assert.ok(won.body[0].sellerContact.phone);
});
