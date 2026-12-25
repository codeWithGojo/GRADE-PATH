// Opens every page of the student site signed out and signed in, light at 1280 px and dark at 360 px: no script errors, nothing too wide,
// one main heading, and the keyboard reaches the page. With AXE set it also checks accessibility (see axe.mjs).
// Usage: node scripts/e2e-pages.mjs [screenshot-folder]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { person, problems, open, shot, step, overflow, finish } from "./e2e-kit.mjs";
const { routes, demos } = createRequire(import.meta.url)("../routes.js");
try {
  const student = await person("e2e-student@example.com");
  for (const [who, label, options] of [[null, "signed out", {}], [student, "signed in", { viewport: { width: 360, height: 780 }, colorScheme: "dark" }]]) {
    const page = await open(who, "/", options);
    for (const path of ["/", ...routes.map(r => r.path), ...demos.map(d => d.path)]) {
      const name = (path === "/" ? "home" : path.slice(1)) + " " + label, answer = await page.goto(new URL(path, page.url()).href); await page.waitForTimeout(500);
      if (answer.status() !== 200) { problems.push(name + " answered " + answer.status()); continue; }
      await overflow(page, name); await shot(page, name.replace(/[^\w]+/g, "-"));
      const heads = await page.locator("h1:visible").count(); if (heads !== 1) problems.push(name + " has " + heads + " main headings showing");
      await page.keyboard.press("Tab"); if (await page.evaluate(() => document.activeElement === document.body)) problems.push(name + ": Tab goes nowhere");
    }
    await page.context().close(); step("every page opens " + label);
  }
  const link = await open(null, "/exam-prep"), shown = async (path, id) => { await link.waitForTimeout(400); assert.equal(new URL(link.url()).pathname, path); assert.ok(await link.locator("#" + id).isVisible(), id + " shows at " + path); }, visit = path => link.goto(new URL(path, link.url()).href);
  await shown("/exam-prep", "exams"); assert.equal(await link.evaluate(() => localStorage.getItem("gradepath-v2")), null, "following a link saves nothing");
  await visit("/school-results"); await shown("/school-results", "school"); await visit("/cgpa-calculator"); await shown("/cgpa-calculator", "grades"); await visit("/#exams"); await shown("/exam-prep", "exams");
  await link.locator(".topbar [data-settings]").click(); for (let i = 0; i < 2; i += 1) await link.locator("#settings").getByRole("button", { name: "Switch to University" }).click(); await link.getByRole("button", { name: "Go to my dashboard" }).click(); await shown("/workspace", "overview"); await link.reload(); await shown("/workspace", "overview");
  await visit("/exam-prep"); await shown("/exam-prep", "exams"); await visit("/final-year-projects"); await shown("/final-year-projects", "projects"); await link.goBack(); await shown("/exam-prep", "exams");
  await link.evaluate(() => GP.go("grades")); await shown("/cgpa-calculator", "grades"); await link.goBack(); await shown("/exam-prep", "exams"); await link.context().close(); step("a link to a University or Secondary page opens that page, and Settings still changes the mode");
  const page = await open(null, "/"); await page.keyboard.press("Tab"); const first = await page.evaluate(() => document.activeElement.textContent.trim()); assert.match(first, /skip/i, "the first Tab offers to skip the menu"); step("keyboard users can skip the menu");
} catch (error) { problems.push(error.stack); }
await finish("Every page passed.");
