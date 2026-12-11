// email.js: Sends the order confirmation and order expired emails with Amazon SES (FR10, FR17, FR18, BR16, NFR4, E14)
// Each email is HTML (a small table of the order's details) with a plain text copy for mail apps that do not show HTML
import 'dotenv/config';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { pool } from './db.js';

// SERVICES_REGION is set on AWS, where Lambda runs in a different region from SES
const ses = new SESv2Client({ region: process.env.SERVICES_REGION ?? process.env.AWS_REGION });
const FROM_EMAIL = process.env.SES_FROM_EMAIL;
const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL;
const SUPPORT_PHONE = process.env.SUPPORT_PHONE;

// Where pickup orders are collected (the phone case vending machine)
const PICKUP_LOCATION = 'Upper Ground Floor, Ayala Malls Fairview Terraces';

// The retry waits a few minutes after payment so it does not race the first send
const RETRY_AFTER_MINUTES = 5;
const RETRY_BATCH_SIZE = 50;

// The email's look. It sets no text or background colors of its own, so mail apps in light or dark mode show it in theirs.
// The gray label color and the hairlines are chosen to read on both
const FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const LABEL_COLOR = '#767676';
const LINE = '1px solid rgba(128, 128, 128, 0.35)';

// Makes text safe to place inside HTML, because customers type their own name and address
function esc(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

// Keeps the last 4 words of each line together (with no-break spaces), so a wrapped line never ends with a lonely word. HTML only
function keepEnd(text) {
    return String(text ?? '').split('\n').map((line) => {
        const words = line.split(' ');

        if (words.length <= 4) {
            return line;
        }

        return `${words.slice(0, -4).join(' ')} ${words.slice(-4).join('\u00a0')}`;
    }).join('\n');
}

// Support contact shown in the email (FR18): plain text, and HTML with a mail link
function supportContact() {
    return SUPPORT_PHONE ? `${SUPPORT_EMAIL} or ${SUPPORT_PHONE}` : SUPPORT_EMAIL;
}

// The HTML version follows a sentence that ends in "at". The phone, when there is one, stays whole at the end of the line
function supportContactHtml() {
    const link = `<a href="mailto:${esc(SUPPORT_EMAIL)}">${esc(SUPPORT_EMAIL)}</a>`;

    return SUPPORT_PHONE ? `${link} or\u00a0${esc(SUPPORT_PHONE).replaceAll(' ', '\u00a0')}` : link;
}

// One paragraph of the HTML email; the text must already be escaped
function paragraph(html) {
    return `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;">${html}</p>`;
}

// The order details table: rows of [label, escaped value, bold?]
function detailsTable(rows) {
    const body = rows.map(([label, value, bold]) => `
            <tr>
                <td style="padding:12px 16px 12px 0;border-top:${LINE};color:${LABEL_COLOR};width:40%;vertical-align:top;">${esc(label)}</td>
                <td style="padding:12px 0;border-top:${LINE};vertical-align:top;${bold ? 'font-weight:700;' : ''}">${value}</td>
            </tr>`).join('');

    return `
        <p style="margin:0 0 4px;font-size:18px;font-weight:700;">Order Details</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 20px;font-size:16px;line-height:1.5;">${body}
            <tr><td colspan="2" style="border-top:${LINE};font-size:0;line-height:0;">&nbsp;</td></tr>
        </table>`;
}

// Wraps the email's content in a full HTML page that works in Gmail, Apple Mail, and Outlook
function emailPage(subject, content) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    <tr>
        <td align="center" style="padding:24px 16px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;font-family:${FONT};">
                <tr><td>${content}</td></tr>
            </table>
        </td>
    </tr>
</table>
</body>
</html>`;
}

// Sends one email through SES, as HTML with a plain text copy
async function sendEmail(to, email) {
    await ses.send(new SendEmailCommand({
        FromEmailAddress: FROM_EMAIL,
        Destination: { ToAddresses: [to] },
        ReplyToAddresses: [SUPPORT_EMAIL],
        Content: {
            Simple: {
                Subject: { Data: email.subject, Charset: 'UTF-8' },
                Body: {
                    Html: { Data: email.html, Charset: 'UTF-8' },
                    Text: { Data: email.text, Charset: 'UTF-8' }
                }
            }
        }
    }));
}

// The customer's first name for the greeting, for example "Jan" from "Jan Stephen Ventanilla"
function firstName(order) {
    return order.customer_name.trim().split(/\s+/)[0];
}

// The case as customers see it, for example "Custom Magnetic Case For Galaxy S24"
function caseName(order) {
    const type = order.case_type === 'magnetic' ? 'Magnetic' : 'Normal';
    return `Custom ${type} Case For ${order.model_name}`;
}

// Builds the subject, HTML body, and plain text body of the confirmation email
export function buildConfirmationEmail(order) {
    const isDelivery = order.fulfillment_type === 'delivery';
    const name = firstName(order);
    const total = `₱${Number(order.price_at_order).toFixed(2)}`;
    const subject = `Phone Case Lab | Order Confirmation #${order.order_id}`;

    // The details table's rows: [label, value]. Pickup shows the machine's location; delivery shows the courier and the address
    const rows = [
        ['Order ID', order.order_id],
        ['Confirmation Number', order.confirmation_number],
        ['Item', caseName(order)],
        ['Total Paid', total],
        ...(isDelivery
            ? [['Delivery Method', 'By Courier'], ['Delivery Address', order.delivery_address]]
            : [['Pickup Location', PICKUP_LOCATION]])
    ];

    const intro = `Thank you for choosing Phone Case Lab. We’ve received your payment, and your custom ${order.model_name} case is now in our print queue.`;
    const keep = `Please keep this email and show your confirmation number when you ${isDelivery ? 'receive' : 'pick up'} your case.`;
    const help = 'If you have any questions about your order, we’re happy to help at';

    const text = [
        `Hi ${name},`,
        '',
        intro,
        '',
        'Order Details',
        ...rows.map(([label, value]) => `${label}: ${value}`),
        '',
        `${keep} ${help} ${supportContact()}.`,
        '',
        'Best regards,',
        'The Phone Case Lab Team'
    ].join('\n');

    // Delivery addresses can have line breaks, so they are kept; everything is escaped first
    const htmlRows = rows.map(([label, value]) => [
        label,
        esc(keepEnd(value)).replace(/\r?\n/g, '<br>'),
        label === 'Confirmation Number'
    ]);

    const html = emailPage(subject, [
        paragraph(`Hi ${esc(name)},`),
        paragraph(esc(keepEnd(intro))),
        detailsTable(htmlRows),
        paragraph(`${esc(keepEnd(`${keep} ${help}`))} ${supportContactHtml()}.`),
        `<p style="margin:0;font-size:16px;line-height:1.6;">Best regards,<br>The Phone Case Lab Team</p>`
    ].join(''));

    return { subject, text, html };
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

        await sendEmail(order.customer_email, email);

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

// Builds the subject, HTML body, and plain text body of the order expired email
export function buildExpiryEmail(order) {
    const name = firstName(order);
    const subject = 'Phone Case Lab | Order Expired';
    const lines = [
        `Your order for a ${caseName(order)} has expired because ${EXPIRY_REASONS[order.expiry_reason]}.`,
        'No payment was taken for this order, and the case we were holding for you has been released.',
        'You are welcome to place a new order anytime.'
    ];
    const help = 'If you have any questions, we’re happy to help at';

    const text = [
        `Hi ${name},`,
        '',
        ...lines.flatMap((line) => [line, '']),
        `${help} ${supportContact()}.`,
        '',
        'Best regards,',
        'The Phone Case Lab Team'
    ].join('\n');

    const html = emailPage(subject, [
        paragraph(`Hi ${esc(name)},`),
        ...lines.map((line) => paragraph(esc(keepEnd(line)))),
        paragraph(`${esc(keepEnd(help))} ${supportContactHtml()}.`),
        `<p style="margin:0;font-size:16px;line-height:1.6;">Best regards,<br>The Phone Case Lab Team</p>`
    ].join(''));

    return { subject, text, html };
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
        await sendEmail(order.customer_email, email);

        console.log(`Expiry email sent for order ${orderKey}`);
        return 'sent';

    } catch (err) {
        // Like the confirmation email, the customer's email address is kept out of the logs
        console.error(`Expiry email for order ${orderKey} failed: ${err.name} (HTTP ${err.$metadata?.httpStatusCode ?? 'none'})`);
        return 'failed';
    }
}
