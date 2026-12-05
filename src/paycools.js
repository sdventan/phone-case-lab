// paycools.js: The app's only connection to the PayCools checkout API
// Lines marked VERIFY are details to confirm against the PayCools UAT environment
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { createSign } from 'node:crypto';

const API_BASE = process.env.PAYCOOLS_API_BASE;
const APP_ID = process.env.PAYCOOLS_APP_ID;
const PRIVATE_KEY_PATH = process.env.PAYCOOLS_PRIVATE_KEY_PATH;
// On AWS the key's text comes from Parameter Store instead of a file (see secrets.js)
const PRIVATE_KEY_TEXT = process.env.PAYCOOLS_PRIVATE_KEY;
const REQUEST_TIMEOUT_MS = 10 * 1000;

// PayCools puts its own result code in every response; 1000 means success
const SUCCESS_CODE = 1000;

// An error from PayCools, with the HTTP status and PayCools' result code
export class PaycoolsError extends Error {
    constructor(message, status, code) {
        super(message);
        this.name = 'PaycoolsError';

        // HTTP status from PayCools, or null if PayCools could not be reached
        this.status = status;

        // PayCools result code (for example 1003 = request sign is invalid), or a short text code
        this.code = code;
    }
}

// Turns a string peso amount from the database into whole centavos (PayCools amounts are in centavos)
export function pesosToCentavos(pesos) {
    return Math.round(Number(pesos) * 100);
}

// Builds the text PayCools signs: drop sign and empty values, sort the keys A to Z, and join them as key=value&key=value
// Used for requests here, and for checking callbacks later
export function buildSignString(fields) {
    return Object.keys(fields)
        .filter((key) => key !== 'sign' && fields[key] !== null && fields[key] !== undefined && fields[key] !== '')
        .sort()
        .map((key) => `${key}=${fields[key]}`)
        .join('&');
}

// Gets the private key once, the first time it is needed: its text on AWS, or the key file on your laptop
let privateKey = null;

function loadPrivateKey() {
    if (privateKey === null) {
        privateKey = PRIVATE_KEY_TEXT || readFileSync(PRIVATE_KEY_PATH, 'utf8');
    }
    return privateKey;
}

// Sends one signed request to PayCools and returns the "data" part of the response
async function paycoolsRequest(path, param) {
    if (!API_BASE || !APP_ID || !(PRIVATE_KEY_TEXT || PRIVATE_KEY_PATH)) {
        throw new PaycoolsError('PAYCOOLS_API_BASE, PAYCOOLS_APP_ID, and PAYCOOLS_PRIVATE_KEY_PATH (or PAYCOOLS_PRIVATE_KEY) must be set.', null, 'not_configured');
    }

    // param is sent as one JSON string, and the signature covers that exact string
    const paramJson = JSON.stringify(param);

    // The signature covers appId and param (confirmed against PayCools UAT)
    const signString = buildSignString({ appId: APP_ID, param: paramJson });
    const sign = createSign('RSA-SHA256').update(signString, 'utf8').sign(loadPrivateKey(), 'base64');

    let response;

    try {
        response = await fetch(`${API_BASE}${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            body: JSON.stringify({ appId: APP_ID, sign, param: paramJson }),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
        });

    } catch (err) {
        // PayCools never answered, for example a network failure or a timeout
        throw new PaycoolsError(`Could not reach PayCools: ${err.message}`, null, 'unreachable');
    }

    // Read the body as JSON, but keep going with an empty object if it is not JSON
    let json = {};

    try {
        json = await response.json();
    } catch {
        json = {};
    }

    if (!response.ok || json.code !== SUCCESS_CODE) {
        throw new PaycoolsError(json.message ?? `PayCools returned HTTP ${response.status}.`, response.status, json.code ?? 'unknown');
    }

    return json.data ?? {};
}

// Creates a hosted checkout page for one payment attempt
// Returns { checkoutId, checkoutUrl, status, expiresTime }
export async function createCheckout({ mchOrderId, amountCentavos, itemName, sku, customer, expireSeconds, notifyUrl, redirectUrl, channelTypeList }) {
    const data = await paycoolsRequest('/api/v2/checkout/generate', {
        mchOrderId,
        currency: 'PHP',
        settlementCurrency: 'PHP',
        countryCode: 'PH',
        customerName: customer.name,
        email: customer.email,
        mobile: customer.mobile,
        amount: amountCentavos,
        expireSeconds,
        notifyUrl,
        redirectUrl,
        language: 'EN',
        // Opens the checkout page on the payment type the customer chose (undefined leaves it out)
        channelTypeList,
        goodsDetails: [{ name: itemName, price: amountCentavos, quantity: 1, sku }]
    });

    return {
        checkoutId: data.checkoutId,
        checkoutUrl: data.checkoutUrl,
        status: data.status,
        expiresTime: data.expiresTime
    };
}

// Looks up a checkout and returns PayCools' data: checkoutId, status, expiresTime, and transactionList
export async function queryCheckout(checkoutId) {
    return paycoolsRequest('/api/v2/checkout/query', { checkoutId });
}

// Closes a checkout so it can no longer be paid
export async function closeCheckout(checkoutId) {
    return paycoolsRequest('/api/v2/checkout/close', { checkoutId });
}

// The docs use both COMPLETE and COMPLETED for a successful payment
const PAID_STATUSES = ['COMPLETE', 'COMPLETED'];

// Returns the checkout's successful transaction, or null if it has not been paid
export function findPaidTransaction(checkout) {
    return (checkout.transactionList ?? []).find((t) => PAID_STATUSES.includes(t.transactionStatus)) ?? null;
}

// True if the customer is in the middle of paying, for example inside their banking app
export function hasPendingTransaction(checkout) {
    return (checkout.transactionList ?? []).some((t) => t.transactionStatus === 'PENDING');
}

// Turns a phone number into the format PayCools accepts: 09XXXXXXXXX, or + and the country code
// Example: "+63 917 555 0100" becomes "+639175550100"
export function toPaycoolsMobile(phone) {
    const digits = phone.replace(/[\s-]/g, '');

    // 639XXXXXXXXX without the plus sign
    if (/^639\d{9}$/.test(digits)) {
        return `+${digits}`;
    }

    // 9XXXXXXXXX without the leading 0
    if (/^9\d{9}$/.test(digits)) {
        return `0${digits}`;
    }

    // Already 09XXXXXXXXX or +<country code><number>; anything else is sent as typed and PayCools will reject it (1009)
    return digits;
}

// Lists the payment channels this merchant can use right now (doc 9.1)
// Returns [{ channelType, channelCode, countryCode, currency }, ...]
export async function listChannels() {
    const data = await paycoolsRequest('/api/v2/checkout/channel', { countryCode: 'PH' });
    return data.list ?? [];
}
