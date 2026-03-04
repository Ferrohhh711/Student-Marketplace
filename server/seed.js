// seed.js — Populate the database with sample items
// Run: node server/seed.js

require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const connectDB = require('./config/db');
const User = require('./models/User');
const Item = require('./models/Item');
const Bid = require('./models/Bid');

const AUCTION_DURATION_MS = 48 * 60 * 60 * 1000;

async function seed() {
    await connectDB();

    // Clear existing data
    await User.deleteMany({});
    await Item.deleteMany({});
    await Bid.deleteMany({});
    console.log('🗑️  Cleared existing data');

    // Create a demo seller
    const seller = await User.create({
        name: 'Felix Robinson',
        phone: '254712345678',
        password: 'password123',
        location: 'Westlands, Nairobi'
    });
    console.log(`👤 Created seller: ${seller.name} (${seller.phone})`);

    // Create a demo buyer
    const buyer = await User.create({
        name: 'Mary Wanjiku',
        phone: '254700111222',
        password: 'password123',
        location: 'Juja, Kiambu'
    });
    console.log(`👤 Created buyer: ${buyer.name} (${buyer.phone})`);

    // Seed items
    const items = await Item.create([
        {
            seller: seller._id,
            name: 'Modern Couch',
            description: 'Comfortable 3-seater couch in great condition. Perfect for a student apartment.',
            location: 'Westlands, Nairobi',
            price: 5000,
            startingPrice: 5000,
            category: 'Seating',
            condition: 'Used - Good',
            tradeIn: true,
            image: 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=400',
            expiresAt: new Date(Date.now() + AUCTION_DURATION_MS),
            status: 'active'
        },
        {
            seller: seller._id,
            name: 'Queen Size Bed',
            description: 'Solid wood queen bed frame with mattress. Moving out so selling cheap.',
            location: 'Juja (JKUAT Area)',
            price: 12000,
            startingPrice: 12000,
            category: 'Sleeping',
            condition: 'Used - Like New',
            tradeIn: false,
            image: 'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?w=400',
            expiresAt: new Date(Date.now() + AUCTION_DURATION_MS),
            status: 'active'
        },
        {
            seller: buyer._id,
            name: 'Study Desk',
            description: 'Clean wooden study desk with drawer. Great for exam prep!',
            location: 'South B, Nairobi',
            price: 3500,
            startingPrice: 3500,
            category: 'Tables',
            condition: 'Used - Good',
            tradeIn: true,
            image: 'https://images.unsplash.com/photo-1518455027359-f3f8164ba6bd?w=400',
            expiresAt: new Date(Date.now() + AUCTION_DURATION_MS),
            status: 'active'
        },
        {
            seller: seller._id,
            name: 'Bookshelf Unit',
            description: '4-tier bookshelf. Sturdy and well-maintained.',
            location: 'Kilimani, Nairobi',
            price: 2500,
            startingPrice: 2500,
            category: 'Storage',
            condition: 'Used - Good',
            tradeIn: false,
            image: 'https://images.unsplash.com/photo-1507842217343-583bb7270b66?w=400',
            expiresAt: new Date(Date.now() + AUCTION_DURATION_MS),
            status: 'active'
        },
        {
            seller: buyer._id,
            name: 'Mini Fridge',
            description: 'Small dorm fridge, works perfectly. Great for keeping drinks cold.',
            location: 'Rongai, Kajiado',
            price: 8000,
            startingPrice: 8000,
            category: 'Electronics',
            condition: 'Used - Like New',
            tradeIn: false,
            image: 'https://images.unsplash.com/photo-1571175443880-49e1d25b2bc5?w=400',
            expiresAt: new Date(Date.now() + AUCTION_DURATION_MS),
            status: 'active'
        },
        {
            seller: seller._id,
            name: 'Office Chair',
            description: 'Ergonomic rolling office chair. Adjustable height.',
            location: 'CBD, Nairobi',
            price: 4500,
            startingPrice: 4500,
            category: 'Seating',
            condition: 'Used - Good',
            tradeIn: true,
            image: 'https://images.unsplash.com/photo-1592078615290-033ee584e267?w=400',
            expiresAt: new Date(Date.now() + AUCTION_DURATION_MS),
            status: 'active'
        }
    ]);

    console.log(`📦 Created ${items.length} items`);

    // Add some sample bids
    const bid1 = await Bid.create({
        item: items[0]._id,
        bidder: buyer._id,
        amount: 5500
    });
    await Item.findByIdAndUpdate(items[0]._id, { price: 5500 });

    const bid2 = await Bid.create({
        item: items[1]._id,
        bidder: buyer._id,
        amount: 12500
    });
    await Item.findByIdAndUpdate(items[1]._id, { price: 12500 });

    console.log('🔨 Created sample bids');

    console.log('\n✅ Seed complete! Demo accounts:');
    console.log('   Seller: 254712345678 / password123');
    console.log('   Buyer:  254700111222 / password123');

    await mongoose.disconnect();
    process.exit(0);
}

seed().catch(err => {
    console.error('❌ Seed failed:', err);
    process.exit(1);
});
