// email.js: Sends the order confirmation and order expired emails with Amazon SES (FR10, FR17, FR18, BR16, NFR4, E14)
import 'dotenv/config';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { pool } from './db.js';

// SERVICES_REGION is set on AWS, where Lambda runs in a different region from SES
const ses = new SESv2Client({ region: process.env.SERVICES_REGION ?? process.env.AWS_REGION });
const FROM_EMAIL = process.env.SES_FROM_EMAIL;
const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL;
const SUPPORT_PHONE = process.env.SUPPORT_PHONE;

// Where pickup orders are collected (the phone case vending machine)
const PICKUP_LOCATION = '📍Ayala Malls Fairview Terraces, UG Floor';

// The retry waits a few minutes after payment so it does not race the first send
const RETRY_AFTER_MINUTES = 5;
const RETRY_BATCH_SIZE = 50;

// Support contact shown in the email (FR18)
function supportContact() {
    return SUPPORT_PHONE ? `${SUPPORT_EMAIL} or ${SUPPORT_PHONE}` : SUPPORT_EMAIL;
}

// Sends one plain text email through SES
async function sendTextEmail(to, subject, text) {
    await ses.send(new SendEmailCommand({
        FromEmailAddress: FROM_EMAIL,
        Destination: { ToAddresses: [to] },
        ReplyToAddresses: [SUPPORT_EMAIL],
        Content: {
            Simple: {
                Subject: { Data: subject, Charset: 'UTF-8' },
                Body: { Text: { Data: text, Charset: 'UTF-8' } }
            }
        }
    }));
}

// The case as customers see it, for example "Custom Magnetic Case - Galaxy S24"
function caseName(order) {
    const type = order.case_type === 'magnetic' ? 'Magnetic' : 'Normal';
    return `Custom ${type} Case - ${order.model_name}`;
}

// Builds the subject and plain text body of the confirmation email
function buildConfirmationEmail(order) {
    const fulfillment = order.fulfillment_type === 'delivery'
        ? `Delivery to ${order.delivery_address}`
        : `Pickup at ${PICKUP_LOCATION}`;

    const text = [
        `Hi ${order.customer_name}!`,
        '',
        'Thank you for your order. Your payment was received, and your custom phone case is now in our print queue!',
        '',
        `Order ID: ${order.order_id}`,
        `Confirmation Number: ${order.confirmation_number}`,
        `Item: ${caseName(order)}`,
        `Total Paid: PHP ${Number(order.price_at_order).toFixed(2)}`,
        `Fulfillment: ${fulfillment}`,
        '',
        'Please keep your confirmation number. You will need it when you pick up or receive your case.',
        '',
        `Questions? Contact us at ${supportContact()}.`,
        '',
        'Best,',
        'Phone Case Lab'
    ].join('\n');

    return { subject: `Your Phone Case Lab Order ${order.order_id} Is Confirmed`, text };
}

// Sends the confirmation email for one paid order and records when it was sent
// It never throws, because a failed email must not undo or block a paid order (NFR4)
// Results: sent, not_needed, failed
export async function sendConfirmationEmail(orderKey) {
    try {
        // Only sends email to customers with paid orders whose email has not gone out yet
        const result = await pool.query(`
            SELECT o.order_id, o.confirmation_number, o.customer_name, o.customer_email, o.price_at_order,
                o.fulfillment_type, o.delivery_address, p.model_name, c.case_type
            FROM customer_order o
            JOIN case_product c ON c.product_id = o.product_id
            JOIN phone_model p ON p.model_id = c.model_id
            WHERE o.order_key = $1 AND o.paid_at IS NOT NULL AND o.confirmation_email_sent_at IS NULL
        `, [orderKey]);

        const order = result.rows[0];

        if (!order) {
            return 'not_needed';
        }

        const email = buildConfirmationEmail(order);

        await sendTextEmail(order.customer_email, email.subject, email.text);

        // Record the send so the retry job skips this order
        await pool.query('UPDATE customer_order SET confirmation_email_sent_at = NOW() WHERE order_key = $1', [orderKey]);

        console.log(`Confirmation email sent for order ${order.order_id}`);
        return 'sent';

    } catch (err) {
        // The order stays paid, but the empty send time marks it for the retry job (E14)
        // The customer's email address is not logged to keep personal data out of the logs
        console.error(`Confirmation email for order ${orderKey} failed: ${err.name} (HTTP ${err.$metadata?.httpStatusCode ?? 'none'})`);
        return 'failed';
    }
}

// Resends confirmation emails that failed or were never sent (E14)
// Returns how many emails ended in each result
export async function retryConfirmationEmails() {
    const pending = await pool.query(`
        SELECT order_key FROM customer_order
        WHERE paid_at IS NOT NULL AND confirmation_email_sent_at IS NULL AND paid_at <= NOW() - make_interval(mins => $1)
        ORDER BY paid_at
        LIMIT $2
    `, [RETRY_AFTER_MINUTES, RETRY_BATCH_SIZE]);

    const counts = { sent: 0, not_needed: 0, failed: 0 };

    for (const row of pending.rows) {
        const result = await sendConfirmationEmail(row.order_key);
        counts[result]++;
    }

    return counts;
}

// Explains in plain words why the order expired
const EXPIRY_REASONS = {
    hold_timer_expired: 'the payment was not completed within 15 minutes',
    payment_attempts_used_up: 'all 3 payment attempts were used without a successful payment'
};

// Builds the subject and plain text body of the order expired email
function buildExpiryEmail(order) {
    const text = [
        `Hi ${order.customer_name}!`,
        '',
        `Your order for a ${caseName(order)} has expired because ${EXPIRY_REASONS[order.expiry_reason]}.`,
        '',
        'No payment was taken for this order, and the case we were holding for you has been released.',
        '',
        'You are welcome to place a new order anytime.',
        '',
        `Questions? Contact us at ${supportContact()}.`,
        '',
        'Best,',
        'Phone Case Lab'
    ].join('\n');

    return { subject: 'Your Phone Case Lab Order Has Expired', text };
}

// Tells the customer their order expired and the held case was released (BR16, FR10)
// Results: sent, not_needed, failed
export async function sendExpiryEmail(orderKey) {
    try {
        const result = await pool.query(`
            SELECT o.customer_name, o.customer_email, o.expiry_reason, p.model_name, c.case_type
            FROM customer_order o
            JOIN case_product c ON c.product_id = o.product_id
            JOIN phone_model p ON p.model_id = c.model_id
            WHERE o.order_key = $1 AND o.status = 'order_expired'
        `, [orderKey]);

        const order = result.rows[0];

        if (!order) {
            return 'not_needed';
        }

        const email = buildExpiryEmail(order);
        await sendTextEmail(order.customer_email, email.subject, email.text);

        console.log(`Expiry email sent for order ${orderKey}`);
        return 'sent';

    } catch (err) {
        // Like the confirmation email, the customer's email address is kept out of the logs
        console.error(`Expiry email for order ${orderKey} failed: ${err.name} (HTTP ${err.$metadata?.httpStatusCode ?? 'none'})`);
        return 'failed';
    }
}