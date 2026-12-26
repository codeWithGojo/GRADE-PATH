// Putting an exam backup back: the exam as it was, nothing lost on the way, and bad files refused before anything changes.
import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createController } from "../src/controller.js";
import { Database } from "../src/sqlite.js";
import { isDamaged, putExamCopyBack } from "../src/exam-restore.js";

const MIN = 60_000;
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "schoolbox-restore-")), time = { now: Date.UTC(2027, 0, 10, 9) }, opened = [];
  const open = (name = "box", options = {}) => {
    const box = createController({ databasePath: join(dir, name + ".sqlite"), port: 0, host: "127.0.0.1", interfaces: {}, withQuestionPack: false, autoSync: false, clock: () => time.now, ...options });
    opened.push(box); return box;
  };
  t.after(async () => { for (const box of opened) await box.close().catch(() => {}); rmSync(dir, { recursive: true, force: true }); });
  return { dir, time, open, usb: join(dir, "usb") };
}
/* One open exam with two questions and one student writing it. */
function sit(box) {
  const s = box.service;
  if (!s.staffCount()) box.createAdmin({ loginId: "ADMIN-1", pin: "482916", name: "Mrs Okafor" });
  s.addQuestions(["q1", "q2"].map(id => ({ id, subject: "Biology", topic: "Cells", type: "objective", stem: "Question " + id + "?", options: ["A", "B", "C", "D"], answer: 0, explanation: "Because." })));
  const examId = s.createExam({ title: "Biology test", template: "term", minutes: 60, subjects: [{ name: "Biology", questionIds: ["q1", "q2"] }], status: "open" });
  const studentId = s.addStudent({ loginId: "STU-1", pin: "123456", name: "Ada Obi", className: "SS3" });
  return { examId, studentId, paper: s.startSession(examId, studentId, "device-0001") };
}
const again = (box, { examId, studentId }) => box.service.startSession(examId, studentId, "device-0001");

test("time while the exam server is stopped from the window isn't charged to students", async t => {
  const { open, time } = setup(t), box = open(), exam = sit(box);
  await box.start(); time.now += 10 * MIN; await box.stop();
  time.now += 30 * MIN; await box.start();
  assert.equal(again(box, exam).remainingMs, 50 * MIN);
});

test("a backup puts a half-written exam back on another computer, with the time that was left", async t => {
  const { dir, time, open, usb } = setup(t), first = open(), exam = sit(first);
  await first.start();
  time.now += 10 * MIN;
  first.service.answer(exam.paper.sessionId, exam.studentId, "q1", 0);
  first.service.heartbeat();
  const file = (await first.backupNow(usb)).backup.last.file; // then the first computer dies
  time.now += 45 * MIN;

  const spare = open("spare");
  assert.equal(spare.status().needsAdmin, true, "a new computer with nothing on it");
  const seen = spare.checkCopy(file);
  assert.deepEqual([seen.exams, seen.students, seen.submitted, seen.writing, seen.here.exams], [1, 1, 0, 1, 0]);
  assert.equal(spare.status().needsAdmin, true, "looking changes nothing");
  const done = await spare.restore(file);
  assert.equal(done.writing, 1);
  time.now += 5 * MIN; // before someone starts the server
  assert.equal((await spare.start()).needsAdmin, false);
  const paper = again(spare, exam);
  assert.deepEqual([paper.answers, paper.remainingMs], [{ q1: 0 }, 50 * MIN]);
  assert.equal(spare.service.staffLogin("ADMIN-1", "482916").name, "Mrs Okafor");
  assert.equal(spare.service.submit(paper.sessionId, exam.studentId).status, "submitted");
  assert.equal(spare.service.changes()[0].action, "backup.restore");
  assert.deepEqual(readdirSync(dir).filter(name => /\.(new|checking)/.test(name)), [], "no half-made files left");
});

test("the exams that were in use are kept whole and can be put back again", async t => {
  const { open, usb } = setup(t), box = open(), exam = sit(box);
  const file = (await box.backupNow(usb)).backup.last.file;
  box.service.answer(exam.paper.sessionId, exam.studentId, "q2", 3);
  const { kept } = await box.restore(file);
  assert.deepEqual(again(box, exam).answers, {});
  await box.restore(kept);
  assert.deepEqual(again(box, exam).answers, { q2: 3 });
  assert.equal(readFileSync(kept).length > 0, true);
});

test("refused files change nothing: not a backup, damaged, cut short, newer, still in use, or the server is running", async t => {
  const { dir, open, usb } = setup(t), box = open(), exam = sit(box);
  box.service.answer(exam.paper.sessionId, exam.studentId, "q1", 2);
  const good = (await box.backupNow(usb)).backup.last.file, make = (name, change) => { const path = join(dir, name); copyFileSync(good, path); change(path); return path; };
  const newer = path => { const db = new Database(path); db.prepare("INSERT INTO __drizzle_migrations (hash, created_at) VALUES ('x', 9999999999999)").run(); db.close(); };
  const other = path => { const db = new Database(path); db.exec("DROP TABLE sessions"); db.close(); };
  const garble = path => { const bytes = readFileSync(path); for (let at = 8192; at < bytes.length; at += 4096) bytes.fill(0xAB, at, at + 2048); writeFileSync(path, bytes); };
  for (const [file, why] of [
    [make("text.sqlite", path => writeFileSync(path, "hello, not a database at all")), /isn't a School Box exam backup/],
    [make("empty.sqlite", path => writeFileSync(path, "")), /isn't a School Box exam backup/],
    [make("garbled.sqlite", garble), /isn't a School Box exam backup, or it is damaged/],
    [make("short.sqlite", path => truncateSync(path, 40960)), /damaged/],
    [make("other.sqlite", other), /isn't a School Box exam backup/],
    [make("newer.sqlite", newer), /newer School Box/],
    [make("busy.sqlite", path => writeFileSync(path + "-wal", "changes not in the file yet")), /still in use/],
    [join(dir, "missing.sqlite"), /couldn't be read/]
  ]) {
    assert.throws(() => box.checkCopy(file), why);
    await assert.rejects(box.restore(file), why);
    assert.deepEqual(again(box, exam).answers, { q1: 2 }, file);
  }
  assert.equal(existsSync(join(dir, "exam-copies")), false);
  await box.start();
  assert.throws(() => box.checkCopy(good), /Stop the exam server first/);
  assert.throws(() => box.restore(good), /Stop the exam server first/);
});

test("this computer keeps its own link, and another school's exams are refused", async t => {
  const { dir, open, usb } = setup(t);
  const link = (secret, id, name) => ({ secret, secretProtected: true, url: "https://example.test", deviceId: "d-" + id, school: { id, name } });
  const cloud = { protect: text => "here:" + text, unprotect: text => { if (!text.startsWith("here:")) throw new Error("locked to another computer"); return text.slice(5); } };
  const box = open("box", { cloud }), exam = sit(box);
  box.service.saveSetting("cloud", link("there:a", "s1", "Unity College")); box.service.saveSetting("assistant-key", { value: "there:key" });
  await box.backupNow(usb);
  const file = (await box.backupNow(join(usb, "second"))).backup.last.file; // the first folder is saved in it

  const fresh = open("fresh", { cloud });
  await fresh.restore(file);
  assert.equal(fresh.cloud.status().linked, false, "a link locked to the old computer can't work here, so it asks to be linked again");
  assert.equal(fresh.assistant.status().keySaved, false);

  const mine = open("mine", { cloud });
  mine.service.saveSetting("cloud", link("here:b", "s1", "Unity College")); mine.service.saveSetting("theme", "dark");
  await mine.restore(file);
  assert.deepEqual([mine.service.setting("cloud").secret, mine.service.setting("theme"), mine.status().backup.folder], ["here:b", "dark", usb]);
  assert.equal(again(mine, exam).status, "active");

  const other = open("other", { cloud });
  other.service.saveSetting("cloud", link("here:c", "s2", "Hope Academy"));
  await assert.rejects(other.restore(file), /belongs to Unity College, but this computer is linked to Hope Academy/);
  assert.equal(other.service.allExams().length, 0);
});

test("a read-only backup works, and what is written afterwards is saved", async t => {
  const { open, usb } = setup(t), box = open(), exam = sit(box);
  const file = (await box.backupNow(usb)).backup.last.file;
  chmodSync(file, 0o444);
  await box.restore(file);
  box.service.answer(exam.paper.sessionId, exam.studentId, "q1", 1);
  assert.deepEqual(again(box, exam).answers, { q1: 1 });
  chmodSync(file, 0o666);
});

test("exams that can't be read at all can still be replaced, and the damaged file is kept", async t => {
  const { dir, open, usb } = setup(t), box = open(), exam = sit(box);
  const file = (await box.backupNow(usb)).backup.last.file, databasePath = join(dir, "broken.sqlite");
  writeFileSync(databasePath, "x".repeat(20_000));
  assert.throws(() => open("broken"), error => isDamaged(error));
  assert.equal(isDamaged(new Error("port in use")), false);
  const { kept } = await putExamCopyBack({ databasePath, file });
  assert.equal(readFileSync(kept, "utf8").startsWith("xxx"), true);
  assert.equal(again(open("broken"), exam).status, "active");
});

test("if the last step fails, the exams that were here stay in use", async t => {
  const { dir, open, usb } = setup(t), box = open(), exam = sit(box);
  const file = (await box.backupNow(usb)).backup.last.file;
  box.service.answer(exam.paper.sessionId, exam.studentId, "q1", 3);
  writeFileSync(join(dir, "exam-copies"), "a file where the folder should go");
  await assert.rejects(box.restore(file));
  assert.deepEqual(again(box, exam).answers, { q1: 3 });
  assert.equal((await box.start()).running, true);
});
