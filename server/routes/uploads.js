const express = require('express');
const multer = require('multer');
const { requireAuth } = require('../middleware/auth');
const { limits } = require('../middleware/security');
const { saveImages } = require('../services/images');
const HttpError = require('../utils/httpError');

const router = express.Router();

// Photos arrive as normal file uploads (multipart), not giant base64 strings in JSON.
// Files stay in memory (max 8 MB each, 6 per request) until sharp has checked them.
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024, files: 6 },
});

router.post('/', requireAuth, limits.uploads, upload.array('photos', 6), async (req, res) => {
    if (!req.files?.length) throw new HttpError(400, 'Attach at least one photo');
    const urls = await saveImages(req.files);
    res.status(201).json({ urls });
});

module.exports = router;
