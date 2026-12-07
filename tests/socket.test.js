// End-to-end check of the live connection: a real server, a real socket client.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { io: connect } = require('socket.io-client');
const { app, signUp, createItem } = require('./helpers');
const { initRealtime } = require('../server/services/realtime');

let server, io, url;
before(async () => {
    server = http.createServer(app);
    io = initRealtime(server);
    await new Promise(r => server.listen(0, r));
    url = `http://localhost:${server.address().port}`;
});
after(() => new Promise(r => io.close(() => r())));  // closes sockets and the http server

const once = (socket, event, ms = 3000) => new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`no ${event} within ${ms}ms`)), ms);
    socket.once(event, d => { clearTimeout(t); resolve(d); });
});

test('watchers receive live bids; outbid user receives a private notification', async t => {
    const { agent: seller } = await signUp();
    const item = await createItem(seller);
    const { agent: first, user: firstUser } = await signUp();
    const { agent: second } = await signUp();

    // Socket for `first`, authenticated with the same session cookie as the browser would send.
    const res = await first.post('/api/auth/login').send({ phone: firstUser.phone, password: 'password123' });
    const cookieHeader = res.headers['set-cookie'].map(c => c.split(';')[0]).join('; ');
    const firstSocket = connect(url, { extraHeaders: { cookie: cookieHeader }, transports: ['websocket'] });
    const anonSocket = connect(url, { transports: ['websocket'] });
    t.after(() => { firstSocket.close(); anonSocket.close(); }); // always clean up, even on failure
    await Promise.all([once(firstSocket, 'connect'), once(anonSocket, 'connect')]);
    anonSocket.emit('watch', String(item._id));
    await new Promise(r => setTimeout(r, 100));

    const liveBid = once(anonSocket, 'bid'); // listen first: the push can beat the HTTP response
    await first.post(`/api/items/${item._id}/bids`).send({ amount: 1000 }).expect(201);
    assert.equal((await liveBid).item.price, 1000);

    const outbid = once(firstSocket, 'notification');
    await second.post(`/api/items/${item._id}/bids`).send({ amount: 1050 }).expect(201);
    assert.equal((await outbid).type, 'outbid');
});
