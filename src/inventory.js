// inventory.js: Lets staff view stock and the admin add or remove units (FR25, BR17)
import { pool } from './db.js';

const MAX_CHANGE = 1000;
const MAX_REASON_LENGTH = 200;

// Lists every machine slot (phone model and case type) with its stock counts, including slots not sold anymore
// LEFT JOIN keeps slots that have no inventory row yet, and COALESCE shows them as 0
export async function listInventory() {
    const result = await pool.query(`
        SELECT c.product_id, c.machine_code, c.case_type, c.price, c.slot_capacity,
            c.is_supported AND p.is_supported AS is_supported,
            p.model_id, p.brand, p.model_name, p.series,
            COALESCE(i.units_on_hand, 0) AS units_on_hand,
            COALESCE(i.units_held, 0) AS units_held,
            COALESCE(i.units_on_hand - i.units_held, 0) AS units_available,
            i.updated_at
        FROM case_product c
        JOIN phone_model p ON p.model_id = c.model_id
        LEFT JOIN inventory i ON i.product_id = c.product_id
        ORDER BY p.brand, p.sort_order, c.case_type DESC
    `);

    return result.rows;
}

// Checks the request body
// Returns { errors, adjustment }
export function validateAdjustment(body) {
    const errors = [];
    const change = body.change;
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';

    if (!Number.isInteger(change) || change === 0 || Math.abs(change) > MAX_CHANGE) {
        errors.push(`change must be a whole number from -${MAX_CHANGE} to ${MAX_CHANGE}, and not 0.`);
    }

    if (reason === '' || reason.length > MAX_REASON_LENGTH) {
        errors.push(`reason is required (${MAX_REASON_LENGTH} characters max).`);
    }

    return { errors, adjustment: { change, reason } };
}

// Adds or removes units of one slot in one step inside the database, so a sale that happens at the same moment is never lost
// Stock can never go below the units held for orders that are still awaiting payment, or above what the slot holds
// Results: updated, not_found, below_held, above_capacity
export async function adjustInventory(productId, { change, reason }, staff) {
    const product = await pool.query('SELECT machine_code, slot_capacity FROM case_product WHERE product_id = $1', [productId]);

    if (product.rows.length === 0) {
        return { result: 'not_found' };
    }

    const { machine_code: machineCode, slot_capacity: capacity } = product.rows[0];

    // A slot added without stock has no inventory row yet, so create an empty one (0 on hand, 0 held)
    // ON CONFLICT DO NOTHING leaves an existing row alone, even if two admins do this at the same moment
    await pool.query('INSERT INTO inventory (product_id) VALUES ($1) ON CONFLICT (product_id) DO NOTHING', [productId]);

    const result = await pool.query(`
        UPDATE inventory
        SET units_on_hand = units_on_hand + $2, updated_at = NOW()
        WHERE product_id = $1 AND units_on_hand + $2 >= units_held AND units_on_hand + $2 <= $3
        RETURNING product_id, units_on_hand, units_held, units_on_hand - units_held AS units_available
    `, [productId, change, capacity]);

    const updated = result.rows[0];

    // The row exists now, so nothing changed because stock would go below the held units or above the slot's capacity
    if (!updated) {
        const current = await pool.query('SELECT units_on_hand, units_held FROM inventory WHERE product_id = $1', [productId]);
        const counts = { ...current.rows[0], slot_capacity: capacity };
        const tooMany = counts.units_on_hand + change > capacity;
        return { result: tooMany ? 'above_capacity' : 'below_held', current: counts };
    }

    // The schema has no inventory history table, so each change is written to the server log (CloudWatch on AWS)
    console.log(`Inventory: slot ${machineCode} changed by ${change} (now ${updated.units_on_hand} of ${capacity}) by ${staff.role} ${staff.userId}. Reason: ${reason}`);

    return { result: 'updated', inventory: { ...updated, slot_capacity: capacity } };
}
