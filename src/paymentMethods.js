// paymentMethods.js: The payment types the customer can choose in Form 4, from PayCools' channel list (FR7, FR12)
import { listChannels } from './paycools.js';

// The only PayCools channel types we offer, in the order Form 4 shows them, with friendly names
const LABELS = {
    QR: 'QR Ph (scan with any banking or e-wallet app)',
    ONLINE_BANKING: 'Online banking'
};

// Everything else PayCools offers is left out, including types it adds later:
// - e-wallets (EWALLET): the e-wallet checkout kept failing, so the business dropped it (QR Ph still works from e-wallet apps)
// - cards (CARD): the business does not accept card payments online
// - over-the-counter payments (OTC) can take hours to clear, longer than the 15-minute hold
// The payment route only accepts types from this list, so a left-out type is refused even if someone sends it
const OFFERED_TYPES = Object.keys(LABELS);

// Ask PayCools at most every 10 minutes
const CACHE_MS = 10 * 60 * 1000;
let cache = { methods: null, fetchedAt: 0 };

// Returns [{ type, label }, ...] in a fixed, friendly order
// Throws a PaycoolsError if PayCools cannot be reached and nothing is cached yet
export async function getPaymentMethods() {
    if (cache.methods && Date.now() - cache.fetchedAt < CACHE_MS) {
        return cache.methods;
    }

    // Our types that PayCools has open right now, in the order of LABELS
    const channels = await listChannels();
    const open = new Set(channels.map((channel) => channel.channelType));
    const methods = OFFERED_TYPES
        .filter((type) => open.has(type))
        .map((type) => ({ type, label: LABELS[type] }));
    cache = { methods, fetchedAt: Date.now() };

    return methods;
}
