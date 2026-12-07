const mongoose = require('mongoose');

// Reject unknown fields in queries instead of silently ignoring them.
mongoose.set('strictQuery', true);

async function connectDB(uri) {
    await mongoose.connect(uri);
    console.log(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
}

module.exports = connectDB;
