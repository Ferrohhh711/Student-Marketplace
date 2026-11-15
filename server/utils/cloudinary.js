// =============================================
// cloudinary.js — Image Upload Helper
// Uses Cloudinary's free tier for CDN-hosted images
// =============================================
// 📚 CONCEPT: Base64 images stored in MongoDB are BAD because:
// 1. They bloat your database (a single image = ~500KB of text)
// 2. They slow down API responses
// 3. No image optimization or resizing
// Cloudinary solves all of this: upload once → get a fast CDN URL

const cloudinary = require('cloudinary').v2;

// Configure with env vars
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
});

/**
 * Upload a base64 image string to Cloudinary
 * @param {string} base64String - The data URL (e.g., "data:image/jpeg;base64,...")
 * @returns {Promise<{url: string, publicId: string}>}
 */
async function uploadImage(base64String) {
    // If it's already a URL (not base64), just return it
    if (!base64String.startsWith('data:')) {
        return { url: base64String, publicId: null };
    }

    try {
        const result = await cloudinary.uploader.upload(base64String, {
            folder: 'nairobi-auction',
            // Auto-optimize: Cloudinary will serve the best format/quality
            transformation: [
                { width: 800, crop: 'limit' },       // Max width 800px
                { quality: 'auto', fetch_format: 'auto' }  // Auto quality & format
            ]
        });
        return {
            url: result.secure_url,
            publicId: result.public_id
        };
    } catch (err) {
        console.error('Cloudinary upload failed:', err.message);
        throw new Error('Image upload failed');
    }
}

/**
 * Upload multiple base64 images
 * @param {string[]} images - Array of base64 data URLs
 * @param {number} maxCount - Maximum number of images (default 4)
 * @returns {Promise<string[]>} Array of Cloudinary URLs
 */
async function uploadMultipleImages(images, maxCount = 4) {
    const toUpload = images.slice(0, maxCount);
    const results = await Promise.all(toUpload.map(img => uploadImage(img)));
    return results.map(r => r.url);
}

/**
 * Delete an image from Cloudinary by its public ID
 * @param {string} publicId
 */
async function deleteImage(publicId) {
    if (!publicId) return;
    try {
        await cloudinary.uploader.destroy(publicId);
    } catch (err) {
        console.error('Cloudinary delete failed:', err.message);
    }
}

/**
 * Check if Cloudinary is configured
 */
function isConfigured() {
    return !!(process.env.CLOUDINARY_CLOUD_NAME &&
        process.env.CLOUDINARY_API_KEY &&
        process.env.CLOUDINARY_API_SECRET);
}

module.exports = { uploadImage, uploadMultipleImages, deleteImage, isConfigured };
