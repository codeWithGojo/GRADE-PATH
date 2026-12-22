// Phase 7: the arithmetic on its own, then the class view on PGlite with the restricted role.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { atRisk, classTrend, termAverages, topicStats } from "../server/intelligence-calc.mjs";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createDevices } from "../server/devices.mjs";
import { createAcademics } from "../server/academics.mjs";
import { createIntelligence } from "../server/intelligence.mjs";
import { migratedDatabase, ulid } from "./helpers/pglite.mjs";

const sitting = (studentId, topics) => ({ studentId, detail: { subjects: [{ name: "Mathematics", topics }] } });

test("topics: pooled across students, worst first, small samples and damaged tallies left out", () => {
  const stats = topicStats([
    sitting("a", { Algebra: { correct: 2, total: 6 }, Sets: { correct: 3, total: 3 }, Bad: { correct: 40, total: 20 } }),
    sitting("b", { Algebra: { correct: 3, total: 6 }, Geometry: { correct: 9, total: 10 } }),
    { studentId: "c", detail: {} }
  ]);
  assert.deepEqual(stats.map(t => [t.topic, t.percent, t.weak, t.students]), [["Algebra", 41.67, true, 2], ["Geometry", 90, false, 1]]);
});

const mark = (studentId, termId, componentId, score, subjectId = "m") => ({ studentId, termId, subjectId, componentId, score });

test("averages ignore half-marked subjects; risk is a low average or a fall; trend follows the group", () => {
  const averages = termAverages([
    mark("a", "t1", "ca", 30), mark("a", "t1", "ex", 40), mark("a", "t2", "ca", 20), mark("a", "t2", "ex", 35),
    mark("b", "t1", "ca", 10), mark("b", "t1", "ex", 20), mark("b", "t2", "ca", 12), mark("b", "t2", "ex", 23),
    mark("c", "t2", "ca", 5)
  ], ["ca", "ex"]);
  const students = ["a", "b", "c"].map(id => ({ id }));
  assert.deepEqual(atRisk(students, ["t1", "t2"], averages).map(s => [s.id, s.average, s.change, s.reasons]),
    [["b", 35, 5, ["low-average"]], ["a", 55, -15, ["dropping"]]]);
  assert.deepEqual(classTrend([{ id: "t1", label: "1" }, { id: "t2", label: "2" }], ["a", "b", "c"], averages).map(t => [t.average, t.students, t.change]),
    [[50, 2, null], [45, 2, -5]]);
});

const owner = { id: "u-owner", email: "u-owner@example.com" };
const form = { id: "u-form", email: "u-form@example.com" };
const other = { id: "u-other", email: "u-other@example.com" };
const rival = { id: "u-rival", email: "u-rival@example.com" };
let intelligence, school, bravo, klass;

before(async () => {
  const { db } = await migratedDatabase({ users: ["u-owner", "u-form", "u-other", "u-rival"] });
  const tenancy = createTenancy(db);
  const core = createSchoolCore(tenancy), devices = createDevices(tenancy), academics = createAcademics(tenancy);
  intelligence = createIntelligence(tenancy);
  school = await tenancy.createSchool(owner, { name: "Unity College", slug: "unity" });
  bravo = await tenancy.createSchool(rival, { name: "Bravo", slug: "bravo" });
  for (const person of [form, other]) {
    const { token } = await core.invite(owner, school.id, { email: person.email, role: "teacher" });
    await core.acceptInvite(person, { token });
  }
  const session = await core.addSession(owner, school.id, { name: "2026/2027" });
  const term = await core.addTerm(owner, school.id, { sessionId: session.id, number: 1 });
  await core.setCurrentTerm(owner, school.id, term.id);
  klass = await core.addClass(owner, school.id, { name: "SS2 Gold", level: "SS2", formTeacherId: form.id });
  const maths = await core.addSubject(owner, school.id, { name: "Mathematics" });
  await core.setClassSubjects(owner, school.id, klass.id, { subjects: [{ subjectId: maths.id }] });
  const [ada] = (await core.addStudents(owner, school.id, { students: [{ admissionNo: "U/001", fullName: "Ada Obi", className: "SS2 Gold" }] })).students;
  const [exam] = await academics.setComponents(owner, school.id, { components: [{ name: "Exam", maxScore: 100 }] });
  await academics.saveScores(owner, school.id, { classId: klass.id, subjectId: maths.id, entries: [{ studentId: ada.id, componentId: exam.id, score: 30 }] });
  const { code } = await devices.issue(owner, school.id, { name: "Lab" });
  const { secret } = await devices.register({ code });
  await devices.sync(secret, { batchId: ulid(9000), results: [{ id: ulid(1), examId: "W1", examTitle: "Week 1", template: "weekly", studentRef: "b1",
    studentLoginId: "U-001", studentName: "Ada Obi", className: "SS2 Gold", score: 0, maxScore: 100, submittedAt: Date.now() - 1000, studentCloudId: ada.id,
    detail: { subjects: [{ name: "Mathematics", correct: 3, total: 12, topics: { Algebra: { correct: 3, total: 12 } } }] } }] });
});

test("class insights come from synced School Box answers and entered marks", async () => {
  const view = await intelligence.classInsights(form, school.id, { classId: klass.id });
  assert.deepEqual(view.topics.map(t => [t.topic, t.percent, t.weak]), [["Algebra", 25, true]]);
  assert.deepEqual(view.atRisk.map(s => [s.fullName, s.average, s.reasons]), [["Ada Obi", 30, ["low-average"]]]);
  assert.deepEqual([view.assessed, view.classSize, view.topicsFrom, view.trend.length], [1, 1, "all", 1]);
});

test("only the form teacher and admins, and never another school", async () => {
  assert.ok(await intelligence.classInsights(owner, school.id, { classId: klass.id }));
  await assert.rejects(intelligence.classInsights(other, school.id, { classId: klass.id }), { status: 403 });
  await assert.rejects(intelligence.classInsights(rival, school.id, { classId: klass.id }), { status: 403 });
  await assert.rejects(intelligence.classInsights(rival, bravo.id, { classId: klass.id }), { status: 404 });
});
