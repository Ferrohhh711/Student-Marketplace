// Fills a DEVELOPMENT database with a lived-in demo: students, live auctions,
// bidding wars, auctions about to end, a won item awaiting its deposit, and a chat.
// Run: npm run seed     (wipes the database first!)
const fs = require('fs/promises');
const path = require('path');
const mongoose = require('mongoose');
const env = require('./config/env');
const connectDB = require('./config/db');
const User = require('./models/User');
const Item = require('./models/Item');
const Bid = require('./models/Bid');
const Conversation = require('./models/Conversation');
const Message = require('./models/Message');
const Notification = require('./models/Notification');
const { saveImages, LOCAL_DIR } = require('./services/images');

if (env.isProd) {
    console.error('Refusing to seed: NODE_ENV is production and this script deletes data.');
    process.exit(1);
}

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const ASSETS = path.join(__dirname, 'seed-assets');

// [photo, name, category, condition, location, startingPrice, endsIn, seller, description, bids]
// bids: list of [bidderKey, amount]
const LISTINGS = [
    ['green-velvet-sofa', 'Emerald velvet sofa', 'Seating', 'Used - Like New', 'Kilimani', 14000, 7 * MIN, 'felix',
        'Three-seater in deep green velvet, solid wood legs. Bought last year, moving to Mombasa so it has to go.', [['mary', 14000], ['brian', 15000], ['achieng', 16000], ['mary', 16800]]],
    ['study-desk', 'Trestle study desk + mesh chair', 'Tables', 'Used - Good', 'Madaraka', 6500, 26 * MIN, 'achieng',
        'Desk is 140cm wide, fits a monitor and books with room to spare. Chair height adjusts. Picked up from Strathmore hostels.', [['brian', 6500], ['kevin', 6900]]],
    ['retro-fridge', 'Mint retro mini fridge', 'Electronics', 'Used - Good', 'Parklands', 9000, 3 * HOUR, 'kevin',
        '90 litres, freezer compartment, very quiet. The colour gets compliments.', [['mary', 9000]]],
    ['queen-bed', 'Upholstered queen bed + mattress', 'Sleeping', 'Used - Like New', 'Westlands', 22000, 11 * HOUR, 'felix',
        'Tufted headboard, 8-inch mattress (one year old, always with protector). Bench not included.', []],
    ['tan-leather-sofa', 'Tan leather three-seater', 'Seating', 'Used - Good', 'Lavington', 18000, 20 * HOUR, 'mary',
        'Genuine leather, a few honest marks on the left arm. Seriously comfortable.', [['kevin', 18000], ['brian', 19000]]],
    ['wardrobe', 'Two-door wooden wardrobe', 'Storage', 'Used - Fair', 'Kahawa Wendani', 7500, 28 * HOUR, 'brian',
        'Hanging rail and two shelves. Comes apart for transport, I can help load it.', []],
    ['yellow-armchair', 'Mustard reading armchair', 'Seating', 'Brand New', 'Kileleshwa', 8000, 31 * HOUR, 'achieng',
        'Wrong colour for my place, never actually sat in. Still has the tag.', [['felix', 8000]]],
    ['rust-bed', 'Pine bed frame, 4x6', 'Sleeping', 'Used - Good', 'Juja', 9500, 36 * HOUR, 'kevin',
        'Solid pine, slatted base. Bedding not included (sorry, it\'s too nice).', []],
    ['shelf-unit', 'Tall open shelving unit', 'Storage', 'Used - Like New', 'South B', 4500, 40 * HOUR, 'mary',
        'Five shelves, 180cm tall. Perfect for books or a small kitchen.', [['achieng', 4500]]],
    ['black-chair', 'Moulded dining chairs (set of 4)', 'Seating', 'Used - Good', 'Ngara', 6000, 44 * HOUR, 'brian',
        'Black shell seats on beech legs. Price is for all four.', []],
    ['side-table', 'Curved bedside table', 'Tables', 'Used - Like New', 'Kilimani', 3200, 46 * HOUR, 'felix',
        'Bent-wood cubby with a shelf. Holds your phone, books and late-night snacks.', []],
    ['bar-stool', 'Pale wood bar stool', 'Other', 'Used - Fair', 'Rongai', 1200, 47 * HOUR, 'kevin',
        'Kitchen counter height. A little wobbly, nothing a screwdriver can\'t fix.', []],
];

const USERS = {
    felix: { name: 'Felix Robinson', phone: '254712345678', location: 'Kilimani' },
    mary: { name: 'Mary Wanjiku', phone: '254700111222', location: 'Juja' },
    brian: { name: 'Brian Otieno', phone: '254711223344', location: 'Madaraka' },
    achieng: { name: 'Achieng Atieno', phone: '254722334455', location: 'Parklands' },
    kevin: { name: 'Kevin Mutua', phone: '254733445566', location: 'Rongai' },
};

async function photo(name) {
    const buffer = await fs.readFile(path.join(ASSETS, `${name}.jpg`));
    const [url] = await saveImages([{ buffer }]);
    return url;
}

async function seed() {
    await connectDB(env.MONGODB_URI);
    await mongoose.connection.db.dropDatabase();
    await fs.rm(LOCAL_DIR, { recursive: true, force: true }); // old local photos
    await Promise.all(mongoose.modelNames().map(n => mongoose.model(n).syncIndexes()));

    const users = {};
    for (const [key, u] of Object.entries(USERS)) users[key] = await User.create({ ...u, password: 'password123' });

    const now = Date.now();
    for (const [img, name, category, condition, location, startingPrice, endsIn, sellerKey, description, bids] of LISTINGS) {
        const createdAt = new Date(now + endsIn - Item.AUCTION_DURATION_MS);
        const item = await Item.create({
            seller: users[sellerKey]._id, name, category, condition, location, description, startingPrice,
            price: startingPrice, tradeIn: category === 'Seating' || category === 'Storage',
            images: [await photo(img)], expiresAt: new Date(now + endsIn), views: 20 + Math.floor(Math.random() * 180),
            createdAt,
        });
        let t = createdAt.getTime();
        for (const [bidderKey, amount] of bids) {
            t += Math.random() * (now - t) * 0.6;
            await Bid.create({ item: item._id, bidder: users[bidderKey]._id, amount, createdAt: new Date(t) });
        }
        if (bids.length) {
            const [lastKey, lastAmount] = bids[bids.length - 1];
            await Item.updateOne({ _id: item._id }, { price: lastAmount, bidCount: bids.length, highestBidder: users[lastKey]._id });
        }
    }

    // A finished auction Mary won: she has a deposit to pay.
    const won = await Item.create({
        seller: users.brian._id, name: 'Floor lamp + nightstand set', category: 'Other', condition: 'Used - Good',
        location: 'Madaraka', description: 'Bedside table with drawer and a warm-light lamp.', startingPrice: 2500,
        price: 3100, bidCount: 2, highestBidder: users.mary._id, winner: users.mary._id, status: 'sold',
        images: [await photo('bed-nightstand')], expiresAt: new Date(now - 2 * HOUR), closedAt: new Date(now - 2 * HOUR),
        depositAmount: Item.depositFor(3100), depositDueAt: new Date(now + 22 * HOUR),
    });
    await Bid.create([
        { item: won._id, bidder: users.kevin._id, amount: 2500, createdAt: new Date(now - 10 * HOUR) },
        { item: won._id, bidder: users.mary._id, amount: 3100, createdAt: new Date(now - 3 * HOUR) },
    ]);
    await Notification.create({ user: users.mary._id, type: 'won', item: won._id, link: `/items/${won._id}`,
        text: `You won ${won.name} for KES 3,100! Pay the KES ${won.depositAmount} deposit within 24 hours to secure it.` });

    // A conversation between Mary (buyer) and Felix (seller) about the velvet sofa.
    const sofa = await Item.findOne({ name: 'Emerald velvet sofa' });
    const convo = await Conversation.create({ item: sofa._id, buyer: users.mary._id, seller: users.felix._id });
    const chat = [
        ['mary', 'Hi! Does the sofa fit through a standard door? My place in Juja is small', 50],
        ['felix', 'Yes, the legs unscrew. It went through my hostel door no problem.', 44],
        ['mary', 'Perfect. Can I come see it Saturday morning?', 12],
    ];
    for (const [who, body, minsAgo] of chat) {
        await Message.create({ conversation: convo._id, sender: users[who]._id, body, createdAt: new Date(now - minsAgo * MIN) });
    }
    await Conversation.updateOne({ _id: convo._id }, {
        lastMessage: { body: chat[2][1], sender: users.mary._id, at: new Date(now - 12 * MIN) }, unreadSeller: 1,
    });
    await Notification.create({ user: users.mary._id, type: 'outbid', item: sofa._id, link: `/items/${sofa._id}`,
        text: 'You\'ve been outbid on Emerald velvet sofa. New price: KES 16,000', read: true });

    console.log(`Seeded ${LISTINGS.length + 1} auctions, ${Object.keys(USERS).length} users.`);
    console.log('Demo logins (password: password123):');
    for (const u of Object.values(USERS)) console.log(`  ${u.name.padEnd(16)} 0${u.phone.slice(3)}`);
    await mongoose.disconnect();
}

seed().catch(err => { console.error(err); process.exit(1); });
