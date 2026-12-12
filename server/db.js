const { Pool } = require('pg');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const pool = new Pool({
  user: String(process.env.DB_USER || 'postgres'),
  password: String(process.env.DB_PASSWORD || ''),
  host: String(process.env.DB_HOST || 'localhost'),
  port: Number(process.env.DB_PORT || 5432),
  database: String(process.env.DB_NAME || 'Trans_Track'),
  // Supabase (and any remote Postgres) requires TLS; local dev does not.
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

pool.on('connect', () => {
  console.log('Connected to the Trans-Track PostgreSQL database successfully.');
});

// Runs fn(client) inside a single transaction; rolls back and rethrows on error.
// Pass userId so audit triggers can attribute the change (schema/audit_triggers.sql).
pool.withTransaction = async (fn, userId) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (userId) {
      await client.query("SELECT set_config('app.user_id', $1, true)", [
        String(parseInt(userId, 10) || '')
      ]);
    }
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* connection already dead; keep original error */ }
    throw err;
  } finally {
    client.release();
  }
};

module.exports = pool;
