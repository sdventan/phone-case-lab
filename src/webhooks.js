// webhooks.js: Verifies PayCools payment callbacks and turns a paid checkout into a paid order (FR14, FR15, NFR1)
import 'dotenv/config';
import { createHash, timingSafeEqual, randomInt } from 'node:crypto';
import { pool } from './db.js';
import { buildSignString, pesosToCentavos } from './paycools.js';

const PAYCOOLS_SECRET = process.env.PAYCOOLS_SECRET_KEY;

// Confirmation codes skip characters that look similar so customers can read them easily
const CONFIRMATION_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CONFIRMATION_LENGTH = 8;

// Checks a PayCools callback's sign: SHA-1 of the sorted key=value string plus &secret=<secret key> (NFR1)
// VERIFY that numbers such as amount are signed exactly as JSON gives them (for example 59900)
export function verifyPaycoolsSignature(body) {
    if (!PAYCOOLS_SECRET || !body || typeof body.sign !== 'string') {
        return false;
    }

    const expected = createHash('sha1').update(`${buildSignString(body)}&secret=${PAYCOOLS_SECRET}`, 'utf8').digest('hex');
    const expectedBuffer = Buffer.from(expected);
    const receivedBuffer = Buffer.from(body.sign.toLowerCase());

    return expectedBuffer.length === receivedBuffer.length && timingSafeEqual(expectedBuffer, receivedBuffer);
}

// Creates the customer-facing order ID
function makeOrderId(orderKey) {
    // PCL for Phone Case Lab; orders paid before the rename keep their VC- IDs
    return `PCL-${String(orderKey).padStart(6, '0')}`;
}

// Creates a random confirmation code
function makeConfirmationNumber() {
    let code = '';
    for (let i = 0; i < CONFIRMATION_LENGTH; i++) {
        code += CONFIRMATION_CHARS[randomInt(CONFIRMATION_CHARS.length)];
    }
    return code;
}

async function markProcessed(client, eventId, paymentId) {
    await client.query('UPDATE webhook_event SET payment_id = $2, processed_at = NOW() WHERE event_id = $1', [eventId, paymentId]);
}

// Turns the held order into a sale after payment succeeds (FR14, FR15)
// Used by the webhook, and by the expiry sweep when the webhook never arrived
// The caller must have started a transaction and locked the order row
export async function markOrderPaid(client, { paymentId, orderKey, productId, providerPaymentId, note }) {
    await client.query(`
        UPDATE payment
        SET status = 'succeeded', provider_payment_id = $2, failure_reason = NULL, completed_at = NOW()
        WHERE payment_id = $1
    `, [paymentId, providerPaymentId]);

    await client.query(`
        UPDATE customer_order
        SET status = 'paid', paid_at = NOW(), order_id = $2, confirmation_number = $3
        WHERE order_key = $1
    `, [orderKey, makeOrderId(orderKey), makeConfirmationNumber()]);

    await client.query(`
        UPDATE inventory
        SET units_on_hand = units_on_hand - 1, units_held = units_held - 1, updated_at = NOW()
        WHERE product_id = $1
    `, [productId]);

    await client.query(`
        INSERT INTO order_status_history (order_key, from_status, to_status, changed_by_type, note)
        VALUES ($1, 'awaiting_payment', 'paid', 'system', $2)
    `, [orderKey, note]);
}

// Processes one verified PayCools checkout callback only once (FR14, FR15)
// Results: invalid, duplicate, ignored, unmatched, amount_mismatch, already_closed, paid
export async function handlePaycoolsCallback(body) {
    const { eventName, transactionId, checkoutId } = body ?? {};

    if (typeof eventName !== 'string' || typeof transactionId !== 'string' || typeof checkoutId !== 'string') {
        return { result: 'invalid' };
    }

    // PayCools callbacks have no event ID, so the event name and transaction ID together identify one callback
    const eventId = `${eventName}:${transactionId}`;
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        // Save the callback, and skip it if the same one already arrived
        const saved = await client.query(`
            INSERT INTO webhook_event (event_id, event_type, payload)
            VALUES ($1, $2, $3)
            ON CONFLICT (event_id) DO NOTHING
            RETURNING event_id
        `, [eventId, eventName, body]);

        if (saved.rows.length === 0) {
            await client.query('ROLLBACK');
            return { result: 'duplicate' };
        }

        // Only a completed payment changes an order; failed payments are kept and marked processed
        if (eventName !== 'checkout.payment.success' || !['COMPLETE', 'COMPLETED'].includes(body.transactionStatus)) {
            await markProcessed(client, eventId, null);
            await client.query('COMMIT');
            return { result: 'ignored' };
        }

        // Find the payment attempt that owns this checkout
        const paymentResult = await client.query(
            'SELECT payment_id, order_key, status, amount FROM payment WHERE provider_checkout_id = $1',
            [checkoutId]
        );
        const payment = paymentResult.rows[0];

        if (!payment) {
            console.error(`PayCools callback ${eventId}: no payment attempt found for checkout ${checkoutId}`);
            await markProcessed(client, eventId, null);
            await client.query('COMMIT');
            return { result: 'unmatched' };
        }

        // The amount paid must be the attempt's price in centavos
        if (body.amount !== pesosToCentavos(payment.amount)) {
            console.error(`PayCools callback ${eventId}: amount ${body.amount} does not match order ${payment.order_key}. Needs review.`);
            await markProcessed(client, eventId, payment.payment_id);
            await client.query('COMMIT');
            return { result: 'amount_mismatch' };
        }

        // Lock the order
        const orderResult = await client.query('SELECT order_key, status, product_id FROM customer_order WHERE order_key = $1 FOR UPDATE', [payment.order_key]);
        const order = orderResult.rows[0];

        // The order is no longer waiting for payment, for example it expired or the sweep already completed it
        if (order.status !== 'awaiting_payment') {
            if (payment.status !== 'succeeded') {
                console.error(`PayCools callback ${eventId}: order ${order.order_key} is ${order.status}, but checkout ${checkoutId} was paid. Refund needed.`);
            }
            await markProcessed(client, eventId, payment.payment_id);
            await client.query('COMMIT');
            return { result: 'already_closed' };
        }

        // Turn the hold on the order into a sale (FR14)
        await markOrderPaid(client, {
            paymentId: payment.payment_id,
            orderKey: order.order_key,
            productId: order.product_id,
            providerPaymentId: transactionId,
            note: 'Payment confirmed by PayCools.'
        });

        // Record the channel the customer actually used, for example qrph or bpi
        if (typeof body.channelCode === 'string' && body.channelCode !== '') {
            await client.query('UPDATE payment SET method = $2 WHERE payment_id = $1', [payment.payment_id, body.channelCode.toLowerCase().slice(0, 20)]);
        }

        await markProcessed(client, eventId, payment.payment_id);
        await client.query('COMMIT');

        return { result: 'paid', orderKey: order.order_key };

    } catch (err) {
        await client.query('ROLLBACK');
        throw err;

    } finally {
        client.release();
    }
}