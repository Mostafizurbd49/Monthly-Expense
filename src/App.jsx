import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  LABEL,
  MODS,
  ORDER,
  fd,
  iso,
  loanOut,
  lendOut,
  n,
  range,
  snap,
  stats,
  taka,
  today,
} from "./lib.js";

const api = async (path, opt = {}) => {
  const t = localStorage.getItem("tok");
  const r = await fetch("/api" + path, {
    ...opt,
    headers: {
      "Content-Type": "application/json",
      ...(t && { Authorization: "Bearer " + t }),
    },
    body: opt.body && JSON.stringify(opt.body),
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && t) {
    localStorage.removeItem("tok");
    location.reload();
  }
  if (!r.ok) throw new Error(j.error || "Something went wrong");
  return j;
};
const download = (name, text, type) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
};
const COLORS = [
  "#0f766e",
  "#f59e0b",
  "#6366f1",
  "#ef4444",
  "#14b8a6",
  "#8b5cf6",
  "#f97316",
  "#64748b",
];
const card = "rounded-2xl border border-line bg-card p-4";
const btn =
  "rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-50";
const ghost = "rounded-lg border border-line px-3 py-2 text-sm hover:bg-bg";

/* ---------------- Login ---------------- */
function Login({ onIn }) {
  const [u, setU] = useState(""),
    [p, setP] = useState(""),
    [showPassword, setShowPassword] = useState(false),
    [err, setErr] = useState("");
  const go = async (e) => {
    e.preventDefault();
    try {
      const r = await api("/login", {
        method: "POST",
        body: { username: u, password: p },
      });
      localStorage.setItem("tok", r.token);
      onIn(r.user);
    } catch (x) {
      setErr(x.message);
    }
  };
  return (
    <div className="grid min-h-screen place-items-center p-5">
      <form onSubmit={go} className={card + " w-full max-w-sm space-y-4 p-6"}>
        <h1 className="text-2xl font-bold">Monthly Expense Tracker</h1>
        <p className="text-sm text-mute">
          Log in with the username and password given by your administrator.
        </p>
        <input
          placeholder="Username"
          value={u}
          onChange={(e) => setU(e.target.value)}
          autoFocus
        />
        <div className="relative">
          <input
            id="login-password"
            placeholder="Password"
            type={showPassword ? "text" : "password"}
            className="pr-16"
            value={p}
            onChange={(e) => setP(e.target.value)}
            autoComplete="current-password"
          />
          <button
            type="button"
            className="absolute inset-y-0 right-0 px-3 text-sm font-medium text-brand hover:underline"
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            aria-controls="login-password"
            onClick={() => setShowPassword((shown) => !shown)}
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
        {err && <p className="text-sm text-neg">{err}</p>}
        <button className={btn + " w-full"}>Log in</button>
      </form>
    </div>
  );
}

/* ---------------- Generic record form ---------------- */
function Form({ mod, R, init, onSave, onClose }) {
  const m = MODS[mod];
  const [v, setV] = useState(() => {
    if (init) return init;
    const o = { date: today() };
    m.f
      .filter((f) => f.t === "ref" && f.kind === "account")
      .forEach((f) => {
        const a = R.find((r) => r.kind === "account");
        if (a) o[f.k] = a.id;
      });
    return o;
  });
  const [err, setErr] = useState("");
  const set = (k, x) => setV((o) => ({ ...o, [k]: x }));
  const opts = (f) => [
    ...new Set([
      ...(f.o || []),
      ...R.filter((r) => r.kind === mod)
        .map((r) => r[f.k])
        .filter(Boolean),
    ]),
  ];
  const submit = async (e) => {
    e.preventDefault();
    for (const f of m.f)
      if (f.req && (v[f.k] === undefined || v[f.k] === ""))
        return setErr(`${f.l} is required`);
    try {
      await onSave(v);
    } catch (x) {
      setErr(x.message);
    }
  };
  return (
    <div className="fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-black/50 p-4">
      <form onSubmit={submit} className={card + " w-full max-w-2xl p-6"}>
        <h2 className="mb-4 text-lg font-bold">
          {init ? "Edit" : "Add"} · {m.t}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {m.f.map((f) => (
            <label key={f.k} className="text-sm">
              <span className="mb-1 block text-mute">
                {f.l}
                {f.req ? " *" : ""}
              </span>
              {f.t === "sel" ? (
                <select
                  value={v[f.k] ?? ""}
                  onChange={(e) => set(f.k, e.target.value)}
                >
                  <option value="">-</option>
                  {f.o.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              ) : f.t === "ref" ? (
                <select
                  value={v[f.k] ?? ""}
                  onChange={(e) => set(f.k, e.target.value)}
                >
                  <option value="">-</option>
                  {R.filter((r) => r.kind === f.kind).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r[LABEL[f.kind]]}
                    </option>
                  ))}
                </select>
              ) : f.t === "combo" ? (
                <>
                  <input
                    list={"dl" + f.k}
                    value={v[f.k] ?? ""}
                    onChange={(e) => set(f.k, e.target.value)}
                  />
                  <datalist id={"dl" + f.k}>
                    {opts(f).map((o) => (
                      <option key={o} value={o} />
                    ))}
                  </datalist>
                </>
              ) : (
                <input
                  type={
                    f.t === "num" ? "number" : f.t === "date" ? "date" : "text"
                  }
                  min={f.t === "num" ? 0 : undefined}
                  step="any"
                  value={v[f.k] ?? ""}
                  onChange={(e) => set(f.k, e.target.value)}
                />
              )}
            </label>
          ))}
        </div>
        {err && <p className="mt-3 text-sm text-neg">{err}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={ghost} onClick={onClose}>
            Cancel
          </button>
          <button className={btn}>Save</button>
        </div>
      </form>
    </div>
  );
}

/* ---------------- Generic module page ---------------- */
function Module({ mod, R, reload }) {
  const m = MODS[mod];
  const [q, setQ] = useState(""),
    [form, setForm] = useState(null);
  const label = (k, id) =>
    R.find((r) => String(r.id) === String(id))?.[LABEL[k]] ?? "";
  const cell = (r, f) =>
    f.t === "date"
      ? fd(r[f.k])
      : f.t === "num"
        ? r[f.k] === undefined || r[f.k] === ""
          ? ""
          : f.k === "rate"
            ? r[f.k] + "%"
            : taka(r[f.k])
        : f.t === "ref"
          ? label(f.kind, r[f.k])
          : (r[f.k] ?? "");
  const fields = m.f.filter((f) => f.k !== "note" && f.k !== "ref");
  const rows = R.filter((r) => r.kind === mod)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
    .map((r) => ({
      r,
      c: [
        ...fields.map((f) => cell(r, f)),
        ...(m.calc || []).map(([, fn]) => fn(r, R)),
      ],
    }))
    .filter((x) => x.c.join(" ").toLowerCase().includes(q.toLowerCase()));
  const heads = [...fields.map((f) => f.l), ...(m.calc || []).map((c) => c[0])];
  const save = async (v) => {
    await api(v.id ? "/records/" + v.id : "/records", {
      method: v.id ? "PUT" : "POST",
      body: { ...v, kind: mod },
    });
    setForm(null);
    reload();
  };
  const del = async (r) => {
    if (confirm("Delete this record? This cannot be undone.")) {
      await api("/records/" + r.id, { method: "DELETE" });
      reload();
    }
  };
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold">{m.t}</h1>
        <input
          className="!w-56"
          placeholder="Search…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button className={btn} onClick={() => setForm(false)}>
          + Add
        </button>
      </div>
      <div className={card + " overflow-x-auto p-0"}>
        <table className="w-full min-w-max text-left text-sm">
          <thead className="border-b border-line text-mute">
            <tr>
              {heads.map((h) => (
                <th key={h} className="px-4 py-3 font-medium">
                  {h}
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ r, c }) => (
              <tr key={r.id} className="border-b border-line/60 last:border-0">
                {c.map((x, i) => (
                  <td key={i} className="px-4 py-2.5">
                    {x}
                  </td>
                ))}
                <td className="whitespace-nowrap px-4 text-right">
                  <button
                    className="mr-3 text-brand"
                    onClick={() => setForm(r)}
                  >
                    Edit
                  </button>
                  <button className="text-neg" onClick={() => del(r)}>
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td
                  className="px-4 py-8 text-center text-mute"
                  colSpan={heads.length + 1}
                >
                  No records yet. Use “+ Add” to create the first one.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {form !== null && (
        <Form
          mod={mod}
          R={R}
          init={form || undefined}
          onSave={save}
          onClose={() => setForm(null)}
        />
      )}
    </div>
  );
}

/* ---------------- Dashboard ---------------- */
function Dashboard({ R }) {
  const [p, setP] = useState("month"),
    [c, setC] = useState({ from: "", to: "" });
  const [f, t] = range(p, c);
  const S = snap(R),
    st = stats(R, f, t);
  const months = [...Array(6)].map((_, i) => {
    const d = new Date(
      new Date().getFullYear(),
      new Date().getMonth() - 5 + i,
      1,
    );
    const s = stats(
      R,
      iso(d),
      iso(new Date(d.getFullYear(), d.getMonth() + 1, 0)),
    );
    return {
      m: d.toLocaleString("en", { month: "short" }),
      Income: s.income,
      Expense: s.expense,
    };
  });
  const cats = {};
  st.rs
    .filter((r) => r.kind === "expense")
    .forEach(
      (r) =>
        (cats[r.category || "Other"] =
          (cats[r.category || "Other"] || 0) + n(r.amount)),
    );
  const interest = st.rs
    .filter((r) => r.kind === "loanpay")
    .reduce((s, r) => s + n(r.interest), 0);
  if (interest) cats["Loan interest"] = interest;
  const pie = Object.entries(cats)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
  const loans = R.filter((r) => r.kind === "loan");
  const soon = iso(new Date(Date.now() + 7 * 864e5)),
    soon30 = iso(new Date(Date.now() + 30 * 864e5));
  const rem = [
    ...loans
      .filter(
        (l) =>
          l.status !== "Closed" &&
          l.next &&
          l.next <= soon &&
          loanOut(l, R) > 0,
      )
      .map((l) => [
        l.next < today() ? "Overdue" : "Due soon",
        `${l.lender}: EMI ${taka(l.emi)} on ${fd(l.next)}`,
      ]),
    ...R.filter(
      (r) =>
        r.kind === "lend" &&
        r.expected &&
        r.expected < today() &&
        lendOut(r, R) > 0,
    ).map((r) => [
      "Overdue",
      `${r.borrower} owes ${taka(lendOut(r, R))} (was due ${fd(r.expected)})`,
    ]),
    ...R.filter(
      (r) =>
        r.kind === "invest" &&
        r.status === "Active" &&
        r.maturity &&
        r.maturity <= soon30,
    ).map((r) => ["Maturity", `${r.name} matures on ${fd(r.maturity)}`]),
  ];
  const top = pie[0],
    dti = st.income ? (st.loanPaid / st.income) * 100 : 0;
  const tips = [
    top &&
      `Your highest spending is ${top.name} (${taka(top.value)}, ${Math.round((top.value / st.expense) * 100)}% of expenses).`,
    st.income &&
      (st.rate < 20
        ? `Savings rate is ${st.rate.toFixed(1)}%. Aim for at least 20% by trimming your top category.`
        : `Savings rate is ${st.rate.toFixed(1)}%. Good work, keep it up.`),
    dti > 40 &&
      `Loan repayments take ${dti.toFixed(0)}% of your income, which is high. Avoid new debt until it falls below 40%.`,
  ].filter(Boolean);
  const cards = [
    ["Income", st.income, "pos"],
    ["Expenses", st.expense, "neg"],
    ["Savings", st.savings],
    ["Available balance", S.cash],
    ["Outstanding loans", S.debt],
    ["Money lent (receivable)", S.recv],
    ["Total investment", S.inv],
    ["Investment returns", st.invInc, "pos"],
    ["Loan repayments", st.loanPaid],
    ["Net worth", S.net],
  ];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-bold">Dashboard</h1>
        <select
          className="!w-44"
          value={p}
          onChange={(e) => setP(e.target.value)}
        >
          {[
            ["today", "Today"],
            ["week", "This week"],
            ["month", "This month"],
            ["last", "Last month"],
            ["custom", "Custom range"],
            ["all", "All time"],
          ].map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        {p === "custom" && (
          <>
            <input
              type="date"
              className="!w-40"
              value={c.from}
              onChange={(e) => setC({ ...c, from: e.target.value })}
            />
            <input
              type="date"
              className="!w-40"
              value={c.to}
              onChange={(e) => setC({ ...c, to: e.target.value })}
            />
          </>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map(([l, v, tone]) => (
          <div key={l} className={card}>
            <p className="text-xs text-mute">{l}</p>
            <p
              className={
                "mt-1 text-xl font-bold " +
                (tone === "pos" ? "text-pos" : tone === "neg" ? "text-neg" : "")
              }
            >
              {taka(v)}
            </p>
          </div>
        ))}
        <div className={card}>
          <p className="text-xs text-mute">Savings rate</p>
          <p className="mt-1 text-xl font-bold">{st.rate.toFixed(1)}%</p>
        </div>
        <div className={card}>
          <p className="text-xs text-mute">Net cash flow</p>
          <p
            className={
              "mt-1 text-xl font-bold " +
              (st.savings < 0 ? "text-neg" : "text-pos")
            }
          >
            {taka(st.savings)}
          </p>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className={card}>
          <h2 className="mb-2 font-semibold">Income vs Expense (6 months)</h2>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={months}>
              <XAxis dataKey="m" tickLine={false} />
              <YAxis width={50} tickLine={false} />
              <Tooltip formatter={(v) => taka(v)} />
              <Legend />
              <Bar dataKey="Income" fill="#059669" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Expense" fill="#ef4444" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className={card}>
          <h2 className="mb-2 font-semibold">Expense categories</h2>
          {pie.length ? (
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie
                  data={pie}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={50}
                  outerRadius={85}
                >
                  {pie.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v) => taka(v)} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <p className="py-16 text-center text-sm text-mute">
              No expenses in this period.
            </p>
          )}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className={card}>
          <h2 className="mb-3 font-semibold">Loan repayment progress</h2>
          {loans.length ? (
            loans.map((l) => {
              const pct = Math.min(
                100,
                Math.max(0, ((n(l.total) - loanOut(l, R)) / n(l.total)) * 100),
              );
              return (
                <div key={l.id} className="mb-3 text-sm">
                  <div className="flex justify-between">
                    <span>{l.lender}</span>
                    <span className="text-mute">{pct.toFixed(0)}%</span>
                  </div>
                  <div className="mt-1 h-2 rounded bg-line">
                    <div
                      className="h-2 rounded bg-brand"
                      style={{ width: pct + "%" }}
                    />
                  </div>
                </div>
              );
            })
          ) : (
            <p className="text-sm text-mute">No loans recorded.</p>
          )}
        </div>
        <div className={card}>
          <h2 className="mb-3 font-semibold">Reminders</h2>
          {rem.length ? (
            rem.map(([k, x], i) => (
              <p key={i} className="mb-2 text-sm">
                <b className={k === "Overdue" ? "text-neg" : "text-brand"}>
                  {k}
                </b>{" "}
                · {x}
              </p>
            ))
          ) : (
            <p className="text-sm text-mute">Nothing due in the next 7 days.</p>
          )}
        </div>
        <div className={card}>
          <h2 className="mb-3 font-semibold">Smart insights</h2>
          {tips.length ? (
            tips.map((x, i) => (
              <p key={i} className="mb-2 text-sm">
                {x}
              </p>
            ))
          ) : (
            <p className="text-sm text-mute">
              Add income and expenses to see insights.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------- Monthly statement ---------------- */
function Statement({ R }) {
  const [mo, setMo] = useState(today().slice(0, 7));
  const [y, m] = mo.split("-").map(Number);
  const first = `${mo}-01`,
    last = iso(new Date(y, m, 0));
  const op = snap(R, iso(new Date(y, m - 1, 0))),
    cl = snap(R, last),
    st = stats(R, first, last);
  const rows = [
    ["Opening balance", op.cash],
    ["Total income", st.income],
    ["Total expenses", st.expense],
    ["Loan installments paid", st.loanPaid],
    ["Investment income", st.invInc],
    ["Money lent", st.lent],
    ["Money recovered", st.recovered],
    ["New loans taken", st.newLoans],
    ["Total savings (income - expenses)", st.savings],
    ["Closing balance", cl.cash],
    ["Outstanding debt", cl.debt],
    ["Total investment value", cl.inv],
    ["Net worth", cl.net],
  ];
  return (
    <div className="max-w-2xl">
      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        <h1 className="mr-auto text-2xl font-bold">Monthly Statement</h1>
        <input
          type="month"
          className="!w-44"
          value={mo}
          onChange={(e) => e.target.value && setMo(e.target.value)}
        />
        <button
          className={ghost}
          onClick={() =>
            download(
              `statement-${mo}.csv`,
              "\uFEFFItem,Amount (BDT)\n" +
                rows.map(([a, b]) => `"${a}",${b}`).join("\n"),
              "text/csv",
            )
          }
        >
          Download CSV / Excel
        </button>
        <button className={btn} onClick={() => window.print()}>
          Print / Save PDF
        </button>
      </div>
      <div className={card + " p-0"}>
        <p className="border-b border-line px-4 py-3 font-semibold">
          Statement for {fd(first)} to {fd(last)}
        </p>
        {rows.map(([a, b], i) => (
          <div
            key={a}
            className={
              "flex justify-between px-4 py-2.5 text-sm " +
              ([0, 9, 12].includes(i) ? "bg-bg font-semibold" : "")
            }
          >
            <span>{a}</span>
            <span>{taka(b)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Admin panel ---------------- */
function Admin() {
  const [us, setUs] = useState([]),
    [msg, setMsg] = useState(""),
    [f, setF] = useState({ username: "", name: "", password: "" });
  const load = () => api("/admin/users").then(setUs);
  useEffect(() => {
    load();
  }, []);
  const run = async (fn, ok = "Done") => {
    try {
      await fn();
      setMsg(ok);
      load();
    } catch (e) {
      setMsg(e.message);
    }
  };
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Admin · Users</h1>
      <form
        className={card + " grid gap-3 sm:grid-cols-4"}
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () =>
              api("/admin/users", { method: "POST", body: f }).then(() =>
                setF({ username: "", name: "", password: "" }),
              ),
            "User created. Share the username and password with them.",
          );
        }}
      >
        <input
          placeholder="Username (a-z, 0-9)"
          value={f.username}
          onChange={(e) => setF({ ...f, username: e.target.value })}
        />
        <input
          placeholder="Full name"
          value={f.name}
          onChange={(e) => setF({ ...f, name: e.target.value })}
        />
        <input
          placeholder="Password (min 6)"
          value={f.password}
          onChange={(e) => setF({ ...f, password: e.target.value })}
        />
        <button className={btn}>Create user</button>
      </form>
      {msg && <p className="text-sm text-brand">{msg}</p>}
      <div className={card + " overflow-x-auto p-0"}>
        <table className="w-full min-w-max text-left text-sm">
          <thead className="border-b border-line text-mute">
            <tr>
              {["Username", "Name", "Role", "Records", "Status", ""].map(
                (h) => (
                  <th key={h} className="px-4 py-3 font-medium">
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {us.map((u) => (
              <tr key={u.id} className="border-b border-line/60 last:border-0">
                <td className="px-4 py-2.5">{u.username}</td>
                <td className="px-4">{u.name}</td>
                <td className="px-4">{u.role}</td>
                <td className="px-4">{u.records}</td>
                <td className="px-4">{u.active ? "Active" : "Disabled"}</td>
                <td className="space-x-3 whitespace-nowrap px-4 text-right">
                  <button
                    className="text-brand"
                    onClick={() => {
                      const p = prompt("New password (min 6 characters)");
                      if (p)
                        run(
                          () =>
                            api("/admin/users/" + u.id, {
                              method: "PUT",
                              body: { password: p },
                            }),
                          "Password changed",
                        );
                    }}
                  >
                    Reset password
                  </button>
                  <button
                    className="text-brand"
                    onClick={() =>
                      run(() =>
                        api("/admin/users/" + u.id, {
                          method: "PUT",
                          body: { active: !u.active },
                        }),
                      )
                    }
                  >
                    {u.active ? "Disable" : "Enable"}
                  </button>
                  <button
                    className="text-neg"
                    onClick={() =>
                      confirm(`Delete ${u.username} and ALL their data?`) &&
                      run(() =>
                        api("/admin/users/" + u.id, { method: "DELETE" }),
                      )
                    }
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------------- App shell ---------------- */
export default function App() {
  const [user, setUser] = useState(null),
    [ready, setReady] = useState(false),
    [R, setR] = useState([]),
    [page, setPage] = useState("dash");
  const [dark, setDark] = useState(localStorage.getItem("dark") === "1");
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("dark", dark ? "1" : "0");
  }, [dark]);
  const reload = () =>
    api("/records").then((rows) =>
      setR(rows.map((r) => ({ ...r, date: r.date || "0000-01-01" }))),
    );
  useEffect(() => {
    if (localStorage.getItem("tok"))
      api("/me")
        .then(setUser)
        .catch(() => {})
        .finally(() => setReady(true));
    else setReady(true);
  }, []);
  useEffect(() => {
    if (user) reload();
  }, [user]);
  if (!ready) return null;
  if (!user) return <Login onIn={setUser} />;

  const backup = async () =>
    download(
      `monthly-expense-backup-${today()}.json`,
      JSON.stringify({ records: await api("/backup") }),
      "application/json",
    );
  const restore = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    file.text().then(async (t) => {
      if (confirm("Restoring REPLACES all your current data. Continue?")) {
        try {
          await api("/restore", { method: "POST", body: JSON.parse(t) });
          reload();
          alert("Restored");
        } catch (x) {
          alert(x.message);
        }
      }
    });
    e.target.value = "";
  };
  const items = [
    ["dash", "Dashboard"],
    ...ORDER.map((k) => [k, MODS[k].t]),
    ["stmt", "Monthly Statement"],
    ...(user.role === "admin" ? [["admin", "Admin · Users"]] : []),
  ];
  return (
    <div className="md:flex">
      <aside className="flex shrink-0 gap-1 overflow-x-auto border-b border-line bg-card p-3 md:min-h-screen md:w-60 md:flex-col md:overflow-visible md:border-b-0 md:border-r print:hidden">
        <p className="hidden px-3 pb-3 text-lg font-bold text-brand md:block">
          Monthly Expense Tracker
        </p>
        {items.map(([k, l]) => (
          <button
            key={k}
            onClick={() => setPage(k)}
            className={
              "whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm " +
              (page === k ? "bg-brand text-white" : "hover:bg-bg")
            }
          >
            {l}
          </button>
        ))}
        <div className="mt-auto hidden space-y-1 pt-4 text-sm md:block">
          <p className="px-3 text-mute">{user.name}</p>
          <button
            className="w-full rounded-lg px-3 py-2 text-left hover:bg-bg"
            onClick={() => setDark(!dark)}
          >
            {dark ? "Light mode" : "Dark mode"}
          </button>
          <button
            className="w-full rounded-lg px-3 py-2 text-left hover:bg-bg"
            onClick={backup}
          >
            Download backup
          </button>
          <label className="block cursor-pointer rounded-lg px-3 py-2 hover:bg-bg">
            Restore backup
            <input type="file" accept=".json" hidden onChange={restore} />
          </label>
          <button
            className="w-full rounded-lg px-3 py-2 text-left text-neg hover:bg-bg"
            onClick={() => {
              localStorage.removeItem("tok");
              location.reload();
            }}
          >
            Log out
          </button>
        </div>
        <button
          className="rounded-lg px-3 py-2 text-sm text-neg md:hidden"
          onClick={() => {
            localStorage.removeItem("tok");
            location.reload();
          }}
        >
          Log out
        </button>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8">
        {page === "dash" ? (
          <Dashboard R={R} />
        ) : page === "stmt" ? (
          <Statement R={R} />
        ) : page === "admin" ? (
          <Admin />
        ) : (
          <Module key={page} mod={page} R={R} reload={reload} />
        )}
      </main>
    </div>
  );
}
