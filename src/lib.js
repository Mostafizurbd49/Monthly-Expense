/* ---------- helpers ---------- */
export const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const today = () => iso(new Date());
export const fd = (d) =>
  d && d > "0001-01-02" ? d.split("-").reverse().join("-") : ""; // DD-MM-YYYY
export const n = (v) => +v || 0;
export const taka = (v) =>
  (n(v) < 0 ? "-" : "") +
  "৳" +
  Math.abs(n(v)).toLocaleString("en-US", { maximumFractionDigits: 2 });
const same = (a, b) => String(a) === String(b);
const sum = (R, kind, f = "amount", p = () => true) =>
  R.filter((r) => r.kind === kind && p(r)).reduce((s, r) => s + n(r[f]), 0);

export const loanOut = (l, R) =>
  n(l.total) - sum(R, "loanpay", "principal", (r) => same(r.loan, l.id));
export const lendOut = (l, R) =>
  n(l.amount) - sum(R, "lendpay", "amount", (r) => same(r.lend, l.id));
export const invRet = (v, R) =>
  sum(R, "invreturn", "amount", (r) => same(r.invest, v.id));

export function range(p, c = {}) {
  const d = new Date(),
    y = d.getFullYear(),
    m = d.getMonth();
  if (p === "today") return [iso(d), iso(d)];
  if (p === "week") {
    const s = new Date(y, m, d.getDate() - ((d.getDay() + 1) % 7));
    return [iso(s), iso(new Date(y, s.getMonth(), s.getDate() + 6))];
  }
  if (p === "month")
    return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))];
  if (p === "last") return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
  if (p === "custom") return [c.from || "0000-01-01", c.to || "9999-12-31"];
  return ["0000-01-01", "9999-12-31"];
}

/* Position at a date: balances, debt, receivable, investments, net worth.
   Transfers only move money between accounts, so they never change totals. */
export function snap(R, cut = "9999-12-31") {
  const rs = R.filter((r) => r.date <= cut),
    bal = {};
  const add = (a, v) => {
    if (a !== undefined && a !== "") bal[a] = (bal[a] || 0) + v;
  };
  rs.forEach((r) => {
    const a = n(r.amount);
    if (r.kind === "account") add(r.id, n(r.opening));
    else if (["income", "invreturn", "lendpay"].includes(r.kind))
      add(r.account, a);
    else if (["expense", "lend", "invest"].includes(r.kind)) add(r.account, -a);
    else if (r.kind === "loan") add(r.account, n(r.total));
    else if (r.kind === "loanpay")
      add(r.account, -(n(r.principal) + n(r.interest)));
    else if (r.kind === "transfer") {
      add(r.from, -a);
      add(r.to, a);
    }
  });
  const cash = Object.values(bal).reduce((s, v) => s + v, 0);
  const debt = sum(rs, "loan", "total") - sum(rs, "loanpay", "principal");
  const recv = sum(rs, "lend") - sum(rs, "lendpay");
  const inv = rs
    .filter((r) => r.kind === "invest" && r.status !== "Closed")
    .reduce((s, r) => s + n(r.currentValue || r.amount), 0);
  return { bal, cash, debt, recv, inv, net: cash + recv + inv - debt };
}

/* Period totals. Loan principal is NOT an expense (only interest is). */
export function stats(R, f, t) {
  const rs = R.filter((r) => r.date >= f && r.date <= t);
  const S = (k, fld = "amount") => sum(rs, k, fld);
  const invInc = S("invreturn"),
    income = S("income") + invInc;
  const interest = S("loanpay", "interest"),
    expense = S("expense") + interest;
  return {
    income,
    invInc,
    expense,
    savings: income - expense,
    rate: income ? ((income - expense) / income) * 100 : 0,
    loanPaid: interest + S("loanpay", "principal"),
    lent: S("lend"),
    recovered: S("lendpay"),
    newLoans: S("loan", "total"),
    invested: S("invest"),
    rs,
  };
}

/* ---------- modules (forms + tables are generated from this) ---------- */
const PAY = ["Cash", "Bank", "Mobile Banking"];
const acct = { k: "account", l: "Account", t: "ref", kind: "account", req: 1 };
const date = (l = "Date") => ({ k: "date", l, t: "date", req: 1 });
const amt = (l = "Amount (৳)", k = "amount") => ({ k, l, t: "num", req: 1 });
const note = { k: "note", l: "Notes", t: "text" };

export const LABEL = {
  account: "name",
  loan: "lender",
  lend: "borrower",
  invest: "name",
};

export const MODS = {
  income: {
    t: "Income",
    f: [
      date(),
      { k: "source", l: "Income source", t: "text" },
      {
        k: "category",
        l: "Category",
        t: "sel",
        o: [
          "Salary",
          "Business Income",
          "Investment Returns",
          "Rental Income",
          "Freelancing",
          "Interest Income",
          "Other Income",
        ],
      },
      amt(),
      { k: "method", l: "Payment method", t: "sel", o: PAY },
      acct,
      note,
    ],
  },
  expense: {
    t: "Expenses",
    f: [
      date(),
      {
        k: "category",
        l: "Category",
        t: "combo",
        o: [
          "House Rent",
          "Food & Groceries",
          "Transportation",
          "Electricity & Utility Bills",
          "Internet & Mobile",
          "Medical Expenses",
          "Family Expenses",
          "Education",
          "Shopping",
          "Entertainment",
          "Travel",
          "Personal Expenses",
          "Loan Installments",
          "Other Expenses",
        ],
        req: 1,
      },
      { k: "desc", l: "Description", t: "text" },
      amt(),
      { k: "method", l: "Payment method", t: "sel", o: PAY },
      acct,
      note,
    ],
  },
  loan: {
    t: "Loans & Debt",
    f: [
      { k: "lender", l: "Lender / Bank", t: "text", req: 1 },
      {
        k: "type",
        l: "Loan type",
        t: "sel",
        o: [
          "Bank Loan",
          "Personal Loan",
          "Business Loan",
          "Credit Card Debt",
          "Other Loans",
        ],
      },
      amt("Total loan (৳)", "total"),
      { k: "rate", l: "Interest rate %", t: "num" },
      date("Start date"),
      { k: "end", l: "End date", t: "date" },
      { k: "emi", l: "Monthly EMI (৳)", t: "num" },
      { k: "next", l: "Next payment date", t: "date" },
      { k: "status", l: "Status", t: "sel", o: ["Active", "Closed"] },
      { ...acct, l: "Money received in", req: 0 },
      { k: "ref", l: "Loan account ref", t: "text" },
    ],
    calc: [
      ["Outstanding", (r, R) => taka(loanOut(r, R))],
      [
        "Remaining EMIs",
        (r, R) => (n(r.emi) > 0 ? Math.ceil(loanOut(r, R) / n(r.emi)) : "-"),
      ],
    ],
  },
  loanpay: {
    t: "Loan Installments",
    f: [
      date("Payment date"),
      { k: "loan", l: "Loan", t: "ref", kind: "loan", req: 1 },
      amt("Principal (৳)", "principal"),
      { k: "interest", l: "Interest (৳)", t: "num" },
      acct,
      note,
    ],
  },
  lend: {
    t: "Money Lent",
    f: [
      { k: "borrower", l: "Borrower name", t: "text", req: 1 },
      { k: "phone", l: "Contact number", t: "text" },
      amt("Amount lent (৳)"),
      date("Lending date"),
      { k: "expected", l: "Expected return date", t: "date" },
      { k: "rate", l: "Interest rate %", t: "num" },
      acct,
      note,
    ],
    calc: [
      ["Recovered", (r, R) => taka(n(r.amount) - lendOut(r, R))],
      ["Outstanding", (r, R) => taka(lendOut(r, R))],
      [
        "Overdue",
        (r, R) =>
          r.expected && r.expected < today() && lendOut(r, R) > 0
            ? "⚠ Overdue"
            : "",
      ],
    ],
  },
  lendpay: {
    t: "Lending Recoveries",
    f: [
      date("Received on"),
      { k: "lend", l: "Borrower", t: "ref", kind: "lend", req: 1 },
      amt("Amount received (৳)"),
      acct,
      note,
    ],
  },
  invest: {
    t: "Investments",
    f: [
      { k: "name", l: "Investment name", t: "text", req: 1 },
      {
        k: "category",
        l: "Category",
        t: "sel",
        o: [
          "Bank FDR",
          "Savings Scheme (DPS)",
          "Stock Market",
          "Mutual Fund",
          "Real Estate",
          "Business",
          "Bonds",
          "Other",
        ],
      },
      { k: "inst", l: "Institution / Company", t: "text" },
      amt("Invested amount (৳)"),
      date("Investment date"),
      { k: "rate", l: "Expected return %", t: "num" },
      {
        k: "freq",
        l: "Return frequency",
        t: "sel",
        o: ["Daily", "Weekly", "Monthly", "Quarterly", "Yearly"],
      },
      { k: "maturity", l: "Maturity date", t: "date" },
      { k: "currentValue", l: "Current value (৳)", t: "num" },
      {
        k: "status",
        l: "Status",
        t: "sel",
        o: ["Active", "Matured", "Closed"],
      },
      acct,
    ],
    calc: [
      ["Returns received", (r, R) => taka(invRet(r, R))],
      [
        "Profit / Loss",
        (r, R) =>
          taka(invRet(r, R) + n(r.currentValue || r.amount) - n(r.amount)),
      ],
    ],
  },
  invreturn: {
    t: "Investment Returns",
    f: [
      date("Received on"),
      { k: "invest", l: "Investment", t: "ref", kind: "invest", req: 1 },
      amt("Amount received (৳)"),
      acct,
      note,
    ],
  },
  account: {
    t: "Accounts",
    f: [
      { k: "name", l: "Account name", t: "text", req: 1 },
      {
        k: "type",
        l: "Type",
        t: "sel",
        o: ["Cash", "Bank", "bKash", "Nagad", "Rocket", "Other"],
      },
      { k: "opening", l: "Opening balance (৳)", t: "num" },
    ],
    calc: [["Balance", (r, R) => taka(snap(R).bal[r.id] || 0)]],
  },
  transfer: {
    t: "Transfers",
    f: [
      date(),
      { k: "from", l: "From account", t: "ref", kind: "account", req: 1 },
      { k: "to", l: "To account", t: "ref", kind: "account", req: 1 },
      amt(),
      note,
    ],
  },
};
export const ORDER = [
  "income",
  "expense",
  "loan",
  "loanpay",
  "lend",
  "lendpay",
  "invest",
  "invreturn",
  "account",
  "transfer",
];
