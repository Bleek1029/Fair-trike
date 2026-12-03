// ── Database bootstrap ──
// No tables are needed for the fare-calculator-only app, but we keep the
// database bootstrap function so startup doesn't break. It is idempotent.

import pg from 'pg';
import { env } from './config.js';

const { Pool } = pg;

// Connection pool bound to the app database.
export const pool = new Pool({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  max: 20,
  ssl: env.db.ssl ? { rejectUnauthorized: env.db.sslMode === 'verify-full' } : false,
});

let ensureRun = null;
export function ensureDatabase() {
  if (ensureRun) return ensureRun;
  ensureRun = runEnsures().catch((err) => {
    ensureRun = null;
    throw err;
  });
  return ensureRun;
}

async function runEnsures() {
  const dbname = env.db.database;
  const admin = new Pool({ ...env.db, database: 'postgres', max: 3 });

  try {
    const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbname]);
    if (exists.rows.length === 0) {
      console.log(`🛠️  Creating database "${dbname}"…`);
      await admin.query(`CREATE DATABASE "${dbname}"`);
    }
  } catch (err) {
    console.warn('⚠️  Could not auto-create database:', err.message);
  } finally {
    await admin.end();
  }

  const client = new Pool({ ...env.db, max: 3 });
  try {
    // No schema tables needed for fare-calculator-only app.
    console.log(`✅ Database "${dbname}" ready.`);
  } catch (err) {
    console.error('❌ Could not apply schema:', err.message);
    throw err;
  } finally {
    await client.end();
  }
}

// Test the connection and log diagnostics (non-fatal).
export async function testConnection() {
  try {
    const res = await pool.query('SELECT NOW() AS now');
    console.log(`✅ PostgreSQL connected — server time: ${res.rows[0].now}`);
    return true;
  } catch (err) {
    console.error('❌ PostgreSQL connection failed:', err.message);
    return false;
  }
}
