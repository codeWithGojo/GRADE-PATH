// Roles, permissions, campuses, departments and modules (migrations 014 and 015), through the services and in raw SQL.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createAcademics } from "../server/academics.mjs";
import { createGuardians, CONSENT_VERSION } from "../server/guardians.mjs";
import { createIntelligence } from "../server/intelligence.mjs";
import { createDevices } from "../server/devices.mjs";
import { createSchoolFeatures } from "../server/school-routes.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const NOW = Date.UTC(2026, 9, 5, 8);
const who = id => ({ id: "u-" + id, email: "u-" + id + "@example.com" });
const ROLES = ["principal", "vice_principal", "administrator", "registrar", "bursar", "accountant", "secretary", "hod", "attendance_officer", "timetable_officer", "calendar_officer", "teacher"];
const owner = who("owner"), rivalOwner = who("rival"), admin = who("admin"), plain = who("plain"), northHead = who("north-head"), northTeacher = who("north-teacher"), spare = who("spare"), mum = who("mum"), pupil = who("pupil");
const staff = Object.fromEntries(ROLES.map(r => [r, who(r)]));

let db, tenancy, core, academics, guardians, intelligence, devices, f, school, rival, ids;
const refused = async (work, message) => assert.rejects(work, error => { assert.equal(error.status, 403, message + ": " + error.message); return true; }, message);
const raw = (user, query, schoolId = school.id) => tenancy.withContext({ userId: user.id, schoolId }, async tx => (await tx.execute(query)).rows);
const blocked = error => /row-level security|permission denied/.test(error.cause?.message ?? error.message);
async function join(user, input = {}) {
  const { token } = await core.invite(owner, school.id, { email: user.email, role: "teacher", ...input });
  await core.acceptInvite(user, { token });
}

before(async () => {
  ({ db } = await migratedDatabase({ users: [owner, rivalOwner, admin, plain, northHead, northTeacher, spare, mum, pupil, ...Object.values(staff)].map(u => u.id) }));
  const now = () => NOW;
  tenancy = createTenancy(db, { now });
  core = createSchoolCore(tenancy, { now });
  academics = createAcademics(tenancy, { now });
  guardians = createGuardians(tenancy, academics, { now });
  intelligence = createIntelligence(tenancy);
  devices = createDevices(tenancy, { now });
  f = createSchoolFeatures(tenancy, { guardians, academics, now }).services;
  school = await tenancy.createSchool(owner, { name: "Unity College", slug: "unity" });
  rival = await tenancy.createSchool(rivalOwner, { name: "Rival School", slug: "rival" });
  const session = await core.addSession(owner, school.id, { name: "2026/2027" });
  const term = await core.addTerm(owner, school.id, { sessionId: session.id, number: 1, startsOn: "2026-09-14", endsOn: "2026-12-18" });
  await core.setCurrentTerm(owner, school.id, term.id);
  const main = (await core.overview(owner, school.id)).campuses[0];
  const north = await f.access.saveCampus(owner, school.id, "", { name: "North campus" });
  const science = await f.access.saveDepartment(owner, school.id, "", { name: "Science" });
  const maths = await core.addSubject(owner, school.id, { name: "Mathematics", departmentId: science.id }), english = await core.addSubject(owner, school.id, { name: "English" });
  await join(plain); await join(admin, { role: "admin" });
  const a = await core.addClass(owner, school.id, { name: "SS1", level: "SS1", formTeacherId: plain.id }), b = await core.addClass(owner, school.id, { name: "SS1", level: "SS1", campusId: north.id });
  for (const c of [a, b]) await core.setClassSubjects(owner, school.id, c.id, { subjects: [{ subjectId: maths.id, teacherId: c === a ? plain.id : null }, { subjectId: english.id }] });
  const { students: [ada] } = await core.addStudents(owner, school.id, { admissionNo: "M/1", fullName: "Ada Main", classId: a.id });
  const { students: [nneka] } = await core.addStudents(owner, school.id, { admissionNo: "N/1", fullName: "Nneka North", classId: b.id });
  ids = { session: session.id, term: term.id, main: main.id, north: north.id, science: science.id, maths: maths.id, english: english.id, a: a.id, b: b.id, ada: ada.id, nneka: nneka.id };
  for (const role of ROLES) await join(staff[role], { roleId: role, ...(role === "hod" ? { departmentId: science.id } : {}) });
  await join(northHead, { roleId: "administrator", campusId: north.id });
  await join(northTeacher, { campusId: north.id });
  await academics.setComponents(owner, school.id, { components: [{ name: "Exam", maxScore: 100 }] });
  await f.finance.addItem(owner, school.id, { name: "Tuition", amount: "1000" });
  for (const classId of [a.id, b.id]) await f.finance.issue(owner, school.id, { classId });
  ids.invoices = Object.fromEntries((await f.finance.invoices(owner, school.id, {})).invoices.map(i => [i.studentId, i.id]));
  const { token } = await guardians.addGuardian(owner, school.id, { fullName: "Mrs Main", email: mum.email, children: [{ studentId: ids.ada, relationship: "mother" }] });
  await guardians.acceptInvite(mum, { token, consent: true, consentVersion: CONSENT_VERSION });
});

test("each ready-made role can do exactly what it should, and nothing else", async () => {
  const S = school.id;
  await f.access.setModule(owner, S, "programmes", { enabled: true }); // off by default for a secondary school
  ids.programme = (await f.programmes.saveProgramme(owner, S, "", { name: "Trades", code: "TRD", levels: ["Stage 1"] })).id;
  /* action: [who may, how]. Every other role must get a 403. The owner may do all of it. */
  const actions = {
    "list every student": [["principal", "vice_principal", "administrator", "registrar", "bursar", "accountant", "secretary"], async u => { if (!(await core.listStudents(u, S)).length) throw Object.assign(new Error("sees none"), { status: 403 }); }],
    "edit a student": [["principal", "vice_principal", "administrator", "registrar"], u => core.updateStudent(u, S, ids.ada, { gender: "F" })],
    "add a class": [["principal", "vice_principal", "administrator"], u => core.addClass(u, S, { name: "New " + u.id, level: "SS2" })],
    "see applications": [["principal", "vice_principal", "administrator", "registrar"], u => f.admissions.list(u, S, {})],
    "see parents": [["principal", "vice_principal", "administrator", "registrar"], u => guardians.listGuardians(u, S)],
    "post to the whole school": [["principal", "vice_principal", "administrator", "secretary"], u => guardians.postAnnouncement(u, S, { title: "Hello", body: "Hello all" })],
    "mark any register": [["principal", "vice_principal", "administrator", "attendance_officer"], u => f.attendance.register(u, S, { classId: ids.a, date: "2026-10-05" })],
    "see staff attendance": [["principal", "vice_principal", "administrator", "attendance_officer"], u => f.attendance.staffRegister(u, S, { date: "2026-10-05" })],
    "edit the timetable": [["principal", "vice_principal", "administrator", "timetable_officer"], u => f.timetable.addRoom(u, S, { name: "Room " + u.id })],
    "edit the calendar": [["principal", "vice_principal", "administrator", "secretary", "calendar_officer"], u => f.timetable.saveEvent(u, S, "", { kind: "event", title: "Sports day", startsOn: "2026-11-02", endsOn: "2026-11-02", audience: "all" })],
    "see a whole class's results": [["principal", "vice_principal", "administrator"], u => academics.broadsheet(u, S, { classId: ids.a })],
    "see class insights": [["principal", "vice_principal", "administrator"], u => intelligence.classInsights(u, S, { classId: ids.a })],
    "see one subject's scores": [["principal", "vice_principal", "administrator", "hod"], u => academics.scoreSheet(u, S, { classId: ids.a, subjectId: ids.maths })],
    "enter scores": [["principal", "administrator"], async u => academics.saveScores(u, S, { classId: ids.a, subjectId: ids.maths, entries: [{ studentId: ids.ada, componentId: (await academics.scheme(u, S)).components[0].id, score: 60 }] })],
    "write the principal's comment": [["principal", "vice_principal", "administrator"], u => academics.saveComments(u, S, { studentId: ids.ada, principalComment: "Good" })],
    "lock and reopen results": [["principal", "administrator"], async u => { await academics.setLock(u, S, { classId: ids.a, status: "locked" }); await academics.setLock(u, S, { classId: ids.a, status: "open" }); }],
    "change the grading scheme": [["principal", "administrator"], u => academics.setBands(u, S, { bands: [] })],
    "see School Box computers": [["principal", "vice_principal", "administrator"], u => devices.list(u, S)],
    "see invoices": [["bursar", "accountant"], u => f.finance.invoices(u, S, {})],
    "see money totals": [["bursar", "accountant"], u => f.finance.report(u, S)],
    "set a fee": [["bursar"], u => f.finance.addItem(u, S, { name: "Fee " + u.id, amount: "100" })],
    "record a payment": [["bursar", "accountant"], u => f.finance.pay(u, S, ids.invoices[ids.ada], { amount: "10", method: "cash", requestKey: "key-" + u.id })],
    "set a category": [["bursar"], u => f.office.addCategories(u, S, { kind: "expense", names: ["Category " + u.id] })],
    "add a vendor": [["bursar", "accountant"], u => f.office.saveVendor(u, S, "", { name: "Vendor " + u.id })],
    "see what money was asked for": [["bursar", "accountant"], u => f.office.requests(u, S, {})],
    "ask for a scholarship": [["bursar"], u => f.office.request(u, S, { kind: "scholarship", studentId: ids.ada, title: "Merit", percent: 1, reason: "Top of the class" })],
    "see the money statement": [["bursar", "accountant"], u => f.office.statement(u, S)],
    "see budgets": [["bursar", "accountant"], u => f.office.budgets(u, S)],
    "invite staff": [["principal", "administrator"], u => core.invite(u, S, { email: "new-" + u.id + "@example.com", role: "teacher" })],
    "see roles": [["principal", "administrator"], u => f.access.roles(u, S)],
    "create a role": [[], u => f.access.saveRole(u, S, "", { name: "Mine", permissions: ["students.view"] })],
    "add a campus": [["principal", "administrator"], u => f.access.saveCampus(u, S, "", { name: "Campus " + u.id })],
    "switch a module": [["administrator"], u => f.access.setModule(u, S, "timetable", { enabled: true })],
    "add a course": [["principal", "vice_principal", "administrator"], u => f.programmes.saveCourse(u, S, "", { code: "C" + ["owner", ...ROLES].indexOf(u.id.slice(2))+ "00", title: "Course", units: 1 })],
    "put a student on a programme": [["principal", "vice_principal", "administrator", "registrar"], u => f.programmes.place(u, S, ids.programme, { studentIds: [ids.ada], level: "Stage 1" })],
    "see a student's academic record": [["principal", "vice_principal", "administrator"], u => f.programmes.studentRecord(u, S, ids.ada)],
    "change academic settings": [["principal", "administrator"], u => f.programmes.saveSettings(u, S, {})],
    "set approval steps": [["principal", "administrator"], u => f.approvals.saveStages(u, S, { stages: [] })],
    "read the activity log": [["principal", "administrator"], u => f.access.activity(u, S)]
  };
  for (const [action, [allowed, work]] of Object.entries(actions)) {
    for (const role of ROLES) {
      if (allowed.includes(role)) await assert.doesNotReject(work(staff[role]), role + " should be able to " + action);
      else await refused(work(staff[role]), role + " must not " + action);
    }
    if (action !== "record a payment") await assert.doesNotReject(work(owner), "the owner can " + action);
  }
});

test("an accountant records payments but can't reverse them; a bursar and one other person can, and a reversal is final", async () => {
  const { payment } = await f.finance.pay(staff.accountant, school.id, ids.invoices[ids.nneka], { amount: "50", method: "cash", requestKey: "acct-0001" });
  const reversal = { kind: "reversal", paymentId: payment.id, reason: "Mistake" };
  await refused(f.office.request(staff.accountant, school.id, reversal), "accountant asking for a reversal");
  await assert.rejects(raw(staff.accountant, sql`UPDATE gradepath.fee_payments SET reversed_at = 1, reversed_by = ${staff.accountant.id}, reverse_reason = 'x' WHERE id = ${payment.id}`), blocked);
  await assert.rejects(raw(staff.bursar, sql`UPDATE gradepath.fee_payments SET reversed_at = 1, reversed_by = ${staff.bursar.id}, reverse_reason = 'x' WHERE id = ${payment.id}`), blocked, "not even a bursar, alone");
  const { request } = await f.office.request(staff.bursar, school.id, reversal);
  await refused(f.office.decide(staff.bursar, school.id, request.id, { decision: "approve" }), "approving their own request");
  await f.office.decide(owner, school.id, request.id, { decision: "approve" });
  await assert.rejects(raw(staff.bursar, sql`UPDATE gradepath.fee_payments SET reversed_at = NULL WHERE id = ${payment.id}`));
});

test("in the database itself: school administrators can't read money, and staff can't rewrite who may do what", async () => {
  for (const user of [admin, staff.principal, staff.administrator, staff.secretary, plain]) {
    assert.equal((await raw(user, sql`SELECT 1 FROM gradepath.invoices`)).length, 0, user.id);
    assert.equal((await raw(user, sql`SELECT 1 FROM gradepath.fee_payments`)).length, 0, user.id);
  }
  assert.equal((await raw(plain, sql`SELECT 1 FROM gradepath.audit_log`)).length, 0);
  assert.equal((await raw(plain, sql`SELECT 1 FROM gradepath.staff_profiles WHERE user_id <> ${plain.id}`)).length, 0);
  await assert.rejects(raw(plain, sql`INSERT INTO gradepath.role_assignments(id, school_id, user_id, role_id, created_at) VALUES ('x', ${school.id}, ${plain.id}, 'principal', 0)`), blocked);
  await assert.rejects(raw(admin, sql`INSERT INTO gradepath.role_assignments(id, school_id, user_id, role_id, created_at) VALUES ('x', ${school.id}, ${admin.id}, 'bursar', 0)`), blocked);
  await assert.rejects(raw(admin, sql`INSERT INTO gradepath.role_permissions(role_id, permission) VALUES ('administrator', 'finance.view')`), blocked);
  await assert.rejects(raw(owner, sql`UPDATE gradepath.role_assignments SET role_id = 'principal'`), blocked, "a role can only be taken away, never rewritten");
  await assert.rejects(raw(owner, sql`UPDATE gradepath.permissions SET module = 'core'`), blocked);
  assert.equal((await raw(admin, sql`UPDATE gradepath.school_memberships SET role = 'owner' WHERE user_id = ${admin.id} RETURNING 1`).catch(e => { assert.ok(blocked(e)); return []; })).length, 0);
  assert.equal((await raw(plain, sql`UPDATE gradepath.school_memberships SET role = 'admin' WHERE user_id = ${plain.id} RETURNING 1`)).length, 0);
  await assert.rejects(raw(owner, sql`UPDATE gradepath.schools SET status = 'suspended' WHERE id = ${school.id}`), error => /Only GradePath/.test(error.cause?.message ?? error.message), "only GradePath changes a school's status");
});

test("nobody can give, or build, more than they hold", async () => {
  await refused(f.access.assign(admin, school.id, { userId: plain.id, roleId: "bursar" }), "an administrator giving out money");
  await refused(f.access.assign(admin, school.id, { userId: admin.id, roleId: "bursar" }), "to themselves");
  await refused(f.access.assign(staff.secretary, school.id, { userId: plain.id, roleId: "teacher" }), "a secretary");
  await refused(f.access.assign(owner, school.id, { userId: plain.id, roleId: "owner" }), "ownership isn't a role to give");
  await refused(core.invite(admin, school.id, { email: "sly@example.com", role: "teacher", roleId: "bursar" }), "or through an invite");
  await refused(core.invite(admin, school.id, { email: "sly@example.com", role: "admin" }), "administrators don't make administrators");
  const role = await f.access.saveRole(owner, school.id, "", { name: "Fees desk", permissions: ["students.view", "finance.view", "finance.record"] });
  await assert.rejects(f.access.saveRole(owner, school.id, "principal", { name: "Principal", permissions: ["students.view"] }), { status: 409 });
  await assert.rejects(f.access.saveRole(owner, school.id, "", { name: "bursar", permissions: ["students.view"] }), { status: 409 });
  await assert.rejects(f.access.saveRole(owner, school.id, "", { name: "Odd", permissions: ["everything"] }), { status: 400 });
  // The secretary gets part of finance only because the owner chose to give it, and loses it as soon as the role changes.
  const given = await f.access.assign(owner, school.id, { userId: staff.secretary.id, roleId: role.id });
  await f.finance.invoices(staff.secretary, school.id, {});
  await refused(f.finance.report(staff.secretary, school.id), "totals weren't included");
  await assert.rejects(f.access.assign(owner, school.id, { userId: staff.secretary.id, roleId: role.id }), { status: 409 });
  await f.access.saveRole(owner, school.id, role.id, { name: "Fees desk", permissions: ["students.view"] });
  await refused(f.finance.invoices(staff.secretary, school.id, {}), "permission taken out of the role");
  await f.access.revoke(owner, school.id, given.id);
  await assert.rejects(f.access.revoke(owner, school.id, given.id), { status: 404 });
  const principalRole = (await f.portal.directory(owner, school.id)).staff.find(p => p.userId === staff.principal.id).access[0];
  await refused(f.access.revoke(admin, school.id, principalRole.id), "an administrator demoting the principal");
  await refused(f.portal.saveStaff(admin, school.id, staff.principal.id, { fullName: "P", employmentStatus: "suspended" }), "or suspending them");
  await refused(f.portal.saveStaff(admin, school.id, owner.id, { fullName: "O", employmentStatus: "left" }), "or the owner");
  await assert.rejects(f.portal.saveStaff(owner, school.id, owner.id, { fullName: "O", employmentStatus: "left" }), { status: 400 });
});

test("a campus administrator works in their own campus only", async () => {
  const S = school.id;
  assert.deepEqual((await core.listStudents(northHead, S)).map(s => s.fullName), ["Nneka North"]);
  assert.deepEqual((await raw(northHead, sql`SELECT full_name FROM gradepath.students`)).map(r => r.full_name), ["Nneka North"], "the database hides the other campus");
  await core.updateStudent(northHead, S, ids.nneka, { gender: "F" });
  await assert.rejects(core.updateStudent(northHead, S, ids.ada, { gender: "M" }), error => [403, 404].includes(error.status));
  assert.equal((await raw(northHead, sql`UPDATE gradepath.students SET full_name = 'Hacked' WHERE id = ${ids.ada} RETURNING id`)).length, 0);
  const own = await core.addClass(northHead, S, { name: "SS3", level: "SS3" });
  assert.equal((await core.overview(owner, S)).classes.find(c => c.id === own.id).campusId, ids.north, "their only campus is used");
  await refused(core.addClass(northHead, S, { name: "SS3", level: "SS3", campusId: ids.main }), "a class elsewhere");
  await assert.rejects(core.updateClass(northHead, S, ids.a, { name: "Mine now", level: "SS1" }), error => [403, 404].includes(error.status), "another campus's class");
  await refused(core.addSession(northHead, S, { name: "2027/2028" }), "things every campus shares");
  await refused(academics.setLock(northHead, S, { classId: ids.a, status: "locked" }), "another campus's results");
  await academics.broadsheet(northHead, S, { classId: ids.b });
  await refused(academics.broadsheet(northHead, S, { classId: ids.a }), "another campus's results");
  await refused(core.invite(northHead, S, { email: "x@example.com", role: "teacher" }), "someone for the whole school");
  await refused(core.invite(northHead, S, { email: "x@example.com", role: "teacher", campusId: ids.main }), "someone for the other campus");
  await core.invite(northHead, S, { email: "x@example.com", role: "teacher", campusId: ids.north });
  await refused(f.access.assign(northHead, S, { userId: plain.id, roleId: "teacher" }), "a role for the whole school");
  await refused(f.access.saveCampus(northHead, S, "", { name: "Another" }), "a new campus");
  await refused(f.access.setModule(northHead, S, "exams", { enabled: false }), "a module");
  await refused(guardians.addGuardian(northHead, S, { fullName: "Mrs X", email: "mrsx@example.com", children: [{ studentId: ids.ada, relationship: "mother" }] }).catch(e => { if (e.status === 404) e.status = 403; throw e; }), "a parent at the other campus");
  assert.equal((await guardians.listGuardians(northHead, S)).length, 0, "Mrs Main's child is at the main campus");
  assert.deepEqual((await f.access.campusReport(northHead, S)).campuses.map(c => [c.name, c.students, c.fees]), [["North campus", 1, null]]);
  const all = await f.access.campusReport(owner, S);
  assert.equal(all.totals.students, 2);
  assert.equal(all.totals.fees.billed, all.campuses.reduce((n, c) => n + c.fees.billed, 0));
  assert.deepEqual((await core.listStudents(northTeacher, S)), [], "a campus teacher with no class sees no students");
  assert.equal((await raw(northTeacher, sql`SELECT 1 FROM gradepath.students WHERE campus_id = ${ids.main}`)).length, 0);
});

test("a bursar limited to one campus sees that campus's money only", async () => {
  await join(spare, { roleId: "bursar", campusId: ids.north });
  assert.deepEqual((await f.finance.invoices(spare, school.id, {})).invoices.map(i => i.studentId), [ids.nneka]);
  await assert.rejects(f.finance.getInvoice(spare, school.id, ids.invoices[ids.ada]), error => [403, 404].includes(error.status));
  await assert.rejects(f.finance.pay(spare, school.id, ids.invoices[ids.ada], { amount: "10", method: "cash", requestKey: "north-01" }), error => [403, 404].includes(error.status));
  assert.equal((await raw(spare, sql`SELECT 1 FROM gradepath.invoices WHERE student_id = ${ids.ada}`)).length, 0);
  await refused(f.finance.addItem(spare, school.id, { name: "Whole-school levy", amount: "100" }), "a fee for every campus");
});

test("transfers: a student and a member of staff move campus, with their history kept", async () => {
  await assert.rejects(f.admissions.move(owner, school.id, ids.ada, { kind: "class_change", classId: ids.b }), error => { assert.match(error.message, /another campus/); return error.status === 400; });
  await assert.rejects(f.admissions.transfer(northHead, school.id, ids.ada, { campusId: ids.north }), error => [403, 404].includes(error.status));
  await assert.rejects(f.admissions.transfer(owner, school.id, ids.ada, { campusId: ids.north, classId: ids.a }), { status: 400 });
  await f.admissions.transfer(owner, school.id, ids.ada, { campusId: ids.north, classId: ids.b, note: "Family moved" });
  assert.equal((await core.listStudents(northHead, school.id)).length, 2);
  assert.equal((await core.listStudents(plain, school.id)).length, 0, "the old form teacher no longer sees them");
  assert.equal((await f.finance.getInvoice(owner, school.id, ids.invoices[ids.ada])).invoice.studentId, ids.ada);
  assert.equal((await f.finance.invoices(spare, school.id, {})).invoices.length, 1, "an old bill stays with the campus that raised it");
  assert.equal((await guardians.children(mum)).children[0].className, "SS1", "the parent still sees the child");
  await f.admissions.transfer(owner, school.id, ids.ada, { campusId: ids.main, classId: ids.a });
  // Staff
  await f.portal.saveStaff(owner, school.id, plain.id, { fullName: "Paul Plain", campusId: ids.main });
  await refused(f.access.transferStaff(northHead, school.id, plain.id, { campusId: ids.north }), "taking another campus's teacher");
  await f.access.transferStaff(owner, school.id, plain.id, { campusId: ids.north });
  const overview = await core.overview(owner, school.id);
  assert.equal(overview.classes.find(c => c.id === ids.a).formTeacherId, null);
  await core.updateClass(owner, school.id, ids.a, { formTeacherId: plain.id });
});

test("a module that is switched off refuses everyone, in the app and in the database, and loses nothing", async () => {
  await f.access.setModule(admin, school.id, "finance", { enabled: false });
  await assert.rejects(f.finance.invoices(staff.bursar, school.id, {}), /switched off/);
  assert.equal((await raw(staff.bursar, sql`SELECT 1 FROM gradepath.invoices`)).length, 0);
  assert.deepEqual((await f.portal.childRecord(mum, ids.ada)).fees, { invoices: [], balance: 0 });
  assert.equal((await f.portal.dashboard(owner, school.id)).fees, undefined);
  await f.access.setModule(admin, school.id, "finance", { enabled: true });
  assert.equal((await f.finance.invoices(staff.bursar, school.id, {})).total, 2);
  await f.access.setModule(owner, school.id, "parents", { enabled: false });
  await refused(f.portal.childRecord(mum, ids.ada), "the parent portal");
  assert.deepEqual((await guardians.children(mum)).children, []);
  await refused(guardians.postAnnouncement(plain, school.id, { classId: ids.a, title: "Hello", body: "Class news" }), "a form teacher's announcement");
  await f.access.setModule(owner, school.id, "parents", { enabled: true });
  await f.portal.childRecord(mum, ids.ada);
  await f.access.setModule(owner, school.id, "attendance", { enabled: false });
  await refused(f.attendance.register(plain, school.id, { classId: ids.a, date: "2026-10-05" }), "a form teacher's register");
  await f.access.setModule(owner, school.id, "attendance", { enabled: true });
});

test("suspended and former staff are locked out of everything at once, and come back only when reinstated", async () => {
  for (const status of ["suspended", "left"]) {
    await f.portal.saveStaff(owner, school.id, plain.id, { fullName: "Paul Plain", campusId: ids.main, employmentStatus: status });
    assert.deepEqual(await tenancy.schoolsFor(plain.id), []);
    await refused(core.overview(plain, school.id), status);
    await refused(f.attendance.register(plain, school.id, { classId: ids.a, date: "2026-10-05" }), status);
    assert.equal((await raw(plain, sql`SELECT gradepath.may_mark_class(${ids.a}) AS ok`))[0].ok, false);
    await assert.rejects(raw(plain, sql`INSERT INTO gradepath.announcements(id, school_id, class_id, title, body, created_by, created_at) VALUES ('x', ${school.id}, ${ids.a}, 'Hi', 'There', ${plain.id}, 0)`), blocked);
    const { token } = await core.invite(owner, school.id, { email: plain.email, role: "teacher" });
    await assert.rejects(core.acceptInvite(plain, { token }), { status: 400 }, "an invite can't get around it");
    assert.equal((await f.portal.directory(owner, school.id)).staff.find(p => p.userId === plain.id).locked, true);
    assert.equal((await f.portal.directory(staff.secretary, school.id)).staff.some(p => p.userId === plain.id), false);
    await f.portal.saveStaff(owner, school.id, plain.id, { fullName: "Paul Plain", campusId: ids.main, employmentStatus: "active" });
    await core.overview(plain, school.id);
  }
});

test("one school can't use, see or point at another's roles, campuses or people", async () => {
  const theirs = await f.access.saveRole(rivalOwner, rival.id, "", { name: "Their role", permissions: ["students.view"] });
  const theirCampus = (await core.overview(rivalOwner, rival.id)).campuses[0].id;
  assert.equal((await f.access.roles(owner, school.id)).roles.some(r => r.id === theirs.id), false);
  await assert.rejects(f.access.assign(owner, school.id, { userId: plain.id, roleId: theirs.id }), { status: 404 });
  await assert.rejects(f.access.assign(owner, school.id, { userId: plain.id, roleId: "teacher", campusId: theirCampus }), error => [400, 403].includes(error.status));
  await assert.rejects(f.access.assign(owner, school.id, { userId: rivalOwner.id, roleId: "teacher" }), { status: 404 });
  await assert.rejects(core.addClass(owner, school.id, { name: "Lost", level: "SS1", campusId: theirCampus }), error => [400, 403].includes(error.status));
  await refused(f.access.settings(owner, rival.id), "their settings");
  await refused(f.access.activity(staff.bursar, school.id), "the log");
  for (const table of ["campuses", "departments", "role_assignments", "school_modules", "audit_log", "students"]) {
    assert.equal((await raw(owner, sql`SELECT 1 FROM ${sql.raw("gradepath." + table)} WHERE school_id = ${rival.id}`)).length, 0, table);
  }
  await assert.rejects(raw(owner, sql`INSERT INTO gradepath.campuses(id, school_id, name, created_at, updated_at) VALUES ('x', ${rival.id}, 'Mine', 0, 0)`), blocked);
});

test("a role for this session ends with the session; the log records what happened", async () => {
  await f.access.assign(owner, school.id, { userId: plain.id, roleId: "calendar_officer", thisSession: true });
  const event = { kind: "event", title: "Open day", startsOn: "2026-11-09", endsOn: "2026-11-09", audience: "all" };
  await f.timetable.saveEvent(plain, school.id, "", event);
  const next = await core.addSession(owner, school.id, { name: "2027/2028" }), term = await core.addTerm(owner, school.id, { sessionId: next.id, number: 1 });
  await core.setCurrentTerm(owner, school.id, term.id);
  await refused(f.timetable.saveEvent(plain, school.id, "", event), "the session is over");
  await core.setCurrentTerm(owner, school.id, ids.term);
  const seen = [];
  let before = "";
  do { const page = await f.access.activity(owner, school.id, { before }); seen.push(...page.entries); before = page.next; } while (before);
  assert.equal(new Set(seen.map(e => e.id)).size, seen.length, "no entry is shown twice");
  assert.equal(seen.length, (await raw(owner, sql`SELECT count(*)::int AS n FROM gradepath.audit_log WHERE school_id = ${school.id}`))[0].n);
  for (const action of ["role.give", "role.take", "role.create", "campus.create", "module.off", "staff.update", "student.campus_transfer", "staff.campus_transfer"]) assert.ok(seen.some(e => e.action === action), action);
  assert.ok((await f.access.activity(owner, school.id, { area: "role" })).entries.every(e => e.action.startsWith("role.")));
});

test("campuses, departments and institution kinds are checked", async () => {
  await assert.rejects(f.access.saveCampus(owner, school.id, ids.main, { name: "Main campus", status: "closed" }), { status: 409 });
  await assert.rejects(f.access.saveCampus(owner, school.id, ids.north, { name: "North campus", status: "closed" }), { status: 409 });
  await assert.rejects(f.access.saveCampus(owner, school.id, "", { name: "North campus" }), { status: 409 });
  await assert.rejects(f.access.saveDepartment(owner, school.id, "", { name: "Physics", parentId: ids.science }), { status: 400 }, "a department can't sit under a department");
  const faculty = await f.access.saveDepartment(owner, school.id, "", { name: "Faculty of Science", kind: "faculty" });
  await f.access.saveDepartment(owner, school.id, "", { name: "Physics", parentId: faculty.id });
  await assert.rejects(f.access.saveDepartment(owner, school.id, faculty.id, { name: "Faculty of Science", kind: "department" }), { status: 409 });
  await f.access.saveSettings(owner, school.id, { name: "Unity Polytechnic", kind: "polytechnic" });
  await core.addClass(owner, school.id, { name: "ND1 Science", level: "ND1", departmentId: faculty.id });
  await assert.rejects(f.access.saveSettings(owner, school.id, { name: "Unity", kind: "nursery" }), { status: 400 });
});
