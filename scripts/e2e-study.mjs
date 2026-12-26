// The student pages after the clean-up: long lists in parts, choices kept in the address, one-line rows, one main button.
// Run: node scripts/e2e-study.mjs        With AXE=path/to/axe.min.js every page here is also checked for accessibility.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";
import { audit } from "./axe.mjs";
const require = createRequire(import.meta.url), { chromium } = createRequire(new URL("../school-box/package.json", import.meta.url))("playwright"), Routes = require("../routes.js");
const config = settings({}); config.database = ":memory:"; const { server } = createApp(config); await new Promise(r => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port, browser = await chromium.launch(), errors = [], problems = [];
const open = async (path, width = 1280, dark = false) => { const c = await browser.newContext({ viewport: { width, height: 800 }, serviceWorkers: "block", reducedMotion: "reduce", hasTouch: width < 600, colorScheme: dark ? "dark" : "light" }), p = await c.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", e => errors.push(path + ": " + e.message)); await p.goto(base + path); await p.locator(".page:not([hidden]) h1").waitFor(); return p; };
const checks = {
  async "long lists open a part at a time, by keyboard too"() {
    const p = await open("/final-year-projects"), rows = p.locator("#project-ideas > *"), more = p.locator("#project-ideas + .show-more"); assert.equal(await rows.count(), 12);
    await more.focus(); await p.keyboard.press("Enter"); assert.equal(await rows.count(), 24); assert.ok(await more.evaluate(e => e === document.activeElement), "focus stays on the button");
    while (await more.count()) await more.click(); assert.ok(await p.evaluate(() => document.activeElement.closest("#project-ideas")), "then goes to the first new entry");
    await p.locator("#project-level").selectOption("Beginner"); assert.ok(await rows.count() <= 12); assert.ok(await more.count() <= 1);
  },
  async "project ideas and the student's own project lead to Dev Boyz with the title"() {
    const p = await open("/final-year-projects", 390), first = p.locator("#project-ideas > *").first(), title = await first.locator("h3").innerText(), own = p.locator("#project-help"), topic = async link => new URL(await link.getAttribute("href")).searchParams.get("topic");
    const link = first.getByRole("link", { name: /Dev Boyz/ }); assert.match(await link.getAttribute("href"), /^https:\/\/dev-boyz\.vercel\.app\/projects\.html\?topic=.+#contact$/); assert.equal(await topic(link), title); assert.match(await link.getAttribute("rel"), /noopener/);
    assert.equal(await topic(own), null); await first.getByRole("button", { name: "Use this idea" }).tap(); assert.equal(await topic(own), title);
    await p.locator("#project-title").fill("Fees & <results> #1"); assert.equal(await topic(own), "Fees & <results> #1"); await p.getByRole("button", { name: "Save project plan" }).tap(); await p.reload(); await p.locator("#project-help").waitFor(); assert.equal(await topic(own), "Fees & <results> #1");
  },
  async "library filters stay after a refresh, and leave with the page"() {
    const p = await open("/question-library"); await p.locator("#lib-exam").selectOption("WAEC"); await p.locator("#lib-year").selectOption({ index: 1 }); assert.match(p.url(), /exam=WAEC&year=\d{4}/);
    const said = await p.locator("#lib-count").innerText(); await p.reload(); await p.waitForFunction(t => document.getElementById("lib-count").innerText === t, said); assert.equal(await p.locator("#lib-exam").inputValue(), "WAEC");
    assert.ok(await p.locator('[data-lib-mode="year"]').isVisible()); assert.equal(await p.locator('[data-lib-mode="topic"]').isVisible(), false);
    await p.evaluate(() => GP.go("practice")); assert.equal(new URL(p.url()).search, ""); await p.goBack(); assert.match(p.url(), /exam=WAEC/);
  },
  async "stories keep their region, and a course tab stays open"() {
    const p = await open("/nigerian-history"); await p.locator("#history-count", { hasText: /^53 stories/ }).waitFor(); assert.equal(await p.locator("#history-timeline > li").count(), 10);
    await p.locator("#history-region").selectOption({ index: 1 }); const said = await p.locator("#history-count").innerText(); assert.match(p.url(), /region=/); await p.reload(); await p.locator("#history-count", { hasText: said }).waitFor();
    const c = await open("/my-courses"); await c.getByRole("tab", { name: "Timetable" }).click(); assert.match(c.url(), /tab=timetable/); await c.reload(); await c.locator('[role=tab][data-tab=timetable][aria-selected=true]').waitFor();
  },
  async "courses are one line each on a computer, and every box still has its name"() {
    const p = await open("/cgpa-calculator"), box = await p.locator("#grade-courses .course").first().boundingBox(); assert.ok(box.height < 100, "one line, " + box.height);
    const second = p.locator("#grade-courses .course").nth(1); assert.ok(await second.getByLabel("Units").isVisible()); await second.getByLabel("Units").fill("3");
    await p.locator("#grade-courses .course").first().getByLabel("Units").fill("2"); await p.getByRole("button", { name: "Calculate GPA" }).click(); assert.match(await p.locator("#grade-result").innerText(), /5 units/);
    await p.locator("#term-name").fill("First"); await p.getByRole("button", { name: "Save semester" }).click(); assert.ok(await p.locator("#grade-history-value").isVisible());
    await p.locator("#future-slider").fill("4"); assert.equal(await p.locator("#future-gpa").inputValue(), "4");
    await p.evaluate(() => GP.go("overview")); assert.equal(await p.locator(".home-tools").isVisible(), false); assert.ok(await p.locator("#hero-cgpa").isVisible()); assert.equal(await p.locator("#home-sample").isVisible(), false);
    const f = await open("/cgpa-calculator", 390); await f.getByRole("button", { name: "Add grades" }).tap(); const sheet = f.locator("#entry-sheet, dialog[open]").first(); await sheet.getByLabel("Units").first().fill("3"); await sheet.getByRole("button", { name: "Next" }).tap(); assert.ok(await sheet.getByText("Course 2 of 2").isVisible());
  },
  async "Study Pal shows no question box while it can't answer"() {
    const p = await open("/study-pal"); await p.locator("#tutor-closed").waitFor(); assert.equal(await p.locator("#tutor-question").isVisible(), false); await p.locator("#tutor-closed a").first().click(); assert.match(p.url(), /study-notes|notes/);
  },
  async "the menu and the page both say Study Pal is coming soon"() {
    const p = await open("/study-pal"); assert.match(await p.locator("#tutor-closed").innerText(), /Coming soon/); await p.locator("#workspace-navigation a[href='#tutor'] .nav-soon").waitFor();
  },
  async "Study Room shows one job at a time, and the address keeps it"() {
    const p = await open("/study-room"), shown = () => p.locator("#study [role=tabpanel]:visible").evaluateAll(all => all.map(e => e.dataset.part)); assert.deepEqual(await shown(), ["plan"]);
    await p.locator("#task-title").fill("Read chapter 2"); await p.getByRole("button", { name: "Add to plan" }).click(); await p.locator("#tasks").getByText("Read chapter 2").waitFor();
    await p.getByRole("tab", { name: "Weekly plan" }).focus(); await p.keyboard.press("ArrowRight"); assert.deepEqual(await shown(), ["courses"]); assert.match(p.url(), /part=courses/);
    await p.locator("#profile-code").fill("CSC201"); await p.getByRole("button", { name: "Save course" }).click(); await p.reload(); await p.locator("#profiles").getByText("CSC201").waitFor(); assert.deepEqual(await shown(), ["courses"]);
    await p.getByRole("tab", { name: "Notes" }).click(); await p.locator("#note-title").fill("Week 1"); await p.locator("#note-text").fill("Loops repeat."); await p.getByRole("button", { name: "Save notes" }).click(); await p.locator("#notes").getByText("Week 1").waitFor();
    const n = await open("/cgpa-calculator"); await n.locator("#grade-courses .course-units").first().fill("3"); await n.locator("#grade-courses .course-units").nth(1).fill("3"); await n.locator("#term-name").fill("One"); await n.getByRole("button", { name: "Save semester" }).click();
    await n.evaluate(() => GP.go("overview")); await n.getByRole("link", { name: "Add an assessment date" }).click(); await n.locator("#profile-date").waitFor();
  },
  async "formulas show one topic at a time"() {
    const p = await open("/formulas"), page = p.locator("#formula-sheet .note"); await page.waitFor(); assert.equal(await page.count(), 1); assert.ok(await p.evaluate(() => document.documentElement.scrollHeight) < 2500);
    await p.locator("#formula-sheet .note-turn button").last().click(); const title = await page.locator("h2").innerText(); await p.reload(); await page.getByRole("heading", { name: title, exact: true }).waitFor();
    await p.getByLabel(/^Find in/).fill("density"); assert.ok(await p.locator("#formula-sheet .notes-list button").count() < 10); await p.locator("#formula-sheet .notes-list button").first().click(); assert.match((await page.innerText()).toLowerCase(), /density/);
    await p.getByRole("button", { name: "Calculators" }).click(); await p.locator("#formula-calculators").waitFor(); await p.reload(); await p.locator("#formula-calculators").waitFor();
    await p.getByRole("button", { name: "Laws and principles" }).click(); await page.waitFor(); await p.locator("#formula-sheet select").selectOption({ index: 1 }); await page.waitFor();
  },
  async "a page has one main button in view"() {
    const p = await open("/study-room"); for (const r of Routes.routes) { await p.evaluate(id => GP.go(id), r.page); await p.waitForTimeout(120);
      const n = await p.evaluate(() => [...document.querySelectorAll(".page:not([hidden]) :is(button, .button).primary")].filter(e => e.checkVisibility() && e.getBoundingClientRect().bottom < innerHeight).length); assert.ok(n <= 1, r.page + " has " + n); }
  },
  ...Object.fromEntries([[1280, false], [1280, true], [390, false], [390, true]].map(([w, dark]) => ["accessible at " + w + (dark ? ", dark" : ""), async () => { if (!process.env.AXE) return; const p = await open("/study-room", w, dark); if (dark) await p.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
    for (const r of Routes.routes) { await p.evaluate(id => GP.go(id), r.page); await p.waitForTimeout(150); await audit(p, r.page + " " + w + (dark ? " dark" : ""), problems); } }])),
};
/* A few at a time: a busy computer makes pages slow, not wrong. */
let failed = 0; const queue = Object.entries(checks); await Promise.all([1, 2, 3].map(async () => { for (let next; (next = queue.shift());) { const [name, run] = next; try { await run(); console.log("ok  " + name); } catch (e) { failed++; console.log("NO  " + name + "\n" + e.message.slice(0, 500)); } } }));
for (const p of new Set([...errors, ...problems])) { failed++; console.log("!!  " + p.slice(0, 400)); }
await browser.close(); server.close(); console.log(failed ? failed + " to look at" : "Every check passed."); process.exit(failed ? 1 : 0);
