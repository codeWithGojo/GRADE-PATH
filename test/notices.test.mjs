// Notifications for staff: who is told that something waits, who hears the answer, what a person turns off, and that nobody can read or
// change another person's choices. Everything goes through the real routes, where the telling is wired in.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createAcademics } from "../server/academics.mjs";
import { CONSENT_VERSION, createGuardians } from "../server/guardians.mjs";
import { createSchoolFeatures } from "../server/school-routes.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const who = id => ({ id: "n-" + id, email: "n-" + id + "@example.com" });
const owner = who("owner"), principal = who("principal"), northHead = who("north-head"), bursar = who("bursar"), officer = who("officer"), keeper = who("keeper"), teacher = who("teacher"), parent = who("parent"), rival = who("rival");
const STAFF = [owner, principal, northHead, bursar, officer, keeper, teacher], mail = [], channel = { enabled: false, send: async m => { mail.push(m); return true; } };
let tenancy, core, guardians, features, f, S, R, ids, clock = Date.UTC(2026, 9, 5, 9);
const call = async (user, key, body = {}, itemId = "", schoolId = S) => {
  const result = await features.schoolRoutes({ user, schoolId, itemId, query: new URLSearchParams(), body: async () => body, limit: async () => {} })[key]();
  return Array.isArray(result) ? result[1] : result?.body ?? result;
};
const titles = async (user, schoolId) => (await call(user, "GET my-notices", {}, "", schoolId)).notices.filter(n => !n.read).map(n => n.title).sort();
const clear = async () => { for (const u of STAFF) await call(u, "POST my-notices", { all: true }); mail.length = 0; };

before(async () => {
  const { db } = await migratedDatabase({ users: [...STAFF, parent, rival].map(u => u.id) }), now = () => (clock += 1000);
  tenancy = createTenancy(db, { now }); core = createSchoolCore(tenancy, { now });
  const academics = createAcademics(tenancy, { now }); guardians = createGuardians(tenancy, academics, { now, channels: { email: channel }, publicOrigin: "https://school.test" });
  features = createSchoolFeatures(tenancy, { guardians, academics, now }); f = features.services;
  S = (await tenancy.createSchool(owner, { name: "Unity", slug: "unity" })).id; R = (await tenancy.createSchool(rival, { name: "Rival", slug: "rival" })).id;
  const session = await core.addSession(owner, S, { name: "2026/2027" }), term = await core.addTerm(owner, S, { sessionId: session.id, number: 1 }); await core.setCurrentTerm(owner, S, term.id);
  const north = await f.access.saveCampus(owner, S, "", { name: "North" });
  for (const [user, input] of [[principal, { roleId: "principal" }], [northHead, { roleId: "principal", campusId: north.id }], [bursar, { roleId: "bursar" }], [officer, { roleId: "payroll_officer" }], [keeper, { roleId: "bookkeeper" }], [teacher, {}]]) {
    const { token } = await core.invite(owner, S, { email: user.email, role: "teacher", ...input }); await core.acceptInvite(user, { token });
  }
  await f.portal.saveStaff(owner, S, teacher.id, { fullName: "Tolu Ade" });
  const klass = await core.addClass(owner, S, { name: "SS1", level: "SS1", formTeacherId: teacher.id }), subject = await core.addSubject(owner, S, { name: "Biology" });
  await core.setClassSubjects(owner, S, klass.id, { subjects: [{ subjectId: subject.id, teacherId: teacher.id }] });
  const [exam] = await academics.setComponents(owner, S, { components: [{ name: "Exam", maxScore: 100 }] }), { students: [ada] } = await core.addStudents(owner, S, { students: [{ admissionNo: "A/1", fullName: "Ada Obi", classId: klass.id }] });
  await academics.saveScores(teacher, S, { classId: klass.id, subjectId: subject.id, entries: [{ studentId: ada.id, componentId: exam.id, score: 71 }] });
  await f.office.addCategories(owner, S, { kind: "expense", names: ["Fuel"] }); await f.leave.addTypes(owner, S, { name: "Annual leave", days: 20 });
  ids = { klass: klass.id, subject: subject.id, ada: ada.id, north: north.id, fuel: (await f.office.setup(owner, S)).categories[0].id, leave: (await f.leave.overview(owner, S)).types[0].id };
});
const askLeave = (user, on) => call(user, "POST leave", { typeId: ids.leave, startsOn: on, endsOn: on, reason: "Family matter" }).then(r => r.request.id);
const spend = (user, title, more) => call(user, "POST finance-requests", { kind: "expense", title, amount: "9000", categoryId: ids.fuel, ...more }).then(r => r.request.id);

test("a request tells exactly the people the Approval Centre lets decide, and the answer goes to whoever asked", async () => {
  const id = await askLeave(teacher, "2026-10-12");
  for (const u of STAFF) assert.deepEqual(await titles(u), (await f.centre.overview(u, S)).waiting.map(() => "Leave to decide: Tolu Ade"), u.id);
  assert.deepEqual(await titles(teacher), []); assert.deepEqual(await titles(principal), ["Leave to decide: Tolu Ade"]); assert.deepEqual(await titles(northHead), [], "Tolu isn't at North");
  await call(principal, "POST leave/:id/decision", { decision: "reject", note: "Exam week" }, id);
  assert.deepEqual(await titles(owner), [], "someone else decided, so nothing is left to look at");
  const { notices: [n] } = await call(teacher, "GET my-notices"); assert.deepEqual([n.kind, n.about, n.title, n.body], ["decision", "leave", "Your leave from 12 Oct 2026 was rejected", "Exam week"]);
  await clear();
});

test("money, payroll, journals and results are told the same way; taking a request back closes the notices", async () => {
  await f.approvals.saveStages(owner, S, { stages: [{ name: "Principal", permission: "results.review" }, { name: "Owner", permission: "results.approve" }] });
  const diesel = await spend(bursar, "Diesel"), { id: marks } = await call(teacher, "POST approvals", { classId: ids.klass, subjectId: ids.subject });
  await f.payroll.setSalary(officer, S, teacher.id, { from: "2026-09-01", lines: [{ kind: "earning", name: "Basic", amount: "123456" }] });
  const { run } = await call(officer, "POST payroll", { month: "2026-10" }); assert.deepEqual((await titles(owner)).filter(t => /Payroll/.test(t)), [], "a draft payroll waits for nobody"); await call(officer, "POST payroll/:id/step", { step: "send" }, run.id);
  await f.accounting.open(owner, S, { startsOn: "2026-10-01", cash: "5000", bank: "90000" }); const { accounts } = await f.accounting.overview(keeper, S), account = name => accounts.find(a => a.name === name).id;
  await call(keeper, "POST journals", { memo: "Cash to the bank", lines: [{ accountId: account("Bank"), debit: "4000" }, { accountId: account("Cash in hand"), credit: "4000" }] });
  const all = Object.fromEntries(await Promise.all(STAFF.map(async u => [u.id, (await titles(u)).length]))), waiting = Object.fromEntries(await Promise.all(STAFF.map(async u => [u.id, (await f.centre.overview(u, S)).waiting.length])));
  assert.deepEqual(all, waiting); assert.deepEqual(await titles(owner), ["Journal to approve: Cash to the bank", "Payroll to approve: October 2026", "Request to approve: Diesel", "Results to approve: Biology, SS1"]);
  assert.doesNotMatch(JSON.stringify(await call(owner, "GET my-notices")), /123,?456/, "no pay or amounts in a notice");

  await call(bursar, "POST finance-requests/:id/cancel", {}, diesel); assert.ok(!(await titles(owner)).includes("Request to approve: Diesel"));
  await call(owner, "POST payroll/:id/step", { step: "back", note: "Check Tolu" }, run.id); assert.deepEqual(await titles(officer), ["October 2026 payroll was sent back"]);
  await call(officer, "POST payroll/:id/step", { step: "send" }, run.id); assert.ok((await titles(owner)).includes("Payroll to approve: October 2026"), "sent again, told again");
  // First step approved: the next step's approvers hear, the teacher not yet. The one who approved isn't asked twice.
  await call(principal, "POST approvals/:id/decision", { decision: "approve", step: 0 }, marks); assert.deepEqual(await titles(teacher), []); assert.deepEqual(await titles(principal), []); assert.ok((await titles(owner)).includes("Results to approve: Biology, SS1"));
  await call(owner, "POST approvals/:id/decision", { decision: "approve", step: 1 }, marks); assert.deepEqual(await titles(teacher), ["Biology, SS1 was approved"]);
  await clear();
});

test("a person chooses what they see; the setting is theirs alone", async () => {
  await call(owner, "POST my-choices", { notices: { approval: { on: false, email: true } } });
  await spend(bursar, "Roof"); assert.deepEqual(await titles(owner), []); assert.equal((await call(owner, "GET dashboard")).unread, 0); assert.equal((await call(owner, "GET dashboard")).waiting.money, 1, "still on Today");
  assert.deepEqual((await call(owner, "GET my-notices")).choices[0], { kind: "approval", on: false, email: false }, "no email for a kind that is off"); assert.equal((await call(principal, "GET my-notices")).choices[0].on, true);
  await call(owner, "POST my-choices", { notices: { approval: { on: true } } }); assert.deepEqual(await titles(owner), ["Request to approve: Roof"]);
  for (const bad of [{ notices: { salary: { on: true } } }, { today: { order: ["secret"] } }, { today: { hidden: ["waiting"] } }, {}]) await assert.rejects(call(owner, "POST my-choices", bad), { status: 400 });
  await assert.rejects(call(rival, "GET my-notices"), e => [403, 404].includes(e.status)); assert.deepEqual(await titles(rival, R), []);

  // The database itself keeps a row to its owner.
  const as = (user, query) => tenancy.withContext({ userId: user.id, schoolId: S }, tx => tx.execute(query));
  assert.equal((await as(principal, sql`SELECT * FROM gradepath.staff_choices`)).rows.length, 0); assert.equal((await as(principal, sql`UPDATE gradepath.staff_choices SET muted = '{approval}' RETURNING user_id`)).rows.length, 0);
  await assert.rejects(as(principal, sql`INSERT INTO gradepath.staff_choices(school_id, user_id, updated_at) VALUES (${S}, ${bursar.id}, 1)`)); await assert.rejects(as(rival, sql`INSERT INTO gradepath.staff_choices(school_id, user_id, updated_at) VALUES (${S}, ${rival.id}, 1)`));
  await assert.rejects(as(principal, sql`DELETE FROM gradepath.staff_choices`)); await clear();
});

test("Today keeps the order and the parts each person chose", async () => {
  const today = async user => (await call(user, "GET dashboard")).layout;
  assert.deepEqual(await today(teacher), { order: ["numbers", "waiting", "lessons", "events"], hidden: [] });
  await call(teacher, "POST my-choices", { today: { order: ["lessons", "waiting"], hidden: ["numbers"] } }); assert.deepEqual(await today(teacher), { order: ["lessons", "waiting", "numbers", "events"], hidden: ["numbers"] }, "parts not named keep their place at the end");
  await call(teacher, "POST my-choices", { notices: { message: { on: false } } }); assert.deepEqual((await today(teacher)).hidden, ["numbers"], "one choice leaves the other alone"); assert.deepEqual((await today(owner)).hidden, []);
  await call(teacher, "POST my-choices", { today: { order: [], hidden: [] }, notices: { message: { on: true } } }); assert.deepEqual((await today(teacher)).hidden, []);
});

test("emails go only to staff who asked for them, and give nothing away; parents' own list stays separate", async () => {
  channel.enabled = true;
  await call(owner, "POST my-choices", { notices: { approval: { on: true, email: true } } });
  await askLeave(teacher, "2026-11-02"); assert.deepEqual(mail.map(m => m.to), [owner.email], "the principal is told in School Box only"); assert.equal(mail[0].subject, "Something is waiting for your decision at Unity"); assert.doesNotMatch(mail[0].subject + mail[0].text, /Tolu|Family|leave/i); assert.match(mail[0].text, /school\.test\/school#notices/);
  assert.deepEqual(await guardians.deliverPending(), { sent: 0, failed: 0 }, "nothing is left waiting");

  const added = await guardians.addGuardian(owner, S, { fullName: "Mrs Obi", email: parent.email, children: [{ studentId: ids.ada, relationship: "mother" }] });
  await guardians.acceptInvite(parent, { token: added.token, consent: true, consentVersion: CONSENT_VERSION }); mail.length = 0;
  await f.portal.childSend(parent, ids.ada, { body: "She is ill today." });
  assert.deepEqual(await titles(teacher), ["Message about Ada Obi"]); assert.deepEqual(mail, [], "the teacher didn't ask for email");
  assert.equal((await guardians.notifications(teacher)).notifications.length, 0, "staff notices aren't on the Parents page"); await guardians.markRead(teacher, { all: true }); assert.equal((await titles(teacher)).length, 1);
  channel.enabled = false;
});

test("a notice that can't be sent never undoes the work", async () => {
  const pending = f.leave.pending, error = console.error; let said = ""; console.error = (...a) => { said = a.join(" "); }; f.leave.pending = async () => { throw new Error("broken"); };
  try { const id = await askLeave(teacher, "2026-11-09"); assert.ok(id); assert.match(said, /Staff notice failed/); } finally { f.leave.pending = pending; console.error = error; }
});
