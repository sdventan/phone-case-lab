// expirySweep.js: When an order's 15 minute hold has expired: the order expires, the checkout session closes, and the stock is released back into inventory (FR10, FR13, BR3, BR5)
import { pool } from './db.js';
import { closeCheckoutSession } from './payments.js';
import { PaycoolsError } from './paycools.js';
import { markOrderPaid } from './webhooks.js';
import { sendConfirmationEmail, sendExpiryEmail } from './email.js';

const MAX_ATTEMPTS = 3;
const BATCH_SIZE = 100;

// Expires one overdue order in its own transaction
// With early: true, it ends an order before its hold is over, but only when all 3 payment attempts are used
// (the customer chose to start a new order), so the held case goes back into stock right away.
// Results: expired, reconciled, skipped, paid_waiting, provider_unavailable, tries_left
async function expireOneOrder(orderKey, { early = false } = {}) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        // Lock the order and check again because it may have changed since the list was read
        // SKIP LOCKED: if a payment or webhook is working on this order right now, leave it for the next sweep
        const orderResult = await client.query(`
            SELECT order_key, product_id FROM customer_order
            WHERE order_key = $1 AND status = 'awaiting_payment'
                AND ($2 OR hold_created_at <= NOW() - INTERVAL '15 minutes')
            FOR UPDATE SKIP LOCKED
        `, [orderKey, early]);

        const order = orderResult.rows[0];

        if (!order) {
            await client.query('ROLLBACK');
            return 'skipped';
        }

        // The latest attempt shows how many attempts were used and whether one is still open
        const lastResult = await client.query(`
            SELECT payment_id, attempt_number, status, provider_checkout_id FROM payment
            WHERE order_key = $1
            ORDER BY attempt_number DESC
            LIMIT 1
        `, [orderKey]);

        const last = lastResult.rows[0] ?? null;

        // An early end is only for an order whose payment attempts are all used
        if (early && (!last || last.attempt_number < MAX_ATTEMPTS)) {
            await client.query('ROLLBACK');
            return 'tries_left';
        }

        // Close an unpaid checkout so the customer cannot pay for an expired order
        if (last && last.status === 'pending') {
            if (last.provider_checkout_id) {
                const closed = await closeCheckoutSession(last.provider_checkout_id);

                // The customer is paying right now: leave the order for the next sweep (BR7)
                if (closed.result === 'in_progress') {
                    await client.query('ROLLBACK');
                    return 'paid_waiting';
                }

                // The customer paid but the callback never arrived, so complete the order from PayCools' record (FR13, FR14)
                if (closed.result === 'already_paid') {

                    // Without the transaction ID the order cannot be completed, so leave it for the callback
                    if (!closed.transactionId) {
                        await client.query('ROLLBACK');
                        return 'paid_waiting';
                    }

                    await markOrderPaid(client, {
                        paymentId: last.payment_id,
                        orderKey: order.order_key,
                        productId: order.product_id,
                        providerPaymentId: closed.transactionId,
                        note: 'Payment confirmed by the expiry sweep because the callback did not arrive.'
                    });

                    await client.query('COMMIT');
                    return 'reconciled';
                }
            }

            await client.query(`
                UPDATE payment
                SET status = 'failed', failure_reason = 'checkout_expired', completed_at = NOW()
                WHERE payment_id = $1
            `, [last.payment_id]);
        }

        // Record why the order expired (FR10)
        const attemptsUsedUp = last !== null && last.attempt_number >= MAX_ATTEMPTS;
        const reason = attemptsUsedUp ? 'payment_attempts_used_up' : 'hold_timer_expired';
        const note = early
            ? 'All 3 payment attempts used. The customer started a new order, so the case was released early.'
            : attemptsUsedUp ? 'All 3 payment attempts used and the hold timer expired.' : 'Hold timer expired.';

        await client.query(`
            UPDATE customer_order
            SET status = 'order_expired', expired_at = NOW(), expiry_reason = $2
            WHERE order_key = $1
        `, [order.order_key, reason]);

        await client.query('UPDATE inventory SET units_held = units_held - 1, updated_at = NOW() WHERE product_id = $1', [order.product_id]);

        await client.query(`
            INSERT INTO order_status_history (order_key, from_status, to_status, changed_by_type, note)
            VALUES ($1, 'awaiting_payment', 'order_expired', 'system', $2)
        `, [order.order_key, note]);

        await client.query('COMMIT');
        return 'expired';

    } catch (err) {
        await client.query('ROLLBACK');

        // If PayCools had a problem, keep the order as it is and try again on the next sweep
        if (err instanceof PaycoolsError) {
            console.error(`Expiry sweep: could not close checkout for order ${orderKey}: ${err.message}`);
            return 'provider_unavailable';
        }
        throw err;

    } finally {
        client.release();
    }
}

// Ends an order whose 3 payment attempts are used, before its hold is over (POST /orders/:orderKey/release).
// An open checkout is closed first; if PayCools shows the customer already paid, the order is completed instead.
// Results: expired, reconciled, skipped, paid_waiting, provider_unavailable, tries_left
export async function releaseUsedUpOrder(orderKey) {
    const result = await expireOneOrder(orderKey, { early: true });

    if (result === 'reconciled') {
        await sendConfirmationEmail(orderKey);
    }

    if (result === 'expired') {
        await sendExpiryEmail(orderKey);
    }

    return result;
}

// Finds overdue orders, expires each one, and returns how many orders ended in each result
export async function expireOverdueHolds() {
    const overdue = await pool.query(`
        SELECT order_key FROM customer_order
        WHERE status = 'awaiting_payment' AND hold_created_at <= NOW() - INTERVAL '15 minutes'
        ORDER BY order_key
        LIMIT $1
    `, [BATCH_SIZE]);

    const counts = { expired: 0, reconciled: 0, skipped: 0, paid_waiting: 0, provider_unavailable: 0 };

    for (const row of overdue.rows) {
        const result = await expireOneOrder(row.order_key);
        counts[result]++;

        // A reconciled order is now paid, so the customer gets the confirmation email too
        if (result === 'reconciled') {
            await sendConfirmationEmail(row.order_key);
        }

        // An expired order gets the order expired notice (BR16)
        if (result === 'expired') {
            await sendExpiryEmail(row.order_key);
        }
    }

    return counts;
}