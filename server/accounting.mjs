// Double-entry accounting (migration 025). The database writes an entry for every invoice, payment, refund, discount, expense, other income
// and paid payroll by itself; these functions open and close the books, take journals that a second person approves, and add entries up
// into reports. The books show the total paid in salaries, so everything needs a ledger permission for the whole school.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { rows, one, num, text, guarded, day, lagosDay, page, staffName as NAME } from "./school-kit.mjs";
import { changes } from "./history.mjs";

const SEE = ["ledger.view", "ledger.post", "ledger.approve"];
const TYPES = ["asset", "liability", "equity", "income", "expense"], FIRST_CODE = { asset: 1200, liability: 2200, equity: 3100, income: 4500, expense: 5500 };
const SOURCES = { opening: "Opening balances", invoice: "Invoice", payment: "Payment", refund: "Refund", discount: "Discount", expense: "Expense", income: "Other income", payroll: "Payroll", journal: "Journal" };
const RULES = {
  ledger_books_pkey: "The books are already open.",
  ledger_closed: "That day is in a closed period. Use a later date, or reopen the period first.",
  ledger_too_soon: "Only days that are over can be closed.",
  ledger_waiting: "A journal dated in that period is still waiting. Approve or reject it first.",
  ledger_books_closed: "Choose a day after the books opened.",
  ledger_opening: "Check the first day and the opening amounts.",
  ledger_balanced: "Debits and credits must be equal.",
  ledger_journal_lines: "Each line needs an open account and either a debit or a credit. Fees owed and bills to pay change only through invoices and expenses.",
  ledger_not_reversible: "Only a posted journal can be reversed, and only once.",
  ledger_journals_one_reversal: "A reversal of this was already asked for.",
  ledger_journals_two_people: "You asked for this, so someone else has to approve it.",
  ledger_already_decided: "Someone has already decided on this. Refresh.",
  ledger_accounts_code: "Another account already has that number."
};
const CONFLICTS = ["ledger_closed", "ledger_waiting", "ledger_not_reversible", "ledger_journals_two_people", "ledger_already_decided"].map(k => RULES[k]);
const kept = (work, options = {}) => guarded(work, { rules: RULES, missing: "Open the books first.", ...options })
  .catch(error => { if (error instanceof AppError && error.status === 400 && CONFLICTS.includes(error.message)) error.status = 409; throw error; });

/* Naira typed by a person to whole kobo. Blank is 0. Balances can be larger than a single payment, so the limit is higher than kobo(). */
function naira(value, name) {
  const plain = String(value ?? "").replace(/[,\s₦]/g, "");
  if (!plain) return 0;
  if (!/^\d{1,11}(\.\d{1,2})?$/.test(plain)) throw new AppError(400, "Enter the " + name + " in naira, like 25000.");
  const [whole, part = ""] = plain.split(".");
  return Number(whole) * 100 + Number(part.padEnd(2, "0"));
}
const sum = (list, key) => list.reduce((total, x) => total + x[key], 0);
/* Assets and expenses grow on the debit side, the rest on the credit side. */
const own = (type, debit, credit) => ["asset", "expense"].includes(type) ? debit - credit : credit - debit;

export function createAccounting(kit) {
  const { tenancy, now, newId } = kit;
  const run = (user, schoolId, permission, work) => tenancy.mayWide(user.id, schoolId, permission, work);
  const today = () => lagosDay(now());
  const may = access => ({ post: access.wide("ledger.post"), approve: access.wide("ledger.approve") });
  const book = tx => one(tx, sql`SELECT starts_on::text AS starts_on, closed_through::text AS closed_through FROM gradepath.ledger_books WHERE school_id = gradepath.tenant_school()`);
  async function needBook(tx) {
    const b = await book(tx);
    if (!b) throw new AppError(409, "The books aren't open yet.");
    return b;
  }

  /* What each account gained between two days, or up to a day. */
  async function balances(tx, { from = null, to, campusId = "" }) {
    const list = await rows(tx, sql`SELECT a.id, a.code, a.name, a.type, a.system, a.is_money, a.status, a.category_id, coalesce(x.d, 0)::bigint AS d, coalesce(x.c, 0)::bigint AS c FROM gradepath.ledger_accounts a LEFT JOIN (
        SELECT l.account_id, sum(l.debit_kobo) AS d, sum(l.credit_kobo) AS c FROM gradepath.ledger_lines l JOIN gradepath.ledger_entries e ON e.id = l.entry_id
        WHERE l.school_id = gradepath.tenant_school() AND e.posted_on <= ${to} AND (${from}::date IS NULL OR e.posted_on >= ${from}::date) AND (${campusId} = '' OR e.campus_id = ${campusId}) GROUP BY l.account_id) x ON x.account_id = a.id
      WHERE a.school_id = gradepath.tenant_school() ORDER BY a.code`);
    return list.map(a => ({ id: a.id, code: a.code, name: a.name, type: a.type, system: a.system || "", isMoney: a.is_money, archived: a.status === "archived", fixed: Boolean(a.system || a.category_id), debit: num(a.d), credit: num(a.c), balance: own(a.type, num(a.d), num(a.c)) }));
  }

  const JOURNALS = sql`SELECT j.*, j.day::text AS on_day, ${NAME(sql`j.requested_by`)} AS asker, ${NAME(sql`j.decided_by`)} AS decider, o.number AS reversed_number,
      EXISTS (SELECT 1 FROM gradepath.ledger_journals r WHERE r.reverses = j.id AND r.status IN ('pending', 'approved')) AS undone,
      (SELECT json_agg(json_build_object('accountId', a.id, 'code', a.code, 'name', a.name, 'debit', coalesce(l.debit, 0), 'credit', coalesce(l.credit, 0)) ORDER BY l.n) FROM ROWS FROM (jsonb_to_recordset(j.lines) AS (account text, debit bigint, credit bigint)) WITH ORDINALITY AS l(account, debit, credit, n)
        JOIN gradepath.ledger_accounts a ON a.id = l.account) AS shown
    FROM gradepath.ledger_journals j LEFT JOIN gradepath.ledger_journals o ON o.id = j.reverses`;
  const shape = (j, user, can) => {
    const mine = j.requested_by === user.id, pending = j.status === "pending", lines = (j.shown || []).map(l => ({ ...l, debit: num(l.debit), credit: num(l.credit) }));
    return { id: j.id, number: j.number, day: j.on_day, memo: j.memo, status: j.status, reverses: j.reversed_number || "", reversed: j.undone, lines, total: sum(lines, "debit"), askedBy: j.asker || "A former member of staff", askedAt: num(j.requested_at),
      decidedBy: j.decided_at && j.status !== "cancelled" ? j.decider || "A former member of staff" : "", note: j.decision_note,
      can: { approve: pending && !mine && can.approve, why: pending && mine && can.approve ? RULES.ledger_journals_two_people : "", cancel: pending && mine, reverse: j.status === "approved" && !j.reverses && !j.undone && can.post } };
  };
  async function needJournal(tx, id) {
    const j = await one(tx, sql`${JOURNALS} WHERE j.school_id = gradepath.tenant_school() AND j.id = ${String(id)}`);
    if (!j) throw new AppError(404, "Journal not found.");
    return j;
  }

  /* The Accounting page: accounts with balances, journals, bills to pay, and whether the books agree with the records. */
  const overview = (user, schoolId) => run(user, schoolId, SEE, async (tx, roles, access) => {
    const b = await book(tx), can = may(access);
    if (!b) return { open: false, can, today: today() };
    const accounts = await balances(tx, { to: "9999-12-31" });
    const journals = await rows(tx, sql`${JOURNALS} WHERE j.school_id = gradepath.tenant_school() ORDER BY (j.status = 'pending') DESC, j.requested_at DESC, j.id LIMIT 50`);
    const checks = await rows(tx, sql`SELECT name, books, records FROM gradepath.ledger_checks()`);
    const bills = await rows(tx, sql`SELECT e.source_id, min(e.memo) FILTER (WHERE e.event = 'approve') AS memo, min(e.happened_on)::text AS since, sum(l.credit_kobo - l.debit_kobo)::bigint AS owed FROM gradepath.ledger_lines l JOIN gradepath.ledger_entries e ON e.id = l.entry_id JOIN gradepath.ledger_accounts a ON a.id = l.account_id
      WHERE l.school_id = gradepath.tenant_school() AND a.system = 'payable' AND e.source = 'expense' GROUP BY e.source_id HAVING sum(l.credit_kobo - l.debit_kobo) > 0 ORDER BY min(e.happened_on), e.source_id LIMIT 200`);
    return { open: true, can, today: today(), startsOn: b.starts_on, closedThrough: b.closed_through, accounts, journals: journals.map(j => shape(j, user, can)),
      checks: checks.map(c => ({ name: c.name, books: num(c.books), records: num(c.records), ok: num(c.books) === num(c.records) })), bills: bills.map(x => ({ id: x.source_id, memo: x.memo || "Bill", since: x.since, owed: num(x.owed) })) };
  });

  /* Journals this person can approve now, or asked for and still wait. */
  const pending = async (tx, user, access) => !access.wide(...SEE) ? [] : (await rows(tx, sql`${JOURNALS} WHERE j.school_id = gradepath.tenant_school() AND j.status = 'pending' ORDER BY j.requested_at, j.id LIMIT 200`))
    .map(j => ({ ...shape(j, user, may(access)), mine: j.requested_by === user.id })).filter(j => j.mine || j.can.approve);

  async function open(user, schoolId, input = {}) {
    const startsOn = day(input.startsOn, { required: true, name: "first day" }), cash = naira(input.cash, "cash in hand"), bank = naira(input.bank, "bank balance");
    if (startsOn > today() || startsOn < "2000-01-01") throw new AppError(400, "Choose a first day that isn't in the future.");
    return run(user, schoolId, "ledger.approve", tx => kept(async () => {
      await tx.execute(sql`SELECT gradepath.ledger_open(${startsOn}::date, ${cash}::bigint, ${bank}::bigint, ${now()}::bigint)`);
      await kit.audit(tx, schoolId, user, "ledger.open", "", { startsOn });
      return { opened: true, startsOn };
    }));
  }
  /* closeThrough: the last closed day. An earlier day than before, or none, reopens a period and needs a reason. */
  async function close(user, schoolId, input = {}) {
    const through = day(input.closeThrough, { name: "last day" }), reason = clean(input.reason, 200);
    return run(user, schoolId, "ledger.approve", tx => kept(async () => {
      const b = await needBook(tx), reopening = Boolean(b.closed_through) && (!through || through < b.closed_through);
      if (!reopening && !through) throw new AppError(400, "Choose the last day to close.");
      if (through === b.closed_through) throw new AppError(409, "The books are already closed up to that day.");
      if (reopening && reason.length < 3) throw new AppError(400, "Say why the period is being reopened.");
      await tx.execute(sql`SELECT gradepath.ledger_close(${through}::date, ${now()}::bigint)`);
      await kit.audit(tx, schoolId, user, reopening ? "ledger.reopen" : "ledger.close", "", { from: b.closed_through || "", to: through || "", ...(reopening && { reason }) });
      return { closedThrough: through };
    }));
  }

  async function saveAccount(user, schoolId, id, input = {}) {
    const name = text(input.name, 60), type = String(input.type || ""), code = clean(input.code, 4), money = input.isMoney === true;
    if (name.length < 2) throw new AppError(400, "Name the account.");
    if (!id && !TYPES.includes(type)) throw new AppError(400, "Choose what kind of account it is.");
    if (!id && code && !/^[1-9]\d{3}$/.test(code)) throw new AppError(400, "An account number has four digits, like 1200.");
    if (!id && money && type !== "asset") throw new AppError(400, "Only an asset can be cash or a bank account.");
    return run(user, schoolId, "ledger.post", tx => kept(async () => {
      await needBook(tx);
      if (id) {
        const before = await one(tx, sql`SELECT name, status FROM gradepath.ledger_accounts WHERE id = ${String(id)} AND school_id = ${schoolId} FOR UPDATE`);
        const row = await one(tx, sql`UPDATE gradepath.ledger_accounts SET name = ${name}, status = ${input.archived ? "archived" : "active"} WHERE id = ${String(id)} AND school_id = ${schoolId} AND system IS NULL AND category_id IS NULL RETURNING code`);
        if (!row) throw new AppError(404, "That account can't be changed.");
        await kit.audit(tx, schoolId, user, "ledger.account", String(id), { code: row.code, name, ...changes(before, { name, status: input.archived ? "archived" : "active" }) });
        return { id: String(id), code: row.code, name };
      }
      const key = newId(), number = code || (await one(tx, sql`SELECT gradepath.ledger_free_code(${schoolId}, ${FIRST_CODE[type]}::integer) AS code`)).code;
      await tx.execute(sql`INSERT INTO gradepath.ledger_accounts(id, school_id, code, name, type, is_money, created_at) VALUES (${key}, ${schoolId}, ${number}, ${name}, ${type}, ${money}, ${now()})`);
      await kit.audit(tx, schoolId, user, "ledger.account", key, { code: number, name });
      return { id: key, code: number, name };
    }));
  }

  /* ---------- journals ---------- */
  async function askJournal(user, schoolId, input = {}) {
    const reverses = clean(input.reverses, 64) || null, memo = text(input.memo, 200), on = day(input.day, { name: "journal date" }) || today();
    if (memo.length < 3) throw new AppError(400, reverses ? "Say why it is being reversed." : "Say what this entry is for.");
    if (on > today()) throw new AppError(400, "The date is in the future.");
    const lines = reverses ? [] : (Array.isArray(input.lines) ? input.lines : []).slice(0, 60).filter(l => l && (l.accountId || l.debit || l.credit)).map(l => ({ account: clean(l.accountId, 64), debit: naira(l.debit, "debit"), credit: naira(l.credit, "credit") }));
    if (!reverses) {
      if (lines.length < 2 || lines.length > 40) throw new AppError(400, "A journal has from 2 to 40 lines.");
      if (lines.some(l => !l.account || !l.debit === !l.credit)) throw new AppError(400, "Each line needs an account and either a debit or a credit.");
      const off = sum(lines, "debit") - sum(lines, "credit");
      if (off) throw new AppError(400, "Debits and credits must be equal. They differ by ₦" + (Math.abs(off) / 100).toLocaleString("en-NG") + ".");
    }
    return run(user, schoolId, "ledger.post", (tx, roles, access) => kept(async () => {
      await needBook(tx);
      const id = newId(), number = "JNL-" + today().slice(0, 4) + "-" + String(await kit.nextNumber(tx, schoolId, "journal")).padStart(5, "0");
      await tx.execute(sql`INSERT INTO gradepath.ledger_journals(id, school_id, number, reverses, day, memo, lines, requested_by, requested_at) VALUES (${id}, ${schoolId}, ${number}, ${reverses}, ${on}, ${memo}, ${JSON.stringify(lines)}::jsonb, ${user.id}, ${now()})`);
      await kit.audit(tx, schoolId, user, "journal.request", id, { number });
      return { journal: shape(await needJournal(tx, id), user, may(access)) };
    }));
  }
  const decideJournal = (user, schoolId, id, input = {}) => run(user, schoolId, "ledger.approve", (tx, roles, access) => kept(async () => {
    const status = { approve: "approved", reject: "rejected" }[input.decision], note = clean(input.note, 400);
    if (!status) throw new AppError(400, "Choose approve or reject.");
    if (status === "rejected" && note.length < 3) throw new AppError(400, "Say why you are rejecting it.");
    const { can, number, status: state } = shape(await needJournal(tx, id), user, may(access));
    if (state !== "pending") throw new AppError(409, RULES.ledger_already_decided);
    if (!can.approve) throw new AppError(403, can.why || "This is for someone else to approve.");
    if (!await one(tx, sql`UPDATE gradepath.ledger_journals SET status = ${status}, decided_by = ${user.id}, decided_at = ${now()}, decision_note = ${note} WHERE id = ${String(id)} AND status = 'pending' RETURNING id`)) throw new AppError(409, RULES.ledger_already_decided);
    await kit.audit(tx, schoolId, user, "journal." + input.decision, String(id), { number });
    return { journal: shape(await needJournal(tx, id), user, may(access)) };
  }));
  const cancelJournal = (user, schoolId, id) => run(user, schoolId, SEE, (tx, roles, access) => kept(async () => {
    const j = shape(await needJournal(tx, id), user, may(access));
    if (!j.can.cancel) throw new AppError(409, "Only the person who asked can cancel this, and only before it is decided.");
    await tx.execute(sql`UPDATE gradepath.ledger_journals SET status = 'cancelled', decided_at = ${now()} WHERE id = ${j.id}`);
    await kit.audit(tx, schoolId, user, "journal.cancel", j.id, { number: j.number });
    return { cancelled: true };
  }));

  /* ---------- reading the books ---------- */
  function span(query, b) {
    const to = day(query.to) || today(), asked = day(query.from) || to.slice(0, 4) + "-01-01", from = asked < b.starts_on ? b.starts_on : asked;
    if (to < b.starts_on) throw new AppError(400, "The books start on " + b.starts_on + ".");
    if (from > to) throw new AppError(400, "The first day is after the last day.");
    return { from, to };
  }
  const ENTRY = sql`SELECT e.id, e.posted_on::text AS posted_on, e.happened_on::text AS happened_on, e.source, e.memo, e.total_kobo, e.created_at, (SELECT json_agg(json_build_object('code', a.code, 'name', a.name, 'debit', l.debit_kobo, 'credit', l.credit_kobo) ORDER BY l.position)
      FROM gradepath.ledger_lines l JOIN gradepath.ledger_accounts a ON a.id = l.account_id WHERE l.entry_id = e.id) AS lines, count(*) OVER()::int AS found FROM gradepath.ledger_entries e WHERE e.school_id = gradepath.tenant_school()`;
  /* Every entry, newest first, with its lines. */
  const entries = (user, schoolId, query = {}) => run(user, schoolId, SEE, async tx => {
    const b = await needBook(tx), { limit, offset } = page(query), from = day(query.from) || b.starts_on, to = day(query.to) || "9999-12-31", source = clean(query.source, 20), search = "%" + clean(query.q, 60).toLowerCase().replace(/[%_\\]/g, "") + "%";
    const list = await rows(tx, sql`${ENTRY} AND e.posted_on BETWEEN ${from} AND ${to} AND (${source} = '' OR e.source = ${source}) AND lower(e.memo) LIKE ${search} ORDER BY e.posted_on DESC, e.created_at DESC, e.id LIMIT ${limit} OFFSET ${offset}`);
    return { total: list[0]?.found ?? 0, entries: list.map(e => ({ id: e.id, day: e.posted_on, happenedOn: e.happened_on, kind: SOURCES[e.source], memo: e.memo, total: num(e.total_kobo), lines: e.lines.map(l => ({ ...l, debit: num(l.debit), credit: num(l.credit) })) })) };
  });
  /* One account, oldest first, with the balance after each entry. */
  const account = (user, schoolId, id, query = {}) => run(user, schoolId, SEE, async tx => {
    const b = await needBook(tx), { from, to } = span({ from: b.starts_on, ...query }, b), { limit, offset } = page(query, 200);
    const a = await one(tx, sql`SELECT id, code, name, type FROM gradepath.ledger_accounts WHERE id = ${String(id)} AND school_id = ${schoolId}`);
    if (!a) throw new AppError(404, "Account not found.");
    const before = await one(tx, sql`SELECT coalesce(sum(l.debit_kobo), 0)::bigint AS d, coalesce(sum(l.credit_kobo), 0)::bigint AS c FROM gradepath.ledger_lines l JOIN gradepath.ledger_entries e ON e.id = l.entry_id WHERE l.school_id = ${schoolId} AND l.account_id = ${a.id} AND e.posted_on < ${from}`);
    const list = await rows(tx, sql`SELECT * FROM (SELECT e.id, e.posted_on::text AS posted_on, e.source, e.memo, l.debit_kobo, l.credit_kobo, l.position, e.created_at, sum(l.debit_kobo - l.credit_kobo) OVER w AS running, count(*) OVER()::int AS found
        FROM gradepath.ledger_lines l JOIN gradepath.ledger_entries e ON e.id = l.entry_id WHERE l.school_id = ${schoolId} AND l.account_id = ${a.id} AND e.posted_on BETWEEN ${from} AND ${to}
        WINDOW w AS (ORDER BY e.posted_on, e.created_at, e.id, l.position ROWS UNBOUNDED PRECEDING)) x ORDER BY posted_on, created_at, id, position LIMIT ${limit} OFFSET ${offset}`);
    const start = own(a.type, num(before.d), num(before.c));
    return { account: { id: a.id, code: a.code, name: a.name, type: a.type }, from, to, start, total: list[0]?.found ?? 0,
      lines: list.map(l => ({ day: l.posted_on, kind: SOURCES[l.source], memo: l.memo, debit: num(l.debit_kobo), credit: num(l.credit_kobo), balance: start + own(a.type, num(l.running), 0) })) };
  });

  const line = a => ({ id: a.id, code: a.code, name: a.name, amount: a.balance }), some = list => list.filter(a => a.balance !== 0).map(line);
  const REPORTS = {
    async trial(tx, b, query) {
      const { to } = span({ ...query, from: b.starts_on }, b), list = (await balances(tx, { to })).filter(a => a.debit !== a.credit).map(a => ({ id: a.id, code: a.code, name: a.name, debit: Math.max(a.debit - a.credit, 0), credit: Math.max(a.credit - a.debit, 0) }));
      return { to, accounts: list, debit: sum(list, "debit"), credit: sum(list, "credit") };
    },
    async income(tx, b, query) {
      const { from, to } = span(query, b), list = await balances(tx, { from, to, campusId: clean(query.campusId, 64) }), of = type => some(list.filter(a => a.type === type));
      const income = of("income"), expenses = of("expense"), totalIncome = sum(income, "amount"), totalExpenses = sum(expenses, "amount");
      return { from, to, income, expenses, totalIncome, totalExpenses, surplus: totalIncome - totalExpenses };
    },
    async balance(tx, b, query) {
      const { to } = span({ ...query, from: b.starts_on }, b), list = await balances(tx, { to }), of = type => some(list.filter(a => a.type === type)), worth = type => sum(list.filter(a => a.type === type), "balance");
      const surplus = worth("income") - worth("expense"), equity = [...of("equity"), ...(surplus ? [{ id: "", code: "", name: "Surplus since the books opened", amount: surplus }] : [])];
      return { to, assets: of("asset"), liabilities: of("liability"), equity, totalAssets: worth("asset"), totalLiabilities: worth("liability"), totalEquity: worth("equity") + surplus };
    },
    /* Every entry that moved money, split by what the other side of it was. The parts add up to the change in cash and bank exactly. */
    async cash(tx, b, query) {
      const { from, to } = span(query, b);
      const start = num((await one(tx, sql`SELECT coalesce(sum(l.debit_kobo - l.credit_kobo), 0)::bigint AS n FROM gradepath.ledger_lines l JOIN gradepath.ledger_entries e ON e.id = l.entry_id JOIN gradepath.ledger_accounts a ON a.id = l.account_id
        WHERE l.school_id = gradepath.tenant_school() AND a.is_money AND (e.posted_on < ${from} OR e.source = 'opening')`)).n);
      const list = (await rows(tx, sql`SELECT a.id, a.code, a.name, a.type, a.system, sum(l.credit_kobo - l.debit_kobo)::bigint AS n FROM gradepath.ledger_lines l JOIN gradepath.ledger_entries e ON e.id = l.entry_id JOIN gradepath.ledger_accounts a ON a.id = l.account_id
        WHERE l.school_id = gradepath.tenant_school() AND NOT a.is_money AND e.source <> 'opening' AND e.posted_on BETWEEN ${from} AND ${to}
          AND EXISTS (SELECT 1 FROM gradepath.ledger_lines m JOIN gradepath.ledger_accounts k ON k.id = m.account_id WHERE m.entry_id = e.id AND k.is_money) GROUP BY a.id, a.code, a.name, a.type, a.system ORDER BY a.code`)).map(a => ({ ...a, amount: num(a.n) })).filter(a => a.amount);
      const name = a => a.system === "receivable" ? "Fees received from families, less refunds" : a.system === "payable" ? "Bills paid" : a.name;
      const part = a => ["income", "expense"].includes(a.type) || ["receivable", "payable", "deductions"].includes(a.system) ? "running" : a.type === "asset" ? "assets" : "funding";
      const of = key => list.filter(a => part(a) === key).map(a => ({ id: a.id, code: a.code, name: name(a), amount: a.amount })), change = sum(list, "amount");
      return { from, to, start, running: of("running"), assets: of("assets"), funding: of("funding"), change, end: start + change };
    }
  };
  const report = (user, schoolId, kind, query = {}) => run(user, schoolId, SEE, async tx => {
    if (!Object.hasOwn(REPORTS, kind)) throw new AppError(404, "Report not found.");
    const b = await needBook(tx), school = (await one(tx, sql`SELECT name FROM gradepath.schools WHERE id = gradepath.tenant_school()`)).name;
    return { kind, school, startsOn: b.starts_on, closedThrough: b.closed_through, ...await REPORTS[kind](tx, b, query) };
  });

  return { overview, pending, open, close, saveAccount, askJournal, decideJournal, cancelJournal, entries, account, report };
}
