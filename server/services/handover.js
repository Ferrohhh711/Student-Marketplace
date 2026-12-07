// What happens after an auction is won: the "handover".
//
//   won ──(winner commits within 24h)──▶ committed ──(seller marks collected)──▶ done
//    │                                        │
//    │ no commit in time / winner backs out   │ seller reports a no-show
//    ▼                                        ▼
//   strike for the winner, then offer the item to the runner-up at their own best bid.
//   Runner-ups ("second chance") can decline freely: they didn't win outright.
//   When nobody is left, the item ends unsold.
//
// Every state change is a conditional update ("only if it's still in the state I
// expect"), so two things happening at once (e.g. the closer and a button press)
// can't both apply.
const Item = require('../models/Item');
const Bid = require('../models/Bid');
const User = require('../models/User');
const { notify } = require('./notify');
const { toItem } = require('./realtime');

const { COMMIT_WINDOW_MS, commitFeeFor } = Item;
const kes = n => `KES ${n.toLocaleString()}`;
const link = item => `/items/${item._id}`;

// Terms for a new winner (the original or a runner-up).
function winnerTerms(price, now, secondChance) {
    return {
        commitDueAt: new Date(now.getTime() + COMMIT_WINDOW_MS),
        committedAt: null,
        commitFee: commitFeeFor(price),
        secondChance,
    };
}

async function addStrike(userId, item, reason) {
    const user = await User.findByIdAndUpdate(
        userId, { $push: { strikes: { item: item._id, reason, at: new Date() } } }, { returnDocument: 'after' }
    );
    if (!user) return;
    const blocked = !user.canBid();
    await notify(userId, {
        type: 'strike', item: item._id, link: link(item),
        text: blocked
            ? `You didn't follow through on ${item.name}. That's your second strike, so bidding is paused for now.`
            : `You didn't follow through on ${item.name}. That's a strike. One more within 6 months pauses your bidding.`,
    });
}

// Offer the item to the best remaining bidder, or end it unsold.
async function offerToNext(item, now = new Date()) {
    const skip = new Set(item.passedOver.map(String));
    const bids = await Bid.find({ item: item._id }).sort({ amount: -1, createdAt: 1 }).populate('bidder', 'strikes');
    const next = bids.find(b => b.bidder && !skip.has(String(b.bidder._id)) && b.bidder.canBid());

    if (!next) {
        const res = await Item.updateOne(
            { _id: item._id, status: 'sold', winner: item.winner },
            { $set: { status: 'expired', winner: null, commitDueAt: null } }
        );
        if (res.modifiedCount) {
            toItem(item._id, 'closed', { _id: item._id, status: 'expired' });
            await notify(item.seller, { type: 'expired', item: item._id, link: link(item),
                text: `No other bidders could take ${item.name}. Relist it whenever you're ready.` }).catch(() => {});
        }
        return null;
    }

    const res = await Item.updateOne(
        { _id: item._id, status: 'sold', winner: item.winner },
        { $set: { winner: next.bidder._id, highestBidder: next.bidder._id, price: next.amount, ...winnerTerms(next.amount, now, true) } }
    );
    if (!res.modifiedCount) return null;
    toItem(item._id, 'closed', { _id: item._id, status: 'sold' });
    await Promise.allSettled([
        notify(next.bidder._id, { type: 'second-chance', item: item._id, link: link(item),
            text: `Second chance! ${item.name} is yours for your bid of ${kes(next.amount)} if you confirm within 24 hours.` }),
        notify(item.seller, { type: 'sold', item: item._id, link: link(item),
            text: `The winner of ${item.name} fell through, so we've offered it to the runner-up at ${kes(next.amount)}.` }),
    ]);
    return next.bidder._id;
}

// The current winner is out. `strike` is false for runner-ups declining a second chance.
async function dropWinner(item, reason, { strike }) {
    const res = await Item.updateOne(
        { _id: item._id, status: 'sold', winner: item.winner, collectedAt: null },
        { $addToSet: { passedOver: item.winner } }
    );
    if (!res.modifiedCount) return false;
    if (strike) await addStrike(item.winner, item, reason);
    const fresh = await Item.findById(item._id);
    await offerToNext(fresh);
    return true;
}

// Winner confirms they'll collect. Returns the updated item, or null if it was too late.
async function commit(itemId, userId, now = new Date()) {
    const item = await Item.findOneAndUpdate(
        { _id: itemId, status: 'sold', winner: userId, committedAt: null, commitDueAt: { $gt: now } },
        { $set: { committedAt: now } },
        { returnDocument: 'after' }
    );
    if (!item) return null;
    toItem(item._id, 'closed', { _id: item._id, status: 'sold' });
    await notify(item.seller, { type: 'committed', item: item._id, link: link(item),
        text: `The buyer confirmed they'll collect ${item.name} (${kes(item.price)}). Arrange pickup in Messages.` }).catch(() => {});
    return item;
}

// Run by the closer: winners whose 24 hours ran out without committing.
async function processOverdueCommitments(now = new Date()) {
    const overdue = await Item.find({ status: 'sold', committedAt: null, commitDueAt: { $lte: now } }).limit(200);
    let count = 0;
    for (const item of overdue) {
        if (await dropWinner(item, 'no-confirm', { strike: !item.secondChance })) count += 1;
    }
    return count;
}

module.exports = { winnerTerms, commit, dropWinner, offerToNext, processOverdueCommitments };
