// orderStatus.js: Moves an order along the State Model when an employee or admin updates it (FR20, FR21, FR23, BR11, BR12, BR13, BR15, NFR7)
import { pool } from './db.js';

// The moves staff may make; every other move is refused (BR15)
// Paid and Order Expired are set by the system, and Pickup Unclaimed only by the daily pickup check
// Final statuses have no row, so nothing can leave them
const STAFF_TRANSITIONS = {
    paid: ['printing'],
    printing: ['print_failed', 'ready_for_pickup', 'awaiting_courier'],
    print_failed: ['printing'],
    ready_for_pickup: ['order_completed'],
    awaiting_courier: ['out_for_delivery'],
    out_for_delivery: ['order_completed', 'delivery_failed']
};

// Print complete goes to a different status for pickup and delivery orders (BR11)
const FULFILLMENT_ONLY = {
    ready_for_pickup: 'pickup',
    awaiting_courier: 'delivery'
};

// A failure needs a note so support knows what happened
const NOTE_REQUIRED = ['print_failed', 'delivery_failed'];
const MAX_NOTE_LENGTH = 500;

// Every status staff can move an order to
const STAFF_TARGETS = [...new Set(Object.values(STAFF_TRANSITIONS).flat())];

// Checks the request body
// Returns { errors, update }
export function validateStatusUpdate(body) {
    const errors = [];
    const toStatus = body.to_status;
    const note = typeof body.note === 'string' ? body.note.trim() : body.note;

    if (!STAFF_TARGETS.includes(toStatus)) {
        errors.push(`to_status must be one of: ${STAFF_TARGETS.join(', ')}.`);
    }

    if (note !== undefined && note !== null && (typeof note !== 'string' || note.length > MAX_NOTE_LENGTH)) {
        errors.push(`note must be text of at most ${MAX_NOTE_LENGTH} characters.`);
    }

    if (NOTE_REQUIRED.includes(toStatus) && !note) {
        errors.push(`A note is required when the status is ${toStatus}.`);
    }

    return { errors, update: { toStatus, note: note || null } };
}

// Lists the statuses this order can move to next, given its pickup or delivery choice
function nextStatuses(order) {
    return (STAFF_TRANSITIONS[order.status] ?? []).filter(
        (status) => !FULFILLMENT_ONLY[status] || FULFILLMENT_ONLY[status] === order.fulfillment_type
    );
}

// The next statuses staff may choose for this order, and whether each needs a note (used by the staff order page)
export function allowedNextSteps(order) {
    return nextStatuses(order).map((status) => ({ status, note_required: NOTE_REQUIRED.includes(status) }));
}

// Moves one order to a new status and records who made the change
// Results: updated, not_found, not_allowed
export async function updateOrderStatus(orderKey, { toStatus, note }, staff) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        // Lock the order so two employees cannot move it at the same time
        const orderResult = await client.query(`
            SELECT order_key, status, fulfillment_type FROM customer_order
            WHERE order_key = $1 AND status <> 'awaiting_payment'
            FOR UPDATE
        `, [orderKey]);

        const order = orderResult.rows[0];

        if (!order) {
            await client.query('ROLLBACK');
            return { result: 'not_found' };
        }

        const allowed = nextStatuses(order);

        if (!allowed.includes(toStatus)) {
            await client.query('ROLLBACK');
            return { result: 'not_allowed', currentStatus: order.status, allowed };
        }

        // Print complete starts the 7-day pickup window (BR8)
        const printComplete = toStatus === 'ready_for_pickup' || toStatus === 'awaiting_courier';
        const completed = toStatus === 'order_completed';

        await client.query(`
            UPDATE customer_order
            SET status = $2,
                print_completed_at = CASE WHEN $3 THEN NOW() ELSE print_completed_at END,
                completed_at = CASE WHEN $4 THEN NOW() ELSE completed_at END
            WHERE order_key = $1
        `, [orderKey, toStatus, printComplete, completed]);

        // Record the change and who made it (NFR7)
        await client.query(`
            INSERT INTO order_status_history (order_key, from_status, to_status, changed_by_type, changed_by_user_id, note)
            VALUES ($1, $2, $3, $4, $5, $6)
        `, [orderKey, order.status, toStatus, staff.role, staff.userId, note]);

        await client.query('COMMIT');

        return {
            result: 'updated',
            order: { order_key: order.order_key, from_status: order.status, to_status: toStatus }
        };

    } catch (err) {
        await client.query('ROLLBACK');
        throw err;

    } finally {
        client.release();
    }
}