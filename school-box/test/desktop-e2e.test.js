// Launches the real Electron app. Needs a display: run with `SCHOOL_BOX_E2E=1 xvfb-run -a npm test` on Linux,
// or `SCHOOL_BOX_E2E=1 npm test` on Windows/macOS. Skipped otherwise (e.g. in CI).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let electronLauncher = null;
try { ({ _electron: electronLauncher } = require("playwright")); } catch { /* not installed */ }
/* Each run has its own ports: two runs at once on one computer used to stop each other's server from starting. */
const PORT = 20000 + process.pid % 20000 * 2;
const run = process.env.SCHOOL_BOX_E2E === "1" && electronLauncher;

test("desktop app: first admin, server with address and QR, backup, stop", { skip: !run && "set SCHOOL_BOX_E2E=1 (needs a display)" }, async () => {
  const root = resolve(fileURLToPath(new URL("..", import.meta.url))); // no trailing slash: it breaks quoting on Windows
  const userData = mkdtempSync(join(tmpdir(), "box-ud-")), usb = mkdtempSync(join(tmpdir(), "box-usb-"));
  const app = await electronLauncher.launch({ executablePath: require("electron"), args: ["--no-sandbox", "--user-data-dir=" + userData, root], env: { ...process.env, PORT: String(PORT) } });
  try {
    const isPanel = page => page.url().endsWith("/panel.html");
    const win = app.windows().find(isPanel) || await app.waitForEvent("window", { predicate: async page => { await page.waitForLoadState(); return isPanel(page); } });
    await win.waitForSelector("#admin-setup:not([hidden])");
    await win.fill("#a-id", "ADMIN-1"); await win.fill("#a-name", "Mrs Okafor"); await win.fill("#a-pin", "482916");
    await win.click("#admin-form button[type=submit]");
    await win.waitForSelector("#admin-setup", { state: "hidden" });
    await win.waitForFunction(() => /running/.test(document.getElementById("state").textContent));
    assert.match(await win.textContent("#url"), new RegExp("^http://.+:" + PORT + "$"));
    assert.equal(await win.isVisible("#qr"), true);
    assert.equal((await fetch("http://127.0.0.1:" + PORT + "/api/health")).status, 200);
    /* Staff sign-in through "Open staff page", then forgotten-PIN recovery and sign-in with the new PIN. */
    const signIn = async pin => {
      const [staffWin] = await Promise.all([app.waitForEvent("window"), win.evaluate(() => document.getElementById("staff").click())]);
      await staffWin.waitForSelector("#login-form");
      await staffWin.fill("#login-id", "admin-1"); await staffWin.fill("#login-pin", pin);
      await staffWin.click("#login-form button[type=submit]");
      await staffWin.waitForTimeout(800);
      const result = { url: staffWin.url(), message: await staffWin.textContent("#login-status"), signedIn: await staffWin.isHidden("#login") };
      await staffWin.close();
      return result;
    };
    const first = await signIn("482916");
    console.log("staff sign-in:", JSON.stringify(first));
    assert.equal(first.signedIn, true, first.message);
    await win.click("#nav a[data-view=access]");
    await win.waitForSelector("#admin-recovery:not([hidden])");
    await win.click("#recovery-form button[type=submit]");
    await win.click("#confirm-yes");
    await win.waitForFunction(() => /New PIN/.test(document.getElementById("recovery-status").textContent));
    const newPin = await win.textContent("#recovery-pin");
    assert.match(newPin, /^\d{8}$/);
    const second = await signIn(newPin);
    console.log("after reset:", JSON.stringify(second));
    assert.equal(second.signedIn, true, second.message);
    await app.evaluate(({ dialog }, folder) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] }); }, usb);
    await win.click("#nav a[data-view=backups]");
    await win.click("#choose-backup");
    await win.waitForFunction(() => document.querySelectorAll("#backup-list li").length === 1);
    /* Put exams back: refused while the server runs, nothing on Cancel, and the exams are back after "Use this copy". */
    const said = pattern => win.waitForFunction(source => new RegExp(source).test(document.getElementById("exam-restore-status").textContent), pattern);
    await win.click("#restore-exams");
    await said("Stop the exam server first");
    const copy = join(usb, "GradePath backups", readdirSync(join(usb, "GradePath backups")).find(name => name.startsWith("gradepath-box-")));
    await app.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }); dialog.showMessageBox = async (parent, options) => { globalThis.asked = options; return { response: globalThis.answer ?? 0 }; }; }, copy);
    await win.click("#nav a[data-view=server]"); await win.click("#toggle");
    await win.waitForFunction(() => /stopped/.test(document.getElementById("state").textContent));
    await win.click("#nav a[data-view=backups]"); await win.click("#restore-exams:enabled");
    await win.waitForSelector("#restore-exams:enabled");
    assert.equal(await win.textContent("#exam-restore-status"), "", "Cancel changes nothing");
    const asked = await app.evaluate(() => { globalThis.answer = 1; return globalThis.asked.message + "\n" + globalThis.asked.detail; });
    console.log(asked);
    assert.match(asked, /In the copy: 0 exams, 0 students, 0 papers handed in, 0 unfinished papers\./);
    await win.click("#restore-exams");
    await said("are back\\. .*kept in .*exam-copies");
    if (process.env.SCHOOL_BOX_SHOT) await win.screenshot({ path: process.env.SCHOOL_BOX_SHOT });
    await win.click("#nav a[data-view=server]"); await win.click("#toggle");
    await win.waitForFunction(() => /running/.test(document.getElementById("state").textContent));
    assert.equal((await signIn(newPin)).signedIn, true, "the admin in the copy can sign in");
    /* Theme: chosen in the panel, kept by the app, passed to the staff page. */
    await win.click("#nav a[data-view=settings]");
    await win.check("[data-panel=settings] input[value=dark]");
    assert.equal(await win.getAttribute("html", "data-theme"), "dark");
    const [dark] = await Promise.all([app.waitForEvent("window"), win.evaluate(() => document.getElementById("staff").click())]);
    await dark.waitForSelector("#login-form");
    assert.equal(await dark.getAttribute("html", "data-theme"), "dark");
    assert.equal(await dark.evaluate(() => typeof window.box + typeof window.require), "undefinedundefined", "the staff page gets no desktop powers");
    await dark.close();
    await win.click("#nav a[data-view=server]");
    await win.click("#toggle");
    await win.waitForFunction(() => /stopped/.test(document.getElementById("state").textContent));
    await assert.rejects(fetch("http://127.0.0.1:" + PORT + "/api/health"));
  } finally {
    await app.close();
    rmSync(userData, { recursive: true, force: true }); rmSync(usb, { recursive: true, force: true });
  }
});

test("exams that can't be read: School Box offers a backup when it opens", { skip: !run && "set SCHOOL_BOX_E2E=1 (needs a display)" }, async () => {
  const root = resolve(fileURLToPath(new URL("..", import.meta.url))), userData = mkdtempSync(join(tmpdir(), "box-ud-")), stub = join(userData, "answers.cjs"), good = join(userData, "good.sqlite");
  const { createController } = await import("../src/controller.js");
  const box = createController({ databasePath: good, withQuestionPack: false, autoSync: false }); box.createAdmin({ loginId: "ADMIN-1", pin: "482916", name: "Mrs Okafor" });
  const file = (await box.backupNow(join(userData, "usb"))).backup.last.file; await box.close();
  writeFileSync(join(userData, "school-box.sqlite"), "x".repeat(20_000));
  writeFileSync(stub, "const { dialog } = require('electron'); global.asked = []; dialog.showMessageBox = async (...all) => { global.asked.push(all.at(-1).message); return { response: 1 }; }; dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [" + JSON.stringify(file) + "] });");
  const app = await electronLauncher.launch({ executablePath: require("electron"), args: ["-r", stub, "--no-sandbox", "--user-data-dir=" + userData, root], env: { ...process.env, PORT: String(PORT + 4) } });
  try {
    const isPanel = page => page.url().endsWith("/panel.html");
    const win = app.windows().find(isPanel) || await app.waitForEvent("window", { predicate: async page => { await page.waitForLoadState(); return isPanel(page); } });
    await win.waitForFunction(() => /running/.test(document.getElementById("state").textContent));
    assert.deepEqual(await app.evaluate(() => global.asked), ["The exams on this computer can't be read."]);
    assert.equal(await win.isVisible("#admin-setup"), false, "the admin from the copy is there");
    const kept = readdirSync(join(userData, "exam-copies"));
    assert.equal(readFileSync(join(userData, "exam-copies", kept[0]), "utf8").startsWith("xxx"), true);
  } finally { await app.close(); rmSync(userData, { recursive: true, force: true }); }
});
