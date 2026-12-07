// Sends text messages (verification codes, auction alerts).
//
//  - africastalking: real SMS through Africa's Talking (Kenya's most common SMS gateway)
//  - console:        development — prints the message in the server terminal instead
// Tests read messages from `outbox` instead of sending anything.
const env = require('../config/env');

const outbox = [];

async function sendSms(phone, message) {
    if (env.isTest) { outbox.push({ phone, message }); return; }

    if (env.SMS_PROVIDER === 'console') {
        console.log(`\n[SMS to +${phone}] ${message}\n`);
        return;
    }

    const host = env.AT_USERNAME === 'sandbox' ? 'api.sandbox.africastalking.com' : 'api.africastalking.com';
    const body = new URLSearchParams({ username: env.AT_USERNAME, to: `+${phone}`, message });
    if (env.AT_SENDER_ID) body.set('from', env.AT_SENDER_ID);

    const res = await fetch(`https://${host}/version1/messaging`, {
        method: 'POST',
        headers: { apiKey: env.AT_API_KEY, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        signal: AbortSignal.timeout(10_000),
    });
    const data = await res.json().catch(() => ({}));
    const recipient = data?.SMSMessageData?.Recipients?.[0];
    if (!res.ok || !recipient || recipient.statusCode >= 300) {
        console.error('SMS failed:', res.status, recipient?.status || data);
        throw new Error('SMS delivery failed');
    }
}

module.exports = { sendSms, outbox };
