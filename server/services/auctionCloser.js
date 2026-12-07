// Closes auctions whose time is up.
//
// Every 30 seconds: each finished auction becomes `sold` (highest bidder wins
// and gets 24h to commit to collecting) or `expired` (no bids). Winner, seller
// and anyone watching the item are told immediately. It also handles winners
// whose 24 hours ran out (see handover.js).
const Item = require('../models/Item');
const { notify } = require('./notify');
const { toItem } = require('./realtime');
const { winnerTerms, processOverdueCommitments } = require('./handover');

async function closeOne(item, now) {
    const sold = item.bidCount > 0;
    const update = sold
        ? { status: 'sold', winner: item.highestBidder, closedAt: now, ...winnerTerms(item.price, now, false) }
        : { status: 'expired', closedAt: now };

    // Conditional update: if two server copies run the closer at once, only one wins.
    const res = await Item.updateOne({ _id: item._id, status: 'active', expiresAt: { $lte: now } }, { $set: update });
    if (res.modifiedCount === 0) return null;

    const link = `/items/${item._id}`;
    toItem(item._id, 'closed', { _id: item._id, status: update.status, price: item.price });
    const tasks = [];
    if (sold) {
        const price = `KES ${item.price.toLocaleString()}`;
        tasks.push(notify(item.highestBidder, { type: 'won', item: item._id, link,
            text: `You won ${item.name} for ${price}! Confirm within 24 hours that you'll collect it.` }));
        tasks.push(notify(item.seller, { type: 'sold', item: item._id, link,
            text: `${item.name} sold for ${price}. We'll tell you as soon as the buyer confirms.` }));
    } else {
        tasks.push(notify(item.seller, { type: 'expired', item: item._id, link,
            text: `${item.name} ended with no bids. Try relisting with a lower starting price.` }));
    }
    await Promise.allSettled(tasks);
    return update.status;
}

async function closeDueAuctions(now = new Date()) {
    const due = await Item.find({ status: 'active', expiresAt: { $lte: now } }).limit(200);
    const counts = { sold: 0, expired: 0 };
    for (const item of due) {
        const status = await closeOne(item, now);
        if (status) counts[status] += 1;
    }
    counts.lapsed = await processOverdueCommitments(now);
    return counts;
}

function startAuctionCloser(intervalMs = 30_000) {
    const tick = () => closeDueAuctions().catch(err => console.error('Auction closer failed:', err.message));
    tick();
    const timer = setInterval(tick, intervalMs);
    timer.unref();
    return () => clearInterval(timer);
}

module.exports = { closeDueAuctions, startAuctionCloser };
