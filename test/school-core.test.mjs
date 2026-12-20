// Phase 2: school records on a real Postgres engine (PGlite) as the restricted app role.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { students, classes } from "../server/tenancy-schema.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

let db, tenancy, core, alpha, bravo, tokens = 0;
const owner = { id: "u-owner", email: "u-owner@example.com" };
const rival = { id: "u-rival", email: "u-rival@example.com" };
const teacher = { id: "u-teacher", email: "u-teacher@example.com" };
const stranger = { id: "u-stranger", email: "u-stranger@example.com" };

before(async () => {
  ({ db } = await migratedDatabase({ users: ["u-owner", "u-rival", "u-teacher", "u-stranger"] }));
  let n = 0;
  tenancy = createTenancy(db);
  core = createSchoolCore(tenancy, { newId: () => "id-" + String(++n).padStart(4, "0"), token: () => "invite-token-" + ++tokens });
  alpha = await tenancy.createSchool(owner, { name: "Alpha College", slug: "alpha" });
  bravo = await tenancy.createSchool(rival, { name: "Bravo Academy", slug: "bravo" });
});

test("a school sets up its year: session, terms, current term, classes and subjects", async () => {
  await assert.rejects(core.addSession(owner, alpha.id, { name: "2026/2028" }), /like 2026\/2027/);
  const session = await core.addSession(owner, alpha.id, { name: "2026/2027" });
  await assert.rejects(core.addSession(owner, alpha.id, { name: "2026/2027" }), { status: 409 });
  const first = await core.addTerm(owner, alpha.id, { sessionId: session.id, number: 1, startsOn: "2026-09-14", endsOn: "2026-12-18" });
  await core.addTerm(owner, alpha.id, { sessionId: session.id, number: 2 });
  await assert.rejects(core.addTerm(owner, alpha.id, { sessionId: session.id, number: 1 }), { status: 409 });
  await assert.rejects(core.addTerm(owner, alpha.id, { sessionId: session.id, number: 3, startsOn: "2027-05-01", endsOn: "2027-04-01" }), /end after/);
  assert.equal((await core.setCurrentTerm(owner, alpha.id, first.id)).sessionName, "2026/2027");

  const ss2 = await core.addClass(owner, alpha.id, { name: "SS2 Gold", level: "ss2" });
  await core.addClass(owner, alpha.id, { name: "JSS1 A", level: "JSS1" });
  await assert.rejects(core.addClass(owner, alpha.id, { name: "ss2 gold2", level: "SS7" }), /class level/);
  await assert.rejects(core.addClass(owner, alpha.id, { name: "SS2 Gold", level: "SS2" }), { status: 409 });
  const maths = await core.addSubject(owner, alpha.id, { name: "Mathematics", code: "mth" });
  assert.equal(maths.code, "MTH");
  await core.setClassSubjects(owner, alpha.id, ss2.id, { subjects: [{ subjectId: maths.id }] });

  const view = await core.overview(owner, alpha.id);
  assert.equal(view.currentTerm.number, 1);
  assert.deepEqual(view.sessions[0].terms.map(t => [t.number, t.isCurrent]), [[1, true], [2, false]]);
  assert.equal(view.sessions[0].terms[0].startsOn, "2026-09-14");
  assert.deepEqual(view.classes.find(c => c.name === "SS2 Gold").subjects, [{ subjectId: maths.id, teacherId: null }]);
});

test("students: bulk add is all-or-nothing, enrols in the current session, and can move class or leave", async () => {
  const { classes: list } = await core.overview(owner, alpha.id);
  const ss2 = list.find(c => c.name === "SS2 Gold");
  await assert.rejects(core.addStudents(owner, alpha.id, { students: [
    { admissionNo: "GSS/001", fullName: "Ada Obi", className: "SS2 Gold" },
    { admissionNo: "GSS/002", fullName: "B", className: "SS2 Gold" }
  ] }), /Row 2: enter the student's full name/);
  await assert.rejects(core.addStudents(owner, alpha.id, { students: [{ admissionNo: "GSS/009", fullName: "Nobody Here", className: "SS9" }] }), /isn't a class/);
  assert.equal((await core.listStudents(owner, alpha.id)).length, 0, "nothing from the failed sheets was saved");

  const added = await core.addStudents(owner, alpha.id, { students: [
    { admissionNo: "gss/001", fullName: "Ada  Obi", gender: "f", className: "ss2 gold", dateOfBirth: "2010-02-03" },
    { admissionNo: "GSS/002", fullName: "Bayo Musa", className: "SS2 Gold" },
    { admissionNo: "GSS/003", fullName: "Chidi Eze" }
  ] });
  assert.equal(added.added, 3);
  await assert.rejects(core.addStudents(owner, alpha.id, { admissionNo: "GSS/001", fullName: "Copy Cat" }), { status: 409 });

  let roll = await core.listStudents(owner, alpha.id);
  assert.deepEqual(roll.map(s => [s.admissionNo, s.fullName, s.className]), [["GSS/003", "Chidi Eze", null], ["GSS/001", "Ada Obi", "SS2 Gold"], ["GSS/002", "Bayo Musa", "SS2 Gold"]]);
  assert.equal(roll[1].dateOfBirth, "2010-02-03");
  assert.equal((await core.overview(owner, alpha.id)).classes.find(c => c.id === ss2.id).students, 2);

  const chidi = roll[0];
  await core.updateStudent(owner, alpha.id, chidi.id, { classId: ss2.id, fullName: "Chidi O. Eze" });
  const bayo = roll[2];
  await core.updateStudent(owner, alpha.id, bayo.id, { status: "left" });
  roll = await core.listStudents(owner, alpha.id, { classId: ss2.id });
  assert.deepEqual(roll.map(s => s.fullName), ["Ada Obi", "Chidi O. Eze"]);
  assert.equal((await core.listStudents(owner, alpha.id, { status: "left" }))[0].fullName, "Bayo Musa");
});

test("staff invites: owner invites, only the invited email can accept, once; teachers see only their classes", async () => {
  const { token, invite } = await core.invite(owner, alpha.id, { email: "U-Teacher@Example.com", role: "teacher" });
  assert.equal(invite.email, "u-teacher@example.com");
  await assert.rejects(core.listStudents(teacher, alpha.id), { status: 403 }, "not staff before accepting");
  await assert.rejects(core.acceptInvite(stranger, { token }), /Sign in with that email/);
  await assert.rejects(core.acceptInvite(teacher, { token: "invite-token-wrong" }), /wrong, used or expired/);
  assert.deepEqual(await core.acceptInvite(teacher, { token }), { school: { id: alpha.id, name: "Alpha College" }, role: "teacher" });
  await assert.rejects(core.acceptInvite(teacher, { token }), /wrong, used or expired/, "single use");
  assert.deepEqual((await tenancy.schoolsFor(teacher.id)).map(s => [s.name, s.roles]), [["Alpha College", ["teacher"]]]);

  // A teacher with no classes sees no students and can't change records.
  assert.deepEqual(await core.listStudents(teacher, alpha.id), []);
  await assert.rejects(core.addClass(teacher, alpha.id, { name: "X", level: "SS1" }), { status: 403 });
  await assert.rejects(core.invite(teacher, alpha.id, { email: "a@b.co", role: "teacher" }), { status: 403 });

  // Made form teacher of SS2 Gold, they see that class only, without staff emails.
  const ss2 = (await core.overview(owner, alpha.id)).classes.find(c => c.name === "SS2 Gold");
  await core.updateClass(owner, alpha.id, ss2.id, { formTeacherId: teacher.id });
  const seen = await core.listStudents(teacher, alpha.id);
  assert.ok(seen.length === 2 && seen.every(s => s.className === "SS2 Gold" && s.dateOfBirth === null));
  const theirView = await core.overview(teacher, alpha.id);
  assert.deepEqual(theirView.classes.map(c => c.name), ["SS2 Gold"]);
  assert.ok(theirView.staff.every(person => person.email === ""));

  // Admin invites are the owner's call; removing a teacher clears their class links.
  await assert.rejects(core.updateClass(owner, alpha.id, ss2.id, { formTeacherId: stranger.id }), /staff at this school/);
  const revoked = await core.invite(owner, alpha.id, { email: "late@example.com", role: "admin" });
  await core.revokeInvite(owner, alpha.id, revoked.invite.id);
  assert.ok((await core.listInvites(owner, alpha.id)).find(i => i.id === revoked.invite.id).revokedAt);
  await core.removeStaff(owner, alpha.id, teacher.id, { role: "teacher" });
  await assert.rejects(core.listStudents(teacher, alpha.id), { status: 403 });
  assert.equal((await core.overview(owner, alpha.id)).classes.find(c => c.id === ss2.id).formTeacherId, null);
});

test("another school can't see or touch Alpha's records, even with Alpha's ids", async () => {
  const view = await core.overview(owner, alpha.id);
  const alphaClass = view.classes[0], alphaSubject = view.subjects[0], alphaSession = view.sessions[0];
  const alphaStudent = (await core.listStudents(owner, alpha.id))[0];

  await assert.rejects(core.overview(rival, alpha.id), { status: 403 });
  await assert.rejects(core.listStudents(rival, alpha.id), { status: 403 });
  assert.deepEqual((await core.overview(rival, bravo.id)).classes, []);
  assert.deepEqual(await core.listStudents(rival, bravo.id), []);

  // Using Alpha's ids from inside Bravo finds nothing and links nothing.
  await assert.rejects(core.updateStudent(rival, bravo.id, alphaStudent.id, { fullName: "Hijacked" }), { status: 404 });
  await assert.rejects(core.updateClass(rival, bravo.id, alphaClass.id, { status: "archived" }), { status: 404 });
  await assert.rejects(core.addTerm(rival, bravo.id, { sessionId: alphaSession.id, number: 1 }), { status: 400 });
  const bravoClass = await core.addClass(rival, bravo.id, { name: "SS1", level: "SS1" });
  await assert.rejects(core.setClassSubjects(rival, bravo.id, bravoClass.id, { subjects: [{ subjectId: alphaSubject.id }] }), /subjects of this school/);
  await assert.rejects(core.addStudents(rival, bravo.id, { admissionNo: "X1", fullName: "Test Kid", classId: alphaClass.id }), /isn't a class/);

  // Row-level security, below the service: Bravo's context sees none of Alpha's rows and can't write into Alpha.
  const rows = await tenancy.withContext({ schoolId: bravo.id }, async tx => [
    ...(await tx.select().from(students)), ...(await tx.select().from(classes)).filter(c => c.schoolId === alpha.id)]);
  assert.deepEqual(rows, []);
  await assert.rejects(tenancy.withContext({ schoolId: bravo.id }, tx => tx.execute(sql`INSERT INTO gradepath.students
    (id, school_id, admission_no, full_name, created_at, updated_at) VALUES ('evil', ${alpha.id}, 'EV1', 'Evil Twin', 1, 1)`)), error => /row-level security/.test(error.cause?.message));
  assert.equal((await core.listStudents(owner, alpha.id)).find(s => s.id === alphaStudent.id).fullName, alphaStudent.fullName);
});
