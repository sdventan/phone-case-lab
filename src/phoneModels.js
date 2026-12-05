// phoneModels.js: Has the database queries for phone models, their cases (Normal and Magnetic), and stock counts
import { pool } from './db.js';

// Every supported phone model that has at least one supported case, newest first within each brand,
// each with its cases: [{ product_id, case_type, price, units_available }] (Normal first, then Magnetic)
export async function listSupportedPhoneModels() {
    const result = await pool.query(`
        SELECT p.model_id, p.brand, p.model_name, p.series, p.sort_order, p.drawing_key,
               c.product_id, c.case_type, c.price,
               COALESCE(i.units_on_hand - i.units_held, 0) AS units_available
        FROM phone_model p
        JOIN case_product c ON c.model_id = p.model_id AND c.is_supported = TRUE
        LEFT JOIN inventory i ON i.product_id = c.product_id
        WHERE p.is_supported = TRUE
        ORDER BY p.brand, p.sort_order, c.case_type DESC
    `);

    // One entry per phone model, with its cases listed inside it
    const models = new Map();

    for (const row of result.rows) {
        if (!models.has(row.model_id)) {
            models.set(row.model_id, {
                model_id: row.model_id,
                brand: row.brand,
                model_name: row.model_name,
                series: row.series,
                sort_order: row.sort_order,
                drawing_key: row.drawing_key,
                cases: []
            });
        }

        models.get(row.model_id).cases.push({
            product_id: row.product_id,
            case_type: row.case_type,
            price: row.price,
            units_available: row.units_available
        });
    }

    return [...models.values()];
}

// Returns one supported case with its phone model and available stock (zero if none),
// or null if the case doesn't exist or it or its phone model isn't supported
export async function getCaseProductStock(productId) {
    const result = await pool.query(`
        SELECT c.product_id, c.case_type, c.price, p.model_id, p.brand, p.model_name,
               COALESCE(i.units_on_hand - i.units_held, 0) AS units_available
        FROM case_product c
        JOIN phone_model p ON p.model_id = c.model_id
        LEFT JOIN inventory i ON i.product_id = c.product_id
        WHERE c.product_id = $1 AND c.is_supported = TRUE AND p.is_supported = TRUE
    `, [productId]);

    return result.rows[0] ?? null;
}
