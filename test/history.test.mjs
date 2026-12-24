// The activity logs' old and new values, who may see them, and Super Admin's growth figures.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createAcademics } from "../server/academics.mjs";
import { createGuardians } from "../server/guardians.mjs";
import { createSchoolFeatures } from "../server/school-routes.mjs";
import { createOffice } from "../server/admin-office.mjs";
import { changes, markChanges, readChanges } from "../server/history.mjs";
import { monthsBack } from "../server/growth.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

/* The same question Super Admin's own app asks (server/admin-app.mjs). */
const onStaff = async (tx, id) => Boolean((await tx.execute(sql`SELECT 1 AS ok FROM gradepath.platform_staff WHERE user_id = ${id} AND status = 'active'`)).rows[0]);
const DAY = 86_400_000, who = id => ({ id: "u-" + id, email: "u-" + id + "@example.com" });
const owner = who("owner"), teacher = who("teacher"), other = who("other"), watcher = who("watcher"), boss = who("boss"), extra = ["a", "b", "c", "d"].map(who);
let NOW = Date.UTC(2026, 9, 5, 8), pg, db, tenancy, core, academics, f, office, school, ids;
const now = () => NOW;
const asOwner = async (text, params = []) => { await pg.exec("RESET ROLE"); try { return (await pg.query(text, params)).rows; } finally { await pg.exec("SET ROLE gradepath_app"); } };
const latest = async (action, user = owner) => (await f.access.activity(user, school.id, {})).entries.find(e => e.action === action);
const said = entry => Object.fromEntries(entry.changed.map(c => [c.name, "from" in c ? [c.from, c.to] : "hidden"]));
const join = async (user, input) => { const { token } = await core.invite(owner, school.id, { email: user.email, role: "teacher", ...input }); await core.acceptInvite(user, { token }); };

before(async () => {
  ({ db, pg } = await migratedDatabase({ users: [owner, teacher, other, watcher, boss, ...extra].map(u => u.id) }));
  tenancy = createTenancy(db, { now }); core = createSchoolCore(tenancy, { now }); academics = createAcademics(tenancy, { now });
  f = createSchoolFeatures(tenancy, { guardians: createGuardians(tenancy, academics, { now }), academics, now }).services;
  const staffed = createTenancy(db, { now, isPlatform: onStaff }); office = createOffice(staffed, { now });
  await asOwner("INSERT INTO gradepath.platform_staff(user_id, level, enrolled_at, created_at, updated_at) VALUES ($1, 'super', 1, 0, 0)", [boss.id]);
  school = await tenancy.createSchool(owner, { name: "Unity College", slug: "unity" });
  const session = await core.addSession(owner, school.id, { name: "2026/2027" });
  const term = await core.addTerm(owner, school.id, { sessionId: session.id, number: 1, startsOn: "2026-09-14", endsOn: "2026-12-18" }), later = await core.addTerm(owner, school.id, { sessionId: session.id, number: 2, startsOn: "2027-01-10", endsOn: "2027-04-02" });
  await core.setCurrentTerm(owner, school.id, term.id);
  await join(teacher); await join(other);
  const maths = await core.addSubject(owner, school.id, { name: "Mathematics" }), english = await core.addSubject(owner, school.id, { name: "English" });
  const gold = await core.addClass(owner, school.id, { name: "SS1 Gold", level: "SS1" }), blue = await core.addClass(owner, school.id, { name: "SS1 Blue", level: "SS1" });
  await core.setClassSubjects(owner, school.id, gold.id, { subjects: [{ subjectId: maths.id, teacherId: teacher.id }] });
  const { students: [ada] } = await core.addStudents(owner, school.id, { admissionNo: "GP/1", fullName: "Ada Obi", classId: gold.id, dateOfBirth: "2011-03-25" });
  await academics.setComponents(owner, school.id, { components: [{ name: "Test", maxScore: 40 }, { name: "Exam", maxScore: 60 }] });
  ids = { term: term.id, later: later.id, maths: maths.id, english: english.id, gold: gold.id, blue: blue.id, ada: ada.id };
  const role = await f.access.saveRole(owner, school.id, "", { name: "Log reader", permissions: ["audit.view"] }); ids.role = role.id;
  await join(watcher, { roleId: role.id });
});

test("only real changes are kept, long text is cut, and personal details have no values", () => {
  assert.deepEqual(changes(null, { a: 1 }), {});
  assert.deepEqual(changes({ a: null, b: [1, 2] }, { a: "", b: [1, 2] }), {});
  assert.deepEqual(changes({ a: null, list: ["x"] }, { a: "new", list: ["x", "y"] }), { changed: { a: { from: "", to: "new" }, list: { from: "x", to: "x, y" } } });
  assert.deepEqual(changes({ phone: "0803", name: "A" }, { phone: "0805", name: "B" }, { quiet: ["phone"] }), { changed: { phone: {}, name: { from: "A", to: "B" } } });
  const long = "x".repeat(500), cut = changes({ a: long + "1" }, { a: long + "2" }).changed.a; // a change past the cut still counts
  assert.equal(cut.from.length, 120); assert.equal(cut.to.length, 120);
});

test("a first mark isn't a change; a different or cleared one is, and huge lists stop at 200", () => {
  const names = new Map([["t", "Test"]]);
  assert.deepEqual(markChanges(new Map(), new Map([["s/t", 5]]), names), {});
  assert.deepEqual(markChanges(new Map([["s/t", 5]]), new Map([["s/t", 5]]), names), {});
  assert.deepEqual(markChanges(new Map([["s/t", 5]]), new Map([["s/t", null]]), names), { marksChanged: 1, marks: [["s", "Test", 5, null]] });
  const many = markChanges(new Map(Array.from({ length: 300 }, (_, i) => [i + "/t", 1])), new Map(Array.from({ length: 300 }, (_, i) => [i + "/t", 2])), names);
  assert.equal(many.marksChanged, 300); assert.equal(many.marks.length, 200);
});

test("older entries, which only have from and to, read the same way", () => {
  assert.deepEqual(readChanges("platform.setting", { from: null, to: false }), { facts: {}, changed: [{ name: "", from: "", to: false }], marks: [] });
  assert.deepEqual(readChanges("billing.plan", { from: { amount: 100, limits: { students: 5 }, onSale: false }, to: { amount: 200, limits: {}, onSale: false } }).changed, [{ name: "amount", from: 100, to: 200 }, { name: "students", from: 5, to: "" }]);
  assert.deepEqual(readChanges("billing.plan", { from: null, to: { amount: 200, limits: { students: 9 }, onSale: true } }), { facts: { amount: 200, students: 9, onSale: true }, changed: [], marks: [] });
  assert.deepEqual(readChanges("staff.update", { status: "active", campusId: null }), { facts: { status: "active", campusId: null }, changed: [], marks: [] });
});

test("the school's log says what each value was before, with names in place of ids", async () => {
  await f.access.saveSettings(owner, school.id, { name: "Unity Academy", kind: "secondary" }); assert.deepEqual((await latest("school.update")).changed.find(c => c.name === "name"), { name: "name", from: "Unity College", to: "Unity Academy" });
  await core.updateClass(owner, school.id, ids.blue, { name: "SS1 Sky", level: "SS1", formTeacherId: teacher.id }); assert.deepEqual(said(await latest("class.update")), { name: ["SS1 Blue", "SS1 Sky"], formTeacher: ["", "u-teacher"] });
  NOW += 1000; await core.setClassSubjects(owner, school.id, ids.gold, { subjects: [{ subjectId: ids.maths, teacherId: other.id }, { subjectId: ids.english }] });
  assert.deepEqual(said(await latest("class.subjects")), { subjects: ["Mathematics", "English, Mathematics"], "Mathematics teacher": ["u-teacher", "u-other"] });
  await core.updateStudent(owner, school.id, ids.ada, { admissionNo: "GP/9", fullName: "Ada Obi-Eze", classId: ids.blue });
  assert.deepEqual(said(await latest("student.update")), { admissionNo: ["GP/1", "GP/9"], fullName: "hidden", class: ["SS1 Gold", "SS1 Sky"] });
  NOW += 1000; await core.updateStudent(owner, school.id, ids.ada, { classId: ids.gold }); assert.deepEqual(said(await latest("student.update")), { class: ["SS1 Sky", "SS1 Gold"] });
  await academics.setBands(owner, school.id, { bands: [{ grade: "A", minScore: 50 }, { grade: "F", minScore: 0 }] }); assert.equal((await latest("grading.set")).changed[0].to, "A from 50, F from 0");
  NOW += 1000; await academics.setComponents(owner, school.id, { components: [{ name: "Test", maxScore: 30 }, { name: "Exam", maxScore: 70 }] }); assert.deepEqual(said(await latest("assessment.set")), { assessments: ["Test 40, Exam 60", "Test 30, Exam 70"] });
  await f.access.saveRole(owner, school.id, ids.role, { name: "Log reader", permissions: ["audit.view", "students.view"] }); const role = await latest("role.update"); assert.ok(role.detail.nowCan); assert.equal(role.detail.nolongerCan, undefined);
  await f.portal.saveStaff(owner, school.id, teacher.id, { staffNo: "T1", phone: "0803 000 1111", jobTitle: "Tutor" }); NOW += 1000;
  await f.portal.saveStaff(owner, school.id, teacher.id, { staffNo: "T2", phone: "0805 000 2222", jobTitle: "Tutor" }); assert.deepEqual(said(await latest("staff.update")), { staffNo: ["T1", "T2"], phone: "hidden" });
  NOW += 1000; await core.setCurrentTerm(owner, school.id, ids.later); assert.match((await latest("term.current")).changed[0].from, /2026\/2027/); await core.setCurrentTerm(owner, school.id, ids.term);
  const kept = JSON.stringify(await asOwner("SELECT detail FROM gradepath.audit_log")); assert.doesNotMatch(kept, /0803 000 1111|0805 000 2222|Ada Obi/);
});

test("settings, calendar, money and admissions keep their old values too", async () => {
  const tick = () => { NOW += 1000; };
  const { event } = await f.timetable.saveEvent(owner, school.id, "", { kind: "event", title: "Sports day", startsOn: "2026-11-02" }); tick();
  await f.timetable.saveEvent(owner, school.id, event.id, { kind: "event", title: "Sports day", startsOn: "2026-11-09" }); assert.deepEqual(said(await latest("calendar.update")), { startsOn: ["2026-11-02", "2026-11-09"], endsOn: ["2026-11-02", "2026-11-09"] });
  await f.approvals.saveStages(owner, school.id, { stages: [{ name: "Head of department", permission: "results.review" }] }); tick(); await f.approvals.saveStages(owner, school.id, { stages: [] }); assert.deepEqual(said(await latest("approval.stages")), { steps: ["Head of department", ""] });
  const { vendor } = await f.office.saveVendor(owner, school.id, "", { name: "Ade Books", phone: "0801" }); tick(); await f.office.saveVendor(owner, school.id, vendor.id, { name: "Ade Stationery", phone: "0802" }); assert.deepEqual(said(await latest("vendor.save")), { name: ["Ade Books", "Ade Stationery"], phone: "hidden" });
  await f.admissions.saveForm(owner, school.id, { isOpen: false, levels: ["SS1"], numberPrefix: "UA" }); tick(); await f.admissions.saveForm(owner, school.id, { isOpen: true, levels: ["SS1", "SS2"], numberPrefix: "UA" }); assert.deepEqual(said(await latest("admissions.form")), { open: [false, true], levels: ["SS1", "SS1, SS2"] });
  await f.look.saveMenu(owner, school.id, { hidden: [], start: "today" }); tick(); await f.look.saveMenu(owner, school.id, { hidden: ["fees"], start: "today" }); assert.deepEqual(said(await latest("school.menu")), { hidden: ["", "fees"] });
  await f.programmes.saveSettings(owner, school.id, { headTitle: "Principal" }); tick(); await f.programmes.saveSettings(owner, school.id, { headTitle: "Rector" }); assert.deepEqual(said(await latest("academic_settings.save")), { headTitle: ["Principal", "Rector"] });
});

test("a changed mark is on record with its old value, and only for people who may see results", async () => {
  const parts = (await academics.overview?.(owner, school.id))?.components ?? (await tenancy.withContext({ userId: owner.id, schoolId: school.id }, async tx => (await tx.execute(sql`SELECT id, name FROM gradepath.assessment_components WHERE status = 'active' ORDER BY position`)).rows));
  const [first, exam] = parts, save = (score, componentId = first.id) => academics.saveScores(owner, school.id, { classId: ids.gold, subjectId: ids.maths, entries: [{ studentId: ids.ada, componentId, score }] });
  await save(12); assert.equal((await latest("scores.save")).marks.length, 0);
  NOW += 1000; await save(25); const entry = await latest("scores.save"); assert.deepEqual(entry.marks, [{ student: "Ada Obi-Eze", item: "Test", from: 12, to: 25 }]); assert.equal(entry.detail.marksChanged, 1); assert.match(entry.detail.term, /2026\/2027/); assert.equal(entry.target, "SS1 Gold, Mathematics");
  NOW += 1000; await save(""); assert.deepEqual((await latest("scores.save")).marks, [{ student: "Ada Obi-Eze", item: "Test", from: 25, to: null }]);
  NOW += 1000; await save(40, exam.id); await save(40, exam.id); assert.equal((await latest("scores.save")).marks.length, 0);
  const seen = (await f.access.activity(watcher, school.id, {})).entries.filter(e => e.action === "scores.save"); assert.ok(seen.length >= 4); assert.ok(seen.every(e => e.marks.length === 0)); assert.ok(seen.some(e => e.detail.marksChanged === 1));
  await assert.rejects(f.access.activity(teacher, school.id, {}), e => e.status === 403);
});

test("Super Admin sees that a school changed something, never the values, but sees its own changes in full", async () => {
  await office.saveAllowance(boss, { tier: "free", allowance: 7 }); NOW += 1000; await office.saveAllowance(boss, { tier: "free", allowance: 9 });
  await office.setModule(boss, school.id, { module: "finance", allowed: false });
  const { entries } = await office.activity(boss, {}), of = a => entries.find(e => e.action === a);
  assert.deepEqual(of("platform.allowance").changed, [{ name: "", from: 7, to: 9 }]); assert.deepEqual(of("school.entitlement").changed, [{ name: "", from: "follows the plan", to: "not included" }]);
  const theirs = entries.filter(e => /^(scores|student|staff|class|assessment|grading|term)\./.test(e.action)); assert.ok(theirs.length > 8);
  assert.ok(theirs.every(e => e.changed.every(c => !("from" in c) && !("to" in c)) && !("marks" in e.detail) && !("marks" in e) && !("changed" in e.detail)));
  assert.ok(theirs.some(e => e.changed.some(c => c.name === "admissionNo"))); assert.doesNotMatch(JSON.stringify(theirs), /Ada|GP\/1|Test 40/);
});

test("months follow Nigerian time", () => {
  assert.deepEqual(monthsBack(Date.UTC(2026, 11, 31, 23, 30), 2).map(m => m.key), ["2026-12", "2027-01"]);
  assert.equal(monthsBack(Date.UTC(2026, 11, 5))[0].from, Date.UTC(2025, 11, 31, 23));
});

test("growth counts who joined, who used it and who came back, once each, and leaves out what staff here did", async () => {
  await assert.rejects(office.growth(owner), e => e.status === 403);
  NOW = Date.UTC(2027, 5, 20, 12); const [a, b, c, d] = extra, on = (m, day = 10) => Date.UTC(2027, m - 1, day, 12);
  await asOwner("UPDATE gradepath.users SET created = $1", [Date.UTC(2024, 0, 1)]);
  for (const [u, at] of [[a, on(3)], [b, on(3)], [c, Date.UTC(2027, 1, 28, 23, 30)], [d, on(6)]]) await asOwner("UPDATE gradepath.users SET created = $2 WHERE id = $1", [u.id, at]); // c joined on 1 March in Lagos
  const practise = (u, id, at) => asOwner("INSERT INTO gradepath.practice_attempts(user_id, id, mode, label, total, answered, correct, started_at, submitted_at, duration_ms) VALUES ($1, $2, 'set', 'x', 10, 5, 3, $3, $3, 1)", [u.id, id.padEnd(8, "0"), at]);
  await practise(a, "one", on(4)); await practise(a, "two", on(4, 12)); await practise(a, "three", on(5)); await practise(b, "four", on(6)); await practise(d, "five", on(6));
  await asOwner("INSERT INTO gradepath.ai_uses VALUES ('x1', $1, 'free', $2, 'completed'), ('x2', $3, 'free', $2, 'failed')", [a.id, on(4), c.id]);
  await office.saveAllowance(boss, { tier: "free", allowance: 5 });
  const g = await office.growth(boss), m = key => g.months.find(x => x.month === key);
  assert.equal(g.months.length, 12); assert.equal(g.thisMonth, "2027-06"); assert.equal(g.months[0].month, "2026-07");
  assert.deepEqual(m("2027-03"), { month: "2027-03", joined: 3, active: 0, students: 0, schools: 0, activeSchools: 0 });
  assert.equal(m("2027-04").active, 1); assert.equal(m("2027-05").active, 1); assert.equal(m("2027-06").active, 2); assert.equal(m("2027-06").joined, 1);
  assert.equal(m("2026-10").schools, 1); assert.equal(m("2026-10").activeSchools, 1); assert.equal(m("2026-10").students, 1); assert.equal(m("2026-10").active, 4); // owner, two teachers and the log reader; not boss
  assert.deepEqual(g.cohorts, [{ month: "2027-03", joined: 3, back: [1, 1, 1] }, { month: "2027-06", joined: 1, back: [null, null, null] }]);
  assert.deepEqual(g.recent, { people: 2, before: 1 });
  assert.equal(g.quiet.total, 1); assert.equal(g.quiet.schools[0].name, "Unity Academy"); assert.ok(g.quiet.schools[0].lastAt < NOW - 30 * DAY);
  await f.access.saveCampus(owner, school.id, "", { name: "North" }); assert.equal((await office.growth(boss)).quiet.total, 0); assert.equal((await office.school(boss, school.id)).school.lastUsedAt, NOW);
  assert.doesNotMatch(JSON.stringify(g), /@example|u-/);
});
