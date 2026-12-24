// Results approval (migration 017): stages set by the school, nobody approving their own work, frozen marks, and no
// publishing without approval, through the services and in raw SQL.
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
const owner = who("owner"), principal = who("principal"), vice = who("vice"), hod = who("hod"), artsHod = who("arts-hod"), teacher = who("teacher"), other = who("other"), registrar = who("registrar"), bursar = who("bursar"), rival = who("rival"), ada = who("ada");
let pg, tenancy, core, academics, f, a, S, ids;
const status = code => error => { assert.equal(error.status, code, error.message); return true; };
const says = (code, words) => error => status(code)(error) && (assert.match(error.message, words), true);
const pgCode = error => error.code ?? error.cause?.code, rule = error => error.constraint ?? error.cause?.constraint;
const raw = (user, query, schoolId = S, more = {}) => tenancy.withContext({ userId: user.id, schoolId, ...more }, async tx => (await tx.execute(query)).rows);
const STAGES = [{ name: "Head of department", permission: "results.review" }, { name: "Principal", permission: "results.approve" }];
const maths = () => ({ classId: ids.klass, subjectId: ids.maths });
const mark = (user, subjectId, ca, exam, studentId = ids.ada) => academics.saveScores(user, S, { classId: ids.klass, subjectId, entries: [{ studentId, componentId: ids.ca, score: ca }, { studentId, componentId: ids.exam, score: exam }] });
const decide = (user, id, decision, note = "") => a.decide(user, S, id, { decision, note });

before(async () => {
  let db; ({ db, pg } = await migratedDatabase({ users: [owner, principal, vice, hod, artsHod, teacher, other, registrar, bursar, rival, ada].map(u => u.id) }));
  tenancy = createTenancy(db); core = createSchoolCore(tenancy); academics = createAcademics(tenancy);
  f = createSchoolFeatures(tenancy, { guardians: createGuardians(tenancy, academics), academics }).services; a = f.approvals;
  S = (await tenancy.createSchool(owner, { name: "Unity", slug: "unity" })).id; await tenancy.createSchool(rival, { name: "Rival", slug: "rival" });
  const science = await f.access.saveDepartment(owner, S, "", { name: "Science" }), arts = await f.access.saveDepartment(owner, S, "", { name: "Arts" });
  for (const [user, input] of [[principal, { roleId: "principal" }], [vice, { roleId: "vice_principal" }], [hod, { roleId: "hod", departmentId: science.id }], [artsHod, { roleId: "hod", departmentId: arts.id }], [teacher, {}], [other, {}], [registrar, { roleId: "registrar" }], [bursar, { roleId: "bursar" }]]) {
    const { token } = await core.invite(owner, S, { email: user.email, role: "teacher", ...input }); await core.acceptInvite(user, { token });
  }
  const session = await core.addSession(owner, S, { name: "2026/2027" }), term = await core.addTerm(owner, S, { sessionId: session.id, number: 1 }); await core.setCurrentTerm(owner, S, term.id);
  const klass = await core.addClass(owner, S, { name: "SS1", level: "SS1" }), m = await core.addSubject(owner, S, { name: "Mathematics" }), e = await core.addSubject(owner, S, { name: "English" });
  await core.setClassSubjects(owner, S, klass.id, { subjects: [{ subjectId: m.id, teacherId: teacher.id }, { subjectId: e.id, teacherId: other.id }] });
  const [ca, exam] = await academics.setComponents(owner, S, { components: [{ name: "CA", maxScore: 40 }, { name: "Exam", maxScore: 60 }] });
  const { students } = await core.addStudents(owner, S, { students: [{ admissionNo: "A/1", fullName: "Ada Obi", classId: klass.id }, { admissionNo: "A/2", fullName: "Bola Ade", classId: klass.id }] });
  ids = { science: science.id, term: term.id, klass: klass.id, maths: m.id, english: e.id, ca: ca.id, exam: exam.id, ada: students.find(s => s.fullName === "Ada Obi").id, bola: students.find(s => s.fullName === "Bola Ade").id };
  await raw(owner, sql`UPDATE gradepath.subjects SET department_id = ${science.id} WHERE id = ${m.id}`);
  assert.equal((await raw(owner, sql`SELECT department_id FROM gradepath.subjects WHERE id = ${m.id}`))[0].department_id, science.id);
});

test("without approval steps a school publishes as before, and nothing can be submitted", async () => {
  await mark(teacher, ids.maths, 30, 40);
  await assert.rejects(a.submit(teacher, S, maths()), says(409, /no approval steps/));
  await academics.setLock(principal, S, { classId: ids.klass, status: "published" }); await academics.setLock(principal, S, { classId: ids.klass, status: "open" });
  for (const bad of [[{ name: "", permission: "results.review" }], [{ name: "Bursar", permission: "finance.view" }], [STAGES[0], STAGES[0]], Array(5).fill(0).map((_, i) => ({ name: "Step " + i, permission: "results.review" }))]) await assert.rejects(a.saveStages(principal, S, { stages: bad }), status(400));
  for (const user of [teacher, hod, vice, registrar, rival]) await assert.rejects(a.saveStages(user, S, { stages: STAGES }), status(403));
  assert.deepEqual((await a.saveStages(principal, S, { stages: STAGES })).stages, STAGES);
});

test("teacher submits, department reviews, principal approves, then it can be published", async () => {
  await assert.rejects(academics.setLock(principal, S, { classId: ids.klass, status: "published" }), says(409, /Not approved yet: Mathematics/));
  assert.deepEqual((await a.list(teacher, S)).ready.map(r => r.name), ["Mathematics"]);
  await assert.rejects(a.submit(other, S, maths()), status(403)); await assert.rejects(a.submit(hod, S, maths()), status(403));
  await assert.rejects(a.submit(teacher, S, maths()), says(409, /1 student has no marks/));
  const { id } = await a.submit(teacher, S, { ...maths(), confirmed: true });
  await assert.rejects(a.submit(teacher, S, { ...maths(), confirmed: true }), says(409, /already submitted/));

  await assert.rejects(mark(teacher, ids.maths, 40, 60), says(409, /submitted for approval/)); assert.equal((await academics.scoreSheet(teacher, S, maths())).canEdit, false);
  await assert.rejects(academics.setComponents(owner, S, { components: [{ name: "Exam", maxScore: 100 }] }), status(409));
  await assert.rejects(raw(teacher, sql`UPDATE gradepath.scores SET score = 40 WHERE component_id = ${ids.ca}`), e => pgCode(e) === "55000", "and in SQL");
  await mark(other, ids.english, 20, 30); // another subject in the same class is still open

  assert.deepEqual((await a.list(teacher, S)).items.map(i => [i.name, i.className, i.waitingFor, i.can.approve, i.can.withdraw]), [["Mathematics", "SS1", "Head of department", false, true]]);
  for (const user of [teacher, other, registrar, bursar]) await assert.rejects(decide(user, id, "approve"), e => [403, 404].includes(e.status), user.id);
  await assert.rejects(decide(artsHod, id, "approve"), e => [403, 404].includes(e.status), "another department's head");
  const seen = await a.detail(hod, S, id); assert.equal(seen.can.approve, true); assert.deepEqual(seen.students.map(s => [s.fullName, s.total, s.grade]), [["Ada Obi", 70, "B2"], ["Bola Ade", null, ""]]);
  await assert.rejects(a.detail(bursar, S, id), status(404)); await assert.rejects(a.detail(rival, S, id), status(403));

  assert.deepEqual([(await decide(hod, id, "approve")).waitingFor, (await a.detail(hod, S, id)).can.approve], ["Principal", false]);
  await assert.rejects(a.decide(principal, S, id, { decision: "approve", step: 0 }), says(409, /already decided/), "the page was out of date");
  await assert.rejects(a.withdraw(teacher, S, id), status(409)); await assert.rejects(decide(vice, id, "approve"), status(403), "a vice principal reviews but doesn't give final approval");
  await assert.rejects(academics.setLock(principal, S, { classId: ids.klass, status: "published" }), status(409), "half approved isn't approved");
  assert.equal((await a.decide(principal, S, id, { decision: "approve", step: 1 })).status, "approved");
  await assert.rejects(decide(principal, id, "approve"), says(409, /already decided/));
  await assert.rejects(academics.setLock(principal, S, { classId: ids.klass, status: "published" }), says(409, /Not approved yet: English\.$/));
  assert.deepEqual((await a.detail(teacher, S, id)).history.map(h => [h.stage, h.decision]), [["Head of department", "approve"], ["Principal", "approve"]]);
});

test("nobody approves their own work, or two steps", async () => {
  // The owner may do everything, so only the rules themselves stop them.
  const english = { classId: ids.klass, subjectId: ids.english, confirmed: true };
  const mine = await a.submit(owner, S, english);
  await assert.rejects(decide(owner, mine.id, "approve"), says(403, /someone else has to approve/)); await a.withdraw(owner, S, mine.id);
  await mark(owner, ids.english, 21, 30); // the owner types one of the marks, and the teacher submits
  const theirs = await a.submit(other, S, english);
  assert.match((await a.detail(owner, S, theirs.id)).can.why, /someone else/); await assert.rejects(decide(owner, theirs.id, "approve"), status(403));
  const put = (user, decision = "approve") => raw(user, sql`INSERT INTO gradepath.result_decisions(id, school_id, submission_id, decision, note, decided_by, decided_at) VALUES (gen_random_uuid()::text, ${S}, ${theirs.id}, ${decision}, 'x', ${user.id}, 0)`);
  await assert.rejects(put(owner), e => rule(e) === "results_own_work"); await assert.rejects(put(teacher), e => pgCode(e) === "42501"); await assert.rejects(put(bursar), e => pgCode(e) === "42501");
  await decide(principal, theirs.id, "approve"); await assert.rejects(decide(principal, theirs.id, "approve"), says(403, /earlier step/)); await assert.rejects(put(principal), e => rule(e) === "results_same_person");

  // Pretending to be someone else, or writing the answer straight into the submission.
  await assert.rejects(raw(principal, sql`INSERT INTO gradepath.result_decisions(id, school_id, submission_id, decision, decided_by, decided_at) VALUES ('x', ${S}, ${theirs.id}, 'approve', ${vice.id}, 0)`), () => true);
  for (const user of [owner, principal, other]) {
    await assert.rejects(raw(user, sql`UPDATE gradepath.result_submissions SET status = 'approved', step = 2 WHERE id = ${theirs.id}`), e => pgCode(e) === "42501", user.id);
    await assert.rejects(raw(user, sql`UPDATE gradepath.result_submissions SET submitted_by = NULL WHERE id = ${theirs.id}`), e => pgCode(e) === "42501");
    await assert.rejects(raw(user, sql`DELETE FROM gradepath.result_decisions`), e => pgCode(e) === "42501");
  }
  await assert.rejects(raw(owner, sql`INSERT INTO gradepath.result_locks(school_id, term_id, class_id, status, locked_at) VALUES (${S}, ${ids.term}, ${ids.klass}, 'published', 0)`), e => rule(e) === "results_not_approved", "publishing in SQL");
  assert.deepEqual(await raw(rival, sql`SELECT 1 FROM gradepath.result_submissions`, "elsewhere"), []); assert.deepEqual(await raw(bursar, sql`SELECT 1 FROM gradepath.result_submissions`), []);

  // Sent back with a reason, corrected and submitted again: approval starts from the beginning.
  await assert.rejects(decide(principal, theirs.id, "return"), says(400, /needs correcting/)); await decide(principal, theirs.id, "return", "Ada's exam mark looks wrong.");
  const back = (await a.list(other, S)).items.find(i => i.name === "English"); assert.deepEqual([back.status, back.note], ["returned", "Ada's exam mark looks wrong."]);
  await mark(other, ids.english, 22, 35);
  const again = await a.submit(other, S, english); assert.equal((await a.list(other, S)).items.filter(i => i.name === "English").length, 1);
  await decide(vice, again.id, "approve"); await decide(principal, again.id, "approve");
  await academics.setLock(principal, S, { classId: ids.klass, status: "published" });
  await assert.rejects(decide(principal, again.id, "return", "Late change"), says(409, /Reopen them first/));
  await academics.setLock(principal, S, { classId: ids.klass, status: "open" }); await assert.rejects(mark(other, ids.english, 1, 1), status(409), "unlocked, but still approved");
  await decide(principal, again.id, "return", "Late change"); await mark(other, ids.english, 23, 35);
});

test("changing the steps doesn't change what was already submitted", async () => {
  const { id } = await a.submit(other, S, { classId: ids.klass, subjectId: ids.english, confirmed: true });
  await a.saveStages(owner, S, { stages: [STAGES[1]] });
  assert.equal((await a.detail(principal, S, id)).steps, 2); assert.equal((await decide(vice, id, "approve")).status, "submitted"); await decide(principal, id, "approve");
  await a.saveStages(owner, S, { stages: STAGES });
});

test("courses follow the same steps, and registration waits too", async () => {
  await f.access.setModule(owner, S, "programmes", { enabled: true }); const p = f.programmes;
  await academics.setBands(owner, S, { bands: [{ grade: "A", minScore: 50, points: 5 }, { grade: "F", minScore: 0, points: 0 }] });
  const course = await p.saveCourse(owner, S, "", { code: "PHY 101", title: "Mechanics", units: 3, departmentId: ids.science }), o = await p.openOffering(owner, S, { courseId: course.id, lecturerId: teacher.id });
  await p.registerFor(registrar, S, o.id, { studentIds: [ids.ada] });
  await p.saveScores(teacher, S, o.id, { entries: [{ studentId: ids.ada, componentId: ids.ca, score: 30 }] });
  await assert.rejects(p.setStatus(principal, S, o.id, { status: "published" }), says(409, /approved yet/));
  await assert.rejects(raw(principal, sql`UPDATE gradepath.course_offerings SET status = 'published' WHERE id = ${o.id}`), e => rule(e) === "results_not_approved");
  const { id } = await a.submit(teacher, S, { offeringId: o.id });
  await assert.rejects(p.saveScores(teacher, S, o.id, { entries: [{ studentId: ids.ada, componentId: ids.ca, score: 40 }] }), status(409));
  await assert.rejects(p.registerFor(registrar, S, o.id, { studentIds: [ids.bola] }), status(409), "the registrar can't see the submission, but it still holds");
  assert.equal((await p.sheet(teacher, S, o.id)).approval.waitingFor, "Head of department");
  await assert.rejects(decide(artsHod, id, "approve"), e => [403, 404].includes(e.status)); await decide(hod, id, "approve"); await decide(principal, id, "approve");
  assert.equal((await p.setStatus(principal, S, o.id, { status: "published" })).students, 1); await assert.rejects(decide(principal, id, "return", "No"), status(409));
  await f.access.setModule(owner, S, "programmes", { enabled: false }); assert.ok(!(await a.list(owner, S)).items.some(i => i.kind === "course")); await f.access.setModule(owner, S, "programmes", { enabled: true });
});

test("someone who submitted or approved results can still close their account", async () => {
  await pg.query("DELETE FROM gradepath.users WHERE id = ANY($1)", [[teacher.id, hod.id]]);
  const item = (await a.list(principal, S)).items.find(i => i.name === "PHY 101"); assert.equal(item.submittedBy, "A former member of staff"); assert.equal(item.status, "approved");
  assert.equal((await a.detail(principal, S, item.id)).history[0].by, "A former member of staff");
});
