import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const R = require("../retention.js");
// 2026-12-16 is a Wednesday; week starts Monday 2026-12-14.

test("active days come from completed tasks, attempts and mocks", () => {
  const days = R.activeDays({ tasks: [{ completed: "2026-12-14" }, { completed: "" }], attempts: [{ date: "2026-12-15" }], mocks: [{ day: "2026-12-16" }, { day: "bad" }] });
  assert.deepEqual([...days].sort(), ["2026-12-14", "2026-12-15", "2026-12-16"]);
});

test("streak counts back from today, and today not done yet does not break it", () => {
  assert.deepEqual(R.streak(["2026-12-14", "2026-12-15", "2026-12-16"], "2026-12-16", { freezesPerWeek: 0 }),
    { current: 3, todayDone: true, frozenDays: [], freezeLeft: 0, best: 3 });
  const pending = R.streak(["2026-12-14", "2026-12-15"], "2026-12-16", { freezesPerWeek: 0 });
  assert.equal(pending.current, 2);
  assert.equal(pending.todayDone, false);
  assert.equal(R.streak([], "2026-12-16").current, 0);
  assert.deepEqual(R.streak([], "2026-12-16").frozenDays, []);
});

test("one missed day per week is covered by a freeze; two are not", () => {
  const one = R.streak(["2026-12-14", "2026-12-16", "2026-12-17"], "2026-12-17");
  assert.equal(one.current, 3);
  assert.deepEqual(one.frozenDays, ["2026-12-15"]);
  assert.equal(one.freezeLeft, 0);
  const two = R.streak(["2026-12-14", "2026-12-17"], "2026-12-17");
  assert.equal(two.current, 1, "Tue and Wed both missed: one freeze is not enough");
  assert.deepEqual(two.frozenDays, [], "a freeze that saved nothing is not reported");
  assert.equal(two.freezeLeft, 1);
  // Freezes are per Monday–Sunday week: miss Sat 12 and Tue 15.
  const across = R.streak(["2026-12-10", "2026-12-11", "2026-12-13", "2026-12-14", "2026-12-16"], "2026-12-16");
  assert.equal(across.current, 5);
  assert.deepEqual(across.frozenDays, ["2026-12-15", "2026-12-12"]);
});

test("best streak is the longest unbroken run", () => {
  assert.equal(R.streak(["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-12-16"], "2026-12-16").best, 4);
  assert.equal(R.longestRun(new Set()), 0);
});

test("weekly pace compares completed minutes with an even share of the goal", () => {
  const tasks = [{ completed: "2026-12-14", minutes: 30 }, { completed: "2026-12-16", minutes: 30 }, { completed: "2026-12-10", minutes: 300 }, { completed: "", minutes: 99 }];
  const pace = R.weekPace(tasks, 140, "2026-12-16"); // Wed: expected 60
  assert.deepEqual(pace, { minutes: 60, goal: 140, expected: 60, status: "on-track", percent: 43 });
  assert.equal(R.weekPace(tasks, 210, "2026-12-16").status, "slightly-behind"); // expected 90, 60 >= 54
  assert.equal(R.weekPace(tasks, 420, "2026-12-16").status, "behind");
  assert.equal(R.weekPace(tasks, 60, "2026-12-16").status, "done");
  assert.throws(() => R.weekPace(tasks, 60, "16/12/2026"), /YYYY-MM-DD/);
});

test("countdown picks the nearest upcoming exam and reports pace", () => {
  const exams = { WAEC: { date: "2027-05-04" }, JAMB: { date: "2027-04-20" }, NECO: { date: "2026-12-01" }, X: {} };
  assert.deepEqual(R.nextExam(exams, "2026-12-16"), { name: "JAMB", date: "2027-04-20", days: 125 });
  const c = R.countdown(exams, [{ completed: "2026-12-14", minutes: 60 }], 140, "2026-12-16");
  assert.equal(c.onTrack, true);
  assert.equal(c.label, "JAMB in 125 days · on track");
  assert.equal(R.countdown({ JAMB: { date: "2026-12-17" } }, [], 140, "2026-12-16").label, "JAMB tomorrow · behind this week's goal");
  assert.equal(R.countdown({ JAMB: { date: "2026-12-16" } }, [], 0, "2026-12-16").label, "JAMB today · on track");
  assert.equal(R.countdown({}, [], 140, "2026-12-16"), null);
});
