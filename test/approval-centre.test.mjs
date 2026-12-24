// The Approval Centre: one list of what waits for a person. The heart of it: for everybody and everything waiting, being on someone's
// list and being allowed to approve it are the same thing, and nobody reads there what their role hides from them elsewhere.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createAcademics } from "../server/academics.mjs";
import { createGuardians } from "../server/guardians.mjs";
import { createSchoolFeatures } from "../server/school-routes.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const who = id => ({ id: "u-" + id, email: "u-" + id + "@example.com" });
const owner = who("owner"), principal = who("principal"), northHead = who("north-head"), hod = who("hod"), artsHod = who("arts-hod"), bursar = who("bursar"), northBursar = who("north-bursar"), officer = who("officer"), keeper = who("keeper"), teacher = who("teacher"), rival = who("rival");
const STAFF = [owner, principal, northHead, hod, artsHod, bursar, northBursar, officer, keeper, teacher];
let tenancy, core, f, S, R, ids, clock = Date.UTC(2026, 9, 5, 9);
const status = code => error => { assert.equal(error.status, code, error.message); return true; };
const titles = list => list.map(i => i.kind + ": " + (i.title || i.memo)).sort();
const waiting = async user => (await f.centre.overview(user, S)).waiting;
const approve = (user, i) => ({
  results: () => f.approvals.decide(user, S, i.id, { decision: "approve", step: i.step }), money: () => f.office.decide(user, S, i.id, { decision: "approve" }), leave: () => f.leave.decide(user, S, i.id, { decision: "approve" }),
  payroll: () => f.payroll.step(user, S, i.id, { step: "approve", sentAt: i.askedAt }), journals: () => f.accounting.decideJournal(user, S, i.id, { decision: "approve" })
})[i.kind]();

before(async () => {
  const { db } = await migratedDatabase({ users: [...STAFF, rival].map(u => u.id) }), now = () => (clock += 1000);
  tenancy = createTenancy(db, { now }); core = createSchoolCore(tenancy, { now });
  const academics = createAcademics(tenancy, { now }), guardians = createGuardians(tenancy, academics, { now });
  f = createSchoolFeatures(tenancy, { guardians, academics, now }).services;
  S = (await tenancy.createSchool(owner, { name: "Unity", slug: "unity" })).id; R = (await tenancy.createSchool(rival, { name: "Rival", slug: "rival" })).id;
  const session = await core.addSession(owner, S, { name: "2026/2027" }), term = await core.addTerm(owner, S, { sessionId: session.id, number: 1 }), second = await core.addTerm(owner, S, { sessionId: session.id, number: 2 }); await core.setCurrentTerm(owner, S, term.id);
  const north = await f.access.saveCampus(owner, S, "", { name: "North" }), science = await f.access.saveDepartment(owner, S, "", { name: "Science" }), arts = await f.access.saveDepartment(owner, S, "", { name: "Arts" });
  for (const [user, input] of [[principal, { roleId: "principal" }], [northHead, { roleId: "principal", campusId: north.id }], [hod, { roleId: "hod", departmentId: science.id }], [artsHod, { roleId: "hod", departmentId: arts.id }], [bursar, { roleId: "bursar" }], [northBursar, { roleId: "bursar", campusId: north.id }], [officer, { roleId: "payroll_officer" }], [keeper, { roleId: "bookkeeper" }], [teacher, {}]]) {
    const { token } = await core.invite(owner, S, { email: user.email, role: "teacher", ...input }); await core.acceptInvite(user, { token });
  }
  await f.portal.saveStaff(owner, S, teacher.id, { fullName: "Tolu Ade", campusId: north.id }); await f.portal.saveStaff(owner, S, bursar.id, { fullName: "Bisi Ojo" });
  const klass = await core.addClass(owner, S, { name: "SS1", level: "SS1" }), subject = await core.addSubject(owner, S, { name: "Biology" });
  await tenancy.withContext({ userId: owner.id, schoolId: S }, tx => tx.execute("UPDATE gradepath.subjects SET department_id = '" + science.id + "'"));
  await core.setClassSubjects(owner, S, klass.id, { subjects: [{ subjectId: subject.id, teacherId: teacher.id }] });
  const [exam] = await academics.setComponents(owner, S, { components: [{ name: "Exam", maxScore: 100 }] }), { students: [ada] } = await core.addStudents(owner, S, { students: [{ admissionNo: "A/1", fullName: "Ada Obi", classId: klass.id }] });
  ids = { north: north.id, term: term.id, second: second.id };

  await f.approvals.saveStages(owner, S, { stages: [{ name: "Head of department", permission: "results.review" }, { name: "Principal", permission: "results.approve" }] });
  await academics.saveScores(teacher, S, { classId: klass.id, subjectId: subject.id, entries: [{ studentId: ada.id, componentId: exam.id, score: 71 }] }); await f.approvals.submit(teacher, S, { classId: klass.id, subjectId: subject.id });
  await f.office.addCategories(owner, S, { kind: "expense", names: ["Fuel"] }); const fuel = (await f.office.setup(owner, S)).categories[0].id, spend = (user, title, more) => f.office.request(user, S, { kind: "expense", title, amount: "9000", categoryId: fuel, reason: "Generator", ...more });
  await spend(bursar, "Diesel"); await spend(owner, "Roof"); await spend(northBursar, "North diesel", { campusId: north.id });
  await f.leave.addTypes(owner, S, { name: "Annual leave", days: 3 }); const { types } = await f.leave.overview(owner, S), leave = (user, day, reason) => f.leave.ask(user, S, { typeId: types[0].id, startsOn: day, endsOn: day, reason });
  await leave(teacher, "2026-10-12", "Family matter"); await leave(principal, "2026-10-13", "Private visit");
  await f.payroll.setSalary(officer, S, teacher.id, { from: "2026-09-01", lines: [{ kind: "earning", name: "Basic", amount: "123456" }] });
  const { run } = await f.payroll.create(officer, S, { month: "2026-10" }); await f.payroll.step(officer, S, run.id, { step: "send" }); ids.run = run.id;
  await f.accounting.open(owner, S, { startsOn: "2026-10-01", cash: "5000", bank: "90000" });
  const accounts = (await f.accounting.overview(keeper, S)).accounts, account = name => accounts.find(a => a.name === name).id;
  await f.accounting.askJournal(keeper, S, { memo: "Cash to the bank", lines: [{ accountId: account("Bank"), debit: "4000" }, { accountId: account("Cash in hand"), credit: "4000" }] });
});

test("each person's list holds what they may decide on, and nothing else", async () => {
  const all = Object.fromEntries(await Promise.all(STAFF.map(async u => [u.id, titles(await waiting(u))])));
  assert.deepEqual(all[owner.id], ["journals: Cash to the bank", "leave: Tolu Ade", "leave: u-principal", "money: Diesel", "money: North diesel", "payroll: October 2026", "results: Biology, SS1"]);
  assert.deepEqual(all[principal.id], ["leave: Tolu Ade", "results: Biology, SS1"]); assert.deepEqual(all[northHead.id], ["leave: Tolu Ade"]);
  assert.deepEqual(all[hod.id], ["results: Biology, SS1"]); assert.deepEqual(all[artsHod.id], [], "another department's head");
  assert.deepEqual(all[bursar.id], ["money: North diesel", "money: Roof"]); assert.deepEqual(all[northBursar.id], []);
  for (const u of [officer, keeper, teacher]) assert.deepEqual(all[u.id], [], u.id);
  await assert.rejects(f.centre.overview(rival, S), status(403)); assert.deepEqual((await f.centre.overview(rival, R)).waiting, []);
});

test("the longest wait comes first, and people see what they asked for themselves", async () => {
  const list = await waiting(owner); assert.deepEqual(list.map(i => i.askedAt), list.map(i => i.askedAt).toSorted((a, b) => a - b)); assert.equal(list[0].kind, "results"); assert.equal(list.find(i => i.title === "Tolu Ade").leftNow, 3);
  for (const [user, mine] of [[teacher, ["leave: Tolu Ade", "results: Biology, SS1"]], [owner, ["money: Roof"]], [bursar, ["money: Diesel"]], [officer, ["payroll: October 2026"]], [keeper, ["journals: Cash to the bank"]]]) assert.deepEqual(titles((await f.centre.overview(user, S)).mine), mine);
});

test("the list gives away nothing a role hides: salaries, journals and reasons for leave", async () => {
  for (const u of STAFF) {
    const text = JSON.stringify(await f.centre.overview(u, S)), sees = word => text.includes(word);
    assert.equal(sees("12345600"), [owner, officer].includes(u), u.id + " and salaries"); assert.equal(sees("Cash to the bank"), [owner, keeper].includes(u), u.id + " and journals");
    assert.equal(sees("Private visit"), [owner, principal].includes(u), u.id + " and the principal's leave"); assert.equal(sees("Family matter"), [owner, principal, northHead, teacher].includes(u), u.id + " and the teacher's leave");
  }
});

test("Today counts the same things", async () => {
  for (const u of STAFF) {
    const counts = (await f.portal.dashboard(u, S)).waiting, list = await waiting(u); delete counts.messages;
    for (const kind of ["results", "money", "leave", "payroll", "journals"]) assert.equal(counts[kind] ?? 0, list.filter(i => i.kind === kind).length, u.id + " " + kind);
  }
  assert.deepEqual(Object.keys((await f.portal.dashboard(teacher, S)).waiting), ["messages"]);
});

test("a payroll changed since the page was opened can't be approved from it", async () => {
  const old = (await waiting(owner)).find(i => i.kind === "payroll"); await f.payroll.step(officer, S, ids.run, { step: "back", note: "One more" });
  assert.equal((await waiting(owner)).some(i => i.kind === "payroll"), false); await f.payroll.setSlip(officer, S, ids.run, { userId: teacher.id, lines: [{ kind: "earning", name: "Basic", amount: "999999" }] }); await f.payroll.step(officer, S, ids.run, { step: "send" });
  await assert.rejects(approve(owner, old), status(409)); assert.equal((await f.payroll.get(owner, S, ids.run)).run.status, "submitted");
});

test("a module that is off leaves the list, and comes back with it", async () => {
  const set = async on => { for (const name of ["hr", "payroll", "accounting"]) await f.access.setModule(owner, S, name, { enabled: on }); };
  await set(false); assert.deepEqual([...new Set((await waiting(owner)).map(i => i.kind))].sort(), ["money", "results"]); assert.deepEqual(Object.keys((await f.portal.dashboard(owner, S)).waiting).sort(), ["messages", "money", "results"]);
  await set(true); assert.equal((await waiting(owner)).length, 7);
});

test("a result sent in for an earlier term still waits after the term changes", async () => {
  await core.setCurrentTerm(owner, S, ids.second); assert.ok(titles(await waiting(hod)).includes("results: Biology, SS1")); await core.setCurrentTerm(owner, S, ids.term);
});

test("being on the list and being allowed to approve are the same thing", async () => {
  const everything = await waiting(owner), roof = (await waiting(bursar)).find(i => i.title === "Roof"), lists = new Map(await Promise.all([...STAFF].map(async u => [u.id, new Set((await waiting(u)).map(i => i.id))])));
  let refused = 0;
  for (const item of [...everything, roof]) for (const u of [...STAFF, rival]) if (!lists.get(u.id)?.has(item.id)) { await assert.rejects(approve(u, item), e => [403, 404, 409].includes(e.status), u.id + " approved " + item.kind); refused++; }
  assert.ok(refused > 60, String(refused));
  assert.equal((await waiting(owner)).length, everything.length, "none of that changed anything");
  await approve(bursar, roof); for (const item of everything) await approve(item.kind === "results" ? hod : owner, item);
  assert.deepEqual(titles(await waiting(owner)), ["results: Biology, SS1"], "the next step of the results"); assert.equal((await waiting(owner))[0].stage, "Principal"); assert.deepEqual(await waiting(hod), [], "nobody approves twice");
  await approve(principal, (await waiting(principal)).find(i => i.kind === "results")); for (const u of STAFF) { const o = await f.centre.overview(u, S); assert.deepEqual([...o.waiting, ...o.mine], [], u.id); }
});

test("people find what they decided, newest first, and only their own", async () => {
  const { decided } = await f.centre.overview(owner, S); assert.deepEqual(decided.map(d => d.kind).sort(), ["journals", "leave", "leave", "money", "money", "payroll"]); assert.ok(decided.every((d, i) => !i || d.at <= decided[i - 1].at)); assert.ok(decided.every(d => d.outcome === "approved"));
  assert.deepEqual((await f.centre.overview(principal, S)).decided.map(d => [d.title, d.about, d.outcome]), [["Biology, SS1", "Principal", "approve"]]);
  for (const u of [teacher, officer, keeper, northBursar]) assert.deepEqual((await f.centre.overview(u, S)).decided, [], u.id);
});
