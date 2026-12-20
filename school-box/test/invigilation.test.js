import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { openDatabase } from "../src/db.js";
import { createExamService, merge, overlap } from "../src/exam-service.js";

const require = createRequire(import.meta.url);
const content = require("../../bank-content.js");
const MIN = 60_000;
const ids = name => content.questions.filter(q => q.subject === name && q.type === "objective").map(q => q.id);
const jamb = () => ["Use of English", "Mathematics", "Physics", "Chemistry"].map(name => ({ name, questionIds: ids(name) }));

function room() {
  const box = openDatabase();
  let now = 1_800_000_000_000;
  const clock = { now: () => now, advance: ms => { now += ms; } };
  const service = createExamService({ ...box, schoolId: "school-1", clock: clock.now });
  service.addQuestions(content.questions, content.passages);
  const invigilator = service.addStaff({ loginId: "INV-1", pin: "246810", name: "Mr Bello", role: "invigilator" });
  const exam = service.createExam({ title: "SS3 Mock", subjects: jamb(), status: "open" });
  const kids = ["Ada", "Bayo", "Chi"].map((name, i) => service.addStudent({ loginId: "SS3-00" + (i + 1), pin: "1234", name }));
  const sessions = kids.map((id, i) => service.startSession(exam, id, "dev-" + i));
  return { box, clock, service, invigilator, exam, kids, sessions };
}
const remaining = (r, i) => r.service.liveView(r.exam).students.find(s => s.studentId === r.kids[i]).remainingMs;

test("window arithmetic merges overlaps so nothing is refunded twice", () => {
  assert.deepEqual(merge([[10, 20], [15, 30], [40, 50], [5, 5]]), [[10, 30], [40, 50]]);
  assert.equal(overlap([[10, 20], [15, 30]], 0, 100), 20);
});

test("staff sign in with roles; PIN rules are stricter than for students", () => {
  const r = room();
  try {
    assert.equal(r.service.staffLogin("inv-1", "246810").role, "invigilator");
    assert.throws(() => r.service.staffLogin("INV-1", "000000"), /staff ID and PIN/);
    assert.throws(() => r.service.addStaff({ loginId: "T-1", pin: "1234", name: "T", role: "teacher" }), /6–8 digits/);
    assert.throws(() => r.service.addStaff({ loginId: "T-1", pin: "123456", name: "T", role: "owner" }), /admin, teacher or invigilator/);
  } finally { r.box.close(); }
});

test("pausing the exam stops every clock and blocks answers; resuming continues exactly", () => {
  const r = room();
  try {
    r.clock.advance(10 * MIN);
    r.service.pauseExam(r.exam, r.invigilator);
    r.clock.advance(15 * MIN); // e.g. a fire drill
    assert.equal(remaining(r, 0), 110 * MIN, "the pause is not charged");
    const q = r.sessions[0].subjects[0].questionIds[0];
    assert.throws(() => r.service.answer(r.sessions[0].sessionId, r.kids[0], q, 1), /paused/);
    assert.equal(r.service.startSession(r.exam, r.kids[0], "dev-0").paused, true);
    r.service.resumeExam(r.exam, r.invigilator);
    r.clock.advance(5 * MIN);
    assert.equal(remaining(r, 0), 105 * MIN);
    r.service.answer(r.sessions[0].sessionId, r.kids[0], q, 1);
    assert.deepEqual(r.service.changes().map(c => c.action).reverse(), ["exam.pause", "exam.resume"]);
  } finally { r.box.close(); }
});

test("one student can be paused and given extra time; extending everyone works too", () => {
  const r = room();
  try {
    r.clock.advance(20 * MIN);
    r.service.pauseStudent(r.exam, r.kids[1], r.invigilator); // Bayo feels unwell
    r.clock.advance(10 * MIN);
    r.service.resumeStudent(r.exam, r.kids[1], r.invigilator);
    assert.equal(remaining(r, 0), 90 * MIN);
    assert.equal(remaining(r, 1), 100 * MIN, "only Bayo's clock stopped");
    r.service.extend(r.exam, r.kids[2], 15, r.invigilator); // Chi has an extra-time arrangement
    assert.equal(remaining(r, 2), 105 * MIN);
    r.service.extend(r.exam, null, 5, r.invigilator);
    assert.deepEqual([0, 1, 2].map(i => remaining(r, i) / MIN), [95, 105, 110]);
    const chi = r.service.liveView(r.exam).students.find(s => s.name === "Chi");
    assert.equal(chi.extraMinutes, 20);
    assert.throws(() => r.service.extend(r.exam, null, 0, r.invigilator), /1–120 minutes/);
  } finally { r.box.close(); }
});

test("live view shows who is online, where they are, answers and screen-exit warnings", () => {
  const r = room();
  try {
    const [ada, bayo] = r.sessions;
    r.service.answer(ada.sessionId, r.kids[0], ada.subjects[0].questionIds[0], 2);
    r.service.reportActivity(ada.sessionId, r.kids[0], { position: "1:4" });
    r.service.reportActivity(bayo.sessionId, r.kids[1], { position: "0:1", left: true });
    r.service.reportActivity(bayo.sessionId, r.kids[1], { position: "0:2", left: true });
    r.clock.advance(20_000);
    r.service.reportActivity(ada.sessionId, r.kids[0], { position: "1:5" });
    r.clock.advance(15_000);
    const live = r.service.liveView(r.exam);
    const row = name => live.students.find(s => s.name === name);
    assert.deepEqual([row("Ada").online, row("Ada").position, row("Ada").answered], [true, "1:5", 1]);
    assert.equal(row("Ada").positionLabel, "Mathematics · Q5");
    assert.deepEqual([row("Bayo").online, row("Bayo").warnings], [false, 2], "silent for 35 s: shown offline");
    assert.equal(row("Ada").total, jamb().reduce((n, s) => n + s.questionIds.length, 0));
  } finally { r.box.close(); }
});

test("closing the exam submits every open paper and late joiners are refused", () => {
  const r = room();
  try {
    const ada = r.sessions[0];
    r.service.answer(ada.sessionId, r.kids[0], ada.subjects[0].questionIds[0], 0);
    r.service.closeExam(r.exam, r.invigilator);
    const live = r.service.liveView(r.exam);
    assert.ok(live.students.every(s => s.status === "submitted"));
    assert.equal(r.service.results(r.exam).length, 3);
    const late = r.service.addStudent({ loginId: "SS3-099", pin: "1234", name: "Late" });
    assert.throws(() => r.service.startSession(r.exam, late, "d"), /has closed/);
    assert.equal(r.box.db.select().from(r.box.schema.outbox).all().length, 3);
  } finally { r.box.close(); }
});

test("templates build exams from the bank with their rules", () => {
  const r = room();
  try {
    assert.ok(r.service.subjectSummary().find(s => s.subject === "Mathematics").count > 5);
    assert.throws(() => r.service.createExamFromBank({ title: "X", template: "jamb", subjectNames: ["Mathematics", "Physics", "Chemistry", "Biology"] }), /must include Use of English/);
    assert.throws(() => r.service.createExamFromBank({ title: "X", template: "jamb", subjectNames: ["Use of English", "Physics"] }), /needs Use of English and at least 3 other subjects/);
    assert.throws(() => r.service.createExamFromBank({ title: "X", template: "weekly", subjectNames: ["Geography"] }), /No questions for Geography/);
    const id = r.service.createExamFromBank({ title: "JAMB Mock 3", template: "jamb", subjectNames: ["Physics", "Use of English", "Chemistry", "Mathematics"] }, r.invigilator);
    const exam = r.service.allExams().find(e => e.id === id);
    assert.equal(exam.subjects[0].name, "Use of English", "English always comes first");
    assert.equal(exam.minutes, 120);
    const weeklyId = r.service.createExamFromBank({ title: "Week 6", template: "weekly", subjectNames: ["Physics"], minutes: 25 });
    const weekly = r.service.allExams().find(e => e.id === weeklyId);
    assert.deepEqual([weekly.minutes, weekly.subjects.length], [25, 1]);
    assert.ok(r.service.changes().some(c => c.action === "exam.create"));
  } finally { r.box.close(); }
});
