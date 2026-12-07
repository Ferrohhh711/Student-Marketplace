const { test } = require('node:test');
const assert = require('node:assert/strict');
const { app, request, signUp } = require('./helpers');

test('register normalises 07… numbers and sets an httpOnly session cookie', async () => {
    const res = await request(app).post('/api/auth/register')
        .send({ name: 'Amina', phone: '0712 000 111', password: 'password123' }).expect(201);
    assert.equal(res.body.phone, '254712000111');
    assert.equal(res.body.password, undefined);
    assert.equal(res.body.token, undefined, 'token must not be exposed to JavaScript');
    const cookie = res.headers['set-cookie'][0];
    assert.match(cookie, /na_session=/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
});

test('rejects weak passwords and invalid phones', async () => {
    await request(app).post('/api/auth/register').send({ name: 'A B', phone: '0712000111', password: 'short' }).expect(400);
    await request(app).post('/api/auth/register').send({ name: 'A B', phone: '12345', password: 'password123' }).expect(400);
});

test('NoSQL injection in login is rejected', async () => {
    await signUp({ phone: '0712999888' });
    await request(app).post('/api/auth/login').send({ phone: { $ne: null }, password: { $ne: null } }).expect(400);
});

test('login: same error for unknown phone and wrong password', async () => {
    await signUp({ phone: '0712999887' });
    const a = await request(app).post('/api/auth/login').send({ phone: '0712999887', password: 'wrongpass1' }).expect(401);
    const b = await request(app).post('/api/auth/login').send({ phone: '0799999999', password: 'wrongpass1' }).expect(401);
    assert.equal(a.body.message, b.body.message);
});

test('me / logout / logout-all revoke sessions', async () => {
    const { agent, user } = await signUp();
    await agent.get('/api/auth/me').expect(200);

    // A second "device" logs in, then the first logs out everywhere.
    const other = request.agent(app);
    await other.post('/api/auth/login').send({ phone: user.phone, password: 'password123' }).expect(200);
    await agent.post('/api/auth/logout-all').expect(204);
    await other.get('/api/auth/me').expect(401);
});

test('tampered session cookie is rejected', async () => {
    await request(app).get('/api/auth/me').set('Cookie', 'na_session=eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.').expect(401);
});

test('profile update cannot change phone or password', async () => {
    const { agent } = await signUp();
    await agent.patch('/api/auth/me').send({ phone: '254711111111' }).expect(400);
    const res = await agent.patch('/api/auth/me').send({ name: 'New Name' }).expect(200);
    assert.equal(res.body.name, 'New Name');
});

test('change password invalidates other sessions', async () => {
    const { agent, user } = await signUp();
    const other = request.agent(app);
    await other.post('/api/auth/login').send({ phone: user.phone, password: 'password123' }).expect(200);
    await agent.post('/api/auth/change-password').send({ currentPassword: 'password123', newPassword: 'newpassword1' }).expect(204);
    await agent.get('/api/auth/me').expect(200);
    await other.get('/api/auth/me').expect(401);
});

test('cross-site POST is blocked by origin check', async () => {
    const { agent } = await signUp();
    await agent.patch('/api/auth/me').set('Origin', 'https://evil.example').send({ name: 'Hacked' }).expect(403);
});

test('security headers are set', async () => {
    const res = await request(app).get('/api/health').expect(200);
    assert.ok(res.headers['content-security-policy']);
    assert.equal(res.headers['x-powered-by'], undefined);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
});
