// M-Pesa STK Push (the "enter your M-Pesa PIN" prompt that pops up on the phone).
//
// Flow:
//  1. We ask Safaricom to prompt the buyer's phone for a set amount.
//  2. The buyer enters their PIN (or cancels).
//  3. Safaricom calls our callback URL with the result.
//
// Money rule: never trust the callback alone. Anyone on the internet can POST
// to a URL. So we (a) hide a secret in the callback URL, (b) only accept results
// for payments we actually started, with the exact amount, and (c) with Daraja,
// ask Safaricom directly ("query") to confirm before marking anything paid.
//
// Providers:
//  - daraja: the real Safaricom API (sandbox or production)
//  - mock:   development/tests. Pretends the buyer approved after a short delay.
const env = require('../config/env');

const BASE = env.MPESA_ENV === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke';
let cachedToken = { value: null, expiresAt: 0 };

async function accessToken() {
    if (cachedToken.value && Date.now() < cachedToken.expiresAt) return cachedToken.value;
    const auth = Buffer.from(`${env.MPESA_CONSUMER_KEY}:${env.MPESA_CONSUMER_SECRET}`).toString('base64');
    const res = await fetch(`${BASE}/oauth/v1/generate?grant_type=client_credentials`, {
        headers: { Authorization: `Basic ${auth}` }, signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Daraja auth failed (${res.status})`);
    const data = await res.json();
    cachedToken = { value: data.access_token, expiresAt: Date.now() + (Number(data.expires_in) - 60) * 1000 };
    return cachedToken.value;
}

// Daraja wants the timestamp in Kenyan time: YYYYMMDDHHmmss
function timestamp() {
    const eat = new Date(Date.now() + 3 * 60 * 60 * 1000);
    return eat.toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
}

async function darajaCall(path, body) {
    const res = await fetch(`${BASE}${path}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, data };
}

function credentials() {
    const ts = timestamp();
    const password = Buffer.from(`${env.MPESA_SHORTCODE}${env.MPESA_PASSKEY}${ts}`).toString('base64');
    return { BusinessShortCode: env.MPESA_SHORTCODE, Password: password, Timestamp: ts };
}

const mockPending = new Map();
let mockCounter = 0;

async function stkPush({ phone, amount, reference, description }) {
    if (env.MPESA_PROVIDER === 'mock') {
        const id = `ws_CO_MOCK_${Date.now()}_${++mockCounter}`;
        mockPending.set(id, { amount, phone });
        return { checkoutRequestId: id, merchantRequestId: `MOCK-${mockCounter}` };
    }
    const { ok, data } = await darajaCall('/mpesa/stkpush/v1/processrequest', {
        ...credentials(),
        TransactionType: 'CustomerPayBillOnline',
        Amount: amount,
        PartyA: phone,
        PartyB: env.MPESA_SHORTCODE,
        PhoneNumber: phone,
        CallBackURL: `${env.PUBLIC_URL}/api/payments/mpesa/callback/${env.MPESA_CALLBACK_SECRET}`,
        AccountReference: reference.slice(0, 12),
        TransactionDesc: description.slice(0, 13),
    });
    if (!ok || data.ResponseCode !== '0') {
        console.error('STK push failed:', data.errorMessage || data.ResponseDescription || data);
        throw new Error('Could not start M-Pesa payment');
    }
    return { checkoutRequestId: data.CheckoutRequestID, merchantRequestId: data.MerchantRequestID };
}

// Ask Safaricom for the definitive result of a payment. Returns the ResultCode (0 = paid).
async function confirm(checkoutRequestId) {
    if (env.MPESA_PROVIDER === 'mock') return mockPending.has(checkoutRequestId) ? 0 : 1;
    const { data } = await darajaCall('/mpesa/stkpushquery/v1/query', { ...credentials(), CheckoutRequestID: checkoutRequestId });
    return data.ResultCode === undefined ? null : Number(data.ResultCode);
}

// Builds a callback body exactly like Safaricom's, for the mock and tests.
function mockCallbackBody(checkoutRequestId, { resultCode = 0, amount, phone } = {}) {
    const p = mockPending.get(checkoutRequestId) || {};
    const callback = {
        MerchantRequestID: 'MOCK', CheckoutRequestID: checkoutRequestId,
        ResultCode: resultCode, ResultDesc: resultCode === 0 ? 'The service request is processed successfully.' : 'Request cancelled by user',
    };
    if (resultCode === 0) {
        callback.CallbackMetadata = { Item: [
            { Name: 'Amount', Value: amount ?? p.amount },
            { Name: 'MpesaReceiptNumber', Value: `MOCK${Math.random().toString(36).slice(2, 10).toUpperCase()}` },
            { Name: 'PhoneNumber', Value: Number(phone ?? p.phone) },
        ] };
    }
    return { Body: { stkCallback: callback } };
}

module.exports = { stkPush, confirm, mockCallbackBody };
