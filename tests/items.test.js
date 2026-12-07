const { test } = require('node:test');
const assert = require('node:assert/strict');
const { app, request, signUp, createItem } = require('./helpers');
const Item = require('../server/models/Item');

test('listing hides seller phone; detail shows it only when signed in', async () => {
    const { agent, user } = await signUp();
    const item = await createItem(agent);
    assert.equal(item.seller.phone, undefined);

    const list = await request(app).get('/api/items').expect(200);
    assert.equal(list.body.total, 1);
    assert.doesNotMatch(JSON.stringify(list.body), new RegExp(user.phone));

    const anon = await request(app).get(`/api/items/${item._id}`).expect(200);
    assert.equal(anon.body.sellerContact, undefined);

    const { agent: buyer } = await signUp();
    const authed = await buyer.get(`/api/items/${item._id}`).expect(200);
    assert.equal(authed.body.sellerContact.phone, user.phone);
});

test('items must use images from our upload pipeline', async () => {
    const { agent } = await signUp();
    await agent.post('/api/items').send({
        name: 'Desk', location: 'Juja', category: 'Tables', condition: 'Used - Good',
        startingPrice: 100, images: ['https://evil.example/pixel.gif'],
    }).expect(400);
});

test('uploads reject files that are not images', async () => {
    const { agent } = await signUp();
    await agent.post('/api/uploads').attach('photos', Buffer.from('<script>alert(1)</script>'), 'x.png').expect(400);
});

test('uploaded photos have metadata stripped and are served as webp', async () => {
    const sharp = require('sharp');
    const { agent } = await signUp();
    const withExif = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#000' } })
        .jpeg().withExif({ IFD0: { Make: 'SecretPhone' } }).toBuffer();
    const up = await agent.post('/api/uploads').attach('photos', withExif, 'p.jpg').expect(201);
    const img = await request(app).get(up.body.urls[0]).buffer(true).parse((res, cb) => {
        const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => cb(null, Buffer.concat(chunks)));
    }).expect(200);
    const meta = await sharp(img.body).metadata();
    assert.equal(meta.format, 'webp');
    assert.equal(meta.exif, undefined);
});

test('search treats regex characters as plain text', async () => {
    const { agent } = await signUp();
    await createItem(agent, { name: 'Desk (oak)' });
    const ok = await request(app).get('/api/items').query({ search: '(oak)' }).expect(200);
    assert.equal(ok.body.total, 1);
    const none = await request(app).get('/api/items').query({ search: '.*' }).expect(200);
    assert.equal(none.body.total, 0);
});

test('expired auctions disappear from browse', async () => {
    const { agent } = await signUp();
    const item = await createItem(agent);
    await Item.updateOne({ _id: item._id }, { expiresAt: new Date(Date.now() - 1000) });
    const res = await request(app).get('/api/items').expect(200);
    assert.equal(res.body.total, 0);
});

test('seller cannot mass-assign price, status, expiry or seller', async () => {
    const { agent } = await signUp();
    const item = await createItem(agent);
    for (const field of [{ price: 1 }, { status: 'sold' }, { expiresAt: '2099-01-01' }, { seller: item._id }, { views: 999 }]) {
        await agent.patch(`/api/items/${item._id}`).send(field).expect(400);
    }
});

test('only the owner can edit or delete', async () => {
    const { agent } = await signUp();
    const item = await createItem(agent);
    const { agent: stranger } = await signUp();
    await stranger.patch(`/api/items/${item._id}`).send({ name: 'Mine now' }).expect(403);
    await stranger.delete(`/api/items/${item._id}`).expect(403);
    await agent.delete(`/api/items/${item._id}`).expect(204);
});

test('after a bid, details that matter are locked and the item cannot be deleted', async () => {
    const { agent } = await signUp();
    const item = await createItem(agent);
    const { agent: buyer } = await signUp();
    await buyer.post(`/api/items/${item._id}/bids`).send({ amount: 1000 }).expect(201);

    await agent.patch(`/api/items/${item._id}`).send({ name: 'Different thing' }).expect(409);
    await agent.patch(`/api/items/${item._id}`).send({ startingPrice: 10 }).expect(409);
    await agent.patch(`/api/items/${item._id}`).send({ description: 'Extra photos on request' }).expect(200);
    await agent.delete(`/api/items/${item._id}`).expect(409);
});

test('invalid ids give 400, unknown ids 404', async () => {
    await request(app).get('/api/items/not-an-id').expect(400);
    await request(app).get('/api/items/64b000000000000000000000').expect(404);
});

test('favorites: save, list, unsave', async () => {
    const { agent } = await signUp();
    const item = await createItem(agent);
    await agent.put(`/api/favorites/${item._id}`).expect(204);
    await agent.put(`/api/favorites/${item._id}`).expect(204); // idempotent
    let res = await agent.get('/api/favorites').expect(200);
    assert.equal(res.body.length, 1);
    await agent.delete(`/api/favorites/${item._id}`).expect(204);
    res = await agent.get('/api/favorites').expect(200);
    assert.equal(res.body.length, 0);
});

test('public seller profile has no phone number', async () => {
    const { agent, user } = await signUp();
    await createItem(agent);
    const res = await request(app).get(`/api/users/${user._id}`).expect(200);
    assert.equal(res.body.items.length, 1);
    assert.doesNotMatch(JSON.stringify(res.body), new RegExp(user.phone));
});
