import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const F = require("../frequency.js");

const q = (id, subject, topic, exam, year, stem = id) => ({ id, subject, topic, stem, source: { kind: "licensed", exam, year } });
const data = [
  q("1", "Maths", "Indices", "JAMB", 2019), q("2", "Maths", "Indices", "JAMB", 2020), q("3", "Maths", "Indices", "JAMB", 2021),
  q("4", "Maths", "Indices", "WAEC", 2021), q("5", "Maths", "Matrices", "JAMB", 2019), q("6", "Maths", "Matrices", "JAMB", 2019),
  q("7", "Maths", "Sets", "JAMB", 2021), q("8", "Biology", "Cells", "JAMB", 2021),
  { id: "u", subject: "Maths", topic: "Indices", stem: "undated", source: { kind: "original" } }
];

test("topic stats count appearances, papers, recency and hot badges", () => {
  const stats = F.topicStats(data, { subject: "Maths" });
  const indices = stats.find(s => s.topic === "Indices");
  assert.equal(indices.count, 4, "undated originals are ignored");
  assert.equal(indices.totalPapers, 4); // JAMB 2019/2020/2021, WAEC 2021
  assert.equal(indices.paperCount, 4);
  assert.equal(indices.coverage, 1);
  assert.equal(indices.lastYear, 2021);
  assert.equal(indices.recency, 1);
  assert.equal(indices.hot, true);
  assert.deepEqual(indices.exams, ["JAMB", "WAEC"]);
  const matrices = stats.find(s => s.topic === "Matrices");
  assert.equal(matrices.count, 2);
  assert.equal(matrices.paperCount, 1);
  assert.equal(matrices.hot, false);
  assert.ok(Math.abs(matrices.recency - Math.pow(0.5, 2 / 3)) < 1e-12);
  assert.equal(stats[0].topic, "Indices", "ranked by score");
});

test("heat strip is topic by year", () => {
  const strip = F.heatStrip(data, { subject: "Maths", exam: "JAMB" });
  assert.deepEqual(strip.years, [2019, 2020, 2021]);
  const row = strip.rows.find(r => r.topic === "Matrices");
  assert.deepEqual(row.cells, [2, 0, 0]);
  assert.equal(strip.peak, 2);
});

test("repeat detection groups near-identical stems across papers", () => {
  const items = [
    q("a", "Maths", "Indices", "JAMB", 2012, "Simplify 2^3 × 2^4."),
    q("b", "Maths", "Indices", "JAMB", 2016, "Simplify 2^3 x 2^4"),
    q("c", "Maths", "Indices", "WAEC", 2020, "simplify: 2^3 × 2^4"),
    q("d", "Maths", "Indices", "JAMB", 2020, "Evaluate log base 2 of 32"),
    q("e", "Physics", "Motion", "JAMB", 2020, "Simplify 2^3 × 2^4.")
  ];
  const groups = F.repeatGroups(items);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].ids.sort(), ["a", "b", "c"]);
  assert.equal(groups[0].label, "Asked 3 times since 2012");
  assert.deepEqual(groups[0].exams, ["JAMB", "WAEC"]);
  assert.ok(F.similarity("a b c", "x y z") === 0);
});

test("cross-exam view lists topics shared by JAMB and WAEC/NECO", () => {
  assert.deepEqual(F.crossExam(data).map(s => s.topic), ["Indices"]);
});

test("priority list ranks hot weak topics first", () => {
  const withoutWeakness = F.priorityList(data, {}, { subject: "Maths" });
  assert.equal(withoutWeakness[0].topic, "Indices");
  const ranked = F.priorityList(data, { Indices: 0, Sets: 1 }, { subject: "Maths" });
  assert.equal(ranked[0].topic, "Sets");
  assert.ok(ranked.every((r, i) => i === 0 || ranked[i - 1].priority >= r.priority));
  assert.equal(F.priorityList(data, {}, { limit: 1 }).length, 1);
});

test("weakness from attempts uses a light prior", () => {
  const w = F.weaknessFromAttempts([{ topic: "A", correct: false }, { topic: "A", correct: false }, { topic: "B", correct: true }, { topic: "", correct: false }]);
  assert.equal(w.A, 0.75);
  assert.equal(w.B, 1 / 3);
  assert.equal(Object.keys(w).length, 2);
});

test("weakness engine plans next week's revision: weak only, hot first, no duplicates", () => {
  const weakness = { Indices: 0.8, Sets: 0.9, Matrices: 0.2, Cells: 0.75 };
  const tasks = F.revisionTasks(data, weakness, { weekStart: "2026-12-21" });
  assert.deepEqual(tasks.map(t => t.topic), ["Indices", "Cells", "Sets"], "Matrices is not weak; hot Indices leads, then by priority (Cells: 1 of 1 Biology papers)");
  assert.deepEqual(tasks.map(t => t.date), ["2026-12-21", "2026-12-22", "2026-12-23"]);
  assert.equal(tasks[0].title, "Revise Indices (Maths) · hot topic");
  assert.equal(tasks[0].minutes, 30);
  const again = F.revisionTasks(data, weakness, { weekStart: "2026-12-21", existing: [{ title: tasks[0].title, date: "2026-12-24" }] });
  assert.deepEqual(again.map(t => t.topic), ["Cells", "Sets"]);
  const otherWeek = F.revisionTasks(data, weakness, { weekStart: "2026-12-21", existing: [{ title: tasks[0].title, date: "2026-12-14" }] });
  assert.equal(otherWeek.length, 3, "tasks from another week do not block");
  assert.equal(F.revisionTasks(data, weakness, { weekStart: "2026-12-21", limit: 1 }).length, 1);
  assert.deepEqual(F.revisionTasks(data, {}, { weekStart: "2026-12-21" }), [], "untested topics are not pushed");
  assert.throws(() => F.revisionTasks(data, weakness, {}), /weekStart/);
  const monthEnd = F.revisionTasks(data, weakness, { weekStart: "2026-12-28" });
  assert.deepEqual(monthEnd.map(t => t.date), ["2026-12-28", "2026-12-29", "2026-12-30"]);
});

test("hot coverage is judged against papers of the same subject", () => {
  const mixed = [...data, q("9", "Biology", "Cells", "JAMB", 2020), q("10", "Biology", "Genes", "NECO", 2018)];
  const all = F.topicStats(mixed);
  const cells = all.find(s => s.topic === "Cells");
  assert.equal(cells.totalPapers, 3, "Biology papers only: JAMB 2020, JAMB 2021, NECO 2018");
  assert.equal(cells.paperCount, 2);
  assert.equal(cells.hot, true);
  assert.equal(all.find(s => s.topic === "Indices").hot, true, "still hot when every subject is shown");
});

test("new revision tasks fill the least-busy days of the week", () => {
  const busy = [{ title: "x", date: "2026-12-21" }, { title: "y", date: "2026-12-21" }, { title: "z", date: "2026-12-22" }];
  const tasks = F.revisionTasks(data, { Indices: 0.8, Sets: 0.9, Cells: 0.75 }, { weekStart: "2026-12-21", existing: busy });
  assert.deepEqual(tasks.map(t => t.date), ["2026-12-23", "2026-12-24", "2026-12-25"]);
});
