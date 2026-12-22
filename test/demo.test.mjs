import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { staticFiles } from "../server.mjs";
import { DEFAULT_BANDS } from "../server/results-calc.mjs";
const require = createRequire(import.meta.url);
const Demo = require("../demo-data.js"), C = require("../core.js"), Routes = require("../routes.js");
const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");

test("both demo pages are public, and every file they load is served and built", () => {
  assert.deepEqual(Routes.demos.map(d => d.path), ["/demo/student", "/demo/parent"]);
  for (const { path } of Routes.demos) assert.equal(staticFiles.get(path), "demo.html");
  const html = read("demo.html"), build = read("scripts/build.mjs");
  const files = [...html.matchAll(/<(?:script|link rel="(?:stylesheet|icon|apple-touch-icon)")[^>]*(?:src|href)="\/([^"]+)"/g)].map(m => m[1]);
  assert.ok(files.length >= 10);
  for (const file of files) { assert.equal(staticFiles.get("/" + file), file, file); assert.ok(build.includes("'" + file + "'"), file + " missing from the build"); assert.ok(existsSync(new URL("../" + file, import.meta.url)), file); }
  assert.ok(JSON.parse(read("vercel.json")).headers.some(h => h.source === "/demo/:view(student|parent)" && h.headers.some(x => x.key === "Content-Security-Policy")), "the hosted demo has the same security policy");
  assert.doesNotMatch(html, / style="/, "inline styles are blocked by the security policy");
});

test("sample marks add up and stay believable on any day of the year", () => {
  for (let n = 0; n < 366; n += 1) {
    const today = C.shiftDay(n, "2026-12-22"), data = Demo.build(today);
    for (const child of data.parent.children) {
      for (const report of child.reports) for (const s of report.subjects) {
        assert.ok(s.ca <= 40 && s.exam <= 60 && s.total === s.ca + s.exam);
        assert.equal(s.grade, DEFAULT_BANDS.find(b => s.total >= b.minScore).grade);
      }
      assert.ok(child.reports[0].publishedOn < child.attendance.recent[0].date, "last term's report comes before this term's register");
      assert.ok(child.upcoming.every((u, i, all) => u.date >= today && (!i || u.date >= all[i - 1].date)));
      const days = new Map(child.attendance.recent.map(d => [d.date, d.status]));
      for (const date of days.keys()) assert.ok(![0, 6].includes(new Date(date + "T12:00:00").getDay()));
      for (const mock of child.mocks || []) assert.notEqual(days.get(mock.date), "absent", today);
    }
    for (const mock of data.secondary.mocks) assert.equal(mock.total, mock.subjects.reduce((sum, [, mark]) => sum + mark, 0));
  }
});

test("the university sample can still reach its target", () => {
  const u = Demo.build("2026-12-22").university, overall = C.summarize(u.semesters.flatMap(s => s.courses), C.gradeDefaults[5]);
  const { required } = C.forecast(overall, u.remaining, u.target, u.target, 5);
  assert.equal(overall.gpa.toFixed(2), "4.26");
  assert.ok(required > overall.gpa && required < 5);
});
