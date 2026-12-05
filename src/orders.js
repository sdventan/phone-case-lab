// orders.js: Makes sure order input is valid and creates orders with a 15 minute stock hold
import { pool } from './db.js';
import { createOrderToken, hashOrderToken } from './orderToken.js';

const ID_PATTERN = /^[1-9]\d{0,17}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9 -]{7,19}$/;

// Returns a value trimmed if it is text, otherwise an empty string
function clean(value) {
    return typeof value === 'string' ? value.trim() : '';
}

// Checks Form 1 and the chosen case on the server (NFR3)
// Returns { errors, order }
export function validateOrderInput(body) {
    const errors = [];
    const order = {
        productId: String(body.product_id ?? ''),
        name: clean(body.customer_name),
        email: clean(body.customer_email),
        phone: clean(body.customer_phone),
        fulfillmentType: clean(body.fulfillment_type),
        deliveryAddress: clean(body.delivery_address)
    };
    
    if (!ID_PATTERN.test(order.productId)) {
        errors.push('product_id must be a positive whole number.');
    }
    if (order.name === '' || order.name.length > 100) {
        errors.push('customer_name is required (100 characters max).');
    }
    if (!EMAIL_PATTERN.test(order.email) || order.email.length > 254) {
        errors.push('customer_email must be a valid email address.');
    }
    if (!PHONE_PATTERN.test(order.phone)) {
        errors.push('customer_phone must be a valid phone number.');
    }
    if (!['pickup', 'delivery'].includes(order.fulfillmentType)) {
        errors.push("fulfillment_type must be 'pickup' or 'delivery'.");
    }
    if (order.fulfillmentType === 'delivery' && order.deliveryAddress === '') {
        errors.push('delivery_address is required for delivery.');
    }

    // Orders that are for pickup never store an address
    if (order.fulfillmentType !== 'delivery') {
        order.deliveryAddress = null;
    }

    return { errors, order };
}

// Holds one unit of the chosen case (one machine slot) and creates the order in one transaction (FR8, FR9, BR5, NFR1)
// Returns { result: 'created', order }, { result: 'not_found' }, or { result: 'out_of_stock' }
export async function createOrderWithHold(order) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        // The case and its phone model must exist and be supported (BR1); the price comes from the case type
        const productResult = await client.query(`
            SELECT c.price
            FROM case_product c
            JOIN phone_model p ON p.model_id = c.model_id
            WHERE c.product_id = $1 AND c.is_supported = TRUE AND p.is_supported = TRUE
        `, [order.productId]);

        if (productResult.rows.length === 0) {
            await client.query('ROLLBACK');
            return { result: 'not_found' };
        }
        const price = productResult.rows[0].price;

        // Lock this slot's inventory row for the rest of this transaction, so two orders cannot take the last unit at the same time (NFR1)
        const stockResult = await client.query(
            'SELECT units_on_hand, units_held FROM inventory WHERE product_id = $1 FOR UPDATE', [order.productId]
        );

        const stock = stockResult.rows[0];

        if (!stock || stock.units_on_hand - stock.units_held < 1) {
            await client.query('ROLLBACK');
            return { result: 'out_of_stock' };
        }

        // Hold one unit of the slot's stock
        await client.query(
            'UPDATE inventory SET units_held = units_held + 1, updated_at = NOW() WHERE product_id = $1', [order.productId]
        );

        // Create the order's secret token (token to customer, hash to database)
        const orderToken = createOrderToken();

        // Create the order for the held case
        const orderResult = await client.query(`
            INSERT INTO customer_order (
                product_id, price_at_order, customer_name, customer_email,
                customer_phone, fulfillment_type, delivery_address, access_token_hash)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING order_key, status, hold_created_at,
                      hold_created_at + INTERVAL '15 minutes' AS hold_expires_at
        `, [order.productId, price, order.name, order.email, order.phone,
            order.fulfillmentType, order.deliveryAddress, hashOrderToken(orderToken)]);

        const newOrder = orderResult.rows[0];

        // Record the first status of the order (NFR7)
        await client.query(`
            INSERT INTO order_status_history (order_key, from_status, to_status, changed_by_type)
            VALUES ($1, NULL, 'awaiting_payment', 'system')
        `, [newOrder.order_key]);

        await client.query('COMMIT');
        return { result: 'created', order: { ...newOrder, order_token: orderToken } };

    } catch (err) {
        await client.query('ROLLBACK');
        throw err;

    } finally {
        client.release();
    }
}

// Returns the order with its case and phone if the token matches it, or null if the token does not exist or match the order
export async function getOrderForCustomer(orderKey, token) {
    const result = await pool.query(`
        SELECT o.order_key, o.order_id, o.confirmation_number, o.status, o.product_id, c.model_id, c.case_type,
            pm.model_name, pm.drawing_key, o.price_at_order, o.fulfillment_type, o.delivery_address,
            o.hold_created_at, o.hold_created_at + INTERVAL '15 minutes' AS hold_expires_at, o.paid_at,
            (SELECT COUNT(*)::int FROM payment p WHERE p.order_key = o.order_key) AS attempts_used
        FROM customer_order o
        JOIN case_product c ON c.product_id = o.product_id
        JOIN phone_model pm ON pm.model_id = c.model_id
        WHERE o.order_key = $1 AND o.access_token_hash = $2
        `, [orderKey, hashOrderToken(token)]);

    return result.rows[0] ?? null;
}
