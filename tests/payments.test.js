// These tests run with commitment fees switched on (option B).
process.env.COMMITMENT_MODE = 'fee';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { request, app, signUp, createItem } = require('./helpers');
const Item = require('../server/models/Item');
const Payment = require('../server/models/Payment');
const { closeDueAuctions } = require('../server/services/auctionCloser');
const { mockCallbackBody } = require('../server/services/mpesa');

const CALLBACK = '/api/payments/mpesa/callback/mock';

async function wonItem() {
    const { agent: seller } = await signUp();
    const item = await createItem(seller, { startingPrice: 5000 });
    const { agent: buyer, user } = await signUp();
    await buyer.post(`/api/items/${item._id}/bids`).send({ amount: 5000 }).expect(201);
    await Item.updateOne({ _id: item._id }, { expiresAt: new Date(Date.now() - 1000) });
    await closeDueAuctions();
    return { seller, buyer, user, item };
}

test('winner pays the commitment fee; callback commits exactly once', async () => {
    const { buyer, item } = await wonItem();
    const start = await buyer.post('/api/payments/commitment').send({ itemId: item._id }).expect(202);
    assert.equal(start.body.amount, 100); // flat fee for items KES 5,000 and up
    assert.equal(start.body.status, 'pending');

    // Asking again straight away doesn't spam the phone with prompts.
    await buyer.post('/api/payments/commitment').send({ itemId: item._id }).expect(409);

    const payment = await Payment.findById(start.body._id);
    const body = mockCallbackBody(payment.checkoutRequestId);
    await request(app).post(CALLBACK).send(body).expect(200);
    await request(app).post(CALLBACK).send(body).expect(200); // replay

    const status = (await buyer.get(`/api/payments/${payment._id}`).expect(200)).body;
    assert.equal(status.status, 'paid');
    assert.ok(status.mpesaReceipt);
    assert.ok((await Item.findById(item._id)).committedAt);
    await buyer.post('/api/payments/commitment').send({ itemId: item._id }).expect(409);
});

test('callback with wrong secret, wrong amount, or cancellation never marks paid', async () => {
    const { buyer, item } = await wonItem();
    const start = await buyer.post('/api/payments/commitment').send({ itemId: item._id }).expect(202);
    const payment = await Payment.findById(start.body._id);

    await request(app).post('/api/payments/mpesa/callback/guess').send(mockCallbackBody(payment.checkoutRequestId)).expect(200);
    assert.equal((await Payment.findById(payment._id)).status, 'pending');

    await request(app).post(CALLBACK).send(mockCallbackBody(payment.checkoutRequestId, { amount: 1 })).expect(200);
    assert.equal((await Payment.findById(payment._id)).status, 'failed');
    assert.equal((await Item.findById(item._id)).committedAt, null);
});

test('cancelled payment is recorded as failed', async () => {
    const { buyer, item } = await wonItem();
    const start = await buyer.post('/api/payments/commitment').send({ itemId: item._id }).expect(202);
    const payment = await Payment.findById(start.body._id);
    await request(app).post(CALLBACK).send(mockCallbackBody(payment.checkoutRequestId, { resultCode: 1032 })).expect(200);
    const p = await Payment.findById(payment._id);
    assert.equal(p.status, 'failed');
    assert.equal(p.resultCode, 1032);
});

test('only the winner can pay, and only for sold items', async () => {
    const { seller, item } = await wonItem();
    await seller.post('/api/payments/commitment').send({ itemId: item._id }).expect(403);
    const { agent: stranger } = await signUp();
    await stranger.post('/api/payments/commitment').send({ itemId: item._id }).expect(403);
    const live = await createItem(seller);
    await stranger.post('/api/payments/commitment').send({ itemId: live._id }).expect(403);
});

test('payments are private to their owner', async () => {
    const { buyer, item } = await wonItem();
    const start = await buyer.post('/api/payments/commitment').send({ itemId: item._id }).expect(202);
    const { agent: stranger } = await signUp();
    await stranger.get(`/api/payments/${start.body._id}`).expect(404);
});

test('in fee mode the free "commit" button is disabled', async () => {
    const { buyer, item } = await wonItem();
    await buyer.post(`/api/items/${item._id}/commit`).expect(409);
});
