// Live updates over WebSockets (socket.io).
//
// A normal web request is "ask, get answer, hang up". A WebSocket stays open,
// so the server can push news the moment it happens: a new bid, an outbid
// alert, a chat message. Each open connection joins "rooms":
//   item:<id>  — everyone currently looking at that item
//   user:<id>  — every device the signed-in user has open
// Sending to a room reaches everyone in it.
const { EventEmitter } = require('events');
const { Server } = require('socket.io');
const { parseCookie } = require('cookie');
const env = require('../config/env');
const { userFromToken, COOKIE } = require('../middleware/auth');

const bus = new EventEmitter(); // lets tests observe what would be pushed
let io = null;

function initRealtime(httpServer) {
    io = new Server(httpServer, {
        cors: { origin: env.clientOrigins, credentials: true },
        serveClient: false,
        maxHttpBufferSize: 10_000, // clients only send tiny "watch" messages
    });

    // Identify the user from the same httpOnly session cookie the API uses.
    // If anything goes wrong here, the visitor is simply treated as signed out.
    io.use(async (socket, next) => {
        try {
            const cookies = parseCookie(socket.handshake.headers.cookie || '');
            socket.data.user = await userFromToken(cookies[COOKIE]);
        } catch {
            socket.data.user = null;
        }
        next();
    });

    io.on('connection', socket => {
        const user = socket.data.user;
        if (user) socket.join(`user:${user._id}`);

        socket.on('watch', itemId => {
            if (typeof itemId === 'string' && /^[a-f\d]{24}$/i.test(itemId) && socket.rooms.size < 20) {
                socket.join(`item:${itemId}`);
            }
        });
        socket.on('unwatch', itemId => {
            if (typeof itemId === 'string') socket.leave(`item:${itemId}`);
        });
    });
    return io;
}

function toItem(itemId, event, data) {
    bus.emit(event, { room: `item:${itemId}`, data });
    io?.to(`item:${itemId}`).emit(event, data);
}

function toUser(userId, event, data) {
    bus.emit(event, { room: `user:${userId}`, data });
    io?.to(`user:${userId}`).emit(event, data);
}

// Public site-wide events (e.g. the homepage "live bids" ticker). Never put private data here.
function toAll(event, data) {
    bus.emit(event, { room: '*', data });
    io?.emit(event, data);
}

module.exports = { initRealtime, toItem, toUser, toAll, bus };
