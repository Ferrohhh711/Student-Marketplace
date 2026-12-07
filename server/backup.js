// Saves a full copy of a database to a file on THIS computer.
// The free MongoDB Atlas tier has no automatic backups, so run this regularly:
//
//   MONGODB_URI="<your Atlas connection string>" npm run backup
//
// Files go to ~/Mnada-backups/ and are readable only by you (they contain
// phone numbers and password hashes, so never share or commit them).
const fs = require('fs');
const os = require('os');
const path = require('path');
const mongoose = require('mongoose');
const { EJSON } = require('bson');

async function backup() {
    const uri = process.env.MONGODB_URI;
    if (!uri) { console.error('Set MONGODB_URI first.'); process.exit(1); }
    await mongoose.connect(uri);
    const db = mongoose.connection.db;
    const out = { exportedAt: new Date(), database: db.databaseName, collections: {} };
    for (const { name } of await db.listCollections().toArray()) {
        out.collections[name] = await db.collection(name).find().toArray();
    }
    const dir = path.join(os.homedir(), 'Mnada-backups');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const file = path.join(dir, `mnada-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    // EJSON keeps MongoDB types (ids, dates) exact, so the backup can be restored faithfully.
    fs.writeFileSync(file, EJSON.stringify(out, { relaxed: false }), { mode: 0o600 });
    const counts = Object.entries(out.collections).map(([k, v]) => `${k}: ${v.length}`).join(', ');
    console.log(`Saved ${file}\n${counts}`);
    await mongoose.disconnect();
}

backup().catch(err => { console.error('Backup failed:', err.message); process.exit(1); });
