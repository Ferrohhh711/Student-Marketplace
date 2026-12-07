// Fills a DEVELOPMENT database with demo users and auctions.
// Run: npm run seed     (wipes users, items and bids first!)
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const sharp = require('sharp');
const mongoose = require('mongoose');
const env = require('./config/env');
const connectDB = require('./config/db');
const User = require('./models/User');
const Item = require('./models/Item');
const Bid = require('./models/Bid');
const { LOCAL_DIR } = require('./services/images');

if (env.isProd) {
    console.error('Refusing to seed: NODE_ENV is production and this script deletes data.');
    process.exit(1);
}

const HOUR = 60 * 60 * 1000;

// Placeholder photo: a soft two-colour gradient, stored like a real upload.
async function placeholder(from, to) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900">
      <defs><radialGradient id="g" cx="30%" cy="25%" r="90%">
        <stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></radialGradient></defs>
      <rect width="100%" height="100%" fill="url(#g)"/></svg>`;
    await fs.mkdir(LOCAL_DIR, { recursive: true });
    const name = `${crypto.randomBytes(16).toString('hex')}.webp`;
    await sharp(Buffer.from(svg)).webp({ quality: 80 }).toFile(path.join(LOCAL_DIR, name));
    return `/uploads/${name}`;
}

const demoItems = [
    ['Three-seater couch', 'Seating', 'Used - Good', 'Westlands', 5000, 46, ['#ff9a62', '#7a1fa2'], 'Grey fabric, very comfy, fits a bedsitter. Moving out end of month.'],
    ['Queen bed with mattress', 'Sleeping', 'Used - Like New', 'Madaraka', 12000, 30, ['#ffd166', '#ef476f'], 'Solid mvule frame, 8-inch mattress, one year old.'],
    ['Study desk + chair', 'Tables', 'Used - Good', 'Juja', 3500, 3, ['#06d6a0', '#118ab2'], 'Perfect for revision season. Small scratch on one leg.'],
    ['Metal wardrobe', 'Storage', 'Used - Fair', 'Kahawa Wendani', 2500, 20, ['#a0c4ff', '#3a0ca3'], 'Two doors, hanging rail and 3 shelves.'],
    ['Mini fridge', 'Electronics', 'Used - Good', 'Parklands', 9000, 1, ['#caffbf', '#2a9d8f'], '90 litres, works perfectly, quiet.'],
    ['Bean bag', 'Seating', 'Brand New', 'Kilimani', 2200, 40, ['#ffadad', '#d00000'], 'Never used, still in packaging.'],
];

async function seed() {
    await connectDB(env.MONGODB_URI);
    await Promise.all([User.deleteMany({}), Item.deleteMany({}), Bid.deleteMany({})]);

    const [seller, buyer] = await User.create([
        { name: 'Felix Robinson', phone: '254712345678', password: 'password123', location: 'Westlands' },
        { name: 'Mary Wanjiku', phone: '254700111222', password: 'password123', location: 'Juja' },
    ]);

    for (const [name, category, condition, location, startingPrice, hoursLeft, colours, description] of demoItems) {
        const item = await Item.create({
            seller: seller._id, name, category, condition, location, description, startingPrice,
            price: startingPrice, tradeIn: category === 'Seating',
            images: [await placeholder(...colours)],
            expiresAt: new Date(Date.now() + hoursLeft * HOUR),
        });
        if (startingPrice >= 5000) {
            const amount = startingPrice + 500;
            await Bid.create({ item: item._id, bidder: buyer._id, amount });
            await Item.updateOne({ _id: item._id }, { price: amount, bidCount: 1, highestBidder: buyer._id });
        }
    }

    console.log(`Seeded ${demoItems.length} auctions.`);
    console.log('Demo logins (password: password123):  seller 0712345678  |  buyer 0700111222');
    await mongoose.disconnect();
}

seed().catch(err => { console.error(err); process.exit(1); });
