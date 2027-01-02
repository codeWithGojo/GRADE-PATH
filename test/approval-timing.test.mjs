// Stand-ins, deadlines, reminders and reports for money approvals (migration 031): through the services, and in direct SQL against the database's own rules.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { before, beforeEach, test } from "node:test";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createAcademics } from "../server/academics.mjs";
import { createGuardians } from "../server/guardians.mjs";
import { createSchoolFeatures } from "../server/school-routes.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const who = id => ({ id: "u-" + id, email: "u-" + id + "@example.com" }), HOUR = 3_600_000, DAY = 24 * HOUR;
const owner = who("owner"), clerk = who("clerk"), bursar = who("bursar"), bursar2 = who("bursar2"), director = who("director"), north = who("north"), teacher = who("teacher"), rival = who("rival");
const EVERYONE = [owner, clerk, bursar, bursar2, director, north, teacher];
// Requests are timed by the app's clock, from a Monday. Stand-ins go by the database's own date, so those dates are real.
const MONDAY = Date.UTC(2027, 2, 1, 9), real = (n = 0) => new Date(Date.now() + HOUR + n * DAY).toISOString().slice(0, 10);
let pg, tenancy, core, f, o, L, T, S, R, ids, clock = MONDAY;
const status = (code, words) => error => { assert.equal(error.status, code, error.message); if (words) assert.match(error.message, words); return true; };
const pgCode = error => error.code ?? error.cause?.code, rule = error => error.constraint ?? error.cause?.constraint, denied = e => ["42501", "23514"].includes(pgCode(e));
const raw = (user, query, schoolId = S) => tenancy.withContext({ userId: user.id, schoolId }, async tx => (await tx.execute(query)).rows);
const spend = async (user, amount = 9000, more = {}) => (await o.request(user, S, { kind: "expense", title: "Diesel", amount: String(amount), categoryId: ids.fuel, ...more })).request;
const approve = async (user, r, more = {}) => (await o.decide(user, S, r.id, { decision: "approve", ...more })).request;
const waiting = async (user, r) => (await f.centre.overview(user, S)).waiting.find(i => i.id === r.id);
const set = (...steps) => L.save(owner, S, { days: 0, bands: [{ upTo: "", roles: steps }] });
const stand = async (by, standin, more = {}) => (await T.addStandin(by, S, { standinId: standin.id, startsOn: real(), endsOn: real(7), ...more })).standin;
const asAdmin = async work => { await pg.exec("RESET ROLE"); try { return await work(); } finally { await pg.exec("SET ROLE gradepath_app"); } };
const clear = async () => {
  for (const s of (await T.overview(owner, S)).standins) await T.endStandin(owner, S, s.id);
  for (const l of (await L.list(owner, S)).limits) await L.remove(owner, S, l.id);
  for (const i of (await o.requests(owner, S, { status: "pending", limit: 100 })).requests) { let done = false; for (const u of [owner, bursar, bursar2, director]) if (!done) done = await o.decide(u, S, i.id, { decision: "reject", note: "Clearing up" }).then(() => true, () => false); assert.ok(done, "nobody could decide on " + i.number); }
  await T.setDeadline(owner, S, {});
};

before(async () => {
  let db; ({ db, pg } = await migratedDatabase({ users: [...EVERYONE, rival].map(u => u.id) })); const now = () => (clock += 1000);
  tenancy = createTenancy(db, { now }); core = createSchoolCore(tenancy, { now }); const academics = createAcademics(tenancy, { now }), guardians = createGuardians(tenancy, academics, { now });
  f = createSchoolFeatures(tenancy, { guardians, academics, now }).services; o = f.office; L = f.approvalLimits; T = f.approvalTiming;
  S = (await tenancy.createSchool(owner, { name: "Unity", slug: "unity" })).id; R = (await tenancy.createSchool(rival, { name: "Rival", slug: "rival" })).id;
  const campus = await f.access.saveCampus(owner, S, "", { name: "North" }), role = await f.access.saveRole(owner, S, "", { name: "Director", permissions: ["finance.view", "finance.approve"] });
  for (const [user, input] of [[clerk, { roleId: "accountant" }], [bursar, { roleId: "bursar" }], [bursar2, { roleId: "bursar" }], [director, { roleId: role.id }], [north, { roleId: "bursar", campusId: campus.id }], [teacher, {}]]) { const { token } = await core.invite(owner, S, { email: user.email, role: "teacher", ...input }); await core.acceptInvite(user, { token }); }
  const session = await core.addSession(owner, S, { name: "2026/2027" }), term = await core.addTerm(owner, S, { sessionId: session.id, number: 1 }); await core.setCurrentTerm(owner, S, term.id);
  await o.addCategories(owner, S, { kind: "expense", names: ["Fuel"] }); ids = { north: campus.id, director: role.id, fuel: (await o.setup(owner, S)).categories[0].id };
});

beforeEach(async () => { await clear(); clock = MONDAY; }); // a test that failed never spoils the next

test("a stand-in takes the absent person's turn, and both names are kept", async () => {
  await set(ids.director, "owner"); const r = await spend(clerk); await assert.rejects(approve(bursar, r), status(403, /doesn't approve this amount/));
  const s = await stand(director, bursar); assert.deepEqual([s.person, s.standin, s.now, s.mine], ["u-director", "u-bursar", true, true]);
  assert.equal((await waiting(bursar, r)).standingFor, "u-director"); assert.equal(await waiting(bursar2, r), undefined, "only the one who was chosen"); assert.equal((await waiting(director, r)).standingFor, "", "the director still can");
  const half = await approve(bursar, r, { step: 0 }); assert.deepEqual([half.waitingFor, half.approvals.map(a => [a.by, a.for, a.as])], ["Owner", [["u-bursar", "u-director", "Director"]]]); await approve(owner, r);
  await set(ids.director); const last = await spend(clerk), done = await approve(bursar, last); assert.deepEqual([done.status, done.decidedBy, done.decidedFor], ["approved", "u-bursar", "u-director"]);
  const { entries } = await f.access.activity(owner, S, { area: "expense" }); assert.equal(entries.find(e => e.action === "expense.approve").detail.standingFor, "u-director");
  // Ended by the stand-in: it stops at once.
  const next = await spend(clerk); await T.endStandin(bursar, S, s.id); await assert.rejects(approve(bursar, next), status(403)); await assert.rejects(T.endStandin(director, S, s.id), status(409)); await clear();
});

test("a stand-in works only between its dates", async () => {
  await set(ids.director); const r = await spend(clerk), s = await stand(director, bursar, { startsOn: real(1) }); assert.equal(s.now, false); await assert.rejects(approve(bursar, r), status(403), "not yet");
  const move = (from, to) => asAdmin(async () => { await pg.exec("ALTER TABLE gradepath.approval_standins DISABLE TRIGGER USER"); await pg.query("UPDATE gradepath.approval_standins SET starts_on = $1, ends_on = $2 WHERE id = $3", [from, to, s.id]); await pg.exec("ALTER TABLE gradepath.approval_standins ENABLE TRIGGER USER"); });
  await move(real(-5), real(-1)); await assert.rejects(approve(bursar, r), status(403), "over"); assert.deepEqual((await T.overview(director, S)).standins, []); await assert.rejects(T.endStandin(director, S, s.id), status(409));
  await move(real(-5), real()); assert.equal((await approve(bursar, r)).status, "approved", "the last day counts"); await clear();
});

test("nobody's own request, and nobody's authority twice", async () => {
  await set(ids.director, "bursar"); await f.access.assign(owner, S, { userId: director.id, roleId: "accountant" }); await stand(director, bursar);
  const own = await spend(director); await assert.rejects(approve(bursar, own), status(403), "what the absent person asked for"); await assert.rejects(approve(director, own), status(403, /You asked/)); assert.equal((await approve(owner, own)).status, "pending");
  const r = await spend(clerk); await approve(bursar, r); await assert.rejects(approve(bursar, r), status(403, /earlier step/), "the stand-in again, as themselves");
  await clear(); await set(ids.director, ids.director); await stand(director, bursar);
  const first = await spend(clerk); await approve(bursar, first); await assert.rejects(approve(director, first), status(403, /standing in for you/), "the absent person, after their stand-in"); await approve(owner, first);
  const second = await spend(clerk); await approve(director, second); await assert.rejects(approve(bursar, second), status(403), "the stand-in, after the absent person"); await approve(owner, second);
  const mine = await spend(bursar); await assert.rejects(approve(bursar, mine), status(403, /You asked/)); await clear();
  await f.access.revoke(owner, S, (await raw(owner, sql`SELECT id FROM gradepath.role_assignments WHERE user_id = ${director.id} AND role_id = 'accountant' AND revoked_at IS NULL`))[0].id);
});

test("a stand-in's authority is only what the absent person holds now, and is never passed on", async () => {
  await set(ids.director); await stand(director, bursar); await stand(bursar, bursar2); const r = await spend(clerk); await assert.rejects(approve(bursar2, r), status(403), "a stand-in's stand-in");
  const [held] = await raw(owner, sql`SELECT id FROM gradepath.role_assignments WHERE user_id = ${director.id} AND role_id = ${ids.director} AND revoked_at IS NULL`); await f.access.revoke(owner, S, held.id); await assert.rejects(approve(bursar, r), status(403), "the director lost the role");
  await f.access.assign(owner, S, { userId: director.id, roleId: ids.director }); assert.ok(await waiting(bursar, r));
  const [mine] = await raw(owner, sql`SELECT id FROM gradepath.role_assignments WHERE user_id = ${bursar.id} AND revoked_at IS NULL`); await f.access.revoke(owner, S, mine.id); await assert.rejects(approve(bursar, r), status(403), "the stand-in can't approve money any more"); await f.access.assign(owner, S, { userId: bursar.id, roleId: "bursar" }); await approve(bursar, r);
  // A campus bursar stands in only at that campus.
  await clear(); await set(ids.director); await stand(director, north); const main = await spend(clerk), there = await spend(clerk, 9000, { campusId: ids.north }); await assert.rejects(approve(north, main), e => [403, 404].includes(e.status)); assert.equal((await approve(north, there)).status, "approved");
  // For the owner: only the owner's own step. Taking an earlier one would leave nobody for the owner's.
  await clear(); await set("bursar", "owner"); await stand(owner, director); const big = await spend(clerk); await assert.rejects(approve(director, big), status(403)); await approve(bursar, big); const done = await approve(director, big); assert.deepEqual([done.status, done.decidedFor], ["approved", "u-owner"]); await clear();
});

test("who may choose a stand-in, and for whom", async () => {
  for (const [by, input, code] of [[bursar, { standinId: teacher.id }, 400], [bursar, { standinId: clerk.id }, 400], [bursar, { standinId: rival.id }, 400], [bursar, { standinId: bursar.id }, 400], [bursar, { standinId: "" }, 400], [bursar, { standinId: bursar2.id, endsOn: real(91) }, 400], [bursar, { standinId: bursar2.id, startsOn: real(-1) }, 400], [bursar, { standinId: bursar2.id, startsOn: real(3), endsOn: real(2) }, 400], [bursar, { standinId: bursar2.id, endsOn: "" }, 400],
    [bursar, { personId: director.id, standinId: bursar2.id }, 403], [bursar, { personId: director.id, standinId: bursar.id }, 403], [teacher, { standinId: bursar.id }, 403], [clerk, { standinId: bursar.id }, 403], [rival, { standinId: bursar.id }, 403]])
    await assert.rejects(T.addStandin(by, S, { startsOn: real(), endsOn: real(7), ...input }), status(code), by.id + JSON.stringify(input));
  const s = await stand(owner, bursar2, { personId: director.id }); assert.deepEqual([s.person, s.canEnd], ["u-director", true]); await assert.rejects(stand(director, bursar, { startsOn: real(7), endsOn: real(9) }), status(400, /already a stand-in/)); await stand(director, bursar, { startsOn: real(8), endsOn: real(9) });
  assert.deepEqual((await T.overview(bursar, S)).standins.map(x => x.standin), ["u-bursar"], "each person sees their own"); assert.equal((await T.overview(owner, S)).standins.length, 2); await assert.rejects(T.endStandin(bursar, S, s.id), status(404)); await assert.rejects(T.overview(teacher, S), status(403)); await assert.rejects(T.overview(rival, S), status(403));
  // Someone who sets limits but isn't the owner can't take a place, nor give the owner's away.
  const deputy = await f.access.saveRole(owner, S, "", { name: "Deputy", permissions: ["finance.view", "finance.approve", "finance.limits"] }); await f.access.assign(owner, S, { userId: teacher.id, roleId: deputy.id });
  assert.ok(!(await T.overview(teacher, S)).persons.includes(owner.id)); await assert.rejects(stand(teacher, bursar, { personId: owner.id }), status(403, /owner chooses/)); await assert.rejects(stand(teacher, teacher, { personId: bursar.id }), status(403)); await stand(teacher, bursar2, { personId: bursar.id });
  await f.access.revoke(owner, S, (await raw(owner, sql`SELECT id FROM gradepath.role_assignments WHERE user_id = ${teacher.id} AND revoked_at IS NULL`))[0].id);
  const made = (await f.access.activity(owner, S, { area: "approval" })).entries.find(e => e.action === "approval.standin" && e.detail.standingFor === "u-bursar"); assert.deepEqual(made.detail, { name: "u-bursar2", standingFor: "u-bursar", startsOn: real(), endsOn: real(7) }); await clear();
});

test("the database itself refuses forged stand-ins, names and deadlines", async () => {
  await set(ids.director, "owner"); await T.setDeadline(owner, S, { dueDays: 3 }); const r = await spend(clerk);
  const put = (user, person, standin, more = {}) => raw(user, sql`INSERT INTO gradepath.approval_standins(id, school_id, person_id, standin_id, starts_on, ends_on, created_by, created_at) VALUES (gen_random_uuid()::text, ${more.school ?? S}, ${person.id}, ${standin.id}, ${more.from ?? real()}, ${real(5)}, ${(more.by ?? user).id}, 1)`);
  for (const [user, person, standin, more] of [[bursar, director, bursar], [bursar, director, bursar2], [bursar, bursar, bursar2, { by: owner }], [bursar, bursar, clerk], [teacher, teacher, bursar], [clerk, bursar, bursar2], [rival, director, bursar], [bursar, bursar, bursar2, { school: R }], [bursar, bursar, bursar2, { from: real(-3) }], [owner, director, owner]]) await assert.rejects(put(user, person, standin, more), denied, [user.id, person.id, standin.id].join());
  const s = await stand(director, bursar); for (const u of [bursar, director, owner]) { await assert.rejects(raw(u, sql`UPDATE gradepath.approval_standins SET ends_on = ends_on + 30`), denied); await assert.rejects(raw(u, sql`UPDATE gradepath.approval_standins SET standin_id = ${bursar2.id}`), denied); await assert.rejects(raw(u, sql`DELETE FROM gradepath.approval_standins`), denied); await assert.rejects(raw(u, sql`UPDATE gradepath.approval_standins SET ended_at = 1, ended_by = ${clerk.id} WHERE id = ${s.id}`), denied); }
  for (const u of [teacher, rival, bursar2]) assert.deepEqual(await raw(u, sql`SELECT id FROM gradepath.approval_standins WHERE id = ${s.id}`), [], u.id);
  // Whatever is sent as the absent person or the due date, the database writes its own.
  await raw(bursar, sql`INSERT INTO gradepath.finance_approvals(id, school_id, request_id, step, decided_by, decided_at, standing_for, due_on) VALUES ('mine', ${S}, ${r.id}, 0, ${bursar.id}, ${clock}, ${owner.id}, '2030-01-01')`);
  assert.deepEqual((await raw(owner, sql`SELECT standing_for, due_on::text FROM gradepath.finance_approvals WHERE id = 'mine'`))[0], { standing_for: director.id, due_on: "2027-03-04" });
  for (const u of [owner, clerk, bursar]) { await assert.rejects(raw(u, sql`UPDATE gradepath.finance_requests SET due_on = '2030-01-01'`), denied); await assert.rejects(raw(u, sql`UPDATE gradepath.finance_requests SET decided_for = ${owner.id}`), denied); }
  await raw(clerk, sql`INSERT INTO gradepath.finance_requests(id, school_id, campus_id, number, kind, title, amount_kobo, category_id, category_kind, requested_by, requested_at, step_days, due_on) SELECT 'sneaky', ${S}, campus_id, 'X', 'expense', 'xx', 100, category_id, 'expense', ${clerk.id}, ${clock}, 90, '2030-01-01' FROM gradepath.finance_requests WHERE id = ${r.id}`);
  assert.deepEqual((await raw(owner, sql`SELECT step_days, due_on::text FROM gradepath.finance_requests WHERE id = 'sneaky'`))[0], { step_days: 3, due_on: "2027-03-04" });
  for (const u of [bursar, clerk, teacher, rival]) { await assert.rejects(T.setDeadline(u, S, { dueDays: 1 }), status(403)); await assert.rejects(raw(u, sql`INSERT INTO gradepath.approval_timing(school_id, due_days, updated_at) VALUES (${S}, 30, 1) ON CONFLICT (school_id) DO UPDATE SET due_days = 30`), denied); } await clear();
});

test("each step gets its own working days, and what waits keeps what it was sent with", async () => {
  await set("bursar", ids.director); const free = await spend(clerk); assert.deepEqual([free.dueOn, free.late], [null, false], "no deadline unless the school sets one");
  for (const bad of [0, 31, 1.5, "soon"]) await assert.rejects(T.setDeadline(owner, S, { dueDays: bad }), status(400)); await T.setDeadline(owner, S, { dueDays: 3 }); const marks = (await f.access.activity(owner, S, { area: "approval" })).entries.filter(e => e.action === "approval.deadline").map(e => e.changed[0]); assert.deepEqual(marks.filter(m => m.from === "no deadline").slice(0, 1), [{ name: "rule", from: "no deadline", to: "3 working days for each step" }]);
  clock = MONDAY + 3 * DAY; const r = await spend(clerk); assert.equal(r.dueOn, "2027-03-09", "Thursday, then Friday, Monday and Tuesday"); clock = MONDAY + 8 * DAY; assert.equal((await waiting(bursar, r)).late, false, "on the day"); clock = MONDAY + 9 * DAY; assert.equal((await waiting(bursar, r)).late, true);
  await T.setDeadline(owner, S, { dueDays: 10 }); assert.equal((await waiting(bursar, free)).dueOn, null); const half = await approve(bursar, r); assert.deepEqual([half.dueOn, half.late, half.status], ["2027-03-15", false, "pending"], "three days again, from the approval"); assert.equal((await spend(clerk)).dueOn, "2027-03-24");
  clock = MONDAY + 60 * DAY; assert.deepEqual([(await waiting(director, r)).late, (await o.requests(owner, S)).requests.find(x => x.id === r.id).status], [true, "pending"], "late decides nothing"); const done = await approve(director, r); assert.deepEqual([done.status, done.dueOn, done.late], ["approved", null, false]); await clear(); clock = MONDAY;
});

const heard = async (u, about) => (await f.notices.list(u, S)).notices.filter(n => n.title.includes(about)).map(n => n.title.replace(about, "").trim() + (n.read ? " (read)" : ""));
test("reminders go to whoever's turn it is, to the owner once it is late, and each goes out once", async () => {
  await set(ids.director); await T.setDeadline(owner, S, { dueDays: 3 }); clock = MONDAY; const r = await spend(clerk, 9000, { title: "New pump" }); await spend(clerk, 9000, { title: "Later thing" }); await stand(director, bursar);
  const at = async days => { clock = MONDAY + days * DAY; return f.notices.remindDue(); };
  assert.equal((await at(1)).sent, 0, "two days before"); assert.deepEqual(await at(2), { sent: 4, requests: 2, failed: 0, left: 0 }); assert.equal((await at(2)).sent, 0); assert.equal((await at(3)).sent, 0, "said already");
  assert.deepEqual([await heard(director, "New pump"), await heard(bursar, "New pump"), await heard(owner, "New pump"), await heard(bursar2, "New pump")], [["Due soon:"], ["Due soon:"], [], []]);
  assert.equal((await at(4)).sent, 6); assert.deepEqual(await heard(owner, "New pump"), ["Late:"]); for (const d of [5, 6]) assert.equal((await at(d)).sent, 0, "a weekend"); for (const d of [7, 8, 9, 10]) assert.equal((await at(d)).sent, 0, "at most once a week"); assert.equal((await at(11)).sent, 6);
  await approve(director, r); await f.notices.answered(director, S, "money", r.id); assert.ok((await heard(owner, "New pump")).every(t => t.endsWith("(read)")), "decided: nothing left to look at"); assert.equal((await at(18)).sent, 3, "only the other one"); await clear(); clock = MONDAY;
});

test("on Friday what is due on Monday is mentioned, and a school that fails doesn't stop the others", async () => {
  await set("owner"); await T.setDeadline(owner, S, { dueDays: 1 }); clock = MONDAY + 4 * DAY; await spend(clerk, 9000, { title: "Friday thing" }); const turn = status => tenancy.withContext({ platform: true }, tx => tx.execute(sql`UPDATE gradepath.schools SET status = ${status} WHERE id = ${S}`)); await turn("suspended");
  const quiet = console.error; console.error = () => {}; try { const out = await f.notices.remindDue(); assert.equal(out.sent, 0); } finally { console.error = quiet; await turn("active"); }
  assert.equal((await f.notices.remindDue()).sent, 1); assert.deepEqual(await heard(owner, "Friday thing"), ["Due soon:"], "the owner, when it is the owner's turn"); await clear(); clock = MONDAY;
});

test("whoever asked can remind, once a day from the next day", async () => {
  await set(ids.director); const r = await spend(clerk, 9000, { title: "New roof" }); await assert.rejects(f.notices.remind(clerk, S, r.id), status(409, /from tomorrow/)); clock += DAY;
  for (const u of [bursar, director, owner, teacher]) await assert.rejects(f.notices.remind(u, S, r.id), status(404)); await assert.rejects(f.notices.remind(rival, S, r.id), status(403)); assert.deepEqual(await f.notices.remind(clerk, S, r.id), { reminded: true }); await assert.rejects(f.notices.remind(clerk, S, r.id), status(409, /already reminded/));
  assert.deepEqual([await heard(director, "New roof"), await heard(bursar, "New roof")], [["Reminder, still waiting:"], []]); clock += DAY; await f.notices.remind(clerk, S, r.id); assert.equal((await heard(director, "New roof")).length, 2); await approve(director, r); await assert.rejects(f.notices.remind(clerk, S, r.id), status(409, /already decided/)); await clear(); clock = MONDAY;
});

test("a stand-in is told, and so is the other person when it ends", async () => {
  const s = await stand(director, bursar); await f.notices.standingIn(director, S, s.id); assert.equal((await f.notices.list(bursar, S)).notices.filter(n => n.title === "You stand in for u-director").length, 1);
  await T.endStandin(bursar, S, s.id); await f.notices.standingIn(bursar, S, s.id, true); assert.ok((await f.notices.list(director, S)).notices.some(n => n.title === "u-bursar no longer stands in for you")); assert.ok(!(await f.notices.list(bursar, S)).notices.some(n => /no longer/.test(n.title)), "not the one who ended it");
});

test("the report counts each turn from when it began", async () => {
  clock = Date.UTC(2027, 5, 7, 9); const start = clock, at = h => { clock = start + h * HOUR; }; await set("bursar", ids.director); await T.setDeadline(owner, S, { dueDays: 1 }); await stand(director, bursar2);
  const a = await spend(clerk), b = await spend(clerk), c = await spend(clerk); const open = await spend(clerk); at(2); await approve(bursar, a); at(6); await approve(bursar2, a); at(10); await o.decide(bursar, S, b.id, { decision: "reject", note: "Too dear" }); at(100); await approve(bursar, c);
  const r = await T.report(owner, S, { from: "2027-06-07", to: "2027-06-12" }), hours = ms => Math.round(ms / HOUR);
  assert.deepEqual([r.decided, r.approved, r.rejected, hours(r.typical), hours(r.longest), r.onTime], [2, 1, 1, 8, 10, { met: 3, of: 4 }]); assert.deepEqual(r.kinds.map(k => [k.name, k.n]), [["Expenses", 2]]);
  assert.deepEqual(r.steps.map(s => [s.name, s.n, hours(s.typical)]), [["Bursar", 3, 10], ["Director", 1, 4]]); assert.deepEqual(r.people.map(p => [p.name, p.approved, p.rejected, p.standing, hours(p.typical)]), [["u-bursar", 2, 1, 0, 10], ["u-bursar2", 1, 0, 1, 4]]);
  assert.deepEqual(r.waiting.map(w => [w.name, w.n, w.late]), [["Bursar", 1, 1], ["Director", 1, 0]]); assert.ok(open.id);
  assert.equal((await T.report(owner, S, { from: "2027-06-08", to: "2027-06-09" })).decided, 0); await assert.rejects(T.report(owner, S, { from: "2027-06-09", to: "2027-06-08" }), status(400)); for (const u of [director, teacher, north, rival]) await assert.rejects(T.report(u, S), status(403), u.id); await clear(); clock = MONDAY;
});

test("500 requests waiting for somebody else's role open quickly for their stand-in", async () => {
  await set(ids.director); await stand(director, bursar); const r = await spend(clerk);
  await asAdmin(async () => { await pg.exec("SELECT set_config('app.school_id', '" + S + "', false), set_config('app.user_id', '" + clerk.id + "', false)"); await pg.query("INSERT INTO gradepath.finance_requests(id, school_id, campus_id, number, kind, title, amount_kobo, category_id, category_kind, requested_by, requested_at) SELECT 'many-' || n, school_id, campus_id, 'M-' || n, kind, title, 100, category_id, category_kind, requested_by, requested_at + n FROM gradepath.finance_requests, generate_series(1, 499) n WHERE id = $1", [r.id]); await pg.exec("SELECT set_config('app.school_id', '', false), set_config('app.user_id', '', false)"); });
  const began = performance.now(), { waiting: list } = await f.centre.overview(bursar, S), ms = performance.now() - began; assert.equal(list.length, 500); assert.ok(list.every(i => i.standingFor === "u-director")); assert.ok(ms < 2500, Math.round(ms) + " ms"); console.log("# 500 as a stand-in: " + Math.round(ms) + " ms");
  await asAdmin(() => pg.exec("ALTER TABLE gradepath.finance_requests DISABLE TRIGGER USER; UPDATE gradepath.finance_requests SET status = 'cancelled' WHERE id LIKE 'many-%'; ALTER TABLE gradepath.finance_requests ENABLE TRIGGER USER;")); await clear();
});

test("the undo keeps every request and approval, and 030's own undo then still works", async () => {
  await set(ids.director, "owner"); await stand(director, bursar); const half = await spend(clerk); await approve(bursar, half); const count = async () => (await pg.query("SELECT (SELECT count(*)::int FROM gradepath.finance_requests) AS r, (SELECT count(*)::int FROM gradepath.finance_approvals) AS a")).rows[0], down = v => readFile(new URL("../migrations/postgres/" + v + ".down.sql", import.meta.url), "utf8");
  await pg.exec("RESET ROLE"); const before = await count(); await pg.exec(await down("031_approval_timing")); assert.deepEqual(await count(), before); await pg.exec("SET ROLE gradepath_app");
  const finish = user => raw(user, sql`UPDATE gradepath.finance_requests SET status = 'approved', decided_by = ${user.id}, decided_at = 1 WHERE id = ${half.id}`); await assert.rejects(finish(bursar), denied); await finish(owner); await pg.exec("RESET ROLE"); await pg.exec(await down("030_approval_limits"));
});
