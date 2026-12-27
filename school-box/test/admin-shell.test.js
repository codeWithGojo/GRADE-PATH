// Staff page shell: roles, staff accounts, PIN reset, paging, theme and the phone menu.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "../src/server.js";

let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); } catch { /* not installed: skip */ }

test("staff page shell", { skip: !chromium && "Playwright not installed" }, async () => {
  const box = createServer({ withQuestionPack: true });
  box.service.addStaff({ loginId: "ADM-1", pin: "135790", name: "Test Admin", role: "admin" });
  box.service.addStaff({ loginId: "INV-1", pin: "246813", name: "Test Invigilator", role: "invigilator" });
  box.service.importStudents(Array.from({ length: 60 }, (_, i) => ({ name: "Student " + String(i + 1).padStart(2, "0"), className: i % 2 ? "SS2" : "SS3" })));
  const http = await box.listen(0, "127.0.0.1");
  const base = "http://127.0.0.1:" + http.address().port;
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, colorScheme: "dark" });
    const page = await context.newPage(), errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error" && !/favicon/.test(message.location().url)) errors.push(message.text()); });
    const theme = () => page.getAttribute("html", "data-theme");
    const signIn = async (id, pin) => { await page.fill("#login-id", id); await page.fill("#login-pin", pin); await page.click("#login-form button[type=submit]"); await page.waitForSelector("#overview-stats .stat"); };

    await page.goto(base + "/admin.html");
    assert.equal(await theme(), "dark", "follows the system at first");
    await page.emulateMedia({ colorScheme: "light" });
    await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
    await page.check(".sign-in [data-theme-switch] input[value=dark]");
    await page.reload();
    assert.equal(await theme(), "dark", "the choice is remembered over the system");
    await page.fill("#login-pin", "1");
    await page.click(".sign-in .pin-field button");
    assert.equal(await page.getAttribute("#login-pin", "type"), "text", "Show PIN");
    await signIn("ADM-1", "135790");
    assert.equal(await page.getAttribute("#login-pin", "type"), "password", "hidden again after signing in");
    assert.match(await page.textContent("#overview-stats"), /Students60/);
    const bank = box.service.overview(), note = await page.textContent("#overview-stats .stat:last-child small");
    assert.ok(bank.unreviewed > 1000); assert.equal(note, bank.unreviewed.toLocaleString() + " not reviewed by a teacher", "the bank is not called ready while no teacher has checked it");

    await page.click("#nav a[href='#/students']");
    await page.waitForSelector("#student-rows tr");
    assert.equal(await page.locator("#student-rows tr").count(), 50);
    await page.click("#student-pager button:has-text('Next')");
    assert.equal(await page.locator("#student-rows tr").count(), 10);
    await page.fill("#s-search", "student 07");
    assert.equal(await page.locator("#student-rows tr").count(), 1);
    await page.click("#student-rows button:has-text('New PIN')");
    await page.click("#confirm-yes");
    await page.waitForSelector("#secret-dialog[open]");
    assert.match(await page.textContent("#secret-pin"), /^\d{4}$/);
    await page.click("#secret-dialog [data-close]");
    assert.equal(await page.textContent("#secret-pin"), "", "the PIN leaves the page when closed");

    await page.click("#nav a[href='#/staff']");
    await page.click("#open-staff");
    await page.fill("#t-name", "New Teacher"); await page.fill("#t-login", "tch-9");
    await page.click("#staff-form button[type=submit]");
    await page.waitForSelector("#secret-dialog[open]");
    assert.match(await page.textContent("#secret-pin"), /^\d{8}$/);
    await page.click("#secret-dialog [data-close]");
    await page.waitForFunction(() => /New Teacher/.test(document.getElementById("staff-rows").textContent));
    await page.click("#nav a[href='#/activity']");
    await page.waitForFunction(() => /Added staff/.test(document.getElementById("activity-rows").textContent));

    /* Invigilators don't see records or administration, even by address. */
    await page.click("#sign-out");
    await signIn("INV-1", "246813");
    assert.doesNotMatch(await page.textContent("#nav"), /Students|Staff|Results/);
    await page.evaluate(() => { location.hash = "#/staff"; });
    await page.waitForFunction(() => document.getElementById("page-title").textContent === "Overview");

    await page.setViewportSize({ width: 360, height: 740 });
    await page.waitForSelector("#nav a[href='#/exams']", { state: "hidden" });
    await page.click("#menu");
    await page.click("#nav a[href='#/exams']");
    await page.waitForFunction(() => document.getElementById("page-title").textContent === "Exams");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll on a phone");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await box.close();
  }
});
