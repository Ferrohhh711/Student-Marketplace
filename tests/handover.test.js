// Option A: winners commit within 24h; strikes and second-chance offers when they don't.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { request, app, signUp, createItem } = require('./helpers');
const Item = require('../server/models/Item');
const User = require('../server/models/User');
const Notification = require('../server/models/Notification');
const { closeDueAuctions } = require('../server/services/auctionCloser');

const HOUR = 60 * 60 * 1000;

// An auction with three bidders (1000 < 1100 < 1200), closed. Top bidder won.
async function finished() {
    const seller = await signUp({ name: 'Seller S' });
    const item = await createItem(seller.agent, { startingPrice: 1000 });
    const low = await signUp({ name: 'Low Bidder' });
    const mid = await signUp({ name: 'Mid Bidder' });
    const top = await signUp({ name: 'Top Bidder' });
    await low.agent.post(`/api/items/${item._id}/bids`).send({ amount: 1000 }).expect(201);
    await mid.agent.post(`/api/items/${item._id}/bids`).send({ amount: 1100 }).expect(201);
    await top.agent.post(`/api/items/${item._id}/bids`).send({ amount: 1200 }).expect(201);
    await Item.updateOne({ _id: item._id }, { expiresAt: new Date(Date.now() - 1000) });
    await closeDueAuctions();
    return { seller, item, low, mid, top };
}
const fresh = id => Item.findById(id);
const strikesOf = async u => (await User.findById(u.user._id)).strikes.length;
const lapse = id => Item.updateOne({ _id: id }, { commitDueAt: new Date(Date.now() - 1000) });

test('winner commits: seller is told, contact unlocked, then seller marks collected', async () => {
    const { seller, item, top } = await finished();
    await seller.agent.post(`/api/items/${item._id}/collected`).expect(409); // not before commit
    const res = await top.agent.post(`/api/items/${item._id}/commit`).expect(200);
    assert.ok(res.body.committedAt);
    assert.ok(res.body.sellerContact.phone);
    assert.equal(await Notification.countDocuments({ user: seller.user._id, type: 'committed' }), 1);
    await top.agent.post(`/api/items/${item._id}/commit`).expect(409); // only once

    await top.agent.post(`/api/items/${item._id}/collected`).expect(403); // buyer can't
    await seller.agent.post(`/api/items/${item._id}/collected`).expect(204);
    assert.ok((await fresh(item._id)).collectedAt);
});

test('only the winner can commit or decline', async () => {
    const { item, mid, seller } = await finished();
    await mid.agent.post(`/api/items/${item._id}/commit`).expect(403);
    await seller.agent.post(`/api/items/${item._id}/decline`).expect(403);
});

test('missing the 24h window: strike, and the runner-up gets a second chance at their own bid', async () => {
    const { item, mid, top } = await finished();
    await lapse(item._id);
    const res = await closeDueAuctions();
    assert.equal(res.lapsed, 1);

    const it = await fresh(item._id);
    assert.equal(String(it.winner), String(mid.user._id));
    assert.equal(it.price, 1100);
    assert.equal(it.secondChance, true);
    assert.ok(it.commitDueAt > new Date());
    assert.equal(await strikesOf(top), 1);
    assert.equal(await Notification.countDocuments({ user: mid.user._id, type: 'second-chance' }), 1);
    await top.agent.post(`/api/items/${item._id}/commit`).expect(403); // too late for them
});

test('declining a second chance is free; declining an outright win is a strike', async () => {
    const { item, low, mid, top } = await finished();
    await top.agent.post(`/api/items/${item._id}/decline`).expect(204);
    assert.equal(await strikesOf(top), 1);

    await mid.agent.post(`/api/items/${item._id}/decline`).expect(204); // second chance
    assert.equal(await strikesOf(mid), 0);
    assert.equal(String((await fresh(item._id)).winner), String(low.user._id));

    await low.agent.post(`/api/items/${item._id}/decline`).expect(204);
    const it = await fresh(item._id);
    assert.equal(it.status, 'expired'); // nobody left
    assert.equal(it.winner, null);
});

test('seller reports a no-show: strike and runner-up offer', async () => {
    const { seller, item, mid, top } = await finished();
    await seller.agent.post(`/api/items/${item._id}/no-show`).expect(409); // must be committed first
    await top.agent.post(`/api/items/${item._id}/commit`).expect(200);
    await top.agent.post(`/api/items/${item._id}/decline`).expect(409); // can't back out after confirming
    await seller.agent.post(`/api/items/${item._id}/no-show`).expect(204);
    assert.equal(await strikesOf(top), 1);
    assert.equal(String((await fresh(item._id)).winner), String(mid.user._id));
});

test('two strikes pause bidding; struck bidders are skipped for second chances', async () => {
    const { item, top } = await finished();
    await User.updateOne({ _id: top.user._id }, { $push: { strikes: { reason: 'no-show', at: new Date(Date.now() - HOUR) } } });
    await top.agent.post(`/api/items/${item._id}/decline`).expect(204); // second strike
    const me = (await top.agent.get('/api/auth/me').expect(200)).body;
    assert.equal(me.strikes, 2);
    assert.equal(me.canBid, false);

    const { agent: seller } = await signUp();
    const other = await createItem(seller);
    const res = await top.agent.post(`/api/items/${other._id}/bids`).send({ amount: 1000 }).expect(403);
    assert.match(res.body.message, /paused/);
});

test('old strikes expire after 6 months', async () => {
    const u = await signUp();
    await User.updateOne({ _id: u.user._id }, { $push: { strikes: { $each: [
        { reason: 'no-show', at: new Date(Date.now() - 200 * 24 * HOUR) },
        { reason: 'declined', at: new Date(Date.now() - 190 * 24 * HOUR) },
    ] } } });
    const me = (await u.agent.get('/api/auth/me')).body;
    assert.equal(me.strikes, 0);
    assert.equal(me.canBid, true);
});

test('config endpoint tells the app which mode is on', async () => {
    const res = await request(app).get('/api/config').expect(200);
    assert.equal(res.body.commitmentMode, 'confirm');
});
