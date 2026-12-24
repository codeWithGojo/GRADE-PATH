import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const Routes = createRequire(import.meta.url)("../routes.js"), html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("the pages of one mode are the ones the menu shows in that mode", () => {
  const menu = {};
  for (const [, page, mode] of html.matchAll(/<a href="#([a-z]+)" data-mode-only="(university|secondary)"/g)) menu[page] = mode;
  assert.deepEqual(menu, Object.fromEntries(Routes.routes.filter(r => r.mode).map(r => [r.page, r.mode])));
  assert.equal(Routes.modeFor(Routes.pageFor("/exam-prep")), "secondary");
  assert.equal(Routes.modeFor(Routes.pageFor("/school-results/")), "secondary");
  assert.equal(Routes.modeFor(Routes.pageFor("/cgpa-calculator")), "university");
  for (const none of ["overview", "cbt", "features", "", null]) assert.equal(Routes.modeFor(none), null);
});
