// Self-Practice Centre rules: sets, sessions, timer, marking, bookmarks, the mistake notebook, syncing and performance.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Core = require("../practice-centre-core.js"), Bank = require("../bank.js"), Content = require("../bank-content.js");

const bank = Core.bankQuestions(Content, Bank), T = 1_800_000_000_000, MIN = 60_000, DAY = 86_400_000;
const storage = (limit = Infinity) => { const map = new Map(); return { getItem: k => map.get(k) ?? null, setItem(k, v) { if (v.length > limit) throw new Error("QuotaExceededError"); map.set(k, v); }, map }; };
const session = (over = {}) => Core.createSession({ id: "session-1", label: "Maths", questionIds: bank.slice(0, 4).map(q => q.id), at: T, ...over });
const right = q => q.answer, wrong = q => (q.answer + 1) % q.options.length;
/* Finishes a set: how = one entry per question, true (right), false (wrong) or null (blank). */
function play(state, id, questions, how, at = T) {
  let s = Core.createSession({ id, label: id, questionIds: questions.map(q => q.id), at });
  questions.forEach((q, i) => { if (how[i] !== null) s = Core.answerSession(s, q.id, how[i] ? right(q) : wrong(q), at); });
  return Core.finishSession(state, s, questions, at + MIN).state;
}

test("the bank keeps the 16 original applied questions as drafts, and every question can be marked", () => {
  const applied = bank.filter(q => q.reasoningType === "applied");
  assert.equal(applied.length, 16);
  assert.ok(applied.every(q => q.id.startsWith("AR-") && q.review.status === "draft" && q.source.kind === "original"));
  assert.equal(new Set(bank.map(q => q.id)).size, bank.length);
  assert.ok(bank.every(q => q.type === "objective" && q.answer >= 0 && q.answer < q.options.length && q.explanation));
});

test("a set follows the chosen subject, topic, level, style and length", () => {
  const { subject, topic } = bank.find(q => q.difficulty === 2);
  const one = Core.buildSet(bank, { subject, topic, difficulty: "medium", count: 5, seed: 7 });
  assert.ok(one.questions.length > 0 && one.questions.length <= 5);
  assert.ok(one.questions.every(q => q.subject === subject && q.topic === topic && q.difficulty === 2));
  assert.ok(Core.buildSet(bank, { reasoningType: "applied", count: 40 }).questions.every(q => q.reasoningType === "applied"));
  assert.deepEqual(Core.buildSet(bank, { subject: "No such subject" }), { questions: [], available: 0 });
  assert.equal(Core.buildSet([{ ...bank[0], review: { status: "retired" } }]).available, 0, "retired questions are not used");
});

test("sets are shuffled, never repeat a question, and the same seed gives the same order", () => {
  const ids = seed => Core.buildSet(bank, { count: 30, seed }).questions.map(q => q.id);
  assert.deepEqual(ids(5), ids(5));
  assert.notDeepEqual(ids(5), ids(6));
  assert.equal(new Set(ids(5)).size, 30);
});

test("answers can change until time is up, then they are locked", () => {
  const id = bank[0].id;
  let s = session({ seconds: 60 });
  s = Core.answerSession(s, id, 1, T + 1000); s = Core.answerSession(s, id, 2, T + 2000);
  assert.equal(s.answers[id], 2);
  assert.deepEqual(Core.answerSession(s, id, null, T + 3000).answers, {}, "an answer can be cleared");
  assert.equal(Core.answerSession(s, "not-in-set", 0, T + 3000), s);
  assert.equal(Core.sessionStatus(s, T + 59_999), "active");
  assert.equal(Core.sessionStatus(s, T + 60_000), "timeup");
  assert.equal(Core.answerSession(s, id, 0, T + 60_000).answers[id], 2);
  assert.equal(Core.moveSession(s, 99).current, 3);
  assert.equal(Core.moveSession(s, -1).current, 0);
});

test("an untimed set can be resumed for seven days and no longer", () => {
  const s = session();
  assert.equal(Core.sessionStatus(s, T + 7 * DAY), "active");
  assert.equal(Core.sessionStatus(s, T + 7 * DAY + 1), "expired");
});

test("a set is marked once, however many times it is submitted", () => {
  const questions = bank.slice(0, 4);
  let s = session({ seconds: 120 });
  s = Core.answerSession(s, questions[0].id, right(questions[0]), T); s = Core.answerSession(s, questions[1].id, wrong(questions[1]), T);
  const first = Core.finishSession({ ...Core.emptyState(), session: s }, s, questions, T + 500 * MIN);
  assert.deepEqual([first.attempt.total, first.attempt.correct, first.state.session], [4, 1, null]);
  assert.equal(first.attempt.at, s.endsAt, "a set closed late counts as finished when its time ran out");
  assert.deepEqual(first.attempt.responses.map(r => r.given), [right(questions[0]), wrong(questions[1]), null, null]);
  const second = Core.finishSession(first.state, { ...s, answers: Object.fromEntries(questions.map(q => [q.id, right(q)])) }, questions, T);
  assert.equal(second.attempt.correct, 1);
  assert.equal(second.state.attempts.length, 1);
  assert.equal(second.state.mistakes[0].times, 1);
});

test("progress survives a reload, is kept apart for each account, and damaged data starts clean", () => {
  const store = storage();
  let s = Core.answerSession(session({ seconds: 600 }), bank[0].id, 1, T); s = Core.moveSession(s, 2, T);
  assert.ok(Core.save(store, { ...play(Core.emptyState(), "done-set-1", bank.slice(0, 2), [true, false]), session: s }, "user-1"));
  const back = Core.load(store, "user-1");
  assert.deepEqual(back.session, s);
  assert.equal(back.attempts[0].responses[1].given, wrong(bank[1]));
  assert.equal(back.mistakes.length, 1);
  assert.deepEqual(Core.load(store, ""), Core.emptyState());
  assert.deepEqual(Core.load(store, "user-2"), Core.emptyState());
  store.setItem(Core.STORAGE_KEY, "{broken");
  assert.deepEqual(Core.load(store), Core.emptyState());
  const v1 = Core.normalizeState({ version: 1, attempts: [{ id: "old", at: T, subject: "Physics", label: "Old", total: 1, correct: 1, responses: [{ questionId: "x", correct: true }] }], bookmarks: [] });
  assert.equal(v1.attempts[0].responses[0].given, null, "work saved by the first version still opens");
});

test("full storage drops older synced sets first and never unsent ones", () => {
  let state = Core.emptyState();
  for (let i = 0; i < 80; i++) state = play(state, "attempt-" + i, bank.slice(0, 3), [true, true, true], T + i * MIN);
  state.attempts.forEach((a, i) => { a.synced = i !== 0; });
  const whole = JSON.stringify(state).length, store = storage(whole - 1000);
  assert.ok(Core.save(store, state));
  const kept = Core.load(store).attempts.map(a => a.id);
  assert.equal(kept.length, 51);
  assert.equal(kept[0], "attempt-0");
  assert.equal(Core.save(storage(10), state), false, "a device that can't save says so");
});

test("bookmarks: added once, removed, and queued for the account", () => {
  const q = Core.questionSnapshot(bank[0], Bank);
  let state = Core.setBookmark(Core.setBookmark(Core.emptyState(), q, true, T), q, true, T);
  assert.equal(state.bookmarks.length, 1);
  assert.equal(state.bookmarks[0].explanation, bank[0].explanation, "the explanation is readable offline");
  assert.deepEqual(Core.outbox(state).bookmarks, [{ id: q.id, on: true }]);
  state = Core.setBookmark(state, q, false);
  assert.equal(state.bookmarks.length, 0);
  assert.deepEqual(Core.outbox(state).bookmarks, [{ id: q.id, on: false }]);
});

test("the notebook holds each missed question once, skips blanks, and reopens one missed again", () => {
  const set = bank.slice(0, 3);
  let state = play(Core.emptyState(), "first-set", set, [false, true, null]);
  assert.deepEqual(state.mistakes.map(m => [m.id, m.given, m.times]), [[set[0].id, wrong(set[0]), 1]]);
  state = Core.setUnderstood(state, set[0].id, true, T + 2 * MIN);
  assert.equal(state.mistakes[0].understood, true);
  state = play(state, "second-set", set, [true, true, true], T + 5 * MIN);
  assert.equal(state.mistakes[0].understood, true);
  state = play(state, "third-set", set, [false, true, true], T + 10 * MIN);
  assert.deepEqual([state.mistakes.length, state.mistakes[0].times, state.mistakes[0].understood], [1, 2, false]);
});

test("weak topics need at least three answers and less than 65%", () => {
  const topicOf = q => q.subject + q.topic, groups = Object.values(Object.groupBy(bank, topicOf)).filter(g => g.length >= 3), [weak, strong] = groups;
  let state = play(Core.emptyState(), "weak-set", weak.slice(0, 2), [false, false]);
  assert.deepEqual(Core.weakAreas(state.attempts), [], "two answers prove nothing");
  state = play(state, "weak-more", weak.slice(0, 3), [false, true, false]);
  state = play(state, "strong-set", strong.slice(0, 3), [true, true, true]);
  assert.deepEqual(Core.weakAreas(state.attempts).map(w => w.topic), [weak[0].topic]);
});

test("performance comes only from finished sets, with nothing invented for a new student", () => {
  const none = Core.performance([], { at: T });
  assert.deepEqual([none.attempts, none.average, none.strongest, none.improvement, none.activity.length], [0, null, null, null, 14]);
  assert.ok(none.activity.every(d => d.questions === 0));
  const by = name => bank.filter(q => q.subject === name).slice(0, 5), maths = by("Mathematics"), english = by("Use of English");
  let state = play(Core.emptyState(), "maths-one", maths, [false, false, false, false, null], T - 3 * DAY);
  assert.equal(Core.performance(state.attempts, { at: T }).strongest, null, "one subject can't be compared");
  state = play(state, "english-one", english, [true, true, false, false, false], T - 2 * DAY);
  state = play(state, "maths-two", maths, [true, true, true, false, false], T - DAY);
  state = play(state, "english-two", english, [true, true, true, true, true], T);
  const p = Core.performance(state.attempts, { at: T + MIN });
  assert.deepEqual([p.attempts, p.questions, p.answered, p.correct, p.accuracy, p.average], [4, 20, 19, 10, 50, 50]);
  assert.deepEqual([p.strongest.subject, p.strongest.accuracy, p.weakest.subject, p.weakest.accuracy], ["Use of English", 70, "Mathematics", 30]);
  assert.deepEqual(p.improvement, { recent: 80, before: 20, sets: 2 });
  assert.equal(p.activity.at(-1).questions, 5);
  assert.equal(p.activity.at(-4).questions, 4, "blanks are not activity");
  assert.equal(p.recent[0].id, "english-two");
});

test("the account's copy wins, and changes made while a request was away are kept", () => {
  const [a, b, c] = bank, snap = q => Core.questionSnapshot(q, Bank), resolve = id => { const q = bank.find(x => x.id === id); return q ? snap(q) : null; };
  let state = play(Core.emptyState(), "sent-set", [a, b], [false, true]);
  state = Core.setBookmark(state, snap(a), true, T);
  const sent = Core.outbox(state);
  assert.deepEqual(sent.attempts[0].answers, [[a.id, wrong(a)], [b.id, right(b)]], "only choices are sent, never a score");
  state = Core.setBookmark(state, snap(a), false, T); // changed its mind while the request was away
  state = play(state, "later-set", [c], [false], T + MIN);
  const remote = { attempts: [{ ...state.attempts[0], verified: true }], bookmarks: [{ id: a.id, at: T }, { id: b.id, at: T }], mistakes: [{ id: a.id, given: wrong(a), times: 3, firstAt: T, at: T, understood: true }], skipped: [] };
  const merged = Core.mergeServer(state, remote, { sent, resolve });
  assert.deepEqual(merged.bookmarks.map(q => q.id), [b.id], "from the other device, minus the one just removed");
  assert.deepEqual(merged.attempts.map(x => [x.id, x.synced]), [["sent-set", true], ["later-set", false]]);
  assert.deepEqual(merged.mistakes.map(m => [m.id, m.times]).sort(), [[a.id, 3], [c.id, 1]].sort());
  const next = Core.outbox(merged);
  assert.deepEqual([next.attempts.map(x => x.id), next.bookmarks], [["later-set"], [{ id: a.id, on: false }]]);
  const skipped = Core.mergeServer(merged, { attempts: [], bookmarks: [], mistakes: [], skipped: ["later-set"] }, { sent: next, resolve });
  assert.equal(Core.outboxSize(Core.outbox(skipped)), 0, "a set the server can't mark stays here and isn't sent for ever");
  assert.ok(skipped.attempts.some(x => x.id === "later-set"));
});

test("this device's earlier work can be added to an account without doubling anything", () => {
  const guest = Core.setBookmark(play(Core.emptyState(), "guest-set", bank.slice(0, 2), [false, true]), Core.questionSnapshot(bank[0], Bank), true, T);
  const once = Core.combine(Core.emptyState(), guest), twice = Core.combine(once, guest);
  assert.deepEqual([twice.attempts.length, twice.bookmarks.length, twice.mistakes.length, twice.mistakes[0].times], [1, 1, 1, 1]);
  assert.equal(Core.outbox(twice).attempts.length, 1);
});
