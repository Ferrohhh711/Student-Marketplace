// Entry point: connect to the database, start the auction closer, then listen.
const http = require('http');
const mongoose = require('mongoose');
const env = require('./config/env');
const connectDB = require('./config/db');
const app = require('./app');
const { startAuctionCloser } = require('./services/auctionCloser');
const { initRealtime } = require('./services/realtime');

async function main() {
    await connectDB(env.MONGODB_URI);
    const stopCloser = startAuctionCloser();
    const server = http.createServer(app);
    initRealtime(server);
    server.listen(env.PORT, () => {
        console.log(`Nairobi Auction API on http://localhost:${env.PORT} (${env.NODE_ENV})`);
    });

    // Finish in-flight requests before exiting when the host restarts us.
    const shutdown = signal => {
        console.log(`${signal} received, shutting down`);
        stopCloser();
        server.close(() => mongoose.disconnect().then(() => process.exit(0)));
        setTimeout(() => process.exit(1), 10_000).unref();
    };
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
}

main().catch(err => {
    console.error('Failed to start:', err.message);
    process.exit(1);
});
