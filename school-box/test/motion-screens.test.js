// The staff page's movement in a real browser: the menu's light, the hall map, and "reduce motion".
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "../src/server.js";
const require = createRequire(import.meta.url), content = require("../../bank-content.js");
let chromium = null;
try { ({ chromium } = require("playwright")); } catch { /* not installed: skip */ }

test("the light travels, the hall map keeps its seats, and nothing moves for people who ask for that", { skip: !chromium && "Playwright not installed" }, async () => {
  const box = createServer(), s = box.service;
  s.addQuestions(content.questions, content.passages);
  const admin = s.addStaff({ loginId: "ADM-1", pin: "135790", name: "Test Admin", role: "admin" });
  s.importStudents(["Ada", "Bayo", "Chidi"].map(name => ({ name, className: "SS3" })), admin);
  const people = s.listStudents(), ids = content.questions.filter(q => q.subject === "Physics" && q.type === "objective").slice(0, 5).map(q => q.id);
  const exam = s.createExam({ title: "Hall test", template: "weekly", status: "open", subjects: [{ name: "Physics", questionIds: ids }] });
  const sit = person => s.startSession(exam, person.id, "dev-" + person.id + "-xxxxxxxx");
  const first = sit(people[0]); sit(people[1]);
  const http = await box.listen(0, "127.0.0.1"), base = "http://127.0.0.1:" + http.address().port, browser = await chromium.launch();
  try {
    const open = async (still, writing) => {
      const page = await (await browser.newContext({ viewport: { width: 1200, height: 900 }, reducedMotion: still ? "reduce" : "no-preference" })).newPage(), errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(base + "/admin.html"); await page.fill("#login-id", "ADM-1"); await page.fill("#login-pin", "135790"); await page.click("#login-form button[type=submit]");
      await page.waitForSelector("#overview-stats .stat");
      assert.equal(await page.textContent("#overview-writing"), writing, "the figure is right while it turns over");
      return { page, errors };
    };
    const tops = page => page.evaluate(async () => {
      const seen = new Set(), light = document.querySelector(".menu-light"), from = performance.now(); document.querySelector("#nav a[href='#/settings']").click();
      while (performance.now() - from < 900) { seen.add(Math.round(light.getBoundingClientRect().top)); await new Promise(requestAnimationFrame); }
      return { steps: seen.size, off: Math.abs(light.getBoundingClientRect().top - document.querySelector("#nav [aria-current]").getBoundingClientRect().top), left: [...document.querySelectorAll(".view, .card, .stat, .menu-light")].filter(e => e.style.opacity || e.style.transform).length };
    });
    const moving = await open(false, "2"), run = await tops(moving.page);
    assert.ok(run.steps > 4, "it is seen to travel"); assert.ok(run.off < 1, "and ends beside the open page"); assert.equal(run.left, 0, "nothing is left half shown");

    const { page } = moving;
    await page.evaluate(id => { location.hash = "#/live/" + id; }, exam); await page.waitForSelector(".seat");
    assert.equal(await page.locator(".seat").count(), 2); assert.match(await page.getAttribute(".seat", "aria-label"), /^Ada, writing, 0 of 5 answered/);
    await page.evaluate(() => { document.querySelector(".seat").kept = true; });
    s.answer(first.sessionId, people[0].id, ids[0], 1); sit(people[2]);
    await page.waitForFunction(() => document.querySelectorAll(".seat").length === 3, null, { timeout: 8000 });
    assert.ok(await page.evaluate(() => document.querySelector(".seat").kept), "a seat already there is not redrawn"); assert.match(await page.textContent(".seat"), /1 \/ 5/);
    await page.click(".seat:nth-child(2)"); assert.match(await page.textContent("#live-rows .found"), /Bayo/, "a seat leads to its student");
    assert.deepEqual(moving.errors, []);

    const calm = await open(true, "3"), still = await tops(calm.page);
    assert.ok(still.steps <= 2, "the light is simply there"); assert.ok(still.off < 1); assert.deepEqual(calm.errors, []);
  } finally { await browser.close(); await box.close(); }
});
