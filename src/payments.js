// payments.js: Starts payment attempts for an order with PayCools checkouts (FR7, FR12, FR13, BR3)
import 'dotenv/config';
import { pool } from './db.js';
import { createCheckout, queryCheckout, closeCheckout, findPaidTransaction, hasPendingTransaction, toPaycoolsMobile, pesosToCentavos, PaycoolsError } from './paycools.js';

// One payment attempt is one checkout (up to 3 per order)
const MAX_ATTEMPTS = 3;
const RETURN_URL = process.env.PAYMENT_RETURN_URL;

// Where PayCools sends payment notifications
const NOTIFY_URL = process.env.PAYCOOLS_NOTIFY_URL || 'https://example.com/paycools-notify';

// A checkout never expires sooner than this, even if the hold has only seconds left
// VERIFY the shortest expireSeconds PayCools accepts
const MIN_EXPIRE_SECONDS = 60;

// PayCools' "transaction not found" result code
const NOT_FOUND_CODE = 1008;

// Closes a checkout so it can no longer be paid
// Returns { result: 'closed' }, { result: 'already_paid', transactionId } if the customer paid before we could close it, or { result: 'in_progress' } if the customer is paying right now
export async function closeCheckoutSession(checkoutId) {
    let checkout;

    try {
        checkout = await queryCheckout(checkoutId);
    } catch (err) {
        // When PayCools has no such checkout, there is nothing to close
        if (err instanceof PaycoolsError && err.code === NOT_FOUND_CODE) {
            return { result: 'closed' };
        }
        throw err;
    }

    const paid = findPaidTransaction(checkout);

    if (paid) {
        return { result: 'already_paid', transactionId: paid.transactionId };
    }

    // A payment that started before the hold ended is allowed to finish (BR7)
    if (hasPendingTransaction(checkout)) {
        return { result: 'in_progress' };
    }

    if (checkout.status === 'PENDING') {
        try {
            await closeCheckout(checkoutId);
        } catch (err) {
            // If PayCools refused to close it, the customer may have paid a moment ago, so look once more
            if (!(err instanceof PaycoolsError) || err.status === null) {
                throw err;
            }

            const again = findPaidTransaction(await queryCheckout(checkoutId));

            if (again) {
                return { result: 'already_paid', transactionId: again.transactionId };
            }
            throw err;
        }
    }

    return { result: 'closed' };
}

// Starts a new payment attempt and returns the checkout link
// Results: created, order_not_open, no_design, attempts_used_up, payment_in_progress, provider_unavailable
export async function startPaymentAttempt(orderKey, channelType) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        // Lock the order so two "Pay" clicks can't start two attempts at the same time
        const orderResult = await client.query(`
            SELECT o.order_key, o.status, o.price_at_order, c.machine_code, c.case_type,
                o.customer_name, o.customer_email, o.customer_phone,
                o.hold_created_at + INTERVAL '15 minutes' > NOW() AS hold_active,
                GREATEST(0, EXTRACT(EPOCH FROM (o.hold_created_at + INTERVAL '15 minutes' - NOW())))::int AS hold_seconds_left,
                p.model_name
            FROM customer_order o
            JOIN case_product c ON c.product_id = o.product_id
            JOIN phone_model p ON p.model_id = c.model_id
            WHERE o.order_key = $1
            FOR UPDATE OF o
        `, [orderKey]);

        const order = orderResult.rows[0];

        // As long as the order is inside the 15-minute hold, the order must still be waiting for payment
        if (!order || order.status !== 'awaiting_payment' || !order.hold_active) {
            await client.query('ROLLBACK');
            return { result: 'order_not_open' };
        }

        // The design must be saved before paying (FR6)
        const design = await client.query('SELECT 1 FROM design WHERE order_key = $1', [orderKey]);

        if (design.rows.length === 0) {
            await client.query('ROLLBACK');
            return { result: 'no_design' };
        }

        // Find the last attempt by looking at the number of attempts used
        const lastResult = await client.query(`
            SELECT payment_id, attempt_number, status, provider_checkout_id FROM payment
            WHERE order_key = $1
            ORDER BY attempt_number DESC
            LIMIT 1
        `, [orderKey]);

        const last = lastResult.rows[0] ?? null;
        const attemptsUsed = last ? last.attempt_number : 0;

        if (attemptsUsed >= MAX_ATTEMPTS) {
            await client.query('ROLLBACK');
            return { result: 'attempts_used_up' };
        }

        // Close the checkout if it is still pending
        if (last && last.status === 'pending') {
            if (last.provider_checkout_id) {
                const closed = await closeCheckoutSession(last.provider_checkout_id);

                // Paid, or being paid right now: wait for the result instead of opening another checkout
                if (closed.result !== 'closed') {
                    await client.query('ROLLBACK');
                    return { result: 'payment_in_progress' };
                }
            }

            await client.query(`
                UPDATE payment
                SET status = 'failed', failure_reason = 'checkout_replaced', completed_at = NOW()
                WHERE payment_id = $1
            `, [last.payment_id]);
        }

        // Save the new attempt first, so its idempotency key exists before PayCools is called
        const inserted = await client.query(`
            INSERT INTO payment (order_key, attempt_number, provider, method, amount)
            VALUES ($1, $2, 'paycools', $4, $3)
            RETURNING payment_id, attempt_number, idempotency_key
        `, [orderKey, attemptsUsed + 1, order.price_at_order, channelType.toLowerCase()]);

        const payment = inserted.rows[0];

        // Create the hosted checkout; it ends when the 15-minute hold ends
        const checkout = await createCheckout({
            // The UUID without dashes is 32 letters and numbers, unique for every attempt
            mchOrderId: payment.idempotency_key.replaceAll('-', ''),
            amountCentavos: pesosToCentavos(order.price_at_order),
            itemName: `Custom ${order.case_type} phone case - ${order.model_name}`,
            sku: order.machine_code,
            customer: {
                name: order.customer_name,
                email: order.customer_email,
                mobile: toPaycoolsMobile(order.customer_phone)
            },
            expireSeconds: Math.max(order.hold_seconds_left, MIN_EXPIRE_SECONDS),
            notifyUrl: NOTIFY_URL,
            // PayCools has one return address; the page checks the order's status to show the result
            redirectUrl: `${RETURN_URL}?order=${orderKey}`,
            // Opens the checkout on the method chosen in Form 4 (FR7)
            channelTypeList: [channelType]
        });

        // Remember the checkout so the callback and later attempts can find it
        await client.query('UPDATE payment SET provider_checkout_id = $1 WHERE payment_id = $2', [checkout.checkoutId, payment.payment_id]);

        await client.query('COMMIT');

        return {
            result: 'created',
            payment: {
                payment_id: payment.payment_id,
                attempt_number: payment.attempt_number,
                attempts_left: MAX_ATTEMPTS - payment.attempt_number,
                checkout_url: checkout.checkoutUrl
            }
        };

    } catch (err) {
        await client.query('ROLLBACK');

        // The customer keeps their attempt if PayCools fails to respond
        if (err instanceof PaycoolsError && err.status === null) {
            return { result: 'provider_unavailable' };
        }
        throw err;

    } finally {
        client.release();
    }
}
