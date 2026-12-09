import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  closePool,
  ensureSchema,
  getPool,
} from "../netlify/functions/database.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sqlitePath = path.join(root, "data", "app.db");
if (!process.env.DATABASE_URL) {
  throw new Error(
    "Set DATABASE_URL to the empty hosted PostgreSQL database first.",
  );
}
if (!fs.existsSync(sqlitePath)) {
  throw new Error(`Local SQLite database not found: ${sqlitePath}`);
}

const source = new Database(sqlitePath, {
  readonly: true,
  fileMustExist: true,
});
const users = source
  .prepare("SELECT id,username,name,hash,role,active FROM users")
  .all();
const records = source
  .prepare("SELECT id,user_id,kind,date,data FROM records")
  .all();
if (!users.length) {
  source.close();
  throw new Error("The local SQLite database has no users to migrate.");
}

const pool = getPool();
try {
  await ensureSchema();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query(`
      SELECT
        (SELECT count(*)::int FROM users) AS users,
        (SELECT count(*)::int FROM records) AS records
    `);
    if (existing.rows[0].users || existing.rows[0].records) {
      throw new Error(
        "Migration stopped: the PostgreSQL target must be empty. No data was imported.",
      );
    }
    for (const user of users) {
      await client.query(
        "INSERT INTO users(id,username,name,hash,role,active) VALUES($1,$2,$3,$4,$5,$6)",
        [
          user.id,
          user.username,
          user.name,
          user.hash,
          user.role,
          user.active ? 1 : 0,
        ],
      );
    }
    for (const record of records) {
      await client.query(
        "INSERT INTO records(id,user_id,kind,date,data) VALUES($1,$2,$3,$4,$5)",
        [record.id, record.user_id, record.kind, record.date, record.data],
      );
    }
    await client.query(`
      SELECT setval(
        pg_get_serial_sequence('users','id'),
        COALESCE(MAX(id),1),
        COUNT(*) > 0
      ) FROM users
    `);
    await client.query(`
      SELECT setval(
        pg_get_serial_sequence('records','id'),
        COALESCE(MAX(id),1),
        COUNT(*) > 0
      ) FROM records
    `);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  console.log(
    `Migrated ${users.length} users and ${records.length} records. Existing password hashes were preserved.`,
  );
} finally {
  source.close();
  await closePool();
}
