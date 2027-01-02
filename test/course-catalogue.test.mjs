import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const R = createRequire(import.meta.url)("../course-catalogue.js");
const sum = list => list.reduce((n, c) => n + c.units, 0);

test("every NUC level adds up to the total printed in the official document", () => {
  const nuc = R.list().filter(p => p.university === "nuc");
  assert.equal(nuc.length, 7);
  for (const { slug } of nuc) for (const l of R.programme(slug).levels) assert.equal(sum(l.courses), l.printed, slug + " " + l.level);
});

test("Ibadan's totals match at 400 and 500 level, and the page admits where they don't", () => {
  const ui = R.programme("ui-computer-science"), by = (l, s) => sum(ui.levels.find(x => x.level === l).courses.filter(c => c.status === s));
  assert.deepEqual([by(400, "C"), by(400, "R"), by(400, "E"), by(500, "C"), by(500, "E")], [10, 6, 9, 13, 8]);
  assert.match(ui.notes.join(" "), /don't match its own list/);
});

test("every programme names its source, and nothing unstated is made up", () => {
  for (const { slug } of R.list()) {
    const p = R.programme(slug), codes = R.allCourses(p).map(c => c.code);
    assert.match(p.source.url, /^https:\/\/([a-z]+\.)*(nuc|ui)\.edu\.ng\//); assert.match(p.source.checked, /^\d{4}-\d\d-\d\d$/);
    assert.equal(new Set(codes).size, codes.length, slug + " repeats a course");
    for (const c of R.allCourses(p)) {
      assert.ok(c.title && c.units > 0 && ["C", "R", "E"].includes(c.status), slug + " " + c.code);
      if (p.university === "nuc") assert.equal(c.semester, null); else assert.ok(R.SEMESTERS[c.semester], c.code);
      for (const before of c.after) assert.ok(codes.includes(before) && before !== c.code, c.code + " after " + before);
    }
    if (p.university === "ui") assert.equal(p.rules, null, "Ibadan's graduation rules aren't on the page we read");
  }
});

test("the suggested order has no circles and never points at a later level", () => {
  for (const { slug } of R.list()) {
    const all = R.allCourses(R.programme(slug)), byCode = new Map(all.map(c => [c.code, c]));
    const walk = (code, path) => { assert.ok(!path.includes(code), [...path, code].join(" > ")); for (const b of byCode.get(code).after) { assert.ok(byCode.get(b).level <= byCode.get(code).level, slug + ": " + code + " before " + b); walk(b, [...path, code]); } };
    for (const c of all) walk(c.code, []);
  }
});

test("progress reads the student's own results, whatever the spacing of the code", () => {
  const p = R.programme("computer-science"), points = { A: 5, F: 0 };
  const semesters = [{ courses: [{ code: "COS101", units: 3, grade: "A" }, { code: "MTH 101", units: 2, grade: "F" }, { code: "XYZ 101", units: 2, grade: "A" }] }];
  const s = R.progress(p, { semesters, points, terms: [{ semester: "", courses: [{ code: "PHY 101" }] }] });
  assert.deepEqual(["COS 101", "MTH 101", "PHY 101", "COS 102", "COS 201"].map(c => s.status.get(c)), ["passed", "failed", "now", "open", "later"]);
  assert.deepEqual([s.passed, s.passedUnits, s.otherUnits], [1, 3, 2]);
  const next = R.nextCourses(p, s, { limit: 10 });
  assert.equal(next.courses[0].code, "MTH 101", "a failed course comes first"); assert.ok(next.units <= 10);
  assert.ok(!next.courses.some(c => c.code === "COS 201"));
  const again = R.progress(p, { semesters: [...semesters, { courses: [{ code: "MTH 101", units: 2, grade: "A" }] }], points });
  assert.equal(again.status.get("MTH 101"), "passed");
});
