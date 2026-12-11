// gate.js: The staging password gate and the "don't list this site" header, for when this server also serves the pages
// (Hosting=apigateway in template.yaml). With Hosting=cloudfront, two CloudFront Functions do the same job and this does nothing.
// It uses the same cookie and the same ?unlock= link, so switching between the two needs no change for visitors.
import { timingSafeEqual } from 'node:crypto';

const COOKIE = 'pcl_gate';
const MONTH_IN_SECONDS = 30 * 24 * 60 * 60;

// The paths the API answers (the same ones template.yaml sends to the API); everything else is a page
const API_PATHS = /^\/(orders|staff|case-products|phone-models|payment-methods|support|console-config)(\/|$)/;

// Compares two strings without leaking, through timing, how much of them matched
function same(a, b) {
    const left = Buffer.from(a);
    const right = Buffer.from(b);

    return left.length === right.length && timingSafeEqual(left, right);
}

// Returns the value of one cookie from the Cookie header, or null
function readCookie(header, name) {
    for (const part of (header ?? '').split(';')) {
        const index = part.indexOf('=');

        if (index !== -1 && part.slice(0, index).trim() === name) {
            return part.slice(index + 1).trim();
        }
    }

    return null;
}

// Middleware: runs before everything else in app.js
export function gate(req, res, next) {
    if (process.env.NOINDEX === 'true') {
        res.set('X-Robots-Tag', 'noindex, nofollow');
    }

    const secret = process.env.GATE_SECRET;

    // No secret means the gate is off (live). PayCools' callback must always get through, so it skips the gate too
    if (!secret || req.path.startsWith('/webhooks/')) {
        return next();
    }

    const cookie = readCookie(req.get('cookie'), COOKIE);

    if (cookie !== null && same(cookie, secret)) {
        return next();
    }

    const isApi = API_PATHS.test(req.path);

    // Visiting any page with ?unlock=<secret> sets the cookie, then drops the secret from the address
    if (!isApi && typeof req.query.unlock === 'string' && same(req.query.unlock, secret)) {
        // An array (even of one) matters on AWS: serverless-http then puts the cookie where API Gateway looks for it
        res.set('Set-Cookie', [`${COOKIE}=${secret}; Path=/; Max-Age=${MONTH_IN_SECONDS}; Secure; HttpOnly; SameSite=Lax`]);
        res.set('Cache-Control', 'no-store');

        // Collapsing leading slashes keeps "//other-site" from becoming a redirect to another website
        return res.redirect(302, req.path.replace(/^\/+/, '/'));
    }

    res.set('Cache-Control', 'no-store');

    if (isApi) {
        return res.status(403).json({ error: 'This site is not open yet.' });
    }

    return res.status(403).type('text/plain').send('This site is not open yet.');
}
