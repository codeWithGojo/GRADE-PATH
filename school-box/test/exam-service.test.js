import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { openDatabase } from "../src/db.js";
import { createExamService, checkPin, hashPin } from "../src/exam-service.js";

const require = createRequire(import.meta.url);
const content = require("../../bank-content.js");
const MIN = 60_000;

function setup(path, startAt = 1_800_000_000_000) {
  const box = openDatabase(path);
  let now = startAt;
  const clock = { now: () => now, advance: ms => { now += ms; } };
  const service = createExamService({ ...box, schoolId: "school-1", clock: clock.now });
  return { box, clock, service };
}
const subjectIds = name => content.questions.filter(q => q.subject === name && q.type === "objective").map(q => q.id);
const jamb = () => ["Use of English", "Mathematics", "Physics", "Chemistry"].map(name => ({ name, questionIds: subjectIds(name) }));

test("PINs are hashed, not stored", () => {
  const stored = hashPin("4821");
  assert.ok(!stored.includes("4821"));
  assert.equal(checkPin("4821", stored), true);
  assert.equal(checkPin("1111", stored), false);
  assert.equal(checkPin("4821", "garbage"), false);
});

test("students sign in, get their own question order, and never see the answer key", () => {
  const { box, service } = setup();
  try {
    service.addQuestions(content.questions, content.passages);
    const ada = service.addStudent({ loginId: "ss3-001", pin: "4821", name: "Ada" });
    const bayo = service.addStudent({ loginId: "SS3-002", pin: "1357", name: "Bayo" });
    assert.throws(() => service.addStudent({ loginId: "x", pin: "12", name: "Bad" }), /Login IDs/);
    assert.throws(() => service.login("SS3-001", "0000"), /Check your login ID and PIN/);
    assert.equal(service.login("ss3-001", "4821").id, ada, "login IDs are case-insensitive");

    const exam = service.createExam({ title: "SS3 Mock 1", subjects: jamb() });
    assert.throws(() => service.startSession(exam, ada, "dev-a"), /isn't open yet/);
    service.setExamStatus(exam, "open");
    const a = service.startSession(exam, ada, "dev-a");
    const b = service.startSession(exam, bayo, "dev-b");
    assert.equal(a.remainingMs, 120 * MIN);
    assert.notDeepEqual(a.subjects[1].questionIds, b.subjects[1].questionIds, "shuffled per student");
    assert.deepEqual([...a.subjects[1].questionIds].sort(), [...b.subjects[1].questionIds].sort(), "same questions");
    for (const q of a.questions) {
      assert.equal(q.answer, undefined);
      assert.equal(q.explanation, undefined);
      assert.match(q.source, /GradePath/);
    }
    assert.throws(() => service.createExam({ title: "Bad", subjects: jamb().slice(0, 3) }), /four subjects/);
  } finally { box.close(); }
});

test("one session per student: refresh resumes, another device is refused until reset", () => {
  const { box, clock, service } = setup();
  try {
    service.addQuestions(content.questions, content.passages);
    const ada = service.addStudent({ loginId: "SS3-001", pin: "4821", name: "Ada" });
    const exam = service.createExam({ title: "Mock", subjects: jamb(), status: "open" });
    const first = service.startSession(exam, ada, "phone-1");
    const q = first.subjects[0].questionIds[0];
    service.answer(first.sessionId, ada, q, 2);
    clock.advance(5000);
    const again = service.startSession(exam, ada, "phone-1");
    assert.equal(again.sessionId, first.sessionId);
    assert.equal(again.answers[q], 2);
    assert.equal(again.remainingMs, 120 * MIN - 5000);
    assert.throws(() => service.startSession(exam, ada, "phone-2"), /another device/);
    service.resetLogin(exam, ada);
    assert.equal(service.startSession(exam, ada, "phone-2").sessionId, first.sessionId);
    assert.throws(() => service.startSession(exam, ada, "phone-1"), /another device/, "the new device now owns the session");
  } finally { box.close(); }
});

test("power cut: answers on disk survive and the outage is not charged", () => {
  const dir = mkdtempSync(join(tmpdir(), "schoolbox-"));
  const path = join(dir, "box.sqlite");
  try {
    let { box, clock, service } = setup(path);
    service.addQuestions(content.questions, content.passages);
    const ada = service.addStudent({ loginId: "SS3-001", pin: "4821", name: "Ada" });
    const exam = service.createExam({ title: "Mock", subjects: jamb(), status: "open" });
    const session = service.startSession(exam, ada, "lab-pc-4");
    const ids = session.subjects[1].questionIds;
    service.answer(session.sessionId, ada, ids[0], 1);
    service.answer(session.sessionId, ada, ids[1], 3);
    clock.advance(10 * MIN);
    service.answer(session.sessionId, ada, ids[2], 0);
    service.heartbeat();
    box.close(); // the generator dies

    const restarted = setup(path, clock.now() + 40 * MIN); // power returns 40 minutes later: a new process boots
    const resumed = restarted.service.startSession(exam, ada, "lab-pc-4");
    assert.deepEqual([resumed.answers[ids[0]], resumed.answers[ids[1]], resumed.answers[ids[2]]], [1, 3, 0]);
    assert.equal(resumed.remainingMs, 110 * MIN, "the 10 minutes worked are charged; the 40-minute outage is not");
    restarted.box.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("submission scores out of 400, writes the outbox, ranks with ties, and blocks late answers", () => {
  const { box, clock, service } = setup();
  try {
    service.addQuestions(content.questions, content.passages);
    const key = Object.fromEntries(content.questions.filter(q => q.type === "objective").map(q => [q.id, q.answer]));
    const exam = service.createExam({ title: "Mock", subjects: jamb(), status: "open" });
    const people = ["Ada", "Bayo", "Chi", "Dayo"].map((name, i) => ({ name, id: service.addStudent({ loginId: "SS3-00" + (i + 1), pin: "1234", name }) }));
    const sessions = people.map(p => ({ ...p, s: service.startSession(exam, p.id, "dev-" + p.name) }));
    // Ada answers everything right; Bayo and Chi answer Use of English right only (a tie); Dayo answers nothing.
    for (const { id, name, s } of sessions) {
      const targets = name === "Ada" ? s.subjects.flatMap(x => x.questionIds) : name === "Dayo" ? [] : s.subjects[0].questionIds;
      for (const q of targets) service.answer(s.sessionId, id, q, key[q]);
    }
    const ada = sessions[0];
    const done = service.submit(ada.s.sessionId, ada.id);
    assert.equal(done.status, "submitted");
    assert.deepEqual([done.score, done.maxScore], [400, 400]);
    assert.throws(() => service.answer(ada.s.sessionId, ada.id, ada.s.subjects[0].questionIds[0], 0), /submitted/);
    assert.throws(() => service.startSession(exam, ada.id, "dev-Ada"), /already submitted/);
    for (const p of sessions.slice(1, 3)) service.submit(p.s.sessionId, p.id);
    // Dayo runs out of time: the next request auto-submits.
    clock.advance(121 * MIN);
    const dayo = sessions[3];
    const late = service.answer(dayo.s.sessionId, dayo.id, dayo.s.subjects[0].questionIds[0], 0);
    assert.equal(late.status, "submitted", "the first request after time is up submits the exam");
    assert.equal(late.score, 0, "and the late answer is not counted");
    assert.equal(box.db.select().from(box.schema.outbox).all().length, 4, "one outbox entry per result");
    const ranking = service.results(exam);
    assert.deepEqual(ranking.map(r => [r.name, r.score, r.position]), [["Ada", 400, 1], ["Bayo", 100, 2], ["Chi", 100, 2], ["Dayo", 0, 4]]);
  } finally { box.close(); }
});

test("answers are validated", () => {
  const { box, service } = setup();
  try {
    service.addQuestions(content.questions, content.passages);
    const ada = service.addStudent({ loginId: "SS3-001", pin: "4821", name: "Ada" });
    const exam = service.createExam({ title: "Mock", subjects: jamb(), status: "open" });
    const s = service.startSession(exam, ada, "d");
    assert.throws(() => service.answer(s.sessionId, ada, "not-in-exam", 0), /isn't in your exam/);
    assert.throws(() => service.answer(s.sessionId, ada, s.subjects[0].questionIds[0], 9), /Choose an option/);
    assert.throws(() => service.answer(s.sessionId, "someone-else", s.subjects[0].questionIds[0], 0), /Session not found/);
    const q = s.subjects[0].questionIds[0];
    service.answer(s.sessionId, ada, q, 1);
    service.answer(s.sessionId, ada, q, null);
    assert.equal(service.startSession(exam, ada, "d").answers[q], undefined, "cleared answers are removed");
    assert.throws(() => service.addQuestions([{ id: "bad", subject: "X", topic: "Y", stem: "?" }]), /Question bad/);
  } finally { box.close(); }
});

test("the clock keeps running for a student who stops clicking", () => {
  const { box, clock, service } = setup();
  try {
    service.addQuestions(content.questions, content.passages);
    const ada = service.addStudent({ loginId: "SS3-001", pin: "4821", name: "Ada" });
    const exam = service.createExam({ title: "Mock", subjects: jamb(), status: "open" });
    service.startSession(exam, ada, "d");
    clock.advance(25 * MIN);
    service.heartbeat();
    assert.equal(service.startSession(exam, ada, "d").remainingMs, 95 * MIN);
  } finally { box.close(); }
});

test("outage overlap arithmetic", async () => {
  const { overlap } = await import("../src/exam-service.js");
  assert.equal(overlap([[10, 20]], 0, 30), 10);
  assert.equal(overlap([[10, 20]], 15, 30), 5);
  assert.equal(overlap([[10, 20], [25, 40]], 0, 30), 15);
  assert.equal(overlap([[10, 20]], 20, 30), 0);
  assert.equal(overlap([], 0, 30), 0);
});

test("passages travel with their questions and students see their exams", () => {
  const { box, service } = setup();
  try {
    assert.throws(() => service.addQuestions(content.questions), /passage p-market is missing/);
    service.addQuestions(content.questions, content.passages);
    const ada = service.addStudent({ loginId: "SS3-001", pin: "4821", name: "Ada" });
    const draft = service.createExam({ title: "Draft", subjects: jamb() });
    const open = service.createExam({ title: "Open mock", subjects: jamb(), status: "open" });
    assert.deepEqual(service.examsFor(ada).map(e => e.title), ["Open mock"]);
    const s = service.startSession(open, ada, "d");
    const withPassage = s.questions.find(q => q.passage);
    assert.equal(withPassage.passage.title, "Passage: The Saturday market");
    service.setExamStatus(open, "closed");
    assert.deepEqual(service.examsFor(ada).map(e => [e.title, e.session]), [["Open mock", "active"]], "started exams stay listed to resume");
    void draft;
  } finally { box.close(); }
});

test("results show each subject's mark; corrections show every question, for staff now and students after close", () => {
  const { box, service } = setup();
  try {
    service.addQuestions(content.questions, content.passages);
    const ada = service.addStudent({ loginId: "SS3-001", pin: "4821", name: "Ada" });
    const bayo = service.addStudent({ loginId: "SS3-002", pin: "4822", name: "Bayo" });
    const exam = service.createExam({ title: "Mock", subjects: jamb(), status: "open" });
    const a = service.startSession(exam, ada, "d1");
    const b = service.startSession(exam, bayo, "d2");
    const key = id => content.questions.find(q => q.id === id).answer;
    // Ada: every English question right, first maths question wrong, the rest skipped.
    const english = a.subjects[0].questionIds, maths = a.subjects[1].questionIds;
    for (const id of english) service.answer(a.sessionId, ada, id, key(id));
    service.answer(a.sessionId, ada, maths[0], (key(maths[0]) + 1) % 4);
    service.submit(a.sessionId, ada);

    const [top] = service.results(exam);
    assert.equal(top.name, "Ada");
    assert.deepEqual(top.subjects.map(s => [s.name, s.score, s.correct, s.answered]),
      [["Use of English", 100, english.length, english.length], ["Mathematics", 0, 0, 1], ["Physics", 0, 0, 0], ["Chemistry", 0, 0, 0]]);
    assert.equal(top.subjects.reduce((sum, s) => sum + s.score, 0), top.score, "subject marks add up to the total");

    const paper = service.corrections(exam, ada);
    assert.equal(paper.score, 100);
    const m = paper.subjects[1].questions[0];
    assert.deepEqual([m.number, m.correct, m.given, m.answer], [1, false, (key(maths[0]) + 1) % 4, key(maths[0])]);
    assert.ok(m.stem && m.options.length >= 4, "the question itself is shown");
    assert.equal(typeof m.explanation, "string");
    assert.equal(paper.subjects[2].questions[0].given, null, "skipped questions are marked as not answered");

    assert.throws(() => service.corrections(exam, bayo), /hasn't submitted/, "no corrections for a paper still being written");
    assert.throws(() => service.corrections(exam, ada, { asStudent: true }), /closes the exam/, "students wait until the exam closes");
    assert.equal(service.examsFor(ada).find(e => e.id === exam).corrections, false);

    service.closeExam(exam);
    assert.equal(service.corrections(exam, ada, { asStudent: true }).subjects[0].questions.every(q => q.correct), true);
    assert.equal(service.examsFor(ada).find(e => e.id === exam).corrections, true);
    assert.equal(service.corrections(exam, bayo, { asStudent: true }).score, 0, "closing submits Bayo's blank paper, which he can then review");
    void b;
  } finally { box.close(); }
});
