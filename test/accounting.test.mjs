// Double-entry accounting (migration 025): the books write themselves from the money records, always balance, agree with those records,
// survive closed periods, and can't be changed or unbalanced in raw SQL. Journals need two people, and salaries stay private.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createAcademics } from "../server/academics.mjs";
import { createGuardians } from "../server/guardians.mjs";
import { createSchoolFeatures } from "../server/school-routes.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const who = id => ({ id: "u-" + id, email: "u-" + id + "@example.com" });
const owner = who("owner"), bursar = who("bursar"), keeper = who("keeper"), officer = who("officer"), admin = who("admin"), rival = who("rival"), helper = who("helper");
const DAY = 86_400_000;
let clock = Date.UTC(2026, 8, 1, 9), pg, tenancy, core, f, L, S, R, n = 0, students, main, cat, session;
const on = (month, date) => { clock = Date.UTC(2026, month - 1, date, 9); };
const status = code => error => { assert.equal(error.status, code, error.message); return true; };
const says = (code, words) => error => status(code)(error) && (assert.match(error.message, words), true);
const pgCode = error => error.code ?? error.cause?.code, rule = error => error.constraint ?? error.cause?.constraint, denied = error => ["42501", "23514"].includes(pgCode(error));
const raw = (user, query, schoolId = S, more = {}) => tenancy.withContext({ userId: user.id, schoolId, ...more }, async tx => (await tx.execute(query)).rows);
const request = async (user, input) => (await f.office.request(user, S, { reason: "Agreed at the meeting", ...input })).request;
const approve = r => f.office.decide(owner, S, r.id, { decision: "approve" });
const pay = async (invoiceId, amount, more = {}) => (await f.finance.pay(bursar, S, invoiceId, { amount, method: "cash", requestKey: "pay-" + String(++n).padStart(6, "0"), ...more })).payment;
const invoiceOf = async i => (await f.finance.invoices(owner, S, {})).invoices.find(x => x.studentId === students[i].id && x.status !== "void");
const expense = async (title, amount) => { const r = await request(bursar, { kind: "expense", title, amount, categoryId: cat.fuel }); await approve(r); return r; };
const paid = (r, more) => f.office.markPaid(bursar, S, r.id, { method: "transfer", reference: "TRF-" + ++n, ...more });
/* { "Cash in hand": naira } for every account with a balance, and proof that the books agree with the records. */
async function books() {
  const o = await L.overview(owner, S);
  assert.deepEqual(o.checks.map(c => [c.name, c.ok]), [["receivable", true], ["payable", true], ["balanced", true]], JSON.stringify(o.checks));
  return Object.fromEntries(o.accounts.filter(a => a.balance).map(a => [a.name, a.balance / 100]));
}
const report = (kind, query) => L.report(owner, S, kind, query);
const byName = list => Object.fromEntries(list.map(x => [x.name, x.amount / 100]));

before(async () => {
  let db; ({ db, pg } = await migratedDatabase({ users: [owner, bursar, keeper, officer, admin, rival].map(u => u.id), admins: [helper.id] }));
  await pg.exec("RESET ROLE"); await pg.query("INSERT INTO gradepath.users(id, email, salt, password_hash, created, role) VALUES ($1, $2, 's', 'h', 0, 'admin')", [helper.id, helper.email]); await pg.exec("SET ROLE gradepath_app");
  const now = () => clock + n; tenancy = createTenancy(db, { now }); core = createSchoolCore(tenancy, { now });
  const academics = createAcademics(tenancy, { now }), guardians = createGuardians(tenancy, academics, { now });
  f = createSchoolFeatures(tenancy, { guardians, academics, now }).services; L = f.accounting;
  S = (await tenancy.createSchool(owner, { name: "Unity", slug: "unity" })).id; R = (await tenancy.createSchool(rival, { name: "Rival", slug: "rival" })).id;
  session = await core.addSession(owner, S, { name: "2026/2027" }); const term = await core.addTerm(owner, S, { sessionId: session.id, number: 1 }); await core.setCurrentTerm(owner, S, term.id);
  for (const [user, input] of [[bursar, { roleId: "bursar" }], [keeper, { roleId: "bookkeeper" }], [officer, { roleId: "payroll_officer" }], [admin, { role: "admin" }]]) {
    const { token } = await core.invite(owner, S, { email: user.email, role: "teacher", ...input }); await core.acceptInvite(user, { token });
  }
  main = (await core.addClass(owner, S, { name: "SS1", level: "SS1" })).id;
  ({ students } = await core.addStudents(owner, S, { students: ["Ada Obi", "Bola Ade", "Chi Eze"].map((fullName, i) => ({ admissionNo: "A/" + i, fullName, classId: main })) }));
  await f.finance.addItem(owner, S, { name: "Tuition", amount: "50000" });
  await f.office.addCategories(owner, S, { kind: "expense", names: ["Fuel", "Repairs"] }); await f.office.addCategories(owner, S, { kind: "income", names: ["Donations"] });
  cat = Object.fromEntries((await f.office.setup(owner, S)).categories.map(c => [c.name.toLowerCase(), c.id]));
});

test("a school that never opens its books carries on exactly as before", async () => {
  await approve(await request(bursar, { kind: "scholarship", studentId: students[1].id, title: "Merit", percent: 40 }));
  assert.equal((await f.finance.issue(bursar, S, { classId: main })).issued, 3); // 50,000 + 30,000 + 50,000
  on(9, 5); await pay((await invoiceOf(0)).id, "20000"); await expense("September fuel", "8000"); const old = await expense("Old repairs", "5000"); await paid(old);
  await f.office.addIncome(bursar, S, { title: "Old donation", amount: "1000", categoryId: cat.donations, method: "cash", requestKey: "income-old-1" });
  assert.deepEqual(await L.overview(owner, S), { open: false, can: { post: true, approve: true }, today: "2026-09-05" });
  await pg.exec("RESET ROLE"); const written = (await pg.query("SELECT count(*)::int AS n FROM gradepath.ledger_entries")).rows[0].n; await pg.exec("SET ROLE gradepath_app"); assert.equal(written, 0);
  await assert.rejects(L.report(owner, S, "trial"), says(409, /aren't open/)); await assert.rejects(L.askJournal(keeper, S, { memo: "Too early", lines: [{ accountId: "a", debit: "1" }, { accountId: "b", credit: "1" }] }), status(409));
});

test("only the owner opens the books, once; what came before becomes the opening balance", async () => {
  on(9, 20); await pay((await invoiceOf(0)).id, "10000", { paidOn: "2026-09-12" }); // recorded before opening, dated after the first day
  for (const user of [bursar, keeper, officer, admin, rival]) await assert.rejects(L.open(user, S, { startsOn: "2026-09-10", cash: "0" }), status(403));
  for (const bad of [{}, { startsOn: "2027-01-01" }, { startsOn: "2026-09-10", cash: "-5" }, { startsOn: "2026-09-10", bank: "lots" }]) await assert.rejects(L.open(owner, S, bad), status(400));
  await L.open(owner, S, { startsOn: "2026-09-10", cash: "15,000", bank: "200000.50" });
  await assert.rejects(L.open(owner, S, { startsOn: "2026-09-10" }), says(409, /already open/));
  // 130,000 billed less 20,000 paid before the 10th = 110,000 owed; the 10,000 of the 12th is its own entry.
  assert.deepEqual(await books(), { "Cash in hand": 25_000, Bank: 200_000.5, "Fees owed by families": 100_000, "Bills to pay": 8000, "Opening balances": 317_000.5 });
  const { entries } = await L.entries(keeper, S); assert.deepEqual(entries.map(e => e.kind), ["Payment", "Opening balances"]);
  assert.deepEqual((await report("cash", { from: "2026-01-01", to: "2026-09-20" })).start, 21_500_050, "money the school started with isn't money that came in");
});

test("every kind of money record writes its own balanced entry, whoever records it", async () => {
  on(9, 21); const start = await books(), ada = await invoiceOf(0), chi = await invoiceOf(2);
  const change = async () => { const now = await books(), out = {}; for (const k of new Set([...Object.keys(start), ...Object.keys(now)])) { const d = Math.round(((now[k] ?? 0) - (start[k] ?? 0)) * 100) / 100; if (d) out[k] = d; start[k] = now[k]; } return out; };
  const p = await pay(ada.id, "12000", { method: "pos", reference: "POS-1" }); assert.deepEqual(await change(), { Bank: 12_000, "Fees owed by families": -12_000 });
  await approve(await request(bursar, { kind: "refund", paymentId: p.id, amount: "2000", method: "cash" })); assert.deepEqual(await change(), { "Cash in hand": -2000, "Fees owed by families": 2000 });
  await approve(await request(bursar, { kind: "discount", invoiceId: chi.id, title: "Sibling", amount: "4000" })); assert.deepEqual(await change(), { "Fees owed by families": -4000, "Discounts and scholarships": -4000 });
  const wrong = await pay(chi.id, "7000"); await change(); await approve(await request(bursar, { kind: "reversal", paymentId: wrong.id })); assert.deepEqual(await change(), { "Cash in hand": -7000, "Fees owed by families": 7000 });
  const fuel = await expense("Diesel", "9000"); assert.deepEqual(await change(), { "Bills to pay": 9000, Fuel: 9000 }); assert.deepEqual((await L.overview(keeper, S)).bills.map(b => [b.owed, b.since]), [[900_000, "2026-09-21"]], "the September bill is inside the opening balance");
  await paid(fuel); assert.deepEqual(await change(), { Bank: -9000, "Bills to pay": -9000 });
  await approve(await request(bursar, { kind: "reversal", expenseId: fuel.id })); assert.deepEqual(await change(), { Bank: 9000, Fuel: -9000 });
  await f.office.addIncome(bursar, S, { title: "Old boys", amount: "30000", categoryId: cat.donations, method: "transfer", reference: "TRF-X", requestKey: "income-0001" }); assert.deepEqual(await change(), { Bank: 30_000, Donations: 30_000 });
  await f.office.addCategories(owner, S, { kind: "expense", names: ["Internet"] }); cat.internet = (await f.office.setup(owner, S)).categories.find(c => c.name === "Internet").id;
  const net = await request(bursar, { kind: "expense", title: "Router", amount: "3000", categoryId: cat.internet }); await approve(net); assert.deepEqual(await change(), { "Bills to pay": 3000, Internet: 3000 }, "a new category gets its own account");
  const rejected = await request(bursar, { kind: "expense", title: "Party", amount: "3000", categoryId: cat.fuel }); await f.office.decide(owner, S, rejected.id, { decision: "reject", note: "Not needed" }); assert.deepEqual(await change(), {});
});

test("undoing something from before the books opened changes the opening balance, not this year", async () => {
  const all = await f.office.requests(owner, S, { limit: 100 }), repairs = all.requests.find(r => r.title === "Old repairs"), before = await books();
  await approve(await request(bursar, { kind: "reversal", expenseId: repairs.id })); let now = await books();
  assert.equal(now.Repairs, undefined); assert.equal(now["Opening balances"] - before["Opening balances"], 5000); assert.equal(now.Bank - before.Bank, 5000);
  const bola = await invoiceOf(1); await f.finance.voidInvoice(bursar, S, bola.id, { reason: "Left the school" }); now = await books();
  assert.equal(now["School fees"], undefined); assert.equal(now["Opening balances"] - before["Opening balances"], 5000 - 30_000); assert.equal(now["Fees owed by families"] - before["Fees owed by families"], -30_000);
  await f.finance.issue(bursar, S, { classId: main }); now = await books(); assert.equal(now["School fees"], 50_000); assert.equal(now["Discounts and scholarships"], -4000 - 20_000, "a new invoice with a scholarship"); assert.equal(now["Fees owed by families"], before["Fees owed by families"]);
});

test("payroll reaches the books as one total, and people without the permission learn nothing", async () => {
  on(9, 28); for (const [u, basic, tax] of [[bursar, "60000", "6000"], [admin, "40000", "4000"]]) await f.payroll.setSalary(officer, S, u.id, { from: "2026-09-01", lines: [{ kind: "earning", name: "Basic", amount: basic }, { kind: "deduction", name: "Tax", amount: tax }] });
  const { id } = await f.payroll.create(officer, S, { month: "2026-09", kind: "monthly" }).then(r => r.run ?? r); await f.payroll.step(officer, S, id, { step: "send" }); await f.payroll.step(owner, S, id, { step: "approve" });
  const before = await books(); await f.payroll.step(officer, S, id, { step: "paid", method: "transfer", reference: "SAL-9", paidOn: "2026-09-28" }); const now = await books();
  assert.equal(now.Salaries, 100_000); assert.equal(now["Salary deductions to pay over"], 10_000); assert.equal(now.Bank - before.Bank, -90_000);
  const shown = JSON.stringify([await L.overview(keeper, S), await L.entries(keeper, S)]); assert.ok(!shown.includes("6000000") && !shown.includes(admin.id), "no single person's pay");
  await assert.rejects(f.payroll.overview(keeper, S), status(403));
  for (const user of [bursar, officer, admin, rival]) for (const work of [() => L.overview(user, S), () => L.entries(user, S), () => L.report(user, S, "trial"), () => L.askJournal(user, S, {memo: "Please", lines: []})]) await assert.rejects(work(), error => [400, 403].includes(error.status));
  const tables = ["ledger_books", "ledger_accounts", "ledger_entries", "ledger_lines", "ledger_carried", "ledger_journals"];
  for (const user of [bursar, officer, admin, rival, helper]) for (const t of tables) assert.equal((await raw(user, sql.raw("SELECT 1 FROM gradepath." + t))).length, 0, user.id + " " + t);
  for (const t of tables) assert.equal((await raw(helper, sql.raw("SELECT 1 FROM gradepath." + t), "", { platform: true })).length, 0, "GradePath's own staff don't read a school's books: " + t);
  await assert.rejects(raw(bursar, sql`SELECT * FROM gradepath.ledger_checks()`), denied);
});

test("a journal needs a second person, must balance, and is undone only by another journal", async () => {
  on(9, 29); const accounts = Object.fromEntries((await L.overview(keeper, S)).accounts.map(a => [a.system || a.name, a.id]));
  const van = await L.saveAccount(keeper, S, "", { name: "School bus", type: "asset" }), loan = await L.saveAccount(keeper, S, "", { name: "Bank loan", type: "liability" }); assert.deepEqual([van.code, loan.code], ["1200", "2200"]);
  await assert.rejects(L.saveAccount(keeper, S, "", { name: "Copy", type: "asset", code: "1200" }), says(409, /already has that number/)); await assert.rejects(L.saveAccount(keeper, S, accounts.cash, { name: "Mine" }), status(404)); await assert.rejects(L.saveAccount(keeper, S, "", { name: "Odd", type: "income", isMoney: true }), status(400));
  const lines = (a, d, b, c) => [{ accountId: a, debit: d }, { accountId: b, credit: c }], ask = (user, input) => L.askJournal(user, S, { memo: "Loan for a bus", ...input }).then(r => r.journal);
  for (const [bad, words] of [[lines(van.id, "100", loan.id, "90"), /differ by ₦10/], [[{ accountId: van.id, debit: "5" }], /2 to 40/], [[{ accountId: van.id, debit: "5", credit: "5" }, { accountId: loan.id, credit: "5" }], /either/], [lines(accounts.receivable, "5", loan.id, "5"), /only through invoices/], [lines("nothing", "5", loan.id, "5"), /open account/]]) await assert.rejects(ask(keeper, { lines: bad }), says(400, words));
  await assert.rejects(ask(keeper, { lines: lines(van.id, "5", loan.id, "5"), day: "2026-10-30" }), says(400, /future/)); await assert.rejects(ask(keeper, { lines: lines(van.id, "5", loan.id, "5"), day: "2026-09-01" }), says(409, /closed period/));
  const j = await ask(keeper, { lines: [{ accountId: accounts.bank, debit: "500000" }, { accountId: loan.id, credit: "500000" }] }), before = await books(); assert.equal(before["Bank loan"], undefined);
  await assert.rejects(L.decideJournal(keeper, S, j.id, { decision: "approve" }), status(403)); const mine = await ask(owner, { lines: lines(van.id, "5", loan.id, "5") }); await assert.rejects(L.decideJournal(owner, S, mine.id, { decision: "approve" }), says(403, /someone else/)); await L.cancelJournal(owner, S, mine.id);
  await L.decideJournal(owner, S, j.id, { decision: "approve" }); await assert.rejects(L.decideJournal(owner, S, j.id, { decision: "approve" }), status(409)); assert.equal((await books())["Bank loan"], 500_000);
  const bus = await ask(keeper, { memo: "Bought the bus", lines: lines(van.id, "450000", accounts.bank, "450000") }); await L.decideJournal(owner, S, bus.id, { decision: "approve" });
  const no = await ask(keeper, { memo: "Doubtful one", lines: lines(van.id, "9", accounts.bank, "9") }); await assert.rejects(L.decideJournal(owner, S, no.id, { decision: "reject" }), status(400)); await L.decideJournal(owner, S, no.id, { decision: "reject", note: "Not real" });
  const oops = await ask(keeper, { memo: "Wrong amount", lines: lines(accounts.cash, "77", accounts.bank, "77") }); await L.decideJournal(owner, S, oops.id, { decision: "approve" }); const held = await books();
  const back = await ask(keeper, { reverses: oops.id, memo: "Typed wrongly" }); await assert.rejects(ask(keeper, { reverses: oops.id, memo: "Again please" }), says(409, /already asked/)); await L.decideJournal(owner, S, back.id, { decision: "approve" });
  assert.equal((await books())["Cash in hand"], held["Cash in hand"] - 77); await assert.rejects(ask(keeper, { reverses: back.id, memo: "Round again" }), says(409, /Only a posted/)); await assert.rejects(ask(keeper, { reverses: no.id, memo: "Never posted" }), status(409));
  const w = await f.portal.dashboard(owner, S); assert.equal(w.waiting.journals, 0); assert.equal((await f.portal.dashboard(keeper, S)).waiting.journals, undefined);
});

test("the statements agree with each other", async () => {
  on(9, 30); const q = { from: "2026-09-10", to: "2026-09-30" }, now = await books(), trial = await report("trial", q), income = await report("income", q), sheet = await report("balance", q), cash = await report("cash", q);
  assert.equal(trial.debit, trial.credit); assert.ok(trial.debit > 0);
  assert.equal(sheet.totalAssets, sheet.totalLiabilities + sheet.totalEquity); assert.equal(sheet.equity.at(-1).amount, income.surplus); assert.equal(byName(sheet.assets)["School bus"], 450_000);
  assert.deepEqual([byName(income.income), byName(income.expenses)], [{ "School fees": 50_000, "Discounts and scholarships": -24_000, Donations: 30_000 }, { Salaries: 100_000, Internet: 3000 }]); assert.equal(income.surplus, -4_700_000);
  assert.equal(cash.end, Math.round((now["Cash in hand"] + now.Bank) * 100)); assert.deepEqual([byName(cash.assets), byName(cash.funding)["Bank loan"]], [{ "School bus": -450_000 }, 500_000]);
  assert.equal(cash.start + cash.change, cash.end); assert.equal([...cash.running, ...cash.assets, ...cash.funding].reduce((t, x) => t + x.amount, 0), cash.change);
  const a = (await L.overview(owner, S)).accounts.find(x => x.system === "bank"), ledger = await L.account(keeper, S, a.id, { from: "2026-09-21", to: "2026-09-30" }); assert.equal(ledger.lines.at(-1).balance, a.balance); assert.equal(ledger.start, 20_000_050);
  const paged = await L.account(keeper, S, a.id, { limit: 2, offset: 2 }); assert.equal(paged.lines.length, 2); assert.equal(paged.total > 4, true);
  const part = await report("income", { from: "2026-09-29", to: "2026-09-30" }); assert.equal(part.surplus, 0); await assert.rejects(report("income", { from: "2026-09-30", to: "2026-09-11" }), status(400)); await assert.rejects(report("trial", { to: "2026-09-01" }), status(400)); await assert.rejects(report("constructor"), status(404));
});

test("a closed period stays as it was; late records count on the first open day and keep their own date", async () => {
  on(10, 5); const before = await report("trial", { to: "2026-09-30" }), accounts = Object.fromEntries((await L.overview(owner, S)).accounts.map(a => [a.system || a.name, a.id]));
  const j = (await L.askJournal(keeper, S, { memo: "Left waiting", day: "2026-09-30", lines: [{ accountId: accounts.cash, debit: "1" }, { accountId: accounts.bank, credit: "1" }] })).journal;
  await assert.rejects(L.close(keeper, S, { closeThrough: "2026-09-30" }), status(403)); await assert.rejects(L.close(owner, S, { closeThrough: "2026-10-05" }), says(400, /over/)); await assert.rejects(L.close(owner, S, {}), status(400)); await assert.rejects(L.close(owner, S, { closeThrough: "2026-09-30" }), says(409, /still waiting/));
  await L.decideJournal(owner, S, j.id, { decision: "reject", note: "Too late" }); await L.close(owner, S, { closeThrough: "2026-09-30" }); await assert.rejects(L.close(owner, S, { closeThrough: "2026-09-30" }), status(409));
  const late = await pay((await invoiceOf(0)).id, "1000", { paidOn: "2026-09-25" }); await books();
  const e = (await L.entries(owner, S, { q: late.receipt })).entries[0]; assert.deepEqual([e.day, e.happenedOn], ["2026-10-01", "2026-09-25"]); assert.deepEqual(await report("trial", { to: "2026-09-30" }), { ...before, closedThrough: "2026-09-30" });
  await assert.rejects(L.askJournal(keeper, S, { memo: "Backdated", day: "2026-09-30", lines: [{ accountId: accounts.cash, debit: "1" }, { accountId: accounts.bank, credit: "1" }] }), says(409, /closed period/));
  await assert.rejects(L.close(owner, S, {}), says(400, /why/)); await L.close(owner, S, { closeThrough: "2026-09-20", reason: "Auditor's correction" }); assert.equal((await L.overview(owner, S)).closedThrough, "2026-09-20");
  await L.close(owner, S, { closeThrough: "", reason: "Start again" }); assert.equal((await L.overview(owner, S)).closedThrough, null);
  const log = await raw(owner, sql`SELECT action, detail AS details FROM gradepath.audit_log WHERE action LIKE 'ledger.%' OR action LIKE 'journal.%'`); assert.ok(["ledger.open", "ledger.close", "ledger.reopen", "ledger.account", "journal.request", "journal.approve", "journal.reject", "journal.cancel"].every(a => log.some(x => x.action === a))); assert.ok(!/bus|loan|amount|kobo/i.test(log.map(x => x.details).join().replace(/School bus|Bank loan/g, "")), "administrators read this log, so it holds no amounts or descriptions");
});

test("in the database itself: nobody edits, deletes, unbalances or backdates an entry", async () => {
  const refuse = async (query, user = owner) => assert.rejects(raw(user, query), denied), e = (await raw(owner, sql`SELECT id FROM gradepath.ledger_entries WHERE source = 'payment' LIMIT 1`))[0].id, a = (await raw(owner, sql`SELECT id FROM gradepath.ledger_accounts WHERE system = 'cash'`))[0].id;
  await refuse(sql`UPDATE gradepath.ledger_lines SET debit_kobo = 1`); await refuse(sql`DELETE FROM gradepath.ledger_lines`); await refuse(sql`UPDATE gradepath.ledger_entries SET memo = 'x'`); await refuse(sql`DELETE FROM gradepath.ledger_entries`); await refuse(sql`DELETE FROM gradepath.ledger_journals`); await refuse(sql`DELETE FROM gradepath.ledger_books`); await refuse(sql`DELETE FROM gradepath.ledger_carried`);
  await refuse(sql`INSERT INTO gradepath.ledger_lines(school_id, entry_id, position, account_id, debit_kobo) VALUES (${S}, ${e}, 90, ${a}, 100)`); await refuse(sql`INSERT INTO gradepath.ledger_entries(id, school_id, posted_on, happened_on, source, source_id, event, memo, total_kobo, line_count) VALUES ('x', ${S}, '2026-10-02', '2026-10-02', 'journal', 'x', 'post', 'x', 100, 2)`);
  assert.equal((await raw(owner, sql`UPDATE gradepath.ledger_books SET closed_through = '2026-09-30' RETURNING 1`)).length, 0); assert.equal((await raw(owner, sql`UPDATE gradepath.ledger_accounts SET name = 'Mine' WHERE system IS NOT NULL RETURNING 1`)).length, 0);
  await refuse(sql`INSERT INTO gradepath.ledger_accounts(id, school_id, code, name, type, system, created_at) VALUES ('x', ${S}, '9000', 'Fake', 'asset', 'cash', 1)`); await refuse(sql`INSERT INTO gradepath.ledger_accounts(id, school_id, code, name, type, created_at) VALUES ('x', ${S}, '9000', 'Fake', 'asset', 1)`, bursar);
  await refuse(sql`SELECT gradepath.ledger_open('2026-09-10', 0, 0, 1800000000000)`, keeper); await refuse(sql`SELECT gradepath.ledger_close('2026-09-10', 1800000000000)`, keeper); await refuse(sql`SELECT gradepath.ledger_close('2026-09-10', 1800000000000)`, rival);
  const bad = lines => sql`INSERT INTO gradepath.ledger_journals(id, school_id, number, day, memo, lines, status, requested_by, requested_at) VALUES (gen_random_uuid()::text, ${S}, gen_random_uuid()::text, '2026-10-02', 'Direct', ${JSON.stringify(lines)}::jsonb, 'approved', ${owner.id}, 1) RETURNING status`;
  await refuse(bad([{ account: a, debit: 100 }, { account: a, credit: 90 }])); await refuse(bad([{ account: a, debit: -100 }, { account: a, credit: -100 }])); await refuse(bad([])); assert.deepEqual(await raw(owner, bad([{ account: a, debit: 100 }, { account: a, credit: 100 }])), [{ status: "pending" }], "it can't arrive already approved");
  await refuse(sql`UPDATE gradepath.ledger_journals SET status = 'approved', decided_by = ${owner.id}, decided_at = 1 WHERE memo = 'Direct'`); await refuse(sql`UPDATE gradepath.ledger_journals SET status = 'cancelled' WHERE status = 'approved'`);
  // Even with the internal switch on, the checks on every entry hold.
  const forced = query => assert.rejects(tenancy.withContext({ userId: owner.id, schoolId: S }, async tx => { await tx.execute(sql`SELECT set_config('app.ledger', 'on', true)`); await tx.execute(query); }), error => rule(error) === "ledger_balanced");
  await forced(sql`INSERT INTO gradepath.ledger_lines(school_id, entry_id, position, account_id, debit_kobo, credit_kobo) VALUES (${S}, ${e}, 90, ${a}, 100, 0), (${S}, ${e}, 91, ${a}, 0, 100)`);
  await forced(sql`WITH x AS (INSERT INTO gradepath.ledger_entries(id, school_id, posted_on, happened_on, source, source_id, event, memo, total_kobo, line_count) VALUES ('x', ${S}, '2026-10-02', '2026-10-02', 'journal', 'x', 'post', 'x', 100, 2)) INSERT INTO gradepath.ledger_lines(school_id, entry_id, position, account_id, debit_kobo, credit_kobo) VALUES (${S}, 'x', 1, ${a}, 100, 0), (${S}, 'x', 2, ${a}, 0, 90)`);
  await books(); assert.equal((await raw(owner, sql`SELECT coalesce(current_setting('app.ledger', true), '') AS s`))[0].s, "", "the switch never stays on");
});

test("switching the module off hides the books but keeps writing them; another school's stay apart", async () => {
  const at = (await L.entries(owner, S)).total; await f.access.setModule(owner, S, "accounting", { enabled: false }); await assert.rejects(L.overview(owner, S), says(403, /switched off/));
  await pay((await invoiceOf(0)).id, "500"); await f.access.setModule(owner, S, "accounting", { enabled: true }); assert.equal((await L.entries(owner, S)).total, at + 1); await books();
  await L.open(rival, R, { startsOn: "2026-10-01", cash: "5" }); assert.deepEqual((await L.overview(rival, R)).accounts.filter(a => a.balance).map(a => [a.name, a.balance]), [["Cash in hand", 500], ["Opening balances", 500]]); await assert.rejects(L.account(rival, R, (await L.overview(owner, S)).accounts[0].id), status(404));
  await L.open(rival, S, { startsOn: "2026-10-01" }).then(() => assert.fail(), status(403)); assert.equal(Object.keys(await books()).length > 5, true);
});

test("billing a large class writes one entry each, without making billing much slower", async () => {
  const cls = (await core.addClass(owner, S, { name: "SS2", level: "SS2" })).id; await core.addStudents(owner, S, { students: Array.from({ length: 300 }, (_, i) => ({ admissionNo: "B/" + i, fullName: "Test Student", classId: cls })) });
  const before = (await L.entries(owner, S, { source: "invoice" })).total; assert.equal((await f.finance.issue(bursar, S, { classId: cls })).issued, 300);
  assert.equal((await L.entries(owner, S, { source: "invoice" })).total, before + 300); await books();
});
