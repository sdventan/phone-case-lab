// console.js: Staff sign-in with Cognito managed login (Authorization Code + PKCE) and calls to the staff API
const SESSION_KEY = 'vclubStaff';
const SIGN_IN_KEY = 'vclubStaffSignIn';
const CALLBACK_PATH = '/console/callback.html';
const SIGN_OUT_PATH = '/console/';

let config = null;

// The Cognito domain and app client ID, from the server
async function getConfig() {
    if (!config) {
        const response = await fetch('/console-config');
        config = await response.json();
    }
    return config;
}

// ---------- Small helpers ----------

// Base64url is base64 that is safe in a URL: + becomes -, / becomes _, and no = padding
function base64url(bytes) {
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomString(byteCount) {
    return base64url(crypto.getRandomValues(new Uint8Array(byteCount)));
}

async function sha256(text) {
    return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

// Reads the middle part of a token for display only; the server, not this, decides who the user is
function readTokenPayload(token) {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), '=')));
}

function readJson(key) {
    try {
        return JSON.parse(sessionStorage.getItem(key));
    } catch {
        return null;
    }
}

// ---------- Sign in, callback, sign out ----------

// Sends the browser to Cognito's sign-in page, remembering where to come back to
export async function signIn() {
    const { cognitoDomain, clientId } = await getConfig();

    const verifier = randomString(64);
    const state = randomString(32);
    const challenge = base64url(await sha256(verifier));

    sessionStorage.setItem(SIGN_IN_KEY, JSON.stringify({
        verifier,
        state,
        returnTo: window.location.pathname + window.location.search
    }));

    const url = new URL(`${cognitoDomain}/oauth2/authorize`);
    url.search = new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        redirect_uri: window.location.origin + CALLBACK_PATH,
        scope: 'openid email',
        code_challenge_method: 'S256',
        code_challenge: challenge,
        state
    });

    window.location.href = url.toString();
}

// On callback.html: checks the state, trades the code for tokens, and returns where the user started
export async function finishSignIn() {
    const params = new URLSearchParams(window.location.search);
    const pending = readJson(SIGN_IN_KEY);
    sessionStorage.removeItem(SIGN_IN_KEY);

    if (params.get('error')) {
        throw new Error(params.get('error_description') ?? 'Sign-in was cancelled.');
    }

    // The state must be the one this tab made, so a fake return link cannot sign someone in
    if (!pending || !params.get('code') || params.get('state') !== pending.state) {
        throw new Error('This sign-in link is not valid. Please sign in again.');
    }

    const { cognitoDomain, clientId } = await getConfig();

    const response = await fetch(`${cognitoDomain}/oauth2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: clientId,
            code: params.get('code'),
            redirect_uri: window.location.origin + CALLBACK_PATH,
            code_verifier: pending.verifier
        })
    });

    if (!response.ok) {
        throw new Error('Could not finish signing in. Please try again.');
    }

    const tokens = await response.json();

    sessionStorage.setItem(SESSION_KEY, JSON.stringify({
        accessToken: tokens.access_token,
        idToken: tokens.id_token,
        // Treat the token as expired a minute early so a request never goes out with a token that just ran out
        expiresAt: Date.now() + (tokens.expires_in - 60) * 1000
    }));

    window.location.replace(pending.returnTo || SIGN_OUT_PATH);
}

// Clears the tokens and ends the Cognito session too
export async function signOut() {
    sessionStorage.removeItem(SESSION_KEY);
    const { cognitoDomain, clientId } = await getConfig();

    const url = new URL(`${cognitoDomain}/logout`);
    url.search = new URLSearchParams({ client_id: clientId, logout_uri: window.location.origin + SIGN_OUT_PATH });
    window.location.href = url.toString();
}

// Returns the saved session, or starts sign-in (and returns null) if there is none or it expired
export async function requireSession() {
    const session = readJson(SESSION_KEY);

    if (!session || Date.now() >= session.expiresAt) {
        sessionStorage.removeItem(SESSION_KEY);
        await signIn();
        return null;
    }

    return session;
}

// ---------- Staff API ----------

// Calls the staff API with the access token; signs in again on 401
// Returns { ok, status, data }
export async function staffApi(method, path, body) {
    const session = await requireSession();

    if (!session) {
        return { ok: false, status: 401, data: {} };
    }

    let response;

    try {
        response = await fetch(path, {
            method,
            headers: {
                'Authorization': `Bearer ${session.accessToken}`,
                ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
            },
            body: body === undefined ? undefined : JSON.stringify(body)
        });
    } catch {
        return { ok: false, status: 0, data: { error: 'Could not reach the server. Check your connection and try again.' } };
    }

    let data = {};

    try {
        data = await response.json();
    } catch {
        data = {};
    }

    // The token was rejected (for example it expired early): sign in again
    if (response.status === 401) {
        sessionStorage.removeItem(SESSION_KEY);
        await signIn();
    }

    return { ok: response.ok, status: response.status, data };
}

// ---------- Page header ----------

// Fills the header with who is signed in and their role; returns the role, or null if this account is not staff
export async function setUpHeader() {
    const session = await requireSession();

    if (!session) {
        return null;
    }

    document.querySelector('#sign-out').addEventListener('click', signOut);
    measureHeader();
    window.addEventListener('resize', measureHeader);

    const email = readTokenPayload(session.idToken).email ?? 'Staff member';
    const who = document.querySelector('#who');
    const me = await staffApi('GET', '/staff/me');

    if (!me.ok) {
        who.textContent = me.status === 403
            ? `${email} does not have staff access.`
            : (me.data.error ?? 'Could not check your access.');
        return null;
    }

    // The email, then the role as a small badge (phones show only the badge)
    const role = document.querySelector('#role');
    who.textContent = email;
    role.textContent = me.data.role === 'admin' ? 'Admin' : 'Employee';
    role.hidden = false;
    return me.data.role;
}

// The order page's case panel stays in view under the header, so the page needs the header's height
function measureHeader() {
    const header = document.querySelector('.site-header');
    document.documentElement.style.setProperty('--header-h', `${header.offsetHeight}px`);
}

// ---------- Display helpers for the staff pages ----------

// Lists error messages; textContent keeps text from the server from running as HTML
export function showErrors(list, messages) {
    list.replaceChildren();

    for (const message of messages) {
        const item = document.createElement('li');
        item.textContent = message;
        list.append(item);
    }

    list.hidden = messages.length === 0;
}

// Display names for order statuses (from the data dictionary)
export const STATUS_LABELS = {
    awaiting_payment: 'Awaiting Payment',
    paid: 'Paid',
    printing: 'Printing',
    print_failed: 'Print Failed',
    ready_for_pickup: 'Ready For Pickup',
    pickup_unclaimed: 'Pickup Unclaimed',
    awaiting_courier: 'Awaiting Courier',
    out_for_delivery: 'Out For Delivery',
    delivery_failed: 'Delivery Failed',
    order_completed: 'Order Completed',
    order_expired: 'Order Expired'
};

// Badge colors by family: blue (the badge's own color) for work to do, green for ready or done,
// red for problems, lilac for delivery, and grey for orders that are closed or not paid
const STATUS_TONES = {
    awaiting_payment: 'neutral',
    print_failed: 'danger',
    ready_for_pickup: 'success',
    pickup_unclaimed: 'danger',
    awaiting_courier: 'lilac',
    out_for_delivery: 'lilac',
    delivery_failed: 'danger',
    order_completed: 'success',
    order_expired: 'neutral'
};

// Puts a status's name and color on a badge element (a new one if none is given)
export function statusBadge(status, element = document.createElement('span')) {
    element.className = `badge ${STATUS_TONES[status] ?? ''}`.trim();
    element.textContent = STATUS_LABELS[status] ?? status;
    return element;
}

// Dates and times in the Philippines, where the business works
const dateTime = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' });

export function formatDateTime(value) {
    return value ? dateTime.format(new Date(value)) : '—';
}

const shortDate = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' });

// For example "Nov 26" (no year), for tight table columns
export function formatShortDate(value) {
    return shortDate.format(new Date(value));
}

const timeOnly = new Intl.DateTimeFormat('en-PH', { timeStyle: 'short', timeZone: 'Asia/Manila' });

// For example "2:14 PM"
export function formatTime(value) {
    return timeOnly.format(new Date(value));
}

// How long ago, short: "25m", "3h 10m", "2d 4h"
export function formatAge(value, now = Date.now()) {
    const minutes = Math.max(0, Math.floor((now - new Date(value).getTime()) / 60000));

    if (minutes < 60) {
        return `${minutes}m`;
    }

    const hours = Math.floor(minutes / 60);

    if (hours < 24) {
        return minutes % 60 === 0 ? `${hours}h` : `${hours}h ${minutes % 60}m`;
    }

    const days = Math.floor(hours / 24);
    return hours % 24 === 0 ? `${days}d` : `${days}d ${hours % 24}h`;
}
