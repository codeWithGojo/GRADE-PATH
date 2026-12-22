import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createServer } from "../src/server.js";

const require = createRequire(import.meta.url);
const content = require("../../bank-content.js");
let chromium = null;
try { ({ chromium } = require("playwright")); } catch { /* not installed: skip */ }

test("staff page: create a JAMB mock, open it, watch a student, pause, extend, close, read results", { skip: !chromium && "Playwright not installed" }, async () => {
  const box = createServer();
  box.service.addQuestions(content.questions, content.passages);
  box.service.addStaff({ loginId: "ADM-1", pin: "135790", name: "Mrs Okafor", role: "admin" });
  box.service.addStudent({ loginId: "SS3-001", pin: "4821", name: "Ada" });
  const http = await box.listen(0, "127.0.0.1");
  const base = "http://127.0.0.1:" + http.address().port;
  const browser = await chromium.launch();
  try {
    const staff = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    const errors = [];
    staff.on("pageerror", error => errors.push(error.message));
    staff.on("dialog", dialog => dialog.accept());
    await staff.goto(base + "/admin.html");
    await staff.fill("#login-id", "adm-1");
    await staff.fill("#login-pin", "135790");
    await staff.click("#login-form button[type=submit]");
    await staff.waitForSelector("#overview-stats .stat");
    await staff.click("#nav a[href='#/exams']");
    await staff.click("#new-exam");
    await staff.waitForSelector("#c-subjects input");
    await staff.fill("#c-title", "SS3 JAMB Mock 1");
    await staff.selectOption("#c-template", "jamb");
    assert.equal(await staff.isDisabled('#c-subjects input[value="Use of English"]'), true, "Use of English is compulsory");
    for (const subject of ["Mathematics", "Physics", "Biology"]) await staff.check(`#c-subjects input[value="${subject}"]`);
    await staff.click("#create-form button[type=submit]");
    await staff.waitForSelector("#exam-rows tr");
    assert.match(await staff.textContent("#exam-rows"), /SS3 JAMB Mock 1.*draft/s);
    await staff.click("#exam-rows button:has-text('Live room')");
    await staff.click("#live-actions button:has-text('Open exam')");
    await staff.waitForSelector("#live-actions button:has-text('Pause everyone')");

    const phone = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await phone.goto(base + "/");
    await phone.fill("#login-id", "SS3-001");
    await phone.fill("#login-pin", "4821");
    await phone.click("#login-form button[type=submit]");
    await phone.click("#exam-list button");
    // Every subject starts ticked for a JAMB mock, so the student picks three to go with Use of English.
    for (const subject of ["Mathematics", "Physics", "Biology"]) await phone.check(`#choose-list input[value="${subject}"]`);
    await phone.click("#choose-start");
    await phone.waitForSelector(".option");
    await phone.keyboard.press("a");

    await staff.waitForFunction(() => /Ada/.test(document.getElementById("live-rows").textContent), null, { timeout: 8000 });
    assert.match(await staff.textContent("#live-rows"), /online/);
    await staff.click("#live-actions button:has-text('+10 min for everyone')");
    await staff.waitForFunction(() => /\(\+10\)/.test(document.getElementById("live-rows").textContent));
    await staff.click("#live-actions button:has-text('Pause everyone')");
    await staff.waitForFunction(() => /EXAM PAUSED/.test(document.getElementById("live-summary").textContent));
    await staff.click("#live-actions button:has-text('Resume everyone')");
    await staff.click("#live-actions button:has-text('Close exam')");
    await staff.click("#confirm-yes");
    await staff.waitForFunction(() => /1 submitted/.test(document.getElementById("live-summary").textContent));
    await staff.click("#nav a[href='#/exams']");
    await staff.click("#exam-rows button:has-text('Results')");
    await staff.waitForSelector("#result-rows tr");
    assert.match(await staff.textContent("#result-rows"), /1\s*Ada\s*SS3-001\s*\d+ \/ 400/);
    await staff.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + "/admin.png" : "/dev/null", fullPage: true }).catch(() => {});
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await box.close();
  }
});

test("staff page: import a class from Excel and print login cards", { skip: !chromium && "Playwright not installed" }, async () => {
  const box = createServer();
  box.service.addStaff({ loginId: "TCH-1", pin: "135790", name: "Mr Eze", role: "teacher" });
  const http = await box.listen(0, "127.0.0.1");
  const base = "http://127.0.0.1:" + http.address().port;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(base + "/admin.html");
    await page.fill("#login-id", "TCH-1");
    await page.fill("#login-pin", "135790");
    await page.click("#login-form button[type=submit]");
    await page.click("#nav a[href='#/students']");
    await page.click("#open-import");
    await page.waitForSelector("#import-file");
    // The fixture has a row with no name, so the first import is refused with a clear message.
    await page.setInputFiles("#import-file", fileURLToPath(new URL("./fixtures/students.xlsx", import.meta.url)));
    await page.click("#import-form button[type=submit]");
    await page.waitForSelector("#import-status.error");
    assert.match(await page.textContent("#import-status"), /row 6: no name/);
    await page.setInputFiles("#import-file", { name: "ss3.csv", mimeType: "text/csv", buffer: Buffer.from("Name,Class\nAdaeze Okafor,SS3 Gold\nBayo Adeyemi,SS3 Gold\n") });
    await page.click("#import-form button[type=submit]");
    await page.waitForSelector(".login-card");
    assert.equal(await page.locator(".login-card").count(), 2);
    assert.match(await page.textContent(".login-cards"), /SS3GOLD-001.*SS3GOLD-002/s);
    assert.match(await page.textContent("#student-count"), /2 students in SS3 Gold/);
    await page.emulateMedia({ media: "print" });
    await page.evaluate(() => document.body.classList.add("printing-cards"));
    assert.equal(await page.isVisible(".login-card"), true, "cards print");
    assert.equal(await page.isVisible("#students-card"), false, "the rest of the page does not");
    if (process.env.SHOT_DIR) await page.screenshot({ path: process.env.SHOT_DIR + "/cards.png", fullPage: true });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await box.close();
  }
});

test("staff page: import a question sheet and use it in the exam builder", { skip: !chromium && "Playwright not installed" }, async () => {
  const box = createServer();
  box.service.addStaff({ loginId: "TCH-1", pin: "135790", name: "Mr Eze", role: "teacher" });
  const http = await box.listen(0, "127.0.0.1");
  const base = "http://127.0.0.1:" + http.address().port;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(base + "/admin.html");
    await page.fill("#login-id", "TCH-1");
    await page.fill("#login-pin", "135790");
    await page.click("#login-form button[type=submit]");
    await page.click("#nav a[href='#/questions']");
    await page.waitForSelector("#qimport-file");
    assert.match(await page.getAttribute("#question-template", "href"), /^data:text\/csv/);
    const sheet = "Subject,Topic,Question,A,B,C,D,Answer,Explanation\nAgricultural Science,Soil,Which soil holds most water?,Sandy,Clay,Loamy,Gravel,B,Clay particles are small.\n";
    await page.setInputFiles("#qimport-file", { name: "agric.csv", mimeType: "text/csv", buffer: Buffer.from(sheet) });
    await page.click("#qimport-form button[type=submit]");
    await page.waitForFunction(() => /Imported 1 question\./.test(document.getElementById("qimport-status").textContent));
    assert.match(await page.textContent("#question-rows"), /Agricultural Science/);
    await page.goto(base + "/admin.html#/new-exam");
    await page.waitForSelector('#c-subjects input[value="Agricultural Science"]');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await box.close();
  }
});
