const mongoose = require('mongoose');

const CATEGORIES = ['Seating', 'Tables', 'Storage', 'Sleeping', 'Electronics', 'Other'];
const CONDITIONS = ['Used - Fair', 'Used - Good', 'Used - Like New', 'Brand New'];
const AUCTION_DURATION_MS = 48 * 60 * 60 * 1000;
// Anti-sniping: a bid in the final 2 minutes pushes the end time out to 2 minutes from now,
// so nobody can win by bidding in the last second when others can't react.
const SNIPE_WINDOW_MS = 2 * 60 * 1000;
const DEPOSIT_WINDOW_MS = 24 * 60 * 60 * 1000;

// Deposit = 10% of the winning price, between KES 100 and KES 2,000.
function depositFor(price) {
    return Math.min(2000, Math.max(100, Math.round(price * 0.1)));
}

const itemSchema = new mongoose.Schema({
    seller: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    location: { type: String, required: true, trim: true, maxlength: 80 },
    category: { type: String, required: true, enum: CATEGORIES },
    condition: { type: String, required: true, enum: CONDITIONS },
    images: {
        type: [String],
        validate: [v => v.length >= 1 && v.length <= 6, 'Add between 1 and 6 photos'],
    },
    tradeIn: { type: Boolean, default: false },

    // Auction state
    startingPrice: { type: Number, required: true, min: 0 },
    price: { type: Number, required: true, min: 0 },          // current highest bid (or starting price)
    bidCount: { type: Number, default: 0 },
    highestBidder: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    expiresAt: { type: Date, required: true },
    status: { type: String, enum: ['active', 'sold', 'expired'], default: 'active' },
    winner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    closedAt: { type: Date, default: null },
    // After winning, the buyer pays a small M-Pesa deposit to confirm they'll collect.
    depositAmount: { type: Number, default: 0 },
    depositDueAt: { type: Date, default: null },
    depositPaid: { type: Boolean, default: false },
    views: { type: Number, default: 0 },
}, { timestamps: true });

itemSchema.index({ status: 1, expiresAt: 1 });
itemSchema.index({ status: 1, category: 1, createdAt: -1 });

// Smallest amount the next bid must reach: at least KES 50 or 5% more,
// whichever is bigger. Stops "KES 1 more" bidding wars.
function minNextBid(item) {
    if (item.bidCount === 0) return item.startingPrice > 0 ? item.startingPrice : 50;
    const step = Math.max(50, Math.ceil((item.price * 0.05) / 10) * 10);
    return item.price + step;
}

itemSchema.set('toJSON', {
    transform(doc, ret) {
        ret.minNextBid = minNextBid(ret);
        delete ret.__v;
        return ret;
    },
});
itemSchema.set('toObject', {
    transform(doc, ret) {
        ret.minNextBid = minNextBid(ret);
        return ret;
    },
});

const Item = mongoose.model('Item', itemSchema);
module.exports = Item;
module.exports.CATEGORIES = CATEGORIES;
module.exports.CONDITIONS = CONDITIONS;
module.exports.AUCTION_DURATION_MS = AUCTION_DURATION_MS;
module.exports.minNextBid = minNextBid;
module.exports.SNIPE_WINDOW_MS = SNIPE_WINDOW_MS;
module.exports.DEPOSIT_WINDOW_MS = DEPOSIT_WINDOW_MS;
module.exports.depositFor = depositFor;
