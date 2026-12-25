import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const context = { window: {} };
runInNewContext(await readFile(new URL("../catalog.js", import.meta.url), "utf8"), context);
const all = context.window.GradePathCatalog.examQuestions, bece = all.filter(q => q.exams.includes("BECE"));

test("BECE has ten sound questions in each of six junior subjects, kept apart from the senior exams", () => {
  const count = {};
  for (const q of bece) {
    count[q.subject] = (count[q.subject] || 0) + 1;
    assert.equal(q.exams.length, 1, q.id);
    assert.equal(q.options.length, 4, q.id);
    assert.equal(new Set(q.options).size, 4, q.id);
    assert.ok(q.answer >= 0 && q.answer < 4 && q.explanation && q.topic, q.id);
  }
  assert.deepEqual(Object.values(count), [10, 10, 10, 10, 10, 10]);
  assert.ok(all.filter(q => q.exams.includes("WAEC")).every(q => !q.exams.includes("BECE")));
  assert.ok(context.window.GradePathCatalog.examResources.BECE);
});
