// Photo uploads.
//
// Every photo is re-encoded with `sharp` before we store it. That does three jobs:
//  1. Proves it's a real image. A renamed .exe or HTML file fails to decode and is rejected.
//  2. Strips metadata. Phone photos carry EXIF data, often including GPS
//     coordinates of where they were taken — e.g. a student's hostel room.
//  3. Resizes and compresses to WebP, so pages load fast on mobile data.
//
// Storage: Cloudinary (a CDN) when configured, otherwise the local disk for development.
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const sharp = require('sharp');
const cloudinary = require('cloudinary').v2;
const env = require('../config/env');
const HttpError = require('../utils/httpError');

const LOCAL_DIR = path.join(__dirname, '..', '..', 'uploads');
const LOCAL_PREFIX = '/uploads/';

if (env.cloudinaryEnabled) {
    cloudinary.config({
        cloud_name: env.CLOUDINARY_CLOUD_NAME,
        api_key: env.CLOUDINARY_API_KEY,
        api_secret: env.CLOUDINARY_API_SECRET,
        secure: true,
    });
}
const CLOUDINARY_PREFIX = `https://res.cloudinary.com/${env.CLOUDINARY_CLOUD_NAME}/`;

async function processImage(buffer) {
    try {
        return await sharp(buffer, { limitInputPixels: 40_000_000 })
            .rotate() // apply the phone's orientation before metadata is dropped
            .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 82 })
            .toBuffer(); // sharp drops EXIF/GPS metadata by default
    } catch {
        throw new HttpError(400, 'One of the files is not a valid image');
    }
}

async function store(buffer) {
    if (env.cloudinaryEnabled) {
        return new Promise((resolve, reject) => {
            cloudinary.uploader.upload_stream({ folder: 'nairobi-auction', resource_type: 'image' }, (err, result) =>
                err ? reject(new HttpError(502, 'Image upload failed')) : resolve(result.secure_url)
            ).end(buffer);
        });
    }
    await fs.mkdir(LOCAL_DIR, { recursive: true });
    const name = `${crypto.randomBytes(16).toString('hex')}.webp`;
    await fs.writeFile(path.join(LOCAL_DIR, name), buffer);
    return LOCAL_PREFIX + name;
}

async function saveImages(files) {
    const urls = [];
    for (const file of files) urls.push(await store(await processImage(file.buffer)));
    return urls;
}

// Items may only reference photos that went through our upload pipeline —
// never arbitrary links (which could be tracking pixels or offensive content).
function isOurImageUrl(url) {
    if (env.cloudinaryEnabled && url.startsWith(CLOUDINARY_PREFIX)) return true;
    return /^\/uploads\/[a-f\d]{32}\.webp$/.test(url);
}

module.exports = { saveImages, isOurImageUrl, LOCAL_DIR };
