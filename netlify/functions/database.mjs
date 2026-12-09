import pg from "pg";

const { Pool } = pg;
let pool;
let schemaPromise;

export function getPool() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not configured");
  }
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 1,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 10000,
    });
  }
  return pool;
}

export async function ensureSchema() {
  if (!schemaPromise) {
    schemaPromise = getPool()
      .query(
        `
        CREATE TABLE IF NOT EXISTS users (
          id BIGSERIAL PRIMARY KEY,
          username TEXT UNIQUE NOT NULL,
          name TEXT,
          hash TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'user',
          active SMALLINT NOT NULL DEFAULT 1
        );
        CREATE TABLE IF NOT EXISTS records (
          id BIGSERIAL PRIMARY KEY,
          user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          kind TEXT NOT NULL,
          date TEXT,
          data TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS ix_rec ON records(user_id, kind);
      `,
      )
      .then(() => undefined)
      .catch((error) => {
        schemaPromise = undefined;
        throw error;
      });
  }
  await schemaPromise;
}

export async function closePool() {
  if (!pool) return;
  const current = pool;
  pool = undefined;
  schemaPromise = undefined;
  await current.end();
}
