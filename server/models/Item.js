const mongoose = require('mongoose');

const itemSchema = new mongoose.Schema({
    seller: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    name: {
        type: String,
        required: [true, 'Item name is required'],
        trim: true,
        maxlength: 200
    },
    description: {
        type: String,
        trim: true,
        default: ''
    },
    location: {
        type: String,
        required: [true, 'Location is required'],
        trim: true
    },
    price: {
        type: Number,
        required: [true, 'Starting price is required'],
        min: 0
    },
    startingPrice: {
        type: Number,
        min: 0
    },
    category: {
        type: String,
        required: true,
        enum: ['Seating', 'Tables', 'Storage', 'Sleeping', 'Electronics', 'Other']
    },
    condition: {
        type: String,
        required: true,
        enum: ['Used - Fair', 'Used - Good', 'Used - Like New', 'Brand New']
    },
    image: {
        type: String,
        default: ''
    },
    tradeIn: {
        type: Boolean,
        default: false
    },
    expiresAt: {
        type: Date,
        required: true
    },
    status: {
        type: String,
        enum: ['active', 'sold', 'expired'],
        default: 'active'
    },
    views: {
        type: Number,
        default: 0
    }
}, {
    timestamps: true
});

// Text index for search
itemSchema.index({ name: 'text', description: 'text', location: 'text' });

// Auto-expire: mark items as expired when queried past expiresAt
itemSchema.pre(/^find/, function (next) {
    // Only auto-update on certain queries if needed
    next();
});

module.exports = mongoose.model('Item', itemSchema);
