import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { ensureSchema, getPool } from "./database.mjs";

const KINDS = [
  "account",
  "loan",
  "lend",
  "invest",
  "income",
  "expense",
  "loanpay",
  "lendpay",
  "invreturn",
  "transfer",
];
const REFS = {
  account: "account",
  from: "account",
  to: "account",
  loan: "loan",
  lend: "lend",
  invest: "invest",
};
const NUMS = [
  "amount",
  "total",
  "principal",
  "interest",
  "opening",
  "emi",
  "rate",
  "currentValue",
];
const tries = new Map();
let initialAdminReady = false;

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const json = (statusCode, body) => ({
  statusCode,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  },
  body: JSON.stringify(body),
});

function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new ApiError(
      503,
      "Set JWT_SECRET in Netlify environment variables to a random value of at least 32 characters.",
    );
  }
  return secret;
}

function parseBody(event) {
  if (!event.body) return {};
  const body = event.isBase64Encoded
    ? Buffer.from(event.body, "base64").toString("utf8")
    : event.body;
  try {
    return JSON.parse(body);
  } catch {
    throw new ApiError(400, "Invalid JSON body");
  }
}

function clean(record) {
  if (!record || !KINDS.includes(record.kind)) {
    throw new ApiError(400, "Invalid record type");
  }
  if (record.date && !/^\d{4}-\d{2}-\d{2}$/.test(record.date)) {
    throw new ApiError(400, "Invalid date");
  }
  const { kind, date, id, ...data } = record;
  for (const key in data) {
    if (
      NUMS.includes(key) &&
      data[key] !== "" &&
      (!Number.isFinite(+data[key]) || +data[key] < 0)
    ) {
      throw new ApiError(400, `${key} must be a positive number`);
    }
    if (typeof data[key] === "string") data[key] = data[key].slice(0, 300);
  }
  return { kind, date: date || null, data: JSON.stringify(data) };
}

function validateNewUser(username, password) {
  if (!/^[a-z0-9_.-]{3,30}$/.test(username)) {
    throw new ApiError(400, "Username: 3-30 chars, a-z 0-9 . _ -");
  }
  if (String(password || "").length < 6) {
    throw new ApiError(400, "Password must be at least 6 characters");
  }
}

async function ensureInitialAdmin(pool) {
  if (initialAdminReady) return;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [7241983]);
    const { rows } = await client.query(
      "SELECT count(*)::int AS count FROM users",
    );
    if (rows[0].count === 0) {
      const username = (
        process.env.INITIAL_ADMIN_USERNAME || "admin"
      ).trim().toLowerCase();
      const password = process.env.INITIAL_ADMIN_PASSWORD;
      if (!password) {
        throw new ApiError(
          503,
          "No users exist in PostgreSQL. Migrate the local database or set INITIAL_ADMIN_PASSWORD in Netlify.",
        );
      }
      validateNewUser(username, password);
      const inserted = await client.query(
        "INSERT INTO users(username,name,hash,role) VALUES($1,$2,$3,'admin') RETURNING id",
        [username, "Administrator", bcrypt.hashSync(password, 10)],
      );
      await client.query(
        "INSERT INTO records(user_id,kind,date,data) VALUES($1,'account',NULL,$2)",
        [
          inserted.rows[0].id,
          JSON.stringify({ name: "Cash in Hand", type: "Cash", opening: 0 }),
        ],
      );
    }
    await client.query("COMMIT");
    initialAdminReady = true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function authenticate(event, pool, secret) {
  const headers = Object.fromEntries(
    Object.entries(event.headers || {}).map(([key, value]) => [
      key.toLowerCase(),
      value,
    ]),
  );
  const authorization = headers.authorization || "";
  let claims;
  try {
    claims = jwt.verify(authorization.slice(7), secret);
    if (!authorization.startsWith("Bearer ") || !claims.id) throw new Error();
  } catch {
    throw new ApiError(401, "Please log in");
  }
  const { rows } = await pool.query(
    "SELECT id,username,name,role FROM users WHERE id=$1 AND active=1",
    [claims.id],
  );
  if (!rows[0]) throw new ApiError(401, "Please log in");
  return rows[0];
}

function requireAdmin(user) {
  if (user.role !== "admin") throw new ApiError(403, "Admins only");
}

async function createUser(pool, username, name, password) {
  validateNewUser(username, password);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      "INSERT INTO users(username,name,hash,role) VALUES($1,$2,$3,'user') RETURNING id",
      [username, name || username, bcrypt.hashSync(password, 10)],
    );
    await client.query(
      "INSERT INTO records(user_id,kind,date,data) VALUES($1,'account',NULL,$2)",
      [
        rows[0].id,
        JSON.stringify({ name: "Cash in Hand", type: "Cash", opening: 0 }),
      ],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") {
      throw new ApiError(400, "That username already exists");
    }
    throw error;
  } finally {
    client.release();
  }
}

async function restoreRecords(pool, userId, records) {
  if (!Array.isArray(records)) {
    throw new ApiError(400, "Invalid backup file");
  }
  const items = records.map((record) => ({ old: record.id, ...clean(record) }));
  const order = (item) => {
    const index = ["account", "loan", "lend", "invest"].indexOf(item.kind);
    return index < 0 ? 9 : index;
  };
  items.sort((a, b) => order(a) - order(b));

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM records WHERE user_id=$1", [userId]);
    const map = {};
    for (const item of items) {
      const data = JSON.parse(item.data);
      for (const field in REFS) {
        if (data[field] != null && data[field] !== "") {
          data[field] = map[REFS[field]]?.[data[field]] ?? "";
        }
      }
      const result = await client.query(
        "INSERT INTO records(user_id,kind,date,data) VALUES($1,$2,$3,$4) RETURNING id",
        [userId, item.kind, item.date, JSON.stringify(data)],
      );
      (map[item.kind] ||= {})[item.old] = result.rows[0].id;
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function route(event, pathname, pool, secret) {
  const method = event.httpMethod || "GET";
  if (method === "OPTIONS") return json(204, {});

  if (pathname === "/api/login" && method === "POST") {
    const body = parseBody(event);
    const headers = Object.fromEntries(
      Object.entries(event.headers || {}).map(([key, value]) => [
        key.toLowerCase(),
        value,
      ]),
    );
    const ip =
      headers["x-nf-client-connection-ip"] ||
      headers["x-forwarded-for"] ||
      "unknown";
    const recent = (tries.get(ip) || []).filter(
      (time) => Date.now() - time < 600000,
    );
    if (recent.length >= 10) {
      return json(429, { error: "Too many attempts. Try again in 10 minutes." });
    }
    const username = String(body.username || "").trim().toLowerCase();
    const { rows } = await pool.query(
      "SELECT * FROM users WHERE username=$1",
      [username],
    );
    const user = rows[0];
    if (!user || !bcrypt.compareSync(String(body.password || ""), user.hash)) {
      tries.set(ip, [...recent, Date.now()]);
      return json(401, { error: "Wrong username or password" });
    }
    if (!user.active) return json(403, { error: "This account is disabled" });
    tries.delete(ip);
    return json(200, {
      token: jwt.sign({ id: user.id }, secret, { expiresIn: "7d" }),
      user: { username: user.username, name: user.name, role: user.role },
    });
  }

  const user = await authenticate(event, pool, secret);
  if (pathname === "/api/me" && method === "GET") return json(200, user);
  if (pathname === "/api/records" && method === "GET") {
    const { rows } = await pool.query(
      "SELECT * FROM records WHERE user_id=$1",
      [user.id],
    );
    return json(
      200,
      rows.map((record) => ({
        id: Number(record.id),
        kind: record.kind,
        date: record.date,
        ...JSON.parse(record.data),
      })),
    );
  }
  if (pathname === "/api/records" && method === "POST") {
    const record = clean(parseBody(event));
    const { rows } = await pool.query(
      "INSERT INTO records(user_id,kind,date,data) VALUES($1,$2,$3,$4) RETURNING id",
      [user.id, record.kind, record.date, record.data],
    );
    return json(200, { id: Number(rows[0].id) });
  }

  const recordMatch = pathname.match(/^\/api\/records\/(\d+)$/);
  if (recordMatch && method === "PUT") {
    const record = clean(parseBody(event));
    await pool.query(
      "UPDATE records SET kind=$1,date=$2,data=$3 WHERE id=$4 AND user_id=$5",
      [record.kind, record.date, record.data, recordMatch[1], user.id],
    );
    return json(200, { ok: 1 });
  }
  if (recordMatch && method === "DELETE") {
    await pool.query(
      "DELETE FROM records WHERE id=$1 AND user_id=$2",
      [recordMatch[1], user.id],
    );
    return json(200, { ok: 1 });
  }

  if (pathname === "/api/backup" && method === "GET") {
    const { rows } = await pool.query(
      "SELECT * FROM records WHERE user_id=$1",
      [user.id],
    );
    return json(
      200,
      rows.map((record) => ({
        id: Number(record.id),
        kind: record.kind,
        date: record.date,
        ...JSON.parse(record.data),
      })),
    );
  }
  if (pathname === "/api/restore" && method === "POST") {
    const body = parseBody(event);
    await restoreRecords(pool, user.id, body.records);
    return json(200, { ok: 1 });
  }

  if (pathname === "/api/admin/users" && method === "GET") {
    requireAdmin(user);
    const { rows } = await pool.query(`
      SELECT id,username,name,role,active,
        (SELECT count(*)::int FROM records r WHERE r.user_id=users.id) records
      FROM users
    `);
    return json(200, rows);
  }
  if (pathname === "/api/admin/users" && method === "POST") {
    requireAdmin(user);
    const body = parseBody(event);
    await createUser(
      pool,
      String(body.username || "").trim().toLowerCase(),
      body.name,
      body.password,
    );
    return json(200, { ok: 1 });
  }

  const userMatch = pathname.match(/^\/api\/admin\/users\/(\d+)$/);
  if (userMatch && method === "PUT") {
    requireAdmin(user);
    const { password, active } = parseBody(event);
    if (password !== undefined) {
      if (String(password).length < 6) {
        throw new ApiError(400, "Password must be at least 6 characters");
      }
      await pool.query("UPDATE users SET hash=$1 WHERE id=$2", [
        bcrypt.hashSync(password, 10),
        userMatch[1],
      ]);
    }
    if (active !== undefined) {
      if (Number(userMatch[1]) === Number(user.id)) {
        throw new ApiError(400, "You cannot disable yourself");
      }
      await pool.query("UPDATE users SET active=$1 WHERE id=$2", [
        active ? 1 : 0,
        userMatch[1],
      ]);
    }
    return json(200, { ok: 1 });
  }
  if (userMatch && method === "DELETE") {
    requireAdmin(user);
    if (Number(userMatch[1]) === Number(user.id)) {
      throw new ApiError(400, "You cannot delete yourself");
    }
    await pool.query("DELETE FROM users WHERE id=$1", [userMatch[1]]);
    return json(200, { ok: 1 });
  }

  return json(404, { error: "Not found" });
}

export async function handler(event) {
  try {
    const secret = getSecret();
    const pool = getPool();
    await ensureSchema();
    await ensureInitialAdmin(pool);
    const pathname = (event.path || new URL(event.rawUrl).pathname).replace(
      /^\/\.netlify\/functions\/api(?=\/|$)/,
      "/api",
    );
    return await route(event, pathname, pool, secret);
  } catch (error) {
    if (error instanceof ApiError) {
      return json(error.status, { error: error.message });
    }
    if (error.message === "DATABASE_URL is not configured") {
      return json(503, {
        error: "Set DATABASE_URL in Netlify environment variables.",
      });
    }
    console.error("Netlify API request failed", error);
    return json(500, {
      error: "The API could not complete the request. Check the Netlify function logs.",
    });
  }
}
