// run-sweep.js: Allows us to run the sweep manually for testing
import { pool } from '../src/db.js';
import { expireOverdueHolds } from '../src/expirySweep.js';

const counts = await expireOverdueHolds();
console.log('Sweep results:', counts);

await pool.end();