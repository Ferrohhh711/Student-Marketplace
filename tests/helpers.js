// Shared test setup: a throwaway MongoDB per test file, and helpers to make users/items.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-validation';
process.env.MONGODB_URI = 'set-by-tests';
process.env.CLOUDINARY_CLOUD_NAME = '';
process.env.MONGOMS_SYSTEM_BINARY ||= '/opt/homebrew/bin/mongod';

const { before, after, beforeEach } = require('node:test');
const mongoose = require('mongoose');
const request = require('supertest');
const sharp = require('sharp');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../server/app');
const { outbox } = require('../server/services/sms');

let mongo;
before(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
});
after(async () => {
    await mongoose.disconnect();
    await mongo?.stop();
});
beforeEach(async () => {
    await Promise.all(Object.values(mongoose.connection.collections).map(c => c.deleteMany({})));
});

// The 6-digit code from the most recent SMS sent to a phone (254… format).
function lastCode(phone) {
    const msg = [...outbox].reverse().find(m => m.phone === phone);
    return msg?.message.match(/\b(\d{6})\b/)?.[1];
}

const toIntl = p => p.replace(/\s/g, '').replace(/^0/, '254');

let phoneCounter = 10000000;
async function signUp(overrides = {}) {
    const agent = request.agent(app); // an agent keeps cookies between requests, like a browser
    const body = { name: 'Test User', phone: `07${++phoneCounter}`, password: 'password123', location: 'Juja', ...overrides };
    await agent.post('/api/auth/send-code').send({ phone: body.phone, purpose: 'register' }).expect(202);
    const res = await agent.post('/api/auth/register').send({ ...body, code: lastCode(toIntl(body.phone)) }).expect(201);
    return { agent, user: res.body, password: body.password };
}

const pngBuffer = () => sharp({ create: { width: 40, height: 30, channels: 3, background: '#ff6600' } }).png().toBuffer();

async function createItem(agent, overrides = {}) {
    const up = await agent.post('/api/uploads').attach('photos', await pngBuffer(), 'photo.png').expect(201);
    const res = await agent.post('/api/items').send({
        name: 'Study desk', location: 'Madaraka', category: 'Tables', condition: 'Used - Good',
        startingPrice: 1000, images: up.body.urls, ...overrides,
    }).expect(201);
    return res.body;
}

module.exports = { app, request, signUp, createItem, pngBuffer, lastCode, outbox };
