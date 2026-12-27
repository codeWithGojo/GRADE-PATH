// Built-in GradePath questions on a new box, and JAMB mocks where each student picks their own combination.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { openDatabase } from "../src/db.js";
import { createExamService } from "../src/exam-service.js";
import { createServer } from "../src/server.js";

const require = createRequire(import.meta.url);
const content = require("../../bank-content.js");
const objective = content.questions.filter(q => q.type === "objective");
const subjectsInPack = [...new Set(objective.map(q => q.subject))];

function box({ pack = true } = {}) {
  const db = openDatabase();
  const service = createExamService({ ...db, schoolId: "school-1", clock: () => 1_800_000_000_000 });
  if (pack) service.loadQuestionPack(content);
  const kid = service.addStudent({ loginId: "SS3-001", pin: "1234", name: "Ada" });
  return { db, service, kid };
}

test("a new box offers GradePath's questions with no import, and reloading the pack adds no duplicates", () => {
  const { db, service } = box();
  try {
    const summary = service.subjectSummary();
    assert.deepEqual(summary.map(s => s.subject).sort(), [...subjectsInPack].sort());
    assert.ok(summary.find(s => s.subject === "Use of English").count >= 10);
    const total = summary.reduce((sum, s) => sum + s.count, 0);
    assert.equal(total, objective.length);
    service.loadQuestionPack(content);
    assert.equal(service.subjectSummary().reduce((sum, s) => sum + s.count, 0), total, "loading twice updates, never duplicates");
    const row = db.sqlite.prepare("select school_id from questions limit 1").get();
    assert.equal(row.school_id, null, "pack questions are not the school's own");
  } finally { db.close(); }
});

test("JAMB mock with nothing ticked offers every subject; the student picks English + 3", () => {
  const { db, service, kid } = box();
  try {
    const examId = service.createExamFromBank({ title: "SS3 Mock", template: "jamb", subjectNames: [] });
    service.openExam(examId);
    const listed = service.examsFor(kid).find(e => e.id === examId);
    assert.equal(listed.choice.required, "Use of English");
    assert.equal(listed.choice.pick, 3);
    assert.deepEqual([...listed.choice.options].sort(), subjectsInPack.filter(s => s !== "Use of English").sort());
    assert.equal(service.allExams()[0].templateLabel, "JAMB mock");

    assert.throws(() => service.startSession(examId, kid, "dev-1"), /Choose 3 subjects to write with Use of English/);
    assert.throws(() => service.startSession(examId, kid, "dev-1", ["Physics", "Chemistry"]), /Choose 3 subjects/);
    assert.throws(() => service.startSession(examId, kid, "dev-1", ["Physics", "Chemistry", "Geography"]), /Geography isn't offered/);

    const view = service.startSession(examId, kid, "dev-1", ["Biology", "Physics", "Chemistry"]);
    assert.deepEqual(view.subjects.map(s => s.name), ["Use of English", ...listed.choice.options.filter(s => ["Biology", "Physics", "Chemistry"].includes(s))]);
    assert.equal(view.subjects[0].name, "Use of English", "English always comes first");
    const allowed = new Set(objective.filter(q => ["Use of English", "Biology", "Physics", "Chemistry"].includes(q.subject)).map(q => q.id));
    assert.ok(view.questions.every(q => allowed.has(q.id)), "only the chosen subjects' questions are sent");

    const resumed = service.startSession(examId, kid, "dev-1", ["Music", "Economics", "Mathematics"]);
    assert.deepEqual(resumed.subjects.map(s => s.name), view.subjects.map(s => s.name), "the choice can't be changed after starting");

    const done = service.submit(view.sessionId, kid);
    assert.equal(done.maxScore, 400);
  } finally { db.close(); }
});

test("a JAMB mock with exactly 4 ticked subjects stays fixed for everyone", () => {
  const { db, service, kid } = box();
  try {
    const examId = service.createExamFromBank({ title: "Fixed", template: "jamb", subjectNames: ["Mathematics", "Use of English", "Physics", "Chemistry"] });
    service.openExam(examId);
    assert.equal(service.examsFor(kid)[0].choice, null);
    const view = service.startSession(examId, kid, "dev-1");
    assert.deepEqual(view.subjects.map(s => s.name), ["Use of English", "Mathematics", "Physics", "Chemistry"]);
  } finally { db.close(); }
});

test("other templates are unchanged: the teacher picks, students don't", () => {
  const { db, service, kid } = box();
  try {
    const examId = service.createExamFromBank({ title: "Weekly", template: "weekly", subjectNames: ["Physics", "Chemistry"] });
    service.openExam(examId);
    assert.equal(service.examsFor(kid)[0].choice, null);
    assert.deepEqual(service.startSession(examId, kid, "dev-1").subjects.map(s => s.name), ["Physics", "Chemistry"]);
    assert.throws(() => service.createExamFromBank({ title: "W", template: "weekly", subjectNames: [] }), /Choose at least one subject/);
  } finally { db.close(); }
});

test("without the pack, a JAMB mock with nothing ticked explains what is missing", () => {
  const { db, service } = box({ pack: false });
  try {
    assert.throws(() => service.createExamFromBank({ title: "X", template: "jamb", subjectNames: [] }), /needs Use of English and at least 3 other subjects/);
  } finally { db.close(); }
});

test("the real box carries the syllabus question bank and says how much of it no teacher has reviewed", () => {
  const server = createServer({ withQuestionPack: true });
  const summary = server.service.subjectSummary();
  for (const subject of ["Government", "History", "Computer Studies", "Agricultural Science"]) {
    const row = summary.find(s => s.subject === subject);
    assert.ok(row?.count >= 40, subject + " can fill a JAMB paper");
    assert.ok(row.unreviewed <= row.count);
  }
  assert.ok(summary.find(s => s.subject === "Use of English").count >= 60);
  assert.equal(server.service.overview().unreviewed, summary.reduce((sum, row) => sum + row.unreviewed, 0), "the Overview gives the same number");
});

test("a question dropped from the pack leaves new exams but stays in exams already made", () => {
  const { db, service, kid } = box();
  try {
    const all = service.subjectSummary().find(s => s.subject === "Physics");
    assert.equal(all.unreviewed, objective.filter(q => q.subject === "Physics" && q.review?.status !== "reviewed").length);
    const examId = service.createExamFromBank({ title: "Before", template: "weekly", subjectNames: ["Music"] });
    service.openExam(examId);
    const music = objective.filter(q => q.subject === "Music"), before = service.startSession(examId, kid, "dev-1").questions.length;
    service.loadQuestionPack({ ...content, questions: content.questions.filter(q => q.id !== music[0].id) });
    assert.equal(service.subjectSummary().find(s => s.subject === "Music").count, music.length - 1);
    assert.equal(service.startSession(examId, kid, "dev-1").questions.length, before);
    service.loadQuestionPack(content);
    assert.equal(service.subjectSummary().find(s => s.subject === "Music").count, music.length, "it returns when the pack has it again");
  } finally { db.close(); }
});

test("starting again writes only the questions that changed, so a big bank doesn't slow the start", () => {
  let now = 1000;
  const db = openDatabase();
  try {
    const service = createExamService({ ...db, schoolId: "school-1", clock: () => now });
    service.loadQuestionPack(content);
    now = 2000;
    const [first, ...rest] = content.questions;
    service.loadQuestionPack({ ...content, questions: [{ ...first, topic: "A new topic" }, ...rest] });
    const written = db.sqlite.prepare("select id, topic, data from questions where updated_at = 2000").all();
    assert.deepEqual(written.map(row => [row.id, row.topic, JSON.parse(row.data).topic]), [[first.id, "A new topic", "A new topic"]]);
    assert.equal(db.sqlite.prepare("select count(*) n from questions").get().n, content.questions.length);
  } finally { db.close(); }
});

test("over the LAN: the real box loads the pack, the student sends their picks to /api/session/start", async () => {
  const server = createServer({ withQuestionPack: true });
  const http = await server.listen(0, "127.0.0.1");
  const base = "http://127.0.0.1:" + http.address().port;
  const call = async (path, body, token) => {
    const response = await fetch(base + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { code: response.status, data: await response.json() };
  };
  try {
    assert.ok(server.service.subjectSummary().length >= 4, "pack loaded on start");
    const examId = server.service.createExamFromBank({ title: "LAN Mock", template: "jamb", subjectNames: [] });
    server.service.openExam(examId);
    server.service.addStudent({ loginId: "SS3-002", pin: "4321", name: "Bayo" });
    const login = await call("/api/login", { loginId: "SS3-002", pin: "4321", device: "dev-abcdefgh" });
    assert.equal(login.code, 200);
    const token = login.data.token;
    const exams = await call("/api/exams", null, token);
    assert.equal(exams.data[0].choice.pick, 3);
    const missing = await call("/api/session/start", { examId }, token);
    assert.equal(missing.code, 400);
    const started = await call("/api/session/start", { examId, subjects: ["Economics", "Mathematics", "Biology"] }, token);
    assert.equal(started.code, 200);
    assert.equal(started.data.subjects.length, 4);
    assert.ok(started.data.questions.every(q => ["Use of English", "Economics", "Mathematics", "Biology"].includes(q.subject)));
  } finally { await server.close(); }
});
