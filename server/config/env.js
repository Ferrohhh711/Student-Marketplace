// Loads and validates environment variables once, at startup.
// If something required is missing or weak, the server refuses to start —
// far better than discovering it in production when someone logs in.
require('dotenv').config({ quiet: true });
const { z } = require('zod');

const schema = z.object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(5000),
    MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
    // The JWT secret signs every login session. Short secrets can be brute-forced.
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    // Comma-separated list of web origins allowed to call the API with cookies.
    CLIENT_ORIGINS: z.string().default('http://localhost:5173,http://localhost:5000'),
    // Number of proxies in front of the app (e.g. 1 on Render/Railway). Needed so
    // rate limiting sees the real visitor IP instead of the proxy's.
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
    CLOUDINARY_API_KEY: z.string().optional().default(''),
    CLOUDINARY_API_SECRET: z.string().optional().default(''),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
    console.error('Invalid environment configuration:');
    for (const issue of parsed.error.issues) console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
    process.exit(1);
}

const env = parsed.data;
env.isProd = env.NODE_ENV === 'production';
env.isTest = env.NODE_ENV === 'test';
env.clientOrigins = env.CLIENT_ORIGINS.split(',').map(s => s.trim()).filter(Boolean);
env.cloudinaryEnabled = Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);

module.exports = env;
