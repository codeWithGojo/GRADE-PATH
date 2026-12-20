import test from "node:test";
import assert from "node:assert/strict";
import { computeResults, gradeFor, ordinal, rank, checkBands, DEFAULT_BANDS } from "../server/results-calc.mjs";

test("ordinals and grades", () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st", "111th"]);
  assert.deepEqual([100, 75, 74.99, 50, 49.5, 40, 39.99, 0].map(t => gradeFor(t).grade), ["A1", "A1", "B2", "C6", "D7", "E8", "F9", "F9"]);
  assert.equal(gradeFor(80, [{ grade: "A", minScore: 70, remark: "" }, { grade: "F", minScore: 0, remark: "" }]).grade, "A");
});

test("positions share on ties and skip after", () => {
  const items = [{ v: 90 }, { v: 75 }, { v: 90 }, { v: null }, { v: 60 }];
  const positions = rank(items, item => item.v);
  assert.deepEqual(items.map(item => positions.get(item) ?? null), [1, 3, 1, null, 4]);
});

test("band checks", () => {
  assert.deepEqual(checkBands(DEFAULT_BANDS), []);
  assert.match(checkBands([{ grade: "A", minScore: 70 }, { grade: "a", minScore: 60 }, { grade: "F", minScore: 0 }]).join(), /once/);
  assert.match(checkBands([{ grade: "A", minScore: 70 }]).join(), /start at 0/);
});

test("a class's term results: totals, grades, subject and overall positions, statistics", () => {
  const components = [{ id: "ca1", maxScore: 20 }, { id: "ca2", maxScore: 20 }, { id: "exam", maxScore: 60 }];
  const subjects = [{ id: "mth", name: "Maths" }, { id: "eng", name: "English" }];
  const students = [{ id: "ada" }, { id: "bayo" }, { id: "chi" }, { id: "dan" }];
  const s = (studentId, subjectId, componentId, score) => ({ studentId, subjectId, componentId, score });
  const scores = [
    s("ada", "mth", "ca1", 18), s("ada", "mth", "ca2", 17.5), s("ada", "mth", "exam", 50), // 85.5
    s("bayo", "mth", "ca1", 15), s("bayo", "mth", "exam", 40),                              // 55 (missing CA2 counts 0)
    s("chi", "mth", "ca1", 20), s("chi", "mth", "ca2", 15.5), s("chi", "mth", "exam", 50),  // 85.5 (ties Ada)
    s("ada", "eng", "exam", 40), s("bayo", "eng", "exam", 58), s("chi", "eng", "exam", 30),
    s("dan", "mth", "old-component", 99) // archived component: ignored
  ];
  const result = computeResults({ components, subjects, students, scores });
  const by = Object.fromEntries(result.students.map(p => [p.id, p]));
  assert.equal(by.ada.subjects.mth.total, 85.5);
  assert.equal(by.ada.subjects.mth.grade, "A1");
  assert.equal(by.bayo.subjects.mth.total, 55);
  assert.deepEqual([by.ada.subjects.mth.position, by.chi.subjects.mth.position, by.bayo.subjects.mth.position], [1, 1, 3]);
  assert.deepEqual([by.bayo.subjects.eng.position, by.ada.subjects.eng.position, by.chi.subjects.eng.position], [1, 2, 3]);
  assert.equal(by.ada.average, 62.75);   // (85.5 + 40) / 2
  assert.equal(by.bayo.average, 56.5);   // (55 + 58) / 2
  assert.equal(by.chi.average, 57.75);   // (85.5 + 30) / 2
  assert.deepEqual([by.ada.position, by.chi.position, by.bayo.position], [1, 2, 3]);
  assert.equal(by.dan.offered, 0);
  assert.equal(by.dan.position, null, "no scores, no position");
  const mth = result.subjects.find(x => x.id === "mth");
  assert.deepEqual([mth.entered, mth.average, mth.highest, mth.lowest], [3, 75.33, 85.5, 55]);
  assert.equal(result.classSize, 4);
});
