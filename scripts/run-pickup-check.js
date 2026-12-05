// run-pickup-check.js: Runs the daily pickup check once for testing
import { pool } from '../src/db.js';
import { markUnclaimedPickups } from '../src/pickupCheck.js';

const marked = await markUnclaimedPickups();
console.log(`Pickup check marked ${marked.length} order(s) as Pickup Unclaimed:`, marked);

await pool.end();