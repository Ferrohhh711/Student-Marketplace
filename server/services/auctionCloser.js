// Closes auctions whose time is up.
//
// Before, nothing ever ended an auction: expired items stayed "active" forever.
// Now every 30 seconds we mark them `sold` (if there were bids — the highest
// bidder becomes the winner) or `expired` (no bids).
const Item = require('../models/Item');

async function closeDueAuctions(now = new Date()) {
    const due = { status: 'active', expiresAt: { $lte: now } };
    const sold = await Item.updateMany(
        { ...due, bidCount: { $gt: 0 } },
        [{ $set: { status: 'sold', winner: '$highestBidder', closedAt: now } }],
        { updatePipeline: true }
    );
    const expired = await Item.updateMany(
        { ...due, bidCount: 0 },
        { $set: { status: 'expired', closedAt: now } }
    );
    return { sold: sold.modifiedCount, expired: expired.modifiedCount };
}

function startAuctionCloser(intervalMs = 30_000) {
    const tick = () => closeDueAuctions().catch(err => console.error('Auction closer failed:', err.message));
    tick();
    const timer = setInterval(tick, intervalMs);
    timer.unref();
    return () => clearInterval(timer);
}

module.exports = { closeDueAuctions, startAuctionCloser };
