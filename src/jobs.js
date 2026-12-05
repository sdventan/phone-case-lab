// jobs.js: The three scheduled jobs. server.js runs them on timers on your laptop;
// on AWS, EventBridge schedules run them through lambda.js. Both use this same code.
import { expireOverdueHolds } from './expirySweep.js';
import { retryConfirmationEmails } from './email.js';
import { markUnclaimedPickups } from './pickupCheck.js';

// Every minute: expire holds older than 15 minutes, after checking PayCools for payments still on their way (BR5, BR7, E12)
export async function runSweep() {
    try {
        const counts = await expireOverdueHolds();

        if (counts.expired > 0) {
            console.log(`Expiry sweep expired: ${counts.expired} order(s).`);
        }

        if (counts.reconciled > 0) {
            console.log(`Expiry sweep: completed ${counts.reconciled} paid order(s) whose payment callback did not arrive.`);
        }

        if (counts.paid_waiting > 0) {
            console.log(`Expiry sweep: ${counts.paid_waiting} order(s) have a payment still being processed. Will check again next sweep.`);
        }

        if (counts.provider_unavailable > 0) {
            console.log(`Expiry sweep: PayCools could not be reached for ${counts.provider_unavailable} order(s). Will retry next sweep.`);
        }

    } catch (err) {
        console.error('Expiry sweep failed:', err);
    }
}

// Every 15 minutes: resend confirmation emails that failed (E14)
export async function runEmailRetry() {
    try {
        const counts = await retryConfirmationEmails();

        if (counts.sent > 0) {
            console.log(`Email retry: sent ${counts.sent} confirmation email(s).`);
        }

        if (counts.failed > 0) {
            console.log(`Email retry: ${counts.failed} confirmation email(s) still failing. Will retry in 15 minutes.`);
        }

    } catch (err) {
        console.error('Email retry failed:', err);
    }
}

// Once a day: mark pickup orders older than 7 days after print complete as Pickup Unclaimed (FR22, BR8)
export async function runPickupCheck() {
    try {
        const marked = await markUnclaimedPickups();

        if (marked.length > 0) {
            console.log(`Pickup check: marked ${marked.length} order(s) as Pickup Unclaimed.`);
        }

    } catch (err) {
        console.error('Pickup check failed:', err);
    }
}
