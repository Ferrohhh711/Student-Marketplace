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
    images: [{
        type: String   // Array of Cloudinary URLs for multiple photos
    }],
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

// Auto-expire: hook placeholder for future auto-expire logic
itemSchema.pre(/^find/, function () {
    // Could auto-update expired items here in the future
});

// Ensures JSON output includes the images array and keeps backward compat
itemSchema.methods.toJSON = function () {
    const obj = this.toObject();
    // If images array is empty but image string exists, populate images
    if ((!obj.images || obj.images.length === 0) && obj.image) {
        obj.images = [obj.image];
    }
    // If image is empty but images has entries, set image to first
    if (!obj.image && obj.images && obj.images.length > 0) {
        obj.image = obj.images[0];
    }
    return obj;
};

module.exports = mongoose.model('Item', itemSchema);
