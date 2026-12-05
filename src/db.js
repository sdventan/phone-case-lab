// db.js: Makes sure there is one shared PostgreSQL connection pool for the whole app
import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

export const pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    // Neon (and any hosted database) only accepts encrypted connections; the local Docker database has no TLS.
    // rejectUnauthorized checks the database's certificate, so the server can't be tricked into talking to a fake one
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : false,
    // On Lambda each copy of the function handles one request at a time, so a few connections are enough
    max: Number(process.env.DB_POOL_MAX) || 10
});
