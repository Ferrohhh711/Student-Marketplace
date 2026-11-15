const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { protect } = require('../middleware/auth');

const router = express.Router();

// Generate JWT
const generateToken = (id) => {
    return jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '30d' });
};

// POST /api/auth/register
router.post('/register', async (req, res) => {
    try {
        const { name, phone, password, location } = req.body;

        // Check if user exists
        const existingUser = await User.findOne({ phone });
        if (existingUser) {
            return res.status(400).json({ message: 'User with this phone already exists' });
        }

        const user = await User.create({ name, phone, password, location });

        res.status(201).json({
            _id: user._id,
            name: user.name,
            phone: user.phone,
            location: user.location,
            token: generateToken(user._id)
        });
    } catch (err) {
        if (err.name === 'ValidationError') {
            const messages = Object.values(err.errors).map(e => e.message);
            return res.status(400).json({ message: messages.join(', ') });
        }
        res.status(500).json({ message: 'Server error' });
    }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
    try {
        const { phone, password } = req.body;

        const user = await User.findOne({ phone }).select('+password');
        if (!user) {
            return res.status(401).json({ message: 'Invalid phone number or password' });
        }

        const isMatch = await user.matchPassword(password);
        if (!isMatch) {
            return res.status(401).json({ message: 'Invalid phone number or password' });
        }

        res.json({
            _id: user._id,
            name: user.name,
            phone: user.phone,
            location: user.location,
            token: generateToken(user._id)
        });
    } catch (err) {
        res.status(500).json({ message: 'Server error' });
    }
});

// GET /api/auth/me — get current user profile
router.get('/me', protect, async (req, res) => {
    res.json({
        _id: req.user._id,
        name: req.user.name,
        phone: req.user.phone,
        location: req.user.location,
        favorites: req.user.favorites,
        createdAt: req.user.createdAt
    });
});

// PUT /api/auth/profile — update own profile (auth required)
router.put('/profile', protect, async (req, res) => {
    try {
        const { name, location } = req.body;
        const updates = {};
        if (name) updates.name = name.trim();
        if (location) updates.location = location.trim();

        const user = await User.findByIdAndUpdate(req.user._id, updates, {
            new: true,
            runValidators: true
        });

        res.json({
            _id: user._id,
            name: user.name,
            phone: user.phone,
            location: user.location,
            createdAt: user.createdAt
        });
    } catch (err) {
        res.status(500).json({ message: 'Server error' });
    }
});

// GET /api/auth/user/:id — public user profile
router.get('/user/:id', async (req, res) => {
    try {
        const user = await User.findById(req.params.id).select('name location createdAt');
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }
        res.json(user);
    } catch (err) {
        res.status(500).json({ message: 'Server error' });
    }
});

module.exports = router;
