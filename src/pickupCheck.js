// pickupCheck.js: Marks pickup orders that were not picked up within 7 days of print complete as Pickup Unclaimed (FR22, BR8, E9)
import { pool } from './db.js';

const BATCH_SIZE = 100;

// One statement, so every change happens together or not at all
// due: overdue orders, locked; SKIP LOCKED leaves an order an employee is updating right now for the next run
// moved: sets those orders to Pickup Unclaimed and returns their keys
// The INSERT records one system history row for each moved order (NFR7)
// Returns the keys of the orders that were marked
export async function markUnclaimedPickups() {
    const result = await pool.query(`
        WITH due AS (
            SELECT order_key FROM customer_order
            WHERE status = 'ready_for_pickup' AND print_completed_at <= NOW() - INTERVAL '7 days'
            ORDER BY print_completed_at
            LIMIT $1
            FOR UPDATE SKIP LOCKED
        ),
        moved AS (
            UPDATE customer_order o
            SET status = 'pickup_unclaimed'
            FROM due
            WHERE o.order_key = due.order_key
            RETURNING o.order_key
        )
        INSERT INTO order_status_history (order_key, from_status, to_status, changed_by_type, note)
        SELECT order_key, 'ready_for_pickup', 'pickup_unclaimed', 'system', 'Not picked up within 7 days of print complete.'
        FROM moved
        RETURNING order_key
    `, [BATCH_SIZE]);

    return result.rows.map((row) => row.order_key);
}