import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { calculate, catalogue, checkItem, concerns, duplicates, legacy, topicMap } from "../scripts/qbank/lib.mjs";
const require = createRequire(import.meta.url);
const Challenge = require("../bank-challenge.js"), Bank = require("../bank.js"), A = require("../adaptive.js"), C = require("../cbt.js");
const LETTERS = ["A", "B", "C", "D"], UP = "⁰¹²³⁴⁵⁶⁷⁸⁹";

/* "3.0 × 10⁻¹⁹ J" → 3e-19, "3/5" → 0.6, "₦62.5 million" → 62.5 */
function value(option) {
  const text = option.replace(/−/g, "-").replace(/(\d),(?=\d{3})/g, "$1").replace(/[₦+]/g, "").trim();
  const m = /^(-?\d+(?:\.\d+)?)(?:\/(\d+))?(?:\s*×\s*10([⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+))?/.exec(text);
  return m ? Number(m[1]) / Number(m[2] || 1) * 10 ** Number((m[3] || "").replace("⁻", "-").replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, d => UP.indexOf(d))) : NaN;
}
/* The bank's own record shape, so challenge questions face the same checks as every other question. */
const record = q => ({
  id: q.id, subject: q.subject, topic: q.topic, topic_code: topicMap(slug(q.subject)).topics.find(t => t.title === q.topic)?.code, subtopic: q.subtopic, question: q.question.replace(/\n/g, " "),
  options: Object.fromEntries(q.options.map((o, i) => [LETTERS[i], o])), correct_answer: "A", explanation: q.explanation, learning_objective: q.subtopic, syllabus_reference: "map", difficulty: "hard", level: q.level,
  verification: { status: "pending_review" }, provenance: { origin: "original" }
});
const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

test("every challenge question passes the bank's checks and sits on a real syllabus topic", () => {
  assert.ok(Challenge.items.length >= 60);
  for (const q of Challenge.items) {
    assert.deepEqual(checkItem(record(q), topicMap(slug(q.subject)).topics, {}), [], q.id);
    assert.deepEqual(concerns(record(q)), [], q.id);
    assert.ok(q.level >= 4 && q.level <= 6, q.id);
  }
});

test("calculated answers are solved again and match only the right option", () => {
  let solved = 0;
  for (const q of Challenge.items.filter(q => q.calculation)) {
    const result = calculate(q.calculation), near = o => Math.abs(value(o) - result) <= Math.max(Math.abs(result) * 0.006, 1e-25);
    assert.ok(near(q.options[0]), q.id + ": worked " + result + ", answer reads " + q.options[0]);
    assert.ok(!q.options.slice(1).some(near), q.id + ": another option also matches " + result);
    solved++;
  }
  assert.ok(solved >= 45, solved + " solved");
});

test("no challenge question repeats another or a built-in one", () => {
  for (const subject of new Set(Challenge.items.map(q => q.subject))) {
    const found = duplicates([...legacy(subject), ...Challenge.items.filter(q => q.subject === subject).map(record)]).filter(d => String(d.b).startsWith("CH-"));
    assert.deepEqual(found, [], subject);
  }
});

test("in the app they are drafts, never past questions, and answers are spread over A to D", () => {
  const list = Challenge.questions().map(Bank.normalizeQuestion), spread = [0, 0, 0, 0];
  for (const [i, q] of list.entries()) {
    assert.deepEqual(Bank.validateQuestion(q), [], q.id);
    assert.equal(q.options[q.answer], Challenge.items[i].options[0]);
    assert.equal(q.level, Challenge.items[i].level);
    assert.equal(Bank.sourceLabel(q.source), "GradePath original");
    assert.match(Bank.reviewLabel(q.review), /awaiting teacher review/);
    assert.equal(q.source.year, undefined);
    spread[q.answer]++;
  }
  assert.ok(spread.every(n => n / list.length > 0.12), spread.join());
  for (const s of new Set(list.map(q => q.subject))) assert.ok(catalogue().subjects.some(x => x.subject === s), s);
});

test("the teacher's list flags loose questions", () => {
  const base = record(Challenge.items[0]);
  assert.ok(concerns({ ...base, question: "Which of these is not a base unit of length used in the laboratory?" }).some(c => /capitals/.test(c)));
  assert.ok(concerns({ ...base, options: { A: "A very long and carefully qualified answer that gives the game away", B: "x", C: "y", D: "z" } }).some(c => /longer/.test(c)));
  assert.ok(concerns({ ...base, options: { A: "0.5 m", B: "0.50 m", C: "2 m", D: "3 m" } }).some(c => /same value/.test(c)));
  assert.ok(concerns({ ...base, level: 1 }).some(c => /disagree/.test(c)));
});

const at = (list, extra = {}) => list.map((correct, i) => ({ id: "q" + i, subject: "Physics", topic: "Motion", level: 2, correct: Boolean(correct), ms: 40000, at: i + 1, ...extra }));

test("levels: a stored level wins, and older questions are marked as estimates", () => {
  assert.deepEqual(A.levelOf({ level: 6, difficulty: 3 }), { level: 6, estimated: false });
  assert.deepEqual(A.levelOf({ difficulty: 3 }), { level: 4, estimated: true });
  assert.equal(A.LEVELS.map(l => l.name).join(), "Beginner,Intermediate,Advanced,Hard,Very Hard,JAMB Challenge");
  assert.equal(A.secondsFor({ level: 5 }), 110);
  assert.equal(A.secondsFor({ level: 5, seconds: 90 }), 90);
});

test("advice moves up after success, down after failure, and waits for evidence", () => {
  const next = list => A.nextLevel(A.profile(at(list)), { subject: "Physics", topic: "Motion" });
  assert.equal(A.nextLevel(A.profile([]), { subject: "Physics" }).move, "start");
  assert.equal(next([1, 1]).move, "stay");
  assert.deepEqual([next([1, 1, 1, 1, 1]).move, next([1, 1, 1, 1, 1]).level], ["up", 3]);
  assert.deepEqual([next([0, 0, 1, 0, 0]).move, next([0, 0, 1, 0, 0]).level], ["down", 1]);
  assert.equal(next([1, 0, 1, 0, 1, 1]).move, "stay");
  assert.equal(A.nextLevel(A.profile(at([0, 0, 0, 0, 0], { level: 1 })), { subject: "Physics" }).move, "notes");
  assert.equal(A.nextLevel(A.profile(at([1, 1, 1, 1, 1], { level: 6 })), {}).level, 6);
});

test("the profile finds repeated mistakes, change over time and median time", () => {
  const again = [{ id: "x", correct: false }, { id: "x", correct: false }, { id: "y", correct: false }, { id: "y", correct: false }, { id: "y", correct: true }].map((a, i) => ({ subject: "Biology", topic: "Heredity", level: 2, ms: 10000 * (i + 1), at: i, ...a }));
  const p = A.profile(again);
  assert.deepEqual(p.repeated.map(r => [r.id, r.times]), [["x", 2]]);
  assert.equal(p.topics[0].medianMs, 30000);
  assert.equal(A.profile(at([0, 0, 0, 0, 1, 1, 1, 1])).topics[0].change, 1);
  assert.equal(A.profile(at([0, 1])).topics[0].change, null);
  assert.equal(A.profile("broken").total, 0);
});

test("a weak-topic set puts weak topics and repeated mistakes first; levels are respected", () => {
  const q = (id, topic, level) => ({ id, type: "objective", subject: "Physics", topic, level, review: {} });
  const pool = [q("a", "Motion", 2), q("b", "Waves", 2), q("c", "Motion", 5), q("d", "Waves", 5)];
  const p = A.profile([...at([0, 0, 0, 0, 0]).map(a => ({ ...a, id: "a" })), ...at([1, 1, 1, 1, 1], { topic: "Waves" })]);
  assert.equal(A.pick(pool, p, { count: 1, levels: [2], focus: "weak", random: () => 0 })[0].id, "a");
  assert.deepEqual(A.pick(pool, p, { count: 9, levels: [5], random: () => 0 }).map(x => x.id).sort(), ["c", "d"]);
  assert.deepEqual(A.supply(pool), { 1: 0, 2: 2, 3: 0, 4: 0, 5: 2, 6: 0 });
  assert.equal(A.priorities(p)[0].topic, "Motion");
});

test("time is charged to the question on screen and feeds the result", () => {
  let s = C.createSession({ subjects: [{ name: "Physics", questionIds: ["a", "b"] }], mode: "challenge", minutes: 5, now: 0 });
  s = C.answer(s, 1, 8000); s = C.step(s, 1, 10000); s = C.answer(s, 0, 13000);
  assert.deepEqual(s.times, { a: 10000, b: 3000 });
  const old = JSON.parse(JSON.stringify(s)); delete old.times;
  assert.deepEqual(C.tick(old, 14000).times, { b: 1000 }); // a session saved before times existed
  const result = A.analyse([{ q: { id: "a", subject: "Physics", topic: "Motion", level: 5, answer: 1 }, given: 1, ms: 200000 }, { q: { id: "b", subject: "Physics", topic: "Waves", level: 5, answer: 1 }, given: 0, ms: 3000 }]);
  assert.deepEqual([result.correct, result.slow, result.rushed, result.averageMs], [1, ["a"], ["b"], 101500]);
  assert.equal(result.topics[0].topic, "Waves");
});
