// orderToken.js: Creates and hashes a secret token that proves a customer owns an order
import { randomBytes, createHash } from 'node:crypto';

// Returns a new random token for the customer (won't be stored in the database)
export function createOrderToken() {
    return randomBytes(32).toString('base64url');
}

// Returns the SHA-256 hash of a token (stored in the database)
export function hashOrderToken(token) {
    return createHash('sha256').update(token).digest('hex');
}