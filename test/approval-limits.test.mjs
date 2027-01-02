// Approval limits (migration 030): the amount decides whose approval a money request needs. Through the services and in raw SQL: a limit
// only narrows, steps go in turn to different people, one amount asked for in pieces counts as one, and what waits keeps its own steps.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createAcademics } from "../server/academics.mjs";
import { createGuardians } from "../server/guardians.mjs";
import { createSchoolFeatures } from "../server/school-routes.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const who = id => ({ id: "u-" + id, email: "u-" + id + "@example.com" }), DAY = 86_400_000;
const owner = who("owner"), clerk = who("clerk"), bursar = who("bursar"), bursar2 = who("bursar2"), director = who("director"), north = who("north"), teacher = who("teacher"), rival = who("rival");
const EVERYONE = [owner, clerk, bursar, bursar2, director, north, teacher];
let pg, tenancy, core, f, o, L, S, R, ids, clock = Date.UTC(2026, 9, 5, 9);
const status = (code, words) => error => { assert.equal(error.status, code, error.message); if (words) assert.match(error.message, words); return true; };
const rule = error => error.constraint ?? error.cause?.constraint, pgCode = error => error.code ?? error.cause?.code;
const raw = (user, query, schoolId = S) => tenancy.withContext({ userId: user.id, schoolId }, async tx => (await tx.execute(query)).rows);
const spend = async (user, amount, more = {}) => (await o.request(user, S, { kind: "expense", title: "Diesel", amount: String(amount), categoryId: ids.fuel, ...more })).request;
const approve = async (user, r, more = {}) => (await o.decide(user, S, r.id, { decision: "approve", ...more })).request;
const later = days => { clock += days * DAY; };
const waitsFor = async r => { const found = []; for (const u of EVERYONE) if ((await f.centre.overview(u, S)).waiting.some(i => i.id === r.id)) found.push(u.id.slice(2)); return found; };
const set = (bands, more = {}) => L.save(owner, S, { bands: bands.map(([upTo, ...roles]) => ({ upTo, roles })), ...more });
const clear = async () => { for (const l of (await L.list(owner, S)).limits) await L.remove(owner, S, l.id); later(100); };

before(async () => {
  let db; ({ db, pg } = await migratedDatabase({ users: [...EVERYONE, rival].map(u => u.id) })); const now = () => (clock += 1000);
  tenancy = createTenancy(db, { now }); core = createSchoolCore(tenancy, { now }); const academics = createAcademics(tenancy, { now }), guardians = createGuardians(tenancy, academics, { now });
  f = createSchoolFeatures(tenancy, { guardians, academics, now }).services; o = f.office; L = f.approvalLimits;
  S = (await tenancy.createSchool(owner, { name: "Unity", slug: "unity" })).id; R = (await tenancy.createSchool(rival, { name: "Rival", slug: "rival" })).id;
  const campus = await f.access.saveCampus(owner, S, "", { name: "North" }), role = await f.access.saveRole(owner, S, "", { name: "Director", permissions: ["finance.view", "finance.approve"] });
  for (const [user, input] of [[clerk, { roleId: "accountant" }], [bursar, { roleId: "bursar" }], [bursar2, { roleId: "bursar" }], [director, { roleId: role.id }], [north, { roleId: "bursar", campusId: campus.id }], [teacher, {}]]) { const { token } = await core.invite(owner, S, { email: user.email, role: "teacher", ...input }); await core.acceptInvite(user, { token }); }
  const session = await core.addSession(owner, S, { name: "2026/2027" }), term = await core.addTerm(owner, S, { sessionId: session.id, number: 1 }); await core.setCurrentTerm(owner, S, term.id);
  const klass = await core.addClass(owner, S, { name: "SS1", level: "SS1" }), { students } = await core.addStudents(owner, S, { students: [{ admissionNo: "A/1", fullName: "Ada Obi", classId: klass.id }, { admissionNo: "A/2", fullName: "Bola Ade", classId: klass.id }] });
  await o.addCategories(owner, S, { kind: "expense", names: ["Fuel", "Repairs"] }); const { categories } = await o.setup(owner, S), { vendor } = await o.saveVendor(clerk, S, "", { name: "Total Garage" });
  ids = { north: campus.id, director: role.id, fuel: categories.find(c => c.name === "Fuel").id, repairs: categories.find(c => c.name === "Repairs").id, vendor: vendor.id, ada: students[0].id, bola: students[1].id };
});

test("with no limits, one approval of any amount is enough, as before", async () => {
  const r = await spend(clerk, 5_000_000); assert.deepEqual([r.steps, r.waitingFor, r.together, r.last], [[], "", null, true]);
  assert.deepEqual(await waitsFor(r), ["owner", "bursar", "bursar2", "director"]); assert.equal((await approve(bursar, r)).status, "approved");
});

test("the amount decides which role approves, and the edges fall on the right side", async () => {
  await set([["100,000", "bursar"], ["500000", ids.director], ["", "owner"]], { days: 0 });
  for (const [amount, people] of [[100_000, ["owner", "bursar", "bursar2"]], ["100000.01", ["owner", "director"]], [500_000, ["owner", "director"]], [500_001, ["owner"]]]) {
    const r = await spend(clerk, amount); assert.deepEqual(await waitsFor(r), people, String(amount));
    for (const u of EVERYONE) if (!people.includes(u.id.slice(2))) { const no = e => [403, 404].includes(e.status); await assert.rejects(approve(u, r), no, u.id + " approved " + amount); await assert.rejects(o.decide(u, S, r.id, { decision: "reject", note: "Not this one" }), no); }
    assert.equal((await approve(people.length > 1 ? { bursar, director }[people[1]] : owner, r)).status, "approved");
  }
  const big = await spend(clerk, 600_000), seen = (await o.requests(bursar, S)).requests.find(r => r.id === big.id); assert.equal(seen.waitingFor, "Owner"); assert.match(seen.can.why, /doesn't approve this amount/); await o.cancel(clerk, S, big.id); await clear();
});

test("steps go in turn, to different people, and only the last one approves the request", async () => {
  await set([["", "bursar", ids.director]]); const r = await spend(clerk, 9000); assert.deepEqual([r.steps, r.waitingFor], [["Bursar", "Director"], "Bursar"]); assert.deepEqual(await waitsFor(r), ["owner", "bursar", "bursar2"]);
  await assert.rejects(approve(director, r), status(403), "not their turn");
  const half = await approve(bursar, r, { step: 0 }); assert.deepEqual([half.status, half.waitingFor, half.last, half.approvals.map(a => a.as)], ["pending", "Director", true, ["Bursar"]]); assert.deepEqual(await waitsFor(r), ["owner", "director"]);
  await assert.rejects(o.markPaid(clerk, S, r.id, { method: "cash" }), status(409), "half approved isn't approved");
  await assert.rejects(approve(owner, r, { step: 0 }), status(409, /already decided/), "a page opened at the first step");
  assert.deepEqual((await f.centre.overview(bursar, S)).decided.find(d => d.about.startsWith(r.number)).about, r.number + ", step 1 of 2");
  assert.equal((await approve(director, r, { step: 1 })).status, "approved"); assert.equal((await o.markPaid(clerk, S, r.id, { method: "cash" })).request.paid, true);
  // The same person can't take two steps, even with the role for both.
  await clear(); await set([["", "bursar", "bursar"]]); const twice = await spend(clerk, 9000); await approve(bursar, twice); await assert.rejects(approve(bursar, twice), status(403, /earlier step/)); assert.deepEqual(await waitsFor(twice), ["owner", "bursar2"]); assert.equal((await approve(bursar2, twice)).status, "approved");
  // Turned down at the second step: a reason is needed, and nothing is spent.
  later(20); const no = await spend(clerk, 9000); await approve(bursar, no); await assert.rejects(o.decide(bursar2, S, no.id, { decision: "reject" }), status(400, /why/)); assert.equal((await o.decide(bursar2, S, no.id, { decision: "reject", note: "Too dear" })).request.status, "rejected"); await clear();
});

test("the owner can take any step, and the owner's approval covers the steps before their own", async () => {
  await set([["", "bursar", ids.director, "owner"]]); const r = await spend(bursar, 9000); await assert.rejects(approve(bursar, r), status(403, /You asked/)); assert.equal((await approve(owner, r)).status, "approved");
  await clear(); await set([["", "owner", ids.director]]); const next = await spend(clerk, 9000); assert.equal((await approve(owner, next)).waitingFor, "Director"); await assert.rejects(approve(owner, next), status(403, /earlier step/)); assert.equal((await approve(director, next)).status, "approved"); await clear();
});

test("what the only owner asks for still needs someone else", async () => {
  await set([["100000", "bursar"], ["", "bursar", "owner"]], { days: 0 }); const r = await spend(owner, 900_000); assert.deepEqual(r.steps, ["Bursar"]); await assert.rejects(approve(owner, r), status(403)); assert.equal((await approve(bursar, r)).status, "approved");
  await clear(); await set([["", "owner"]]); const only = await spend(owner, 900_000); assert.deepEqual(only.steps, ["Someone else who can approve"]); assert.deepEqual(await waitsFor(only), ["bursar", "bursar2", "director"]); assert.equal((await approve(director, only)).status, "approved"); await clear();
});

test("one amount asked for in pieces counts as one", async () => {
  await set([["100000", "bursar"], ["", "owner"]]);
  const first = await spend(clerk, 60_000), second = await spend(clerk, 60_000); assert.equal(first.together, null); assert.deepEqual([first.waitingFor, second.waitingFor], ["Bursar", "Owner"]); await assert.rejects(approve(bursar, second), status(403));
  assert.deepEqual((await f.centre.overview(owner, S)).waiting.find(i => i.id === second.id).together, { amount: 12_000_000, requests: [first.number] });
  // Someone else buying from the same vendor counts too; another category, another person and a rejected request don't.
  const other = await spend(bursar2, 60_000); assert.equal(other.waitingFor, "Bursar"); const repairs = await spend(clerk, 60_000, { categoryId: ids.repairs, vendorId: ids.vendor }); assert.equal(repairs.waitingFor, "Bursar"); assert.equal((await spend(bursar2, 60_000, { vendorId: ids.vendor, categoryId: ids.repairs })).waitingFor, "Owner");
  later(8); const fresh = await spend(clerk, 60_000); assert.equal(fresh.waitingFor, "Bursar", "a week later"); await o.decide(bursar, S, fresh.id, { decision: "reject", note: "Not now" }); assert.equal((await spend(clerk, 60_000)).waitingFor, "Bursar", "a rejected one doesn't count");
  // Discounts and scholarships count by student, whoever asks. A percentage has no amount yet, so it goes to the top.
  const award = (user, studentId, more) => o.request(user, S, { kind: "scholarship", studentId, title: "Award", reason: "Good results", ...more }).then(r => r.request);
  assert.deepEqual([(await award(bursar, ids.ada, { amount: "60000" })).waitingFor, (await award(bursar2, ids.ada, { amount: "60000" })).waitingFor, (await award(bursar, ids.bola, { amount: "60000" })).waitingFor, (await award(bursar, ids.bola, { percent: 1 })).waitingFor], ["Bursar", "Owner", "Bursar", "Owner"]);
  await clear();
});

test("the closest limit is used: the campus before the school, the kind before every kind", async () => {
  await set([["", "owner"]]); await set([["", "bursar"]], { kind: "expense" }); await set([["", ids.director]], { campusId: ids.north }); await set([["", "bursar", "owner"]], { campusId: ids.north, kind: "expense" });
  assert.deepEqual((await spend(clerk, 9000)).steps, ["Bursar"]); assert.deepEqual((await spend(clerk, 9000, { campusId: ids.north })).steps, ["Bursar", "Owner"]);
  assert.deepEqual((await o.request(bursar, S, { kind: "scholarship", studentId: ids.ada, title: "Award", reason: "Good results", percent: 10 })).request.steps, ["Owner"]);
  await L.remove(owner, S, (await L.list(owner, S)).limits.find(l => l.campusId && l.kind).id); const r = await spend(clerk, 9000, { campusId: ids.north }); assert.deepEqual(r.steps, ["Director"]); assert.ok(!(await waitsFor(r)).includes("north"), "a campus bursar isn't a director");
  await clear(); await set([["", "bursar"]]); assert.deepEqual(await waitsFor(await spend(clerk, 9000, { campusId: ids.north })), ["owner", "bursar", "bursar2", "north"]); assert.deepEqual(await waitsFor(await spend(clerk, 9000)), ["owner", "bursar", "bursar2"], "and only at that campus"); await clear();
});

test("what waits keeps its steps when the limits change, and the role is checked again when deciding", async () => {
  const before = await spend(clerk, 700_000); await set([["", "owner"]]); assert.deepEqual(await waitsFor(before), ["owner", "bursar", "bursar2", "director"], "sent before there was a limit"); assert.equal((await approve(bursar, before)).status, "approved");
  later(20); const strict = await spend(clerk, 9000); await set([["", "bursar"]]); assert.deepEqual(await waitsFor(strict), ["owner"], "a looser limit doesn't free what already waits"); await approve(owner, strict);
  await clear(); await set([["", ids.director]]); const r = await spend(clerk, 9000); assert.deepEqual(await waitsFor(r), ["owner", "director"]);
  const [held] = await raw(owner, sql`SELECT id FROM gradepath.role_assignments WHERE user_id = ${director.id} AND revoked_at IS NULL`); await f.access.revoke(owner, S, held.id); await assert.rejects(approve(director, r), status(403)); assert.deepEqual(await waitsFor(r), ["owner"]);
  await f.access.assign(owner, S, { userId: director.id, roleId: ids.director }); assert.deepEqual(await waitsFor(r), ["owner", "director"]);
  // A role that may no longer approve money gives nothing, though the limit names it.
  await f.access.saveRole(owner, S, ids.director, { name: "Director", permissions: ["finance.view"] }); assert.deepEqual(await waitsFor(r), ["owner"]); await assert.rejects(set([["", ids.director]]), status(400, /can approve money/));
  await f.access.saveRole(owner, S, ids.director, { name: "Director", permissions: ["finance.view", "finance.approve"] }); await approve(director, r); await clear();
});

test("the database itself refuses a skipped step, a forged approval and steps the asker wrote", async () => {
  await set([["", "bursar", ids.director]]); const r = await spend(clerk, 9000), denied = e => ["42501", "23514"].includes(pgCode(e));
  const finish = user => raw(user, sql`UPDATE gradepath.finance_requests SET status = 'approved', decided_by = ${user.id}, decided_at = 1 WHERE id = ${r.id}`), sign = (user, step = 0, by = user.id) => raw(user, sql`INSERT INTO gradepath.finance_approvals(id, school_id, request_id, step, decided_by, decided_at) VALUES (gen_random_uuid()::text, ${S}, ${r.id}, ${step}, ${by}, 1)`);
  await assert.rejects(finish(bursar), e => rule(e) === "finance_more_steps"); await assert.rejects(finish(director), denied); for (const u of [clerk, director, north, teacher, rival]) await assert.rejects(sign(u), denied, u.id); await assert.rejects(sign(bursar, 1), e => rule(e) === "finance_already_decided"); await assert.rejects(sign(bursar, 0, bursar2.id), denied);
  for (const u of [bursar, owner]) { await assert.rejects(raw(u, sql`UPDATE gradepath.finance_requests SET step = 1 WHERE id = ${r.id}`), denied); await assert.rejects(raw(u, sql`UPDATE gradepath.finance_requests SET steps = '[]' WHERE id = ${r.id}`), denied); }
  await sign(bursar); await assert.rejects(sign(bursar2), e => rule(e) === "finance_already_decided"); await assert.rejects(sign(director, 1), e => rule(e) === "finance_last_step"); for (const u of [bursar, bursar2]) await assert.rejects(finish(u), denied);
  await assert.rejects(raw(bursar, sql`UPDATE gradepath.finance_approvals SET decided_by = ${bursar2.id}`), denied); await assert.rejects(raw(bursar, sql`DELETE FROM gradepath.finance_approvals`), denied); await finish(director);
  await raw(clerk, sql`INSERT INTO gradepath.finance_requests(id, school_id, campus_id, number, kind, title, amount_kobo, category_id, category_kind, requested_by, requested_at, steps, step) SELECT 'sneaky', ${S}, campus_id, 'X', 'expense', 'xx', 100, category_id, 'expense', ${clerk.id}, ${clock}, '[]', 5 FROM gradepath.finance_requests WHERE id = ${r.id}`);
  assert.deepEqual((await raw(owner, sql`SELECT jsonb_array_length(steps) AS n, step FROM gradepath.finance_requests WHERE id = 'sneaky'`))[0], { n: 2, step: 0 }); await o.cancel(clerk, S, "sneaky"); await clear();
});

test("two people approving at the same moment never count for two steps", async () => {
  await set([["", "bursar", "bursar"]]); const r = await spend(clerk, 9000), both = await Promise.allSettled([approve(bursar, r, { step: 0 }), approve(bursar2, r, { step: 0 })]);
  assert.deepEqual(both.map(b => b.status).sort(), ["fulfilled", "rejected"]); assert.equal(both.find(b => b.status === "rejected").reason.status, 409); assert.equal((await o.requests(owner, S)).requests.find(x => x.id === r.id).step, 1); await clear();
});

test("only someone trusted with limits sets them, every change is logged in full, and mistakes are refused", async () => {
  for (const u of [bursar, clerk, director, teacher]) { await assert.rejects(L.list(u, S), status(403)); await assert.rejects(L.save(u, S, { bands: [{ upTo: "", roles: ["bursar"] }] }), status(403)); await assert.rejects(raw(u, sql`INSERT INTO gradepath.approval_limits(id, school_id, bands, updated_at) VALUES ('x', ${S}, '[{"upTo":null,"roles":["bursar"]}]', 1)`), e => pgCode(e) === "42501"); }
  await assert.rejects(L.list(rival, S), status(403));
  for (const bands of [[], [["100", "bursar"]], [["", "bursar"], ["", "owner"]], [["500", "bursar"], ["400", "owner"], ["", "owner"]], [[""]], [["", "teacher"]], [["", "nobody"]], [["abc", "bursar"], ["", "owner"]], [["", "bursar", "bursar", "bursar", "bursar", "bursar"]]]) await assert.rejects(set(bands), status(400), JSON.stringify(bands));
  await assert.rejects(set([["", "bursar"]], { kind: "payroll" }), status(400)); await assert.rejects(set([["", "bursar"]], { days: 91 }), status(400)); await assert.rejects(set([["", "bursar"]], { campusId: "elsewhere" }), status(400)); assert.deepEqual((await L.list(owner, S)).limits, []);
  for (const bands of ['[]', '{}', '[{"upTo":100,"roles":["bursar"]}]', '[{"upTo":500,"roles":["bursar"]},{"upTo":400,"roles":["owner"]},{"upTo":null,"roles":["owner"]}]', '[{"roles":["bursar"]}]', '[{"upTo":null}]']) await assert.rejects(raw(owner, sql`INSERT INTO gradepath.approval_limits(id, school_id, bands, updated_at) VALUES ('x', ${S}, ${bands}::jsonb, 1)`), e => rule(e) === "approval_limits_bands", bands);
  await set([["100000", "bursar"], ["", "bursar", "owner"]], { kind: "refund" }); await set([["50000", "bursar"], ["", "owner"]], { kind: "refund", days: 1 }); assert.equal((await L.list(owner, S)).limits.length, 1, "the same kind is replaced");
  const { entries } = await f.access.activity(owner, S, { area: "approval" }); assert.equal(entries[0].detail.limit, "Refunds, whole school");
  assert.deepEqual(entries[0].changed, [{ name: "rule", from: "up to ₦100,000: Bursar; above that: Bursar, then Owner; requests within 7 days count together", to: "up to ₦50,000: Bursar; above that: Owner; requests within 1 day count together" }]); assert.equal(entries[1].changed[0].from, "no limit");
  await clear(); assert.equal((await f.access.activity(owner, S, { area: "approval" })).entries[0].action, "approval.limits_remove");
});

test("someone who hands out roles can't give themselves the role for larger amounts", async () => {
  // The registrar here also approves small amounts, so they hold everything the Director role holds.
  const helper = await f.access.saveRole(owner, S, "", { name: "Office lead", permissions: ["finance.view", "finance.approve", "roles.assign"] }); await f.access.assign(owner, S, { userId: teacher.id, roleId: helper.id });
  await set([["100000", helper.id], ["", ids.director]]); const r = await spend(clerk, 900_000);
  await assert.rejects(f.access.assign(teacher, S, { userId: teacher.id, roleId: ids.director }), status(403)); await assert.rejects(core.invite(teacher, S, { email: "friend@example.com", role: "teacher", roleId: ids.director }), status(403));
  await assert.rejects(raw(teacher, sql`INSERT INTO gradepath.role_assignments(id, school_id, user_id, role_id, granted_by, created_at) VALUES ('mine', ${S}, ${teacher.id}, ${ids.director}, ${teacher.id}, 1)`), e => pgCode(e) === "42501"); await assert.rejects(approve(teacher, r), status(403));
  await clear(); await f.access.assign(teacher, S, { userId: clerk.id, roleId: ids.director }); // with no limit naming it, it's a role like any other
  for (const [user, role] of [[clerk, ids.director], [teacher, helper.id]]) await f.access.revoke(owner, S, (await raw(owner, sql`SELECT id FROM gradepath.role_assignments WHERE user_id = ${user.id} AND role_id = ${role} AND revoked_at IS NULL`))[0].id);
});

test("each step's approvers are told in turn, then the person who asked", async () => {
  await set([["", "bursar", ids.director]]); const r = await spend(clerk, 9000, { title: "New pump" }), heard = async u => (await f.notices.list(u, S)).notices.filter(n => /New pump/.test(n.title)).map(n => n.title + (n.read ? " (read)" : ""));
  await f.notices.asked(clerk, S, "money", r.id); assert.deepEqual([await heard(bursar), await heard(director)], [["Request to approve: New pump"], []]);
  await approve(bursar, r); await f.notices.answered(bursar, S, "money", r.id); assert.deepEqual([await heard(bursar2), await heard(director), await heard(clerk)], [["Request to approve: New pump (read)"], ["Request to approve: New pump"], []]);
  await approve(director, r); await f.notices.answered(director, S, "money", r.id); assert.deepEqual(await heard(clerk), ["New pump was approved"]); await clear();
});

test("the undo stops while a request still depends on its steps", async () => {
  await set([["", "owner"]]); const r = await spend(clerk, 9000), down = await readFile(new URL("../migrations/postgres/030_approval_limits.down.sql", import.meta.url), "utf8"); await pg.exec("RESET ROLE");
  try { await assert.rejects(pg.exec(down), /still waiting/); } finally { await pg.exec("ROLLBACK"); await pg.exec("SET ROLE gradepath_app"); }
  for (const i of (await f.centre.overview(owner, S)).waiting) await o.decide(owner, S, i.id, { decision: "reject", note: "Clearing up" });
  await pg.exec("RESET ROLE"); await pg.exec(await readFile(new URL("../migrations/postgres/032_approval_timing.down.sql", import.meta.url), "utf8")); await pg.exec(down); assert.equal((await pg.query("SELECT count(*)::int AS n FROM gradepath.finance_requests WHERE status = 'approved'")).rows[0].n > 5, true, "no request is lost");
});
