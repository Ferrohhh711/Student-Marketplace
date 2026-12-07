const { test } = require('node:test');
const assert = require('node:assert/strict');
const { app, request, signUp, lastCode } = require('./helpers');
const Otp = require('../server/models/Otp');

test('register normalises 07… numbers and sets an httpOnly session cookie', async () => {
    await request(app).post('/api/auth/send-code').send({ phone: '0712 000 111', purpose: 'register' }).expect(202);
    const res = await request(app).post('/api/auth/register')
        .send({ name: 'Amina', phone: '0712 000 111', password: 'password123', code: lastCode('254712000111') }).expect(201);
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

test('register requires a valid SMS code', async () => {
    const body = { name: 'Juma', phone: '0712000222', password: 'password123' };
    await request(app).post('/api/auth/register').send({ ...body, code: '123456' }).expect(400);
    await request(app).post('/api/auth/send-code').send({ phone: body.phone, purpose: 'register' }).expect(202);
    const code = lastCode('254712000222');
    const wrong = code === '000000' ? '000001' : '000000';
    await request(app).post('/api/auth/register').send({ ...body, code: wrong }).expect(400);
    await request(app).post('/api/auth/register').send({ ...body, code }).expect(201);
    // single use
    await request(app).post('/api/auth/register').send({ ...body, phone: '0712000222', code }).expect(409);
});

test('codes die after 5 wrong guesses and are stored hashed', async () => {
    const phone = '0712000333';
    await request(app).post('/api/auth/send-code').send({ phone, purpose: 'register' }).expect(202);
    const code = lastCode('254712000333');
    const stored = await Otp.findOne({ phone: '254712000333' });
    assert.notEqual(stored.codeHash, code);
    assert.doesNotMatch(JSON.stringify(stored), new RegExp(`"${code}"`));
    const wrong = code === '999999' ? '999998' : '999999';
    for (let i = 0; i < 5; i++) {
        await request(app).post('/api/auth/register').send({ name: 'X Y', phone, password: 'password123', code: wrong }).expect(400);
    }
    await request(app).post('/api/auth/register').send({ name: 'X Y', phone, password: 'password123', code }).expect(400);
});

test('SMS sending is throttled per number', async () => {
    const phone = '0712000444';
    await request(app).post('/api/auth/send-code').send({ phone, purpose: 'register' }).expect(202);
    await request(app).post('/api/auth/send-code').send({ phone, purpose: 'register' }).expect(429);
});

test('forgot password: reset with SMS code, old sessions revoked, unknown numbers look identical', async () => {
    const { agent, user } = await signUp();
    const local = '0' + user.phone.slice(3);
    // Pretend the sign-up code was sent 2 minutes ago, past the one-per-minute SMS throttle.
    await Otp.collection.updateMany({}, { $set: { createdAt: new Date(Date.now() - 120_000) } });
    const a = await request(app).post('/api/auth/send-code').send({ phone: local, purpose: 'reset' }).expect(202);
    const b = await request(app).post('/api/auth/send-code').send({ phone: '0799000111', purpose: 'reset' }).expect(202);
    assert.deepEqual(a.body, b.body);
    assert.equal(lastCode('254799000111'), undefined, 'no SMS for unregistered numbers');

    await request(app).post('/api/auth/reset-password').send({ phone: local, code: lastCode(user.phone), newPassword: 'brandnew123' }).expect(200);
    await agent.get('/api/auth/me').expect(401);
    await request(app).post('/api/auth/login').send({ phone: local, password: 'brandnew123' }).expect(200);
});

test('session endpoint reports signed-out without an error status', async () => {
    const anon = await request(app).get('/api/auth/session').expect(200);
    assert.equal(anon.body.user, null);
    const { agent, user } = await signUp();
    const res = await agent.get('/api/auth/session').expect(200);
    assert.equal(res.body.user._id, user._id);
});

test('login limits count per phone number, so a shared campus IP is not locked out', async () => {
    process.env.TEST_RATE_LIMITS = '1';
    try {
        // 10 wrong guesses at one number from one address...
        for (let i = 0; i < 10; i++) {
            await request(app).post('/api/auth/login').send({ phone: '0711000001', password: 'wrongpass1' }).expect(401);
        }
        // ...the 11th is blocked for that number,
        await request(app).post('/api/auth/login').send({ phone: '0711000001', password: 'wrongpass1' }).expect(429);
        // but someone else on the same network can still sign in.
        await request(app).post('/api/auth/login').send({ phone: '0711000002', password: 'wrongpass1' }).expect(401);
    } finally {
        delete process.env.TEST_RATE_LIMITS;
    }
});
