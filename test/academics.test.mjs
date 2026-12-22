// Phase 4: assessment scheme, score entry, box imports, locks, broadsheet and report cards on PGlite (restricted role).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createDevices } from "../server/devices.mjs";
import { createAcademics } from "../server/academics.mjs";
import { migratedDatabase, ulid } from "./helpers/pglite.mjs";

const owner = { id: "u-owner", email: "u-owner@example.com" };
const maths = { id: "u-maths", email: "u-maths@example.com" };      // teaches Maths in SS2 Gold
const form = { id: "u-form", email: "u-form@example.com" };        // form teacher of SS2 Gold
const other = { id: "u-other", email: "u-other@example.com" };     // teacher with nothing assigned
const rival = { id: "u-rival", email: "u-rival@example.com" };
let tenancy, core, devices, academics, school, bravo, klass, mth, eng, kids, components;

before(async () => {
  const { db } = await migratedDatabase({ users: ["u-owner", "u-maths", "u-form", "u-other", "u-rival"] });
  tenancy = createTenancy(db);
  core = createSchoolCore(tenancy);
  devices = createDevices(tenancy);
  academics = createAcademics(tenancy);
  school = await tenancy.createSchool(owner, { name: "Unity College", slug: "unity" });
  bravo = await tenancy.createSchool(rival, { name: "Bravo", slug: "bravo" });
  for (const person of [maths, form, other]) {
    const { token } = await core.invite(owner, school.id, { email: person.email, role: "teacher" });
    await core.acceptInvite(person, { token });
  }
  const session = await core.addSession(owner, school.id, { name: "2026/2027" });
  const term = await core.addTerm(owner, school.id, { sessionId: session.id, number: 1 });
  await core.setCurrentTerm(owner, school.id, term.id);
  klass = await core.addClass(owner, school.id, { name: "SS2 Gold", level: "SS2", formTeacherId: form.id });
  mth = await core.addSubject(owner, school.id, { name: "Mathematics" });
  eng = await core.addSubject(owner, school.id, { name: "English Language" });
  await core.setClassSubjects(owner, school.id, klass.id, { subjects: [{ subjectId: mth.id, teacherId: maths.id }, { subjectId: eng.id }] });
  kids = (await core.addStudents(owner, school.id, { students: [
    { admissionNo: "U/001", fullName: "Ada Obi", className: "SS2 Gold" }, { admissionNo: "U/002", fullName: "Bayo Musa", className: "SS2 Gold" },
    { admissionNo: "U/003", fullName: "Chidi Eze", className: "SS2 Gold" }] })).students;
});

const entry = (student, componentId, score) => ({ studentId: student.id, componentId, score });

test("assessment scheme: must add up to 100; grades default to WAEC style; admins only", async () => {
  assert.equal((await academics.scheme(maths, school.id)).totalMax, 0);
  await assert.rejects(academics.saveScores(owner, school.id, { classId: klass.id, subjectId: mth.id, entries: [{ studentId: kids[0].id, componentId: "x", score: 1 }] }), /Set up the assessments/);
  await assert.rejects(academics.setComponents(owner, school.id, { components: [{ name: "CA", maxScore: 40 }, { name: "Exam", maxScore: 50 }] }), /add up to 100 \(now 90\)/);
  await assert.rejects(academics.setComponents(maths, school.id, { components: [{ name: "Exam", maxScore: 100 }] }), { status: 403 });
  components = await academics.setComponents(owner, school.id, { components: [{ name: "1st CA", maxScore: 20 }, { name: "2nd CA", maxScore: 20 }, { name: "Exam", maxScore: 60 }] });
  const scheme = await academics.scheme(form, school.id);
  assert.deepEqual([scheme.totalMax, scheme.customBands, scheme.bands[0].grade], [100, false, "A1"]);
  await assert.rejects(academics.setBands(owner, school.id, { bands: [{ grade: "A", minScore: 70 }] }), /start at 0/);
});

test("score entry: subject teacher and admins only, within limits, students of the class only", async () => {
  const [ca1, ca2, exam] = components.map(c => c.id);
  await assert.rejects(academics.saveScores(other, school.id, { classId: klass.id, subjectId: mth.id, entries: [entry(kids[0], ca1, 10)] }), { status: 403 });
  await assert.rejects(academics.saveScores(form, school.id, { classId: klass.id, subjectId: mth.id, entries: [entry(kids[0], ca1, 10)] }), { status: 403 }, "form teacher views, doesn't enter");
  await assert.rejects(academics.saveScores(maths, school.id, { classId: klass.id, subjectId: eng.id, entries: [entry(kids[0], ca1, 10)] }), { status: 403 }, "not their subject");
  await assert.rejects(academics.saveScores(maths, school.id, { classId: klass.id, subjectId: mth.id, entries: [entry(kids[0], ca1, 21)] }), /0 to 20/);
  await assert.rejects(academics.saveScores(maths, school.id, { classId: klass.id, subjectId: mth.id, entries: [entry(kids[0], ca1, 10.555)] }), /2 decimal/);
  await assert.rejects(academics.saveScores(maths, school.id, { classId: klass.id, subjectId: mth.id, entries: [{ studentId: "nobody", componentId: ca1, score: 1 }] }), /isn't in SS2 Gold/);

  assert.deepEqual(await academics.saveScores(maths, school.id, { classId: klass.id, subjectId: mth.id, entries: [
    entry(kids[0], ca1, 18), entry(kids[0], ca2, 17.5), entry(kids[0], exam, 50),
    entry(kids[1], ca1, 12), entry(kids[1], exam, 30), entry(kids[2], ca1, 20), entry(kids[2], ca2, 15.5), entry(kids[2], exam, 50)] }), { saved: 8, cleared: 0 });
  await academics.saveScores(owner, school.id, { classId: klass.id, subjectId: eng.id, entries: [entry(kids[0], exam, 40), entry(kids[1], exam, 58), entry(kids[2], exam, 30)] });
  assert.deepEqual(await academics.saveScores(maths, school.id, { classId: klass.id, subjectId: mth.id, entries: [entry(kids[1], ca1, null)] }), { saved: 0, cleared: 1 });

  const sheet = await academics.scoreSheet(form, school.id, { classId: klass.id, subjectId: mth.id });
  assert.equal(sheet.canEdit, false);
  assert.deepEqual(sheet.students.find(s => s.id === kids[0].id).scores, { [ca1]: 18, [ca2]: 17.5, [exam]: 50 });
  assert.equal((await academics.scoreSheet(maths, school.id, { classId: klass.id, subjectId: mth.id })).canEdit, true);
  await assert.rejects(academics.scoreSheet(other, school.id, { classId: klass.id, subjectId: mth.id }), { status: 403 });
  assert.deepEqual((await academics.mySheets(maths, school.id)).map(s => [s.subjectName, s.canEdit]), [["Mathematics", true]]);
  await assert.rejects(academics.setComponents(owner, school.id, { components: [{ id: ca1, name: "1st CA", maxScore: 10 }, { id: ca2, name: "2nd CA", maxScore: 30 }, { id: exam, name: "Exam", maxScore: 60 }] }), /already has a score of 20/);
});

test("School Box results become CA marks, scaled, keeping hand-entered marks unless asked", async () => {
  const [ca1, ca2] = components.map(c => c.id);
  // A box uploads a two-subject test for Ada and Bayo (linked to their records) and one for a non-member.
  const { code } = await devices.issue(owner, school.id, { name: "Lab" });
  const { secret } = await devices.register({ code });
  const result = (n, kid, mathsCorrect) => ({ id: ulid(n), examId: "WEEK3", examTitle: "Week 3 test", template: "weekly", studentRef: "b" + n,
    studentLoginId: "U-00" + n, studentName: "Kid " + n, className: "SS2 Gold", score: 0, maxScore: 200, submittedAt: Date.now() - 1000,
    studentCloudId: kid?.id, detail: { subjects: [{ name: "Mathematics", correct: mathsCorrect, total: 20 }, { name: "English Language", correct: 10, total: 20 }] } });
  await devices.sync(secret, { batchId: ulid(9000), results: [result(1, kids[0], 15), result(2, kids[1], 20), result(3, null, 20)] });

  const exams = await academics.boxExams(maths, school.id, { classId: klass.id });
  assert.deepEqual(exams.map(e => [e.examId, e.results, e.subjects.join("+")]), [["WEEK3", 2, "Mathematics+English Language"]]);
  await assert.rejects(academics.importBoxScores(form, school.id, { classId: klass.id, subjectId: mth.id, componentId: ca2, examId: "WEEK3" }), { status: 403 });
  // Ada already has a hand-entered 2nd CA (17.5): kept. Bayo has none: 20/20 of Maths → 20.
  assert.deepEqual(await academics.importBoxScores(maths, school.id, { classId: klass.id, subjectId: mth.id, componentId: ca2, examId: "WEEK3", examSubject: "Mathematics" }), { imported: 1, kept: 1, missing: 0 });
  let sheet = await academics.scoreSheet(maths, school.id, { classId: klass.id, subjectId: mth.id });
  const ada = () => sheet.students.find(s => s.id === kids[0].id), bayo = () => sheet.students.find(s => s.id === kids[1].id);
  assert.deepEqual([ada().scores[ca2], bayo().scores[ca2], bayo().fromBox], [17.5, 20, [ca2]]);
  await academics.importBoxScores(maths, school.id, { classId: klass.id, subjectId: mth.id, componentId: ca2, examId: "WEEK3", examSubject: "Mathematics", overwrite: true });
  sheet = await academics.scoreSheet(maths, school.id, { classId: klass.id, subjectId: mth.id });
  assert.equal(ada().scores[ca2], 15, "15/20 of Maths scaled to 20 marks");
  // Put Bayo's 1st CA back for the results test.
  await academics.saveScores(maths, school.id, { classId: klass.id, subjectId: mth.id, entries: [entry(kids[1], ca1, 12), entry(kids[1], ca2, 0)] });
  await academics.saveScores(maths, school.id, { classId: klass.id, subjectId: mth.id, entries: [entry(kids[0], ca2, 17.5)] });
});

test("broadsheet, report card, comments, and locking (enforced by the database too)", async () => {
  await assert.rejects(academics.broadsheet(maths, school.id, { classId: klass.id }), { status: 403 }, "subject teacher sees their sheet, not the class's results");
  const sheet = await academics.broadsheet(form, school.id, { classId: klass.id });
  const row = id => sheet.students.find(s => s.id === id);
  assert.deepEqual([row(kids[0].id).average, row(kids[0].id).positionText], [62.75, "1st"]);   // (85.5 + 40) / 2
  assert.deepEqual([row(kids[1].id).subjects[mth.id].total, row(kids[1].id).positionText], [42, "3rd"]);
  assert.equal(sheet.subjects.find(s => s.id === mth.id).highest, 85.5);

  await academics.saveComments(form, school.id, { studentId: kids[0].id, formComment: "A careful, steady worker.", daysOpen: 60, daysPresent: 58 });
  await assert.rejects(academics.saveComments(form, school.id, { studentId: kids[0].id, principalComment: "Well done." }), /principal/);
  await assert.rejects(academics.saveComments(owner, school.id, { studentId: kids[0].id, daysPresent: 70 }), /more than days/);
  await academics.saveComments(owner, school.id, { studentId: kids[0].id, principalComment: "Well done." });
  const card = await academics.reportCard(form, school.id, { studentId: kids[0].id });
  assert.equal(card.school.name, "Unity College");
  assert.deepEqual(card.subjects.map(s => [s.name, s.total, s.grade, s.positionText]), [["English Language", 40, "E8", "2nd"], ["Mathematics", 85.5, "A1", "1st"]]);
  assert.deepEqual([card.overall.positionText, card.classSize, card.comments.formComment, card.comments.principalComment, card.comments.daysPresent], ["1st", 3, "A careful, steady worker.", "Well done.", 58]);
  await assert.rejects(academics.reportCard(maths, school.id, { studentId: kids[0].id }), { status: 403 });

  await assert.rejects(academics.setLock(form, school.id, { classId: klass.id, status: "locked" }), { status: 403 });
  assert.equal((await academics.setLock(owner, school.id, { classId: klass.id, status: "published" })).status, "published");
  const [ca1] = components.map(c => c.id);
  await assert.rejects(academics.saveScores(owner, school.id, { classId: klass.id, subjectId: mth.id, entries: [entry(kids[0], ca1, 1)] }), /locked/);
  await assert.rejects(academics.importBoxScores(owner, school.id, { classId: klass.id, subjectId: mth.id, componentId: ca1, examId: "WEEK3" }), /locked/);
  // Below the app: without a staff user in context the database hides the rows from writes (migration 009)...
  assert.equal((await tenancy.withContext({ schoolId: school.id }, tx => tx.execute(sql`UPDATE gradepath.scores SET score = 0 WHERE class_id = ${klass.id}`))).affectedRows ?? 0, 0);
  // ...and even the owner's direct write to a locked class's scores is refused by the trigger.
  await assert.rejects(tenancy.withContext({ userId: owner.id, schoolId: school.id }, tx => tx.execute(sql`UPDATE gradepath.scores SET score = 0 WHERE class_id = ${klass.id}`)),
    error => /locked/.test(error.cause?.message ?? error.message));
  await academics.setLock(owner, school.id, { classId: klass.id, status: "open" });
  assert.deepEqual(await academics.saveScores(maths, school.id, { classId: klass.id, subjectId: mth.id, entries: [entry(kids[0], ca1, 18)] }), { saved: 1, cleared: 0 });
});

test("another school can't reach Unity's scores, classes or report cards", async () => {
  await assert.rejects(academics.broadsheet(rival, school.id, { classId: klass.id }), { status: 403 });
  await assert.rejects(academics.scheme(rival, school.id), { status: 403 });
  await assert.rejects(academics.broadsheet(rival, bravo.id, { classId: klass.id }), /Class not found/);
  await assert.rejects(academics.reportCard(rival, bravo.id, { studentId: kids[0].id }), /Set the current term|not found/);
  const visible = await tenancy.withContext({ schoolId: bravo.id }, tx => tx.execute(sql`SELECT count(*)::int AS n FROM gradepath.scores`));
  assert.equal(visible.rows[0].n, 0);
});
