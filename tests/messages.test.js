const { test } = require('node:test');
const assert = require('node:assert/strict');
const { signUp, createItem } = require('./helpers');

test('buyer and seller can message about an item; outsiders cannot read it', async () => {
    const { agent: seller } = await signUp({ name: 'Felix R' });
    const item = await createItem(seller);
    const { agent: buyer } = await signUp({ name: 'Achieng Odhiambo' });

    await seller.post('/api/conversations').send({ itemId: item._id, body: 'hi me' }).expect(400);
    const start = await buyer.post('/api/conversations').send({ itemId: item._id, body: 'Is the desk still available?' }).expect(201);
    const id = start.body.conversationId;

    // Starting again reuses the same thread.
    const again = await buyer.post('/api/conversations').send({ itemId: item._id, body: 'Hello?' }).expect(201);
    assert.equal(again.body.conversationId, id);

    const inbox = (await seller.get('/api/conversations').expect(200)).body;
    assert.equal(inbox.length, 1);
    assert.equal(inbox[0].unread, 2);
    assert.equal(inbox[0].with.name, 'Achieng Odhiambo');
    assert.equal(inbox[0].with.phone, undefined);

    await seller.post(`/api/conversations/${id}/messages`).send({ body: 'Yes! Come by Saturday.' }).expect(201);
    await seller.post(`/api/conversations/${id}/read`).expect(204);
    assert.equal((await seller.get('/api/conversations')).body[0].unread, 0);

    const thread = (await buyer.get(`/api/conversations/${id}/messages`).expect(200)).body;
    assert.deepEqual(thread.messages.map(m => [m.body, m.mine]), [
        ['Is the desk still available?', true], ['Hello?', true], ['Yes! Come by Saturday.', false],
    ]);

    const { agent: outsider } = await signUp();
    await outsider.get(`/api/conversations/${id}/messages`).expect(404);
    await outsider.post(`/api/conversations/${id}/messages`).send({ body: 'sneaky' }).expect(404);
});

test('messages are validated', async () => {
    const { agent: seller } = await signUp();
    const item = await createItem(seller);
    const { agent: buyer } = await signUp();
    await buyer.post('/api/conversations').send({ itemId: item._id, body: '   ' }).expect(400);
    await buyer.post('/api/conversations').send({ itemId: item._id, body: 'x'.repeat(1001) }).expect(400);
    await buyer.post('/api/conversations').send({ itemId: item._id, body: { $gt: '' } }).expect(400);
});
