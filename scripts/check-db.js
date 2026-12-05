// check-db.js: Confirms that Node can reach the database
import { pool } from '../src/db.js';

const result = await pool.query('SELECT current_database() AS db, NOW() AS now');
console.log('Connected to', result.rows[0].db, 'at', result.rows[0].now);

await pool.end();