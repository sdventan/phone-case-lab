// staffOrders.js: The employee order queue and one order's details with the design download link (FR19, FR24, BR2, BR14)
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { pool } from './db.js';
import { s3, BUCKET } from './s3.js';
import { allowedNextSteps } from './orderStatus.js';

// Orders that still need work from an employee; shown when no status filter is given
const QUEUE_STATUSES = ['paid', 'printing', 'print_failed', 'ready_for_pickup', 'awaiting_courier', 'out_for_delivery'];

// Statuses staff can filter by
// awaiting_payment is left out because an order joins the queue only after payment (BR14)
export const STAFF_STATUSES = [...QUEUE_STATUSES, 'order_completed', 'pickup_unclaimed', 'delivery_failed', 'order_expired'];

// The design download link works for 5 minutes
const DOWNLOAD_URL_SECONDS = 5 * 60;
const LIST_LIMIT = 200;

// Lists orders oldest paid first, so the earliest orders are made first
// The list leaves out contact details and they are shown only when one order is opened
export async function listStaffOrders(status) {
    const statuses = status ? [status] : QUEUE_STATUSES;

    const result = await pool.query(`
        SELECT o.order_key, o.order_id, o.status, o.customer_name, o.fulfillment_type,
            p.brand, p.model_name, c.case_type, c.machine_code, o.paid_at, o.print_completed_at
        FROM customer_order o
        JOIN case_product c ON c.product_id = o.product_id
        JOIN phone_model p ON p.model_id = c.model_id
        WHERE o.status = ANY($1)
        ORDER BY o.paid_at NULLS LAST, o.order_key
        LIMIT $2
    `, [statuses, LIST_LIMIT]);

    return result.rows;
}

// Makes a short-lived link that downloads the design file, named after the order ID
async function makeDownloadUrl(order, design) {
    const extension = design.content_type === 'image/png' ? 'png' : 'jpg';
    const fileName = order.order_id ?? `order-${order.order_key}`;

    return getSignedUrl(s3, new GetObjectCommand({
        Bucket: BUCKET,
        Key: design.s3_key,
        ResponseContentDisposition: `attachment; filename="${fileName}.${extension}"`
    }), { expiresIn: DOWNLOAD_URL_SECONDS });
}

// Gets one order with its customer details, design, and status history
// Returns null if the order does not exist or has not been paid yet
export async function getStaffOrder(orderKey) {
    const orderResult = await pool.query(`
        SELECT o.order_key, o.order_id, o.confirmation_number, o.status,
            o.customer_name, o.customer_email, o.customer_phone,
            o.fulfillment_type, o.delivery_address, o.price_at_order,
            p.brand, p.model_name, p.drawing_key, c.case_type, c.machine_code, o.hold_created_at, o.paid_at, o.print_completed_at,
            o.completed_at, o.expired_at, o.expiry_reason
        FROM customer_order o
        JOIN case_product c ON c.product_id = o.product_id
        JOIN phone_model p ON p.model_id = c.model_id
        WHERE o.order_key = $1 AND o.status <> 'awaiting_payment'
    `, [orderKey]);

    const order = orderResult.rows[0];

    if (!order) {
        return null;
    }

    const designResult = await pool.query(`
        SELECT s3_key, content_type, width_px, height_px, crop_settings, uploaded_at
        FROM design
        WHERE order_key = $1
    `, [orderKey]);

    const design = designResult.rows[0];
    let designInfo = null;

    // The S3 key stays on the server; staff get a download link instead
    if (design) {
        const { s3_key, ...details } = design;

        designInfo = {
            ...details,
            download_url: await makeDownloadUrl(order, design),
            download_expires_in_seconds: DOWNLOAD_URL_SECONDS
        };
    }

    const historyResult = await pool.query(`
        SELECT from_status, to_status, changed_at, changed_by_type, changed_by_user_id, note
        FROM order_status_history
        WHERE order_key = $1
        ORDER BY changed_at, history_id
    `, [orderKey]);

    return { ...order, design: designInfo, history: historyResult.rows, allowed_next: allowedNextSteps(order) };
}