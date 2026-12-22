import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "../src/server.js";

const require = createRequire(import.meta.url);
const content = require("../../bank-content.js");
let chromium = null;
try { ({ chromium } = require("playwright")); } catch { /* not installed (e.g. CI): skip */ }
const ids = name => content.questions.filter(q => q.subject === name && q.type === "objective").map(q => q.id);

test("student page: sign in, answer with keys, survive refresh and a Wi-Fi drop, submit", { skip: !chromium && "Playwright not installed" }, async () => {
  const box = createServer();
  box.service.addQuestions(content.questions, content.passages);
  box.service.addStudent({ loginId: "SS3-001", pin: "4821", name: "Ada" });
  const exam = box.service.createExam({ title: "SS3 Mock 1", status: "open", subjects: ["Use of English", "Mathematics", "Physics", "Chemistry"].map(name => ({ name, questionIds: ids(name) })) });
  const http = await box.listen(0, "127.0.0.1");
  const base = "http://127.0.0.1:" + http.address().port;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("dialog", dialog => dialog.accept());
    await page.goto(base + "/");
    await page.fill("#login-id", "ss3-001");
    await page.fill("#login-pin", "0000");
    await page.click("#login-form button[type=submit]");
    await page.waitForSelector("#login-status.error");
    await page.fill("#login-pin", "4821");
    await page.click("#login-form button[type=submit]");
    await page.click("#exam-list button");
    await page.waitForSelector(".option");
    assert.match(await page.textContent(".meta"), /GradePath/);

    await page.keyboard.press("b");
    await page.keyboard.press("n");
    await page.keyboard.press("c");
    await page.waitForFunction(() => document.getElementById("save-status").textContent === "All answers saved.");
    const saved = box.box.db.select().from(box.box.schema.answers).all();
    assert.equal(saved.length, 2, "both answers are on the exam computer's disk");

    // Refresh: the exam resumes on the same question with answers shown.
    await page.reload();
    await page.waitForSelector(".option");
    assert.equal(await page.locator(".grid .answered").count(), 2);
    assert.match(await page.textContent(".meta"), /Question 2 of/);

    // Wi-Fi drops: the answer waits in the phone's queue, then is sent when the network returns.
    await page.route("**/api/session/answer", route => route.abort());
    await page.keyboard.press("n");
    await page.keyboard.press("a");
    await page.waitForSelector("#save-status.error");
    assert.equal(box.box.db.select().from(box.box.schema.answers).all().length, 2);
    await page.unroute("**/api/session/answer");
    await page.waitForFunction(() => document.getElementById("save-status").textContent === "All answers saved.", null, { timeout: 10_000 });
    assert.equal(box.box.db.select().from(box.box.schema.answers).all().length, 3);

    // The invigilator pauses the exam: the page shows it, freezes the clock and ignores answer taps.
    const staffId = box.service.addStaff({ loginId: "INV-1", pin: "246810", name: "Inv", role: "invigilator" });
    box.service.pauseExam(exam, staffId);
    await page.reload();
    await page.waitForSelector("#paused:not([hidden])");
    const frozen = await page.textContent("#timer");
    await page.keyboard.press("d");
    await page.waitForTimeout(1500);
    assert.equal(await page.textContent("#timer"), frozen, "clock frozen while paused");
    assert.equal(box.box.db.select().from(box.box.schema.answers).all().length, 3, "no answer sent while paused");
    box.service.resumeExam(exam, staffId);
    await page.reload();
    await page.waitForSelector("#paused", { state: "hidden" });

    await page.click("#submit");
    await page.click("#submit-no");
    assert.equal(await page.isVisible("#exam"), true, "can go back to the exam");
    await page.click("#submit");
    await page.click("#submit-yes");
    await page.waitForSelector("#done:not([hidden])");
    assert.match(await page.textContent("#score"), /\/ 400$/);
    assert.equal(box.service.results(exam).length, 1);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await box.close();
  }
});
