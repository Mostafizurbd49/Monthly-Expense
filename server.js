import express from "express";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

const dir = path.dirname(fileURLToPath(import.meta.url));
fs.mkdirSync(path.join(dir, "data"), { recursive: true });
const db = new Database(path.join(dir, "data", "app.db"));
db.pragma("journal_mode = WAL");
db.exec(`
create table if not exists users(id integer primary key autoincrement, username text unique not null, name text, hash text not null, role text default 'user', active integer default 1);
create table if not exists records(id integer primary key autoincrement, user_id integer not null, kind text not null, date text, data text not null);
create index if not exists ix_rec on records(user_id, kind);`);

const secretFile = path.join(dir, "data", "secret.txt");
if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, crypto.randomBytes(32).toString("hex"));
const SECRET = fs.readFileSync(secretFile, "utf8");

const KINDS = ["account", "loan", "lend", "invest", "income", "expense", "loanpay", "lendpay", "invreturn", "transfer"];
const REFS = { account: "account", from: "account", to: "account", loan: "loan", lend: "lend", invest: "invest" };
const NUMS = ["amount", "total", "principal", "interest", "opening", "emi", "rate", "currentValue"];

const insRec = db.prepare("insert into records(user_id,kind,date,data) values(?,?,?,?)");
function createUser(username, name, password, role = "user") {
  if (!/^[a-z0-9_.-]{3,30}$/.test(username)) throw Error("Username: 3-30 chars, a-z 0-9 . _ -");
  if (String(password).length < 6) throw Error("Password must be at least 6 characters");
  db.transaction(() => {
    const { lastInsertRowid: id } = db.prepare("insert into users(username,name,hash,role) values(?,?,?,?)")
      .run(username, name || username, bcrypt.hashSync(password, 10), role);
    insRec.run(id, "account", null, JSON.stringify({ name: "Cash in Hand", type: "Cash", opening: 0 }));
  })();
}
if (!db.prepare("select count(*) c from users").get().c) {
  createUser("admin", "Administrator", "admin123", "admin");
  console.log("First run: admin login -> admin / admin123  (change it from the Admin panel!)");
}

function clean(b) {
  if (!KINDS.includes(b.kind)) throw Error("Invalid record type");
  if (b.date && !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) throw Error("Invalid date");
  const { kind, date, id, ...data } = b;
  for (const k in data) {
    if (NUMS.includes(k) && data[k] !== "" && (!Number.isFinite(+data[k]) || +data[k] < 0)) throw Error(k + " must be a positive number");
    if (typeof data[k] === "string") data[k] = data[k].slice(0, 300);
  }
  return { kind, date: date || null, data: JSON.stringify(data) };
}

const app = express();
app.use(express.json({ limit: "5mb" }));
const h = (f) => (q, s) => { try { f(q, s); } catch (e) { s.status(400).json({ error: e.message }); } };
const tries = new Map();

app.post("/api/login", h((q, s) => {
  const ip = q.ip, t = (tries.get(ip) || []).filter((x) => Date.now() - x < 600000);
  if (t.length >= 10) return s.status(429).json({ error: "Too many attempts. Try again in 10 minutes." });
  const u = db.prepare("select * from users where username=?").get(String(q.body.username || "").trim().toLowerCase());
  if (!u || !bcrypt.compareSync(String(q.body.password || ""), u.hash)) { tries.set(ip, [...t, Date.now()]); return s.status(401).json({ error: "Wrong username or password" }); }
  if (!u.active) return s.status(403).json({ error: "This account is disabled" });
  s.json({ token: jwt.sign({ id: u.id }, SECRET, { expiresIn: "7d" }), user: { username: u.username, name: u.name, role: u.role } });
}));

const auth = (q, s, next) => {
  try {
    const { id } = jwt.verify((q.headers.authorization || "").slice(7), SECRET);
    const u = db.prepare("select id,username,name,role from users where id=? and active=1").get(id);
    if (!u) throw 0; q.user = u; next();
  } catch { s.status(401).json({ error: "Please log in" }); }
};
const admin = (q, s, next) => (q.user.role === "admin" ? next() : s.status(403).json({ error: "Admins only" }));
app.use("/api", auth);

app.get("/api/me", (q, s) => s.json(q.user));
const out = (r) => ({ id: r.id, kind: r.kind, date: r.date, ...JSON.parse(r.data) });
app.get("/api/records", (q, s) => s.json(db.prepare("select * from records where user_id=?").all(q.user.id).map(out)));
app.post("/api/records", h((q, s) => { const c = clean(q.body); s.json({ id: insRec.run(q.user.id, c.kind, c.date, c.data).lastInsertRowid }); }));
app.put("/api/records/:id", h((q, s) => {
  const c = clean(q.body);
  db.prepare("update records set kind=?,date=?,data=? where id=? and user_id=?").run(c.kind, c.date, c.data, q.params.id, q.user.id); s.json({ ok: 1 });
}));
app.delete("/api/records/:id", (q, s) => { db.prepare("delete from records where id=? and user_id=?").run(q.params.id, q.user.id); s.json({ ok: 1 }); });

app.get("/api/backup", (q, s) => s.json(db.prepare("select * from records where user_id=?").all(q.user.id).map(out)));
app.post("/api/restore", h((q, s) => {
  const rows = q.body.records; if (!Array.isArray(rows)) throw Error("Invalid backup file");
  const items = rows.map((r) => ({ old: r.id, ...clean(r), obj: r }));
  db.transaction(() => {
    db.prepare("delete from records where user_id=?").run(q.user.id);
    const map = {}; // kind -> old id -> new id
    const order = (x) => { const i = ["account", "loan", "lend", "invest"].indexOf(x.kind); return i < 0 ? 9 : i; };
    for (const it of items.sort((a, b) => order(a) - order(b))) {
      const d = JSON.parse(it.data);
      for (const f in REFS) if (d[f] != null && d[f] !== "") d[f] = map[REFS[f]]?.[d[f]] ?? "";
      const id = insRec.run(q.user.id, it.kind, it.date, JSON.stringify(d)).lastInsertRowid;
      (map[it.kind] ||= {})[it.old] = id;
    }
  })();
  s.json({ ok: 1 });
}));

app.get("/api/admin/users", admin, (q, s) =>
  s.json(db.prepare("select id,username,name,role,active,(select count(*) from records r where r.user_id=users.id) records from users").all()));
app.post("/api/admin/users", admin, h((q, s) => { createUser(String(q.body.username || "").trim().toLowerCase(), q.body.name, q.body.password); s.json({ ok: 1 }); }));
app.put("/api/admin/users/:id", admin, h((q, s) => {
  const { password, active } = q.body;
  if (password !== undefined) { if (String(password).length < 6) throw Error("Password must be at least 6 characters"); db.prepare("update users set hash=? where id=?").run(bcrypt.hashSync(password, 10), q.params.id); }
  if (active !== undefined) { if (+q.params.id === q.user.id) throw Error("You cannot disable yourself"); db.prepare("update users set active=? where id=?").run(active ? 1 : 0, q.params.id); }
  s.json({ ok: 1 });
}));
app.delete("/api/admin/users/:id", admin, h((q, s) => {
  if (+q.params.id === q.user.id) throw Error("You cannot delete yourself");
  db.transaction(() => { db.prepare("delete from records where user_id=?").run(q.params.id); db.prepare("delete from users where id=?").run(q.params.id); })();
  s.json({ ok: 1 });
}));

app.use(express.static(path.join(dir, "dist")));
app.get("*", (q, s) => s.sendFile(path.join(dir, "dist", "index.html")));
const PORT = process.env.PORT || 3000;
app.listen(PORT, "0.0.0.0", () => console.log(`Monthly Expense Tracker running: http://localhost:${PORT}`));
