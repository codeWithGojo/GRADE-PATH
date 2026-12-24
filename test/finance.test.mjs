// School finance (migration 018): nothing leaves or shrinks without a second person, through the services and in raw SQL;
// scholarships, refunds, expenses, other income, budgets and the statement add up; campuses, families and other staff are kept apart.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createAcademics } from "../server/academics.mjs";
import { createGuardians, CONSENT_VERSION } from "../server/guardians.mjs";
import { createSchoolFeatures } from "../server/school-routes.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const who = id => ({ id: "u-" + id, email: "u-" + id + "@example.com" });
const owner = who("owner"), bursar = who("bursar"), clerk = who("clerk"), north = who("north"), admin = who("admin"), mum = who("mum"), rival = who("rival");
const NOW = Date.UTC(2026, 9, 5, 9);
let pg, tenancy, core, f, o, S, ids, n = 0;
const status = code => error => { assert.equal(error.status, code, error.message); return true; };
const says = (code, words) => error => status(code)(error) && (assert.match(error.message, words), true);
const pgCode = error => error.code ?? error.cause?.code, rule = error => error.constraint ?? error.cause?.constraint;
const raw = (user, query, schoolId = S) => tenancy.withContext({ userId: user.id, schoolId }, async tx => (await tx.execute(query)).rows);
const ask = async (user, input) => (await o.request(user, S, { reason: "Agreed at the meeting", ...input })).request;
const approve = (user, r) => o.decide(user, S, r.id, { decision: "approve" });
const pay = async (user, invoiceId, amount) => (await f.finance.pay(user, S, invoiceId, { amount, method: "cash", requestKey: "pay-" + String(++n).padStart(6, "0") })).payment;
const invoiceOf = async id => (await f.finance.invoices(owner, S, {})).invoices.find(i => i.studentId === id && i.status !== "void");

before(async () => {
  let db; ({ db, pg } = await migratedDatabase({ users: [owner, bursar, clerk, north, admin, mum, rival].map(u => u.id) }));
  const now = () => NOW + n; tenancy = createTenancy(db, { now }); core = createSchoolCore(tenancy, { now });
  const academics = createAcademics(tenancy, { now }), guardians = createGuardians(tenancy, academics, { now });
  f = createSchoolFeatures(tenancy, { guardians, academics, now }).services; o = f.office;
  S = (await tenancy.createSchool(owner, { name: "Unity", slug: "unity" })).id; await tenancy.createSchool(rival, { name: "Rival", slug: "rival" });
  const session = await core.addSession(owner, S, { name: "2026/2027" }), term = await core.addTerm(owner, S, { sessionId: session.id, number: 1 }); await core.setCurrentTerm(owner, S, term.id);
  const campus = await f.access.saveCampus(owner, S, "", { name: "North" });
  for (const [user, input] of [[bursar, { roleId: "bursar" }], [clerk, { roleId: "accountant" }], [north, { roleId: "bursar", campusId: campus.id }], [admin, { role: "admin" }]]) {
    const { token } = await core.invite(owner, S, { email: user.email, role: "teacher", ...input }); await core.acceptInvite(user, { token });
  }
  const main = await core.addClass(owner, S, { name: "SS1", level: "SS1" }), far = await core.addClass(owner, S, { name: "SS1", level: "SS1", campusId: campus.id });
  const { students } = await core.addStudents(owner, S, { students: ["Ada Obi", "Bola Ade", "Chi Eze"].map((fullName, i) => ({ admissionNo: "A/" + i, fullName, classId: main.id })) });
  const { students: [dan] } = await core.addStudents(owner, S, { admissionNo: "N/1", fullName: "Dan North", classId: far.id });
  ids = { north: campus.id, main: main.id, far: far.id, dan: dan.id, ...Object.fromEntries(students.map(s => [s.fullName.split(" ")[0].toLowerCase(), s.id])) };
  const { token } = await guardians.addGuardian(owner, S, { fullName: "Mrs Obi", email: mum.email, children: [{ studentId: ids.ada, relationship: "mother" }] }); await guardians.acceptInvite(mum, { token, consent: true, consentVersion: CONSENT_VERSION });
  await f.finance.addItem(owner, S, { name: "Tuition", amount: "50000" });
});

test("a scholarship needs a second person, then comes off every new invoice until it ends", async () => {
  for (const bad of [{ percent: 0 }, { percent: 101 }, { percent: 10, amount: "5" }, {}, { percent: 50, reason: "" }]) await assert.rejects(ask(bursar, { kind: "scholarship", studentId: ids.bola, title: "Merit", ...bad }), status(400));
  const half = await ask(bursar, { kind: "scholarship", studentId: ids.bola, title: "Merit award", percent: 50 }), fixed = await ask(bursar, { kind: "scholarship", studentId: ids.bola, title: "Community fund", amount: "40000" }), no = await ask(bursar, { kind: "scholarship", studentId: ids.chi, title: "Unlikely", percent: 100 });
  assert.equal(half.status, "pending"); assert.match(half.can.why, /someone else/);
  await assert.rejects(approve(bursar, half), says(403, /someone else/)); await assert.rejects(approve(clerk, half), status(403)); await assert.rejects(approve(admin, half), status(403));
  await approve(owner, half); await approve(owner, fixed); await assert.rejects(o.decide(owner, S, no.id, { decision: "reject" }), status(400)); await o.decide(owner, S, no.id, { decision: "reject", note: "Not this term" });
  assert.deepEqual([(await f.finance.issue(bursar, S, { classId: ids.main })).issued, (await f.finance.issue(owner, S, { classId: ids.far })).issued], [3, 1]);
  assert.deepEqual([(await invoiceOf(ids.bola)).total, (await invoiceOf(ids.ada)).total, (await invoiceOf(ids.chi)).total], [0, 5_000_000, 5_000_000], "25,000 off, then only what was left");
  assert.equal((await invoiceOf(ids.bola)).status, "paid"); assert.deepEqual((await f.finance.getInvoice(bursar, S, (await invoiceOf(ids.bola)).id)).lines.map(l => l.amount), [5_000_000, -2_500_000, -2_500_000]);
  assert.equal((await o.endScholarship(bursar, S, half.id)).request.ended, true); await assert.rejects(o.endScholarship(bursar, S, half.id), status(409));
});

test("in the database itself: no one reduces a bill or reverses a payment alone", async () => {
  const invoice = await invoiceOf(ids.ada), payment = await pay(clerk, invoice.id, "30000"), denied = error => ["42501", "23514"].includes(pgCode(error));
  const line = (user, amount, request = null) => raw(user, sql`INSERT INTO gradepath.invoice_lines(id, school_id, invoice_id, name, amount_kobo, request_id) VALUES (gen_random_uuid()::text, ${S}, ${invoice.id}, 'Favour', ${amount}, ${request})`);
  const mine = await ask(bursar, { kind: "discount", invoiceId: invoice.id, title: "Sibling", amount: "1000" });
  for (const user of [owner, bursar]) {
    await assert.rejects(line(user, -100_000), e => rule(e) === "invoice_lines_approved"); await assert.rejects(line(user, -100_000, mine.id), e => rule(e) === "invoice_lines_approved", "only asked for");
    await assert.rejects(line(user, 100_000), e => rule(e) === "invoices_add_up"); await assert.rejects(raw(user, sql`UPDATE gradepath.invoices SET total_kobo = 100 WHERE id = ${invoice.id}`), e => rule(e) === "invoices_add_up");
    await assert.rejects(raw(user, sql`UPDATE gradepath.fee_payments SET reversed_at = 1, reversed_by = ${user.id}, reverse_reason = 'x' WHERE id = ${payment.id}`), denied);
    await assert.rejects(raw(user, sql`UPDATE gradepath.finance_requests SET amount_kobo = 5000 WHERE id = ${mine.id}`), denied); await assert.rejects(raw(user, sql`DELETE FROM gradepath.finance_requests`), denied);
  }
  await assert.rejects(raw(bursar, sql`UPDATE gradepath.finance_requests SET status = 'approved', decided_by = ${bursar.id}, decided_at = 1 WHERE id = ${mine.id}`), e => rule(e) === "finance_requests_two_people");
  await assert.rejects(raw(bursar, sql`UPDATE gradepath.finance_requests SET status = 'approved', decided_by = ${owner.id}, decided_at = 1 WHERE id = ${mine.id}`), e => rule(e) === "finance_requests_two_people", "in someone else's name");
  await assert.rejects(raw(clerk, sql`UPDATE gradepath.finance_requests SET status = 'approved', decided_by = ${clerk.id}, decided_at = 1 WHERE id = ${mine.id}`), denied);
  await assert.rejects(raw(bursar, sql`INSERT INTO gradepath.finance_requests(id, school_id, campus_id, number, kind, title, reason, amount_kobo, invoice_id, requested_by, requested_at) SELECT 'x', ${S}, campus_id, 'X', 'discount', 'xx', 'xxx', 100, id, ${owner.id}, 0 FROM gradepath.invoices WHERE id = ${invoice.id}`), denied);
  // Status set while asking is ignored: it still starts as waiting.
  await raw(bursar, sql`INSERT INTO gradepath.finance_requests(id, school_id, campus_id, number, kind, title, reason, amount_kobo, invoice_id, requested_by, requested_at, status, decided_by, decided_at) SELECT 'sneaky', ${S}, campus_id, 'X', 'discount', 'xx', 'xxx', 100, id, ${bursar.id}, 0, 'approved', ${owner.id}, 1 FROM gradepath.invoices WHERE id = ${invoice.id}`);
  assert.deepEqual(await raw(bursar, sql`SELECT status, decided_by FROM gradepath.finance_requests WHERE id = 'sneaky'`), [{ status: "pending", decided_by: null }]); await o.cancel(bursar, S, "sneaky");
  for (const user of [admin, mum]) assert.deepEqual(await raw(user, sql`SELECT 1 FROM gradepath.finance_requests`), [], user.id); assert.deepEqual(await raw(rival, sql`SELECT 1 FROM gradepath.finance_requests`), []);
  await approve(owner, mine); assert.deepEqual([(await invoiceOf(ids.ada)).total, (await invoiceOf(ids.ada)).balance], [4_900_000, 1_900_000]);
  await assert.rejects(approve(owner, mine), says(409, /already decided/)); await assert.rejects(ask(bursar, { kind: "discount", invoiceId: invoice.id, amount: "49001" }), says(400, /more than the bill/));
});

test("refunds and reversals: never more than was paid, never both, and families see the right balance", async () => {
  const invoice = await invoiceOf(ids.ada), [payment] = (await f.finance.getInvoice(bursar, S, invoice.id)).payments, back = { kind: "refund", paymentId: payment.id, method: "cash" };
  await assert.rejects(ask(bursar, { ...back, amount: "30001" }), says(400, /more than is left/)); await assert.rejects(ask(bursar, { ...back, amount: "5", method: "transfer" }), status(400)); await assert.rejects(ask(clerk, { ...back, amount: "5" }), status(403));
  const refund = await ask(bursar, { ...back, amount: "20000" });
  await assert.rejects(ask(bursar, { ...back, amount: "10001" }), says(400, /more than is left/), "what is waiting counts"); await assert.rejects(ask(bursar, { kind: "reversal", paymentId: payment.id }), says(409, /has a refund/));
  assert.equal((await invoiceOf(ids.ada)).paid, 3_000_000); await approve(owner, refund);
  assert.deepEqual([(await invoiceOf(ids.ada)).paid, (await f.finance.report(bursar, S)).paid, (await f.portal.dashboard(bursar, S)).fees.paid, (await f.portal.childRecord(mum, ids.ada)).fees.balance], [1_000_000, 1_000_000, 1_000_000, 3_900_000]);
  assert.equal((await pay(clerk, invoice.id, "39000")).amount, 3_900_000, "the refunded part can be paid again"); await assert.rejects(pay(clerk, invoice.id, "1"), status(400));

  const chi = await invoiceOf(ids.chi), wrong = await pay(bursar, chi.id, "10000"), reversal = await ask(bursar, { kind: "reversal", paymentId: wrong.id });
  assert.equal(reversal.amount, 1_000_000, "the database fills in the real amount"); assert.equal((await f.finance.getInvoice(clerk, S, chi.id)).payments[0].waiting, "reversal");
  await assert.rejects(ask(bursar, { kind: "refund", paymentId: wrong.id, amount: "1", method: "cash" }), status(409)); await o.cancel(bursar, S, reversal.id); await assert.rejects(approve(owner, reversal), status(409));
  await approve(owner, await ask(bursar, { kind: "reversal", paymentId: wrong.id })); assert.equal((await invoiceOf(ids.chi)).paid, 0);
  // The bill changed while a discount waited.
  const late = await ask(bursar, { kind: "discount", invoiceId: chi.id, amount: "1000" }); await f.finance.voidInvoice(bursar, S, chi.id, { reason: "Left school" }); await assert.rejects(approve(owner, late), says(409, /cancelled/));
});

test("expenses are asked for, approved, then paid; the statement and budget add up", async () => {
  await o.addCategories(bursar, S, { kind: "expense", names: ["Fuel", "Repairs"] }); await o.addCategories(bursar, S, { kind: "income", names: ["Donations"] }); await assert.rejects(o.addCategories(bursar, S, { kind: "expense", names: ["fuel"] }), status(409));
  await assert.rejects(o.addCategories(north, S, { kind: "expense", names: ["Mine"] }), status(403), "categories belong to the whole school");
  const { categories } = await o.setup(clerk, S), cat = name => categories.find(c => c.name === name).id, { vendor } = await o.saveVendor(clerk, S, "", { name: "Ade Fuels", phone: "0800" });
  await assert.rejects(ask(clerk, { kind: "expense", title: "Diesel", categoryId: cat("Donations"), amount: "5" }), status(400), "an income category");
  const diesel = await ask(clerk, { kind: "expense", title: "Diesel", categoryId: cat("Fuel"), vendorId: vendor.id, amount: "12000", reason: "" });
  await assert.rejects(o.markPaid(clerk, S, diesel.id, { method: "cash" }), status(409), "not approved yet"); await assert.rejects(approve(clerk, diesel), status(403));
  await approve(bursar, diesel); assert.equal((await o.statement(clerk, S)).totalOut, 0); assert.equal((await o.statement(clerk, S)).toPay, 1_200_000);
  await o.markPaid(clerk, S, diesel.id, { method: "transfer", reference: "FT-77", paidOn: "2026-10-04" }); await assert.rejects(o.markPaid(clerk, S, diesel.id, { method: "cash" }), status(409));
  await assert.rejects(raw(clerk, sql`UPDATE gradepath.finance_requests SET paid_on = '2026-01-01' WHERE id = ${diesel.id}`), e => rule(e) === "finance_already_decided");
  const gift = { title: "Old students", categoryId: cat("Donations"), amount: "25000", method: "cash", requestKey: "gift-0001" }; await o.addIncome(clerk, S, gift); await assert.rejects(o.addIncome(clerk, S, gift), status(409), "pressed twice"); await o.addIncome(clerk, S, { ...gift, amount: "999", requestKey: "gift-0002" });
  const typo = (await o.income(bursar, S)).income.find(i => i.amount === 99_900); await approve(owner, await ask(bursar, { kind: "reversal", incomeId: typo.id })); await assert.rejects(raw(bursar, sql`UPDATE gradepath.other_income SET reversed_at = 1`).then(async () => { if ((await o.income(bursar, S)).income.some(i => i.amount === 2_500_000 && i.reversed)) return; throw Object.assign(new Error("untouched"), { fine: true }); }), e => e.fine === true, "row security leaves it alone");

  const s = await o.statement(bursar, S, { from: "2026-10-01", to: "2026-10-31" });
  assert.deepEqual([s.fees, s.refunds, s.income, s.totalIn, s.expenses.map(e => [e.name, e.amount]), s.totalOut, s.net], [6_900_000, 2_000_000, [{ id: cat("Donations"), name: "Donations", amount: 2_500_000 }], 7_400_000, [["Fuel", 1_200_000]], 1_200_000, 6_200_000]);
  assert.equal((await o.statement(bursar, S, { from: "2026-01-01", to: "2026-09-30" })).totalIn, 0);
  const plan = { name: "2026/2027", startsOn: "2026-09-01", endsOn: "2027-08-31", lines: [{ categoryId: cat("Fuel"), amount: "100000" }, { categoryId: cat("Repairs"), amount: "50000" }] }, { id } = await o.saveBudget(bursar, S, "", plan);
  await assert.rejects(o.saveBudget(bursar, S, "", { ...plan, name: "Backwards", endsOn: "2026-08-01" }), status(400)); await assert.rejects(o.saveBudget(clerk, S, "", { ...plan, name: "Mine" }), status(403)); await assert.rejects(o.saveBudget(north, S, "", { ...plan, name: "Mine" }), status(403));
  assert.deepEqual((await o.budget(clerk, S, id)).lines.map(l => [l.name, l.budget, l.actual]), [["Fuel", 10_000_000, 1_200_000], ["Repairs", 5_000_000, 0], ["Donations", 0, 2_500_000]]);
  await approve(owner, await ask(bursar, { kind: "reversal", expenseId: diesel.id })); assert.equal((await o.statement(bursar, S)).totalOut, 0); assert.equal((await o.requests(bursar, S, { kind: "expense" })).requests[0].reversed, true);
});

test("a campus bursar works with that campus's money only", async () => {
  const { categories } = await o.setup(north, S), fuel = categories.find(c => c.name === "Fuel").id, dan = await invoiceOf(ids.dan), ada = await invoiceOf(ids.ada);
  await assert.rejects(ask(north, { kind: "expense", title: "Diesel", categoryId: fuel, amount: "5" }), status(403), "the main campus"); await assert.rejects(ask(north, { kind: "discount", invoiceId: ada.id, amount: "5" }), status(403));
  const own = await ask(north, { kind: "expense", title: "Diesel", categoryId: fuel, amount: "500", campusId: ids.north }), cut = await ask(bursar, { kind: "discount", invoiceId: dan.id, amount: "500" }), elsewhere = await ask(bursar, { kind: "expense", title: "Paint", categoryId: fuel, amount: "700" });
  await approve(north, cut); await assert.rejects(approve(north, elsewhere), status(404)); await approve(bursar, own); await o.markPaid(north, S, own.id, { method: "cash" });
  await assert.rejects(raw(north, sql`UPDATE gradepath.finance_requests SET status = 'approved', decided_by = ${north.id}, decided_at = 1 WHERE id = ${elsewhere.id}`).then(async () => { throw new Error((await raw(bursar, sql`SELECT status FROM gradepath.finance_requests WHERE id = ${elsewhere.id}`))[0].status); }), /pending|permission/);
  assert.deepEqual([(await o.statement(north, S)).totalOut, (await o.statement(north, S)).fees, (await o.statement(north, S)).wholeSchool], [50_000, 0, false]); await assert.rejects(o.statement(north, S, { campusId: (await f.access.campuses?.(owner, S))?.[0]?.id || "other" }), status(403));
});

test("someone who asked, approved or paid can still close their account", async () => {
  await pg.query("DELETE FROM gradepath.users WHERE id = ANY($1)", [[bursar.id, clerk.id]]);
  const list = (await o.requests(owner, S, {})).requests; assert.ok(list.length > 8); assert.ok(list.some(r => r.askedBy === "A former member of staff" && r.status === "approved"));
  assert.ok((await f.access.activity(owner, S)));
});
