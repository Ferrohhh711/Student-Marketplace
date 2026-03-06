const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, 'Name is required'],
        trim: true,
        maxlength: 100
    },
    phone: {
        type: String,
        required: [true, 'Phone number is required'],
        unique: true,
        trim: true,
        match: [/^254\d{9}$/, 'Phone must be in format 254XXXXXXXXX']
    },
    password: {
        type: String,
        required: [true, 'Password is required'],
        minlength: 6,
        select: false  // Don't return password by default in queries
    },
    location: {
        type: String,
        trim: true,
        default: ''
    },
    favorites: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Item'
    }]
}, {
    timestamps: true  // adds createdAt and updatedAt
});

// Hash password before saving
// 📚 CONCEPT: Mongoose "middleware" — code that runs automatically before certain operations.
// pre('save') runs before every .save() or .create(). We use it to hash passwords
// so we never store plain text passwords in the database.
// In Mongoose 9.x, async middleware doesn't use next() — just return or throw.
userSchema.pre('save', async function () {
    if (!this.isModified('password')) return;
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
});

// Compare entered password with hashed password
userSchema.methods.matchPassword = async function (enteredPassword) {
    return await bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model('User', userSchema);
