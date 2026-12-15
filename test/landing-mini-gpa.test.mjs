import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { miniGpa } = require("../core.js");

test("hero mini GPA uses weighted default points on 5.0 and 4.0 scales", () => {
  const rows = [{ grade: "A", units: 3 }, { grade: "B", units: 3 }, { grade: "A", units: "2" }];
  assert.deepEqual(miniGpa(rows, 5), { gpa: 4.63, units: 8 });
  assert.deepEqual(miniGpa(rows, 4), { gpa: 3.63, units: 8 });
  assert.deepEqual(miniGpa([{ grade: "C", units: 3 }, { grade: "F", units: 1 }]), { gpa: 2.25, units: 4 });
});

test("hero mini GPA skips invalid rows and handles empty input", () => {
  assert.deepEqual(miniGpa([{ grade: "Z", units: 3 }, { grade: "A", units: 0 }, { grade: "A", units: 2.5 }, null]), { gpa: null, units: 0 });
  assert.deepEqual(miniGpa(undefined), { gpa: null, units: 0 });
  assert.deepEqual(miniGpa([{ grade: "B", units: 2 }], 7), { gpa: 4, units: 2 }, "unknown scale falls back to 5.0");
});
