// Staff leave, workload, salaries and payroll (migration 020). The heart of it: in raw SQL, nobody without a salary permission can
// read a salary. Not the principal, the administrator, the bursar, GradePath's own staff, or another school.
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
const owner = who("owner"), officer = who("officer"), principal = who("principal"), admin = who("admin"), bursar = who("bursar"), ada = who("ada"), bola = who("bola"), chief = who("chief"), rival = who("rival"), stranger = who("stranger");
const NOW = Date.UTC(2026, 9, 5, 9); // Monday 5 October 2026
let db, pg, tenancy, core, f, L, P, S, R, ids, routes, n = 0;
const status = code => error => { assert.equal(error.status, code, error.message); return true; };
const says = (code, words) => error => status(code)(error) && (assert.match(error.message, words), true);
const pgCode = error => error.code ?? error.cause?.code, rule = error => error.constraint ?? error.cause?.constraint;
const raw = (user, query, options = {}) => tenancy.withContext({ userId: user.id, schoolId: S, ...options }, async tx => (await tx.execute(query)).rows);
const denied = error => ["42501", "23514"].includes(pgCode(error));
const pay = (...lines) => ({ lines: lines.map(([kind, name, amount]) => ({ kind, name, amount })) });
const basic = (amount, tax) => pay(["earning", "Basic", amount], ...(tax ? [["deduction", "Tax", tax]] : []));
const TABLES = ["salary_structures", "staff_salaries", "payroll_runs", "payslips"];

before(async () => {
  ({ db, pg } = await migratedDatabase({ users: [owner, officer, principal, admin, bursar, ada, bola, chief, rival, stranger].map(u => u.id) }));
  const now = () => NOW + n; tenancy = createTenancy(db, { now }); core = createSchoolCore(tenancy, { now });
  const academics = createAcademics(tenancy, { now }), guardians = createGuardians(tenancy, academics, { now }), features = createSchoolFeatures(tenancy, { guardians, academics, now });
  f = features.services; routes = features.schoolRoutes; L = f.leave; P = f.payroll;
  S = (await tenancy.createSchool(owner, { name: "Unity", slug: "unity" })).id; R = (await tenancy.createSchool(rival, { name: "Rival", slug: "rival" })).id;
  const session = await core.addSession(owner, S, { name: "2026/2027" }), term = await core.addTerm(owner, S, { sessionId: session.id, number: 1 }); await core.setCurrentTerm(owner, S, term.id);
  const north = await f.access.saveCampus(owner, S, "", { name: "North" });
  for (const [user, input] of [[officer, { roleId: "payroll_officer" }], [principal, { roleId: "principal" }], [admin, { role: "admin" }], [bursar, { roleId: "bursar" }], [ada, {}], [bola, {}], [chief, { roleId: "principal", campusId: north.id }]]) {
    const { token } = await core.invite(owner, S, { email: user.email, role: "teacher", ...input }); await core.acceptInvite(user, { token });
  }
  await f.portal.saveStaff(owner, S, ada.id, { fullName: "Ada Obi", jobTitle: "Teacher", staffNo: "T1" }); await f.portal.saveStaff(owner, S, bola.id, { fullName: "Bola Ade", jobTitle: "Teacher", staffNo: "T2", campusId: north.id });
  ids = { north: north.id, term: term.id };
});

test("a payroll goes from draft to paid, and the second person can't have worked on it", async () => {
  const grade = await P.saveStructure(officer, S, "", { name: "Grade 8", ...pay(["earning", "Basic", "100,000"], ["earning", "Housing", "20000"], ["deduction", "Pension", "9600"]) });
  assert.deepEqual([grade.gross, grade.deductions, grade.net], [12_000_000, 960_000, 11_040_000]);
  for (const bad of [pay(["deduction", "Tax", "5"]), pay(["earning", "Basic", "5"], ["deduction", "Tax", "6"]), pay(["gift", "Basic", "5"]), pay(["earning", "", "5"]), pay(["earning", "Basic", "-5"]), {}]) await assert.rejects(P.setSalary(officer, S, ada.id, { from: "2026-10-01", ...bad }), status(400));
  await assert.rejects(P.setSalary(officer, S, rival.id, { from: "2026-10-01", ...basic("5") }), status(404));
  await P.setSalary(officer, S, ada.id, { from: "2026-09-01", lines: grade.lines.map(l => ({ ...l, amount: l.amount / 100 })) }); await P.setSalary(officer, S, bola.id, { from: "2026-10-15", ...basic("80000", "4000") }); await P.setSalary(officer, S, ada.id, { from: "2026-11-01", ...basic("150000") });
  const all = await P.overview(officer, S), person = u => all.staff.find(p => p.userId === u.id);
  assert.deepEqual([person(ada).net, person(ada).nextFrom, person(bola).net, person(bola).nextFrom], [11_040_000, "2026-11-01", 0, "2026-10-15"]);

  const { run } = await P.create(officer, S, { month: "2026-10" }); ids.run = run.id;
  assert.deepEqual([run.name, run.status, run.people, run.net], ["October 2026", "draft", 2, 18_640_000]);
  await assert.rejects(P.create(officer, S, { month: "2026-10" }), says(409, /already a payroll/)); await assert.rejects(P.create(officer, S, { month: "2026-13" }), status(400));
  await assert.rejects(P.step(officer, S, run.id, { step: "paid", method: "cash" }), status(409), "not before approval");
  await P.setSlip(officer, S, run.id, { userId: bola.id, ...basic("80000", "14000"), note: "Loan" });
  await P.step(officer, S, run.id, { step: "send" }); await assert.rejects(P.setSlip(officer, S, run.id, { userId: bola.id, ...basic("90000") }), says(409, /Send it back/));
  await assert.rejects(P.step(officer, S, run.id, { step: "approve" }), status(403));
  // The owner changes one payslip, so the owner can no longer be the second person.
  await P.step(owner, S, run.id, { step: "back", note: "Check Bola" }); await P.setSlip(owner, S, run.id, { userId: bola.id, ...basic("80000", "4000") }); await P.step(officer, S, run.id, { step: "send" });
  assert.match((await P.get(owner, S, run.id)).can.why, /someone else/); await assert.rejects(P.step(owner, S, run.id, { step: "approve" }), says(409, /someone else/));
  await P.step(officer, S, run.id, { step: "back", note: "Redo" }); await P.setSlip(officer, S, run.id, { userId: bola.id, ...basic("80000", "4000") }); await P.step(officer, S, run.id, { step: "send" });
  assert.equal((await P.get(owner, S, run.id)).can.approve, true); await P.step(owner, S, run.id, { step: "approve" });
  assert.deepEqual((await P.mine(ada, S)).payslips, [], "approved but not paid yet");
  await assert.rejects(P.step(officer, S, run.id, { step: "paid", method: "transfer", paidOn: "2026-10-06" }), says(400, /future/));
  assert.equal((await P.step(officer, S, run.id, { step: "paid", method: "transfer", reference: "BULK1", paidOn: "2026-10-05" })).run.status, "paid");
  for (const step of ["send", "back", "approve", "paid", "cancel"]) await assert.rejects(P.step(owner, S, run.id, { step, note: "again", method: "cash" }), status(409), step);
  const { payslips } = await P.mine(ada, S); assert.deepEqual(payslips.map(p => [p.name, p.title, p.net, p.paidOn]), [["Ada Obi", "October 2026", 11_040_000, "2026-10-05"]]);

  const next = (await P.create(officer, S, { month: "2026-11" })).run, view = await P.get(owner, S, next.id);
  assert.deepEqual(view.slips.map(s => [s.name, s.net, s.before.net]), [["Ada Obi", 15_000_000, 11_040_000], ["Bola Ade", 7_600_000, 7_600_000]], "the approver sees what changed since last month");
  await P.step(officer, S, next.id, { step: "cancel", note: "Too early" });
  const bonus = (await P.create(officer, S, { month: "2026-10", kind: "extra", name: "Bonus" })).run; await assert.rejects(P.step(officer, S, bonus.id, { step: "send" }), says(400, /Nobody/)); await P.step(officer, S, bonus.id, { step: "cancel", note: "Not needed" });
});

test("in raw SQL, only people with a salary permission can read or change salaries", async () => {
  for (const table of TABLES) assert.ok((await raw(owner, sql.raw("SELECT 1 FROM gradepath." + table))).length, "there is something to hide in " + table);
  for (const table of TABLES) assert.ok((await raw(officer, sql.raw("SELECT 1 FROM gradepath." + table))).length, table);
  for (const user of [principal, admin, bursar, chief, rival, stranger]) for (const table of TABLES) assert.deepEqual(await raw(user, sql.raw("SELECT 1 FROM gradepath." + table)), [], user.id + " " + table);
  // GradePath's own staff, with every other row-level limit lifted, still see nothing.
  for (const user of [stranger, admin]) for (const table of TABLES) assert.deepEqual(await raw(user, sql.raw("SELECT 1 FROM gradepath." + table), { platform: true }), [], "platform " + table);
  // Staff see their own payslip and nothing else, not even through a count or a join.
  assert.deepEqual(await raw(ada, sql`SELECT DISTINCT user_id FROM gradepath.payslips`), [{ user_id: ada.id }]); for (const table of TABLES.slice(0, 3)) assert.deepEqual(await raw(ada, sql.raw("SELECT 1 FROM gradepath." + table)), [], table);
  assert.deepEqual(await raw(ada, sql`SELECT 1 FROM gradepath.payslips WHERE paid_on IS NULL`), []);
  for (const user of [principal, admin, bursar, ada]) {
    await assert.rejects(raw(user, sql`INSERT INTO gradepath.staff_salaries(id, school_id, user_id, starts_on, lines, set_by, set_at) VALUES ('x', ${S}, ${user.id}, '2026-10-01', '[{"kind":"earning","name":"Basic","amount":99900000}]', ${user.id}, 0)`), e => pgCode(e) === "42501", user.id);
    await assert.rejects(raw(user, sql`INSERT INTO gradepath.payroll_runs(id, school_id, kind, name, period, created_at) VALUES ('x', ${S}, 'extra', 'Gift', '2026-10-01', 0)`), e => pgCode(e) === "42501");
    assert.deepEqual(await raw(user, sql`UPDATE gradepath.payroll_runs SET note = 'x' RETURNING id`), []);
  }
  for (const user of [owner, officer]) for (const query of [sql`DELETE FROM gradepath.payroll_runs`, sql`DELETE FROM gradepath.staff_salaries`, sql`UPDATE gradepath.staff_salaries SET lines = '[]'`, sql`UPDATE gradepath.payslips SET net_kobo = 1`, sql`UPDATE gradepath.payslips SET lines = '[]'`, sql`DELETE FROM gradepath.payslips`, sql`UPDATE gradepath.payroll_runs SET status = 'draft'`]) await assert.rejects(raw(user, query), denied);
  // The same through the services and the activity log, which principals and administrators read.
  for (const user of [principal, admin, bursar, ada, chief]) { await assert.rejects(P.overview(user, S), status(403)); await assert.rejects(P.get(user, S, ids.run), status(403)); await assert.rejects(P.history(user, S, ada.id), status(403)); }
  await assert.rejects(P.overview(rival, S), status(403)); await assert.rejects(P.get(rival, R, ids.run), status(404));
  const log = JSON.stringify(await raw(principal, sql`SELECT action, detail FROM gradepath.audit_log`)); assert.match(log, /salary\.set/); assert.doesNotMatch(log, /amount":|gross|11040000|12000000/);
});

test("in raw SQL, nobody approves payroll they worked on, or skips a step", async () => {
  const { run } = await P.create(officer, S, { month: "2026-10", kind: "extra", name: "Arrears" }); await P.setSlip(officer, S, run.id, { userId: ada.id, ...basic("5000") });
  const set = (user, change) => raw(user, sql`UPDATE gradepath.payroll_runs SET ${change} WHERE id = ${run.id}`);
  await assert.rejects(set(owner, sql`status = 'approved', decided_by = ${owner.id}, decided_at = 1`), denied, "never sent"); await assert.rejects(set(officer, sql`status = 'submitted', submitted_by = ${owner.id}, submitted_at = 1`), denied, "in someone else's name");
  await P.step(officer, S, run.id, { step: "send" }); await assert.rejects(set(officer, sql`status = 'approved', decided_by = ${officer.id}, decided_at = 1`), denied); await assert.rejects(set(owner, sql`status = 'approved', decided_by = ${officer.id}, decided_at = 1`), denied);
  await assert.rejects(set(owner, sql`status = 'paid', paid_on = '2026-10-05', method = 'cash', paid_by = ${owner.id}, paid_at = 1`), denied);
  await raw(officer, sql`INSERT INTO gradepath.payroll_runs(id, school_id, kind, name, period, created_at, status, created_by, paid_on, submitted_by) VALUES ('sneaky', ${S}, 'extra', 'Sneaky', '2026-10-01', 0, 'approved', ${owner.id}, NULL, ${owner.id})`);
  assert.deepEqual(await raw(owner, sql`SELECT status, created_by, submitted_by FROM gradepath.payroll_runs WHERE id = 'sneaky'`), [{ status: "draft", created_by: officer.id, submitted_by: null }]);
  await assert.rejects(raw(officer, sql`INSERT INTO gradepath.payslips(id, school_id, run_id, user_id, staff_name, staff_no, job_title, title, period, lines, gross_kobo, deductions_kobo, net_kobo) VALUES ('x', ${S}, 'sneaky', ${rival.id}, 'Me', '', '', '', '2026-10-01', '[{"kind":"earning","name":"Basic","amount":10000}]', 0, 0, 0)`), e => pgCode(e) === "23503");
  await assert.rejects(raw(officer, sql`INSERT INTO gradepath.payslips(id, school_id, run_id, user_id, staff_name, staff_no, job_title, title, period, lines, gross_kobo, deductions_kobo, net_kobo) VALUES ('x', ${S}, 'sneaky', ${ada.id}, 'Me', '', '', '', '2026-10-01', '[{"kind":"earning","name":"Basic","amount":100.5}]', 0, 0, 0)`), denied);
  await P.step(owner, S, run.id, { step: "approve" }); await assert.rejects(set(officer, sql`status = 'cancelled'`), e => pgCode(e) === "42501", "only an approver cancels what was approved"); await P.step(owner, S, run.id, { step: "cancel", note: "Wrong month" });
});

test("a salary role given by someone without one, or for one campus only, opens nothing", async () => {
  await assert.rejects(f.access.assign(principal, S, { userId: principal.id, roleId: "payroll_officer" }), status(403)); await assert.rejects(f.access.assign(admin, S, { userId: admin.id, roleId: "payroll_officer" }), status(403));
  const given = await f.access.assign(owner, S, { userId: bola.id, roleId: "payroll_officer", campusId: ids.north }); await assert.rejects(P.overview(bola, S), status(403)); assert.deepEqual(await raw(bola, sql`SELECT 1 FROM gradepath.staff_salaries`), []);
  await f.access.revoke(owner, S, given.id);
});

test("the statement counts salaries only for people who may see them", async () => {
  const mine = await f.office.statement(owner, S, {}), theirs = await f.office.statement(bursar, S, {});
  assert.deepEqual([mine.salaries, mine.totalOut, theirs.salaries, theirs.totalOut], [18_640_000, 18_640_000, null, 0]);
});

test("staff ask for leave, someone else decides, and days are counted from Monday to Friday", async () => {
  await assert.rejects(L.addTypes(ada, S, { name: "Annual" }), status(403)); await assert.rejects(L.addTypes(chief, S, { name: "Annual" }), status(403), "one campus isn't the whole school");
  await L.addTypes(principal, S, { types: [{ name: "Annual leave", days: 10 }, { name: "Sick leave" }, { name: "Leave without pay", paid: false }] }); await assert.rejects(L.addTypes(principal, S, { name: "annual LEAVE" }), status(409));
  const { types } = await L.overview(ada, S), type = name => types.find(t => t.name === name).id;
  const { request } = await L.ask(ada, S, { typeId: type("Annual leave"), startsOn: "2026-10-08", endsOn: "2026-10-13", reason: "Family matter" });
  assert.deepEqual([request.days, request.status, request.can.cancel, request.can.decide], [4, "pending", true, false]);
  await assert.rejects(L.ask(ada, S, { typeId: type("Sick leave"), startsOn: "2026-10-13" }), says(400, /already have leave/)); await assert.rejects(L.ask(ada, S, { typeId: type("Sick leave"), startsOn: "2026-10-17", endsOn: "2026-10-18" }), says(400, /weekend/));
  await assert.rejects(L.ask(ada, S, { typeId: "nope", startsOn: "2026-12-01" }), says(400, /kind of leave/)); await assert.rejects(L.ask(ada, S, { typeId: type("Sick leave"), startsOn: "2026-10-20", endsOn: "2026-10-19" }), status(400)); await assert.rejects(L.ask(ada, S, { typeId: type("Sick leave"), startsOn: "2026-01-05" }), status(400));
  for (const user of [ada, bola, bursar, officer]) await assert.rejects(L.decide(user, S, request.id, { decision: "approve" }), status(403), user.id);
  await assert.rejects(L.decide(chief, S, request.id, { decision: "approve" }), status(404), "another campus"); await assert.rejects(L.decide(principal, S, request.id, { decision: "reject" }), says(400, /why/));
  assert.equal((await L.overview(principal, S)).team.find(r => r.id === request.id).leftNow, 10); assert.equal((await L.decide(principal, S, request.id, { decision: "approve" })).request.decidedBy.length > 0, true);
  await assert.rejects(L.decide(admin, S, request.id, { decision: "reject", note: "Late" }), status(409)); await assert.rejects(L.cancel(ada, S, request.id), status(409));
  assert.deepEqual((await L.overview(ada, S)).balances.find(b => b.name === "Annual leave").left, 6);
  const own = (await L.ask(principal, S, { typeId: type("Sick leave"), startsOn: "2026-10-05" })).request; await assert.rejects(L.decide(principal, S, own.id, { decision: "approve" }), says(403, /your own/));
  await assert.rejects(raw(principal, sql`UPDATE gradepath.leave_requests SET status = 'approved', decided_by = ${principal.id}, decided_at = 1 WHERE id = ${own.id}`), e => rule(e) === "leave_requests_two_people"); await assert.rejects(raw(principal, sql`UPDATE gradepath.leave_requests SET status = 'approved', decided_by = ${admin.id}, decided_at = 1 WHERE id = ${own.id}`), denied);
  const far = (await L.ask(bola, S, { typeId: type("Sick leave"), startsOn: "2026-10-05", reason: "Clinic" })).request; assert.deepEqual((await L.overview(chief, S)).team.map(r => r.id), [far.id]); await L.decide(chief, S, far.id, { decision: "approve" });
  for (const user of [ada, bursar, officer, rival, stranger]) assert.deepEqual((await raw(user, sql`SELECT user_id FROM gradepath.leave_requests`)).filter(r => r.user_id !== user.id), [], user.id + " can't see why others are away");
  await assert.rejects(raw(ada, sql`INSERT INTO gradepath.leave_requests(id, school_id, user_id, type_id, starts_on, ends_on, requested_at) VALUES ('x', ${S}, ${bola.id}, ${type("Sick leave")}, '2026-12-01', '2026-12-01', 0)`), denied);
  assert.equal((await L.decide(principal, S, request.id, { decision: "call_off", note: "Exams moved" })).request.status, "cancelled"); assert.equal((await L.overview(ada, S)).balances.find(b => b.name === "Annual leave").left, 10);
  assert.doesNotMatch(JSON.stringify(await raw(principal, sql`SELECT detail FROM gradepath.audit_log`)), /Family matter|Clinic/);
});

test("workload is counted from the timetable, and people without the permission see only their own", async () => {
  const main = await core.addClass(owner, S, { name: "SS1", level: "SS1" }), maths = await core.addSubject(owner, S, { name: "Mathematics" });
  await raw(owner, sql`INSERT INTO gradepath.class_subjects(school_id, class_id, subject_id, teacher_id, created_at) VALUES (${S}, ${main.id}, ${maths.id}, ${ada.id}, 0)`);
  await raw(owner, sql`INSERT INTO gradepath.timetable_periods(id, school_id, position, label, starts_at, ends_at) VALUES ('p1', ${S}, 1, 'First', '08:00', '08:40')`); await raw(owner, sql`INSERT INTO gradepath.timetables(id, school_id, term_id, created_at, updated_at) VALUES ('t1', ${S}, ${ids.term}, 0, 0)`);
  for (const d of [1, 3]) await raw(owner, sql`INSERT INTO gradepath.timetable_lessons(id, school_id, timetable_id, weekday, period_id, class_id, subject_id, teacher_id, created_at) VALUES (${"l" + d}, ${S}, 't1', ${d}, 'p1', ${main.id}, ${maths.id}, ${ada.id}, 0)`);
  const all = await L.workload(principal, S), top = all.staff[0]; assert.deepEqual([top.name, top.lessons, top.minutes, top.days, top.subjects, top.classes], ["Ada Obi", 2, 80, 2, 1, 1]); assert.equal(all.staff.length, 8);
  assert.deepEqual((await L.workload(bola, S)).staff.map(s => s.userId), [bola.id]); assert.deepEqual((await L.workload(chief, S)).staff.map(s => s.userId).sort(), [bola.id, chief.id].sort());
});

test("each module can be switched off, and records outlive an account", async () => {
  await f.access.setModule(owner, S, "payroll", { enabled: false }); await assert.rejects(P.overview(owner, S), says(403, /switched off/)); await assert.rejects(P.mine(ada, S), status(403)); assert.deepEqual(await raw(ada, sql`SELECT 1 FROM gradepath.payslips`), []);
  await f.access.setModule(owner, S, "payroll", { enabled: true }); await f.access.setModule(owner, S, "hr", { enabled: false }); await assert.rejects(L.overview(ada, S), says(403, /switched off/)); await f.access.setModule(owner, S, "hr", { enabled: true });
  await pg.exec("RESET ROLE"); await pg.query("DELETE FROM gradepath.users WHERE id = $1", [bola.id]); await pg.exec("SET ROLE gradepath_app");
  const { slips } = await P.get(owner, S, ids.run); assert.deepEqual(slips.map(s => [s.name, s.userId, s.net]), [["Ada Obi", ada.id, 11_040_000], ["Bola Ade", null, 7_600_000]]);
  const table = routes({ user: bursar, schoolId: S, itemId: ids.run, query: new URLSearchParams(), body: async () => ({}), limit: async () => {} }); await assert.rejects(table["GET payroll/:id"](), status(403)); await assert.rejects(table["GET salaries/:id"](), status(403)); await assert.rejects(table["GET payroll"](), status(403));
});
