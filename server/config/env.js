// Loads and validates environment variables once, at startup.
// If something required is missing or weak, the server refuses to start —
// far better than discovering it in production when someone logs in.
require('dotenv').config({ quiet: true });
const { z } = require('zod');

const schema = z.object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(5050),
    MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
    // The JWT secret signs every login session. Short secrets can be brute-forced.
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    // Comma-separated list of web origins allowed to call the API with cookies.
    CLIENT_ORIGINS: z.string().default('http://localhost:5173,http://localhost:5050'),
    // Number of proxies in front of the app (e.g. 1 on Render/Railway). Needed so
    // rate limiting sees the real visitor IP instead of the proxy's.
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
    CLOUDINARY_API_KEY: z.string().optional().default(''),
    CLOUDINARY_API_SECRET: z.string().optional().default(''),

    // SMS for phone verification codes. `console` prints codes to the terminal (development only).
    SMS_PROVIDER: z.enum(['console', 'africastalking']).default('console'),
    AT_USERNAME: z.string().optional().default(''),   // 'sandbox' while testing
    AT_API_KEY: z.string().optional().default(''),
    AT_SENDER_ID: z.string().optional().default(''),  // optional branded sender name

    // How winners commit to collecting: `confirm` (a button, free) or `fee` (pay a small
    // M-Pesa commitment fee; needs a registered business with a Till/Paybill).
    COMMITMENT_MODE: z.enum(['confirm', 'fee']).default('confirm'),

    // M-Pesa (Safaricom Daraja). `mock` simulates payments locally.
    MPESA_PROVIDER: z.enum(['mock', 'daraja']).default('mock'),
    MPESA_ENV: z.enum(['sandbox', 'production']).default('sandbox'),
    MPESA_CONSUMER_KEY: z.string().optional().default(''),
    MPESA_CONSUMER_SECRET: z.string().optional().default(''),
    MPESA_SHORTCODE: z.string().optional().default(''),
    MPESA_PASSKEY: z.string().optional().default(''),
    // Public https address Safaricom calls back when a payment completes, e.g. https://mnada.co.ke
    PUBLIC_URL: z.string().optional().default(''),
    // Random secret embedded in the callback URL so only Safaricom (who we gave it to) can hit it.
    MPESA_CALLBACK_SECRET: z.string().optional().default(''),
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
// Fail fast if production is missing real SMS / payment configuration.
if (env.isProd) {
    const problems = [];
    if (env.SMS_PROVIDER !== 'africastalking' || !env.AT_USERNAME || !env.AT_API_KEY) problems.push('Africa\'s Talking SMS is not configured');
    if (env.COMMITMENT_MODE === 'fee' && env.MPESA_PROVIDER !== 'daraja') problems.push('Commitment fees need MPESA_PROVIDER=daraja');
    if (!(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET)) problems.push('Cloudinary is not configured (server disks on free hosting are wiped on restart)');
    if (problems.length) { console.error('Production config errors:\n  - ' + problems.join('\n  - ')); process.exit(1); }
}
if (env.MPESA_PROVIDER === 'daraja') {
    const missing = ['MPESA_CONSUMER_KEY', 'MPESA_CONSUMER_SECRET', 'MPESA_SHORTCODE', 'MPESA_PASSKEY', 'PUBLIC_URL', 'MPESA_CALLBACK_SECRET'].filter(k => !env[k]);
    if (missing.length) { console.error('M-Pesa is enabled but missing: ' + missing.join(', ')); process.exit(1); }
    if (env.MPESA_CALLBACK_SECRET.length < 24) { console.error('MPESA_CALLBACK_SECRET must be at least 24 characters'); process.exit(1); }
}
env.cloudinaryEnabled = Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);

module.exports = env;
