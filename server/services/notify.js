// Creates an in-app notification and pushes it live to the user's open devices.
const Notification = require('../models/Notification');
const { toUser } = require('./realtime');

async function notify(userId, { type, text, item, link = '' }) {
    const n = await Notification.create({ user: userId, type, text, item, link });
    toUser(userId, 'notification', n.toJSON());
    return n;
}

module.exports = { notify };
