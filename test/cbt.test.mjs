import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const C = require("../cbt.js");

const subjects = [
  { name: "Use of English", questionIds: ["e1", "e2"] }, { name: "Mathematics", questionIds: ["m1", "m2", "m3", "m4"] },
  { name: "Physics", questionIds: ["p1"] }, { name: "Chemistry", questionIds: ["c1", "c2"] }
];
const key = { e1: 0, e2: 1, m1: 2, m2: 0, m3: 1, m4: 3, p1: 0, c1: 1, c2: 2 };
const byId = Object.fromEntries(Object.entries(key).map(([id, answer]) => [id, { id, answer, topic: id[0] === "m" ? (id === "m1" ? "Indices" : "Algebra") : "T" }]));
const memory = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };
const T0 = 1_700_000_000_000;

test("session rules: JAMB needs four distinct subjects with questions", () => {
  assert.throws(() => C.createSession({ subjects: subjects.slice(0, 3) }), /exactly four/);
  assert.throws(() => C.createSession({ subjects: [...subjects.slice(0, 3), { name: "Physics", questionIds: ["x"] }] }), /different/);
  assert.throws(() => C.createSession({ subjects: [...subjects.slice(0, 3), { name: "Biology", questionIds: [] }] }), /at least one question/);
  const s = C.createSession({ subjects, now: T0 });
  assert.equal(s.remainingMs, 120 * 60000);
  assert.equal(C.currentId(s), "e1");
  assert.ok(C.createSession({ subjects: subjects.slice(0, 1), mode: "practice", minutes: 5, now: T0 }));
});

test("scoring scales each subject to 100 for a total out of 400", () => {
  let s = C.createSession({ subjects, now: T0 });
  const picks = { e1: 0, e2: 0, m1: 2, m2: 0, m3: 1, p1: 0, c1: 1, c2: 2 }; // e2 wrong, m4 unanswered
  for (const [sIdx, subject] of subjects.entries()) {
    subject.questionIds.forEach((id, i) => {
      s = C.goTo(s, sIdx, i, T0);
      if (id in picks) s = C.answer(s, picks[id], T0);
    });
  }
  const result = C.score(s, byId);
  assert.deepEqual(result.subjects.map(r => r.score), [50, 75, 100, 100]);
  assert.equal(result.total, 325);
  assert.equal(result.max, 400);
  assert.equal(result.answered, 8);
  assert.equal(result.questions, 9);
  assert.deepEqual(result.subjects[1].topics, { Indices: { correct: 1, total: 1 }, Algebra: { correct: 2, total: 3 } });
  assert.equal(C.score(C.createSession({ subjects, now: T0 }), byId).total, 0);
});

test("answers can be changed and cleared; flags toggle", () => {
  let s = C.createSession({ subjects, now: T0 });
  s = C.answer(s, 1, T0); s = C.answer(s, 0, T0);
  assert.equal(s.answers.e1, 0);
  s = C.answer(s, null, T0);
  assert.ok(!("e1" in s.answers));
  s = C.toggleFlag(s, T0); assert.equal(s.flags.e1, true);
  s = C.toggleFlag(s, T0); assert.ok(!s.flags.e1);
});

test("N/P navigation crosses subjects and stops at the ends", () => {
  let s = C.createSession({ subjects, now: T0 });
  s = C.step(s, -1, T0); assert.deepEqual(s.current, { s: 0, i: 0 });
  s = C.step(s, 1, T0); s = C.step(s, 1, T0); assert.deepEqual(s.current, { s: 1, i: 0 });
  s = C.step(s, -1, T0); assert.deepEqual(s.current, { s: 0, i: 1 });
  s = C.goTo(s, 3, 1, T0); s = C.step(s, 1, T0); assert.deepEqual(s.current, { s: 3, i: 1 });
  s = C.goTo(s, 9, 0, T0); assert.deepEqual(s.current, { s: 3, i: 1 }, "invalid targets ignored");
});

test("timer counts down, caps gaps and auto-submits at zero", () => {
  let s = C.createSession({ subjects, minutes: 1, now: T0 });
  s = C.tick(s, T0 + 10_000);
  assert.equal(s.remainingMs, 50_000);
  s = C.tick(s, T0 + 10_000 + 10 * 60_000); // 10-minute power cut: only MAX_GAP charged
  assert.equal(s.remainingMs, 50_000 - C.MAX_GAP_MS);
  assert.equal(s.submitted, false);
  let t = s.lastTick;
  while (!s.submitted) { t += 5_000; s = C.tick(s, t); }
  assert.equal(s.remainingMs, 0);
  assert.equal(s.autoSubmitted, true);
  const after = C.answer(s, 2, t + 1000);
  assert.deepEqual(after.answers, s.answers, "no answers after submission");
  assert.equal(C.remaining(after), 0);
  assert.equal(C.tick(s, t + 999_999), s, "submitted sessions do not change");
});

test("formatTime", () => {
  assert.equal(C.formatTime(120 * 60000), "2:00:00");
  assert.equal(C.formatTime(65_000), "1:05");
  assert.equal(C.formatTime(1), "0:01");
  assert.equal(C.formatTime(-5), "0:00");
});

test("autosave and resume after refresh restore answers, position and time", () => {
  const store = memory();
  let s = C.createSession({ subjects, now: T0 });
  s = C.goTo(s, 1, 2, T0 + 1000); s = C.answer(s, 1, T0 + 2000);
  assert.equal(C.save(store, s), true);
  const resumed = C.load(store, T0 + 2000 + 5000);
  assert.deepEqual(resumed.current, { s: 1, i: 2 });
  assert.equal(resumed.answers.m3, 1);
  assert.equal(resumed.remainingMs, s.remainingMs - 5000);
  const later = C.load(store, T0 + 3 * 3600_000); // phone died for hours
  assert.equal(later.remainingMs, s.remainingMs - C.MAX_GAP_MS);
  C.clear(store);
  assert.equal(C.load(store, T0), null);
});

test("corrupt or incompatible saves are ignored, and full storage does not throw", () => {
  const store = memory();
  store.setItem(C.STORAGE_KEY, "{not json"); assert.equal(C.load(store), null);
  store.setItem(C.STORAGE_KEY, JSON.stringify({ version: 99 })); assert.equal(C.load(store), null);
  const s = C.createSession({ subjects, now: T0 });
  store.setItem(C.STORAGE_KEY, JSON.stringify({ ...s, current: { s: 7, i: 0 } })); assert.equal(C.load(store), null);
  assert.equal(C.save({ setItem() { throw new Error("QuotaExceeded"); } }, s), false);
});

test("keyboard shortcuts", () => {
  assert.deepEqual(C.keyAction("a"), { type: "answer", index: 0 });
  assert.deepEqual(C.keyAction("D"), { type: "answer", index: 3 });
  assert.deepEqual(C.keyAction("n"), { type: "next" });
  assert.deepEqual(C.keyAction("P"), { type: "prev" });
  assert.deepEqual(C.keyAction("s"), { type: "submit" });
  assert.deepEqual(C.keyAction("f"), { type: "flag" });
  assert.equal(C.keyAction("z"), null);
  assert.equal(C.keyAction(undefined), null);
});

test("calculator evaluates safely", () => {
  assert.equal(C.calculate("2+3*4"), 14);
  assert.equal(C.calculate("(2+3)*4"), 20);
  assert.equal(C.calculate("2^3^2"), 512);
  assert.equal(C.calculate("-3^2"), -9);
  assert.equal(C.calculate("sqrt(16)+50%"), 4.5);
  assert.equal(C.calculate("√(9)×2÷3"), 2);
  assert.equal(C.calculate("0.1+0.2"), 0.3);
  assert.equal(C.calculate("1.5e2"), 150);
  for (const bad of ["", "2+", "1/0", "alert(1)", "2**3", "sqrt(-1)", "(1"]) assert.throws(() => C.calculate(bad), /Invalid/, bad);
});

test("share card says practice and shows the right headline", () => {
  const result = { total: 286, max: 400, questions: 9, subjects: [
    { name: "Use of English", score: 70, correct: 7, total: 10 }, { name: "Mathematics", score: 72, correct: 18, total: 25 },
    { name: "Physics", score: 64, correct: 16, total: 25 }, { name: "Chemistry", score: 80, correct: 20, total: 25 }] };
  const card = C.shareCard(result, { name: "  Ada  " });
  assert.equal(card.title, "My JAMB practice mock");
  assert.equal(card.headline, "286 / 400");
  assert.deepEqual(card.bars[1], { name: "Mathematics", value: 72, text: "72 / 100" });
  assert.equal(card.name, "Ada");
  assert.match(card.footer, /not an official exam result/);
  const practice = C.shareCard({ total: 50, max: 100, questions: 10, subjects: [{ name: "Physics", score: 50, correct: 5, total: 10 }] }, { mode: "practice", label: "Waves" });
  assert.equal(practice.title, "My practice set: Waves");
  assert.equal(practice.headline, "5 / 10 correct");
  assert.equal(practice.bars[0].text, "5 / 10");
  assert.match(practice.footer, /^Practice set/);
});

test("tick can run uncapped for server-side clocks", () => {
  const s = C.createSession({ subjects, minutes: 30, now: T0 });
  assert.equal(C.tick(s, T0 + 10 * 60_000).remainingMs, 30 * 60_000 - C.MAX_GAP_MS, "browser default: capped");
  assert.equal(C.tick(s, T0 + 10 * 60_000, Infinity).remainingMs, 20 * 60_000, "server: every minute counts");
});
