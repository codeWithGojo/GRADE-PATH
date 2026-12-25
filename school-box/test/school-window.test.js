// School management in the real Electron app. Needs a display: SCHOOL_BOX_E2E=1 (desktop-e2e.test.js explains).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
let electron = null; try { ({ _electron: electron } = require("playwright")); } catch { /* not installed */ }
const run = process.env.SCHOOL_BOX_E2E === "1" && electron, packaged = process.env.SCHOOL_BOX_EXE, shots = process.env.SCHOOL_BOX_SHOTS;

test("School management opens from the top right, already in, and keeps what was typed", { skip: !run && "set SCHOOL_BOX_E2E=1 (needs a display)" }, async () => {
  const root = resolve(fileURLToPath(new URL("..", import.meta.url))), userData = mkdtempSync(join(tmpdir(), "box-school-")), errors = [];
  const launch = () => electron.launch({ executablePath: packaged || require("electron"), args: ["--no-sandbox", "--user-data-dir=" + userData, ...(packaged ? [] : [root])], env: { ...process.env, PORT: "3927", SCHOOL_BOX_AUTOSTART: "0" } });
  const panelOf = async app => { const is = p => p.url().endsWith("/panel.html"); return app.windows().find(is) || app.waitForEvent("window", { predicate: async p => { await p.waitForLoadState(); return is(p); } }); };
  const enter = async (app, panel) => { const [win] = await Promise.all([app.waitForEvent("window", { timeout: 60_000 }), panel.click("#open-school")]); win.on("pageerror", e => errors.push(e.message)); await win.waitForSelector("#sb-app:not([hidden]) #sb-nav a", { timeout: 30_000 }); return win; };
  let app = await launch();
  try {
    let panel = await panelOf(app); await panel.waitForSelector("#open-school");
    const place = await panel.locator("#open-school").boundingBox(), width = await panel.evaluate(() => innerWidth); assert.ok(place.y < 90 && place.x + place.width > width - 160, "top right: " + JSON.stringify(place));
    if (shots) await panel.screenshot({ path: join(shots, "panel.png") });
    let win = await enter(app, panel);
    assert.equal(await win.isVisible("#sb-gate"), false); assert.equal(await win.isVisible("#sb-out"), false);
    const menu = await win.locator("#sb-nav a").allTextContents(); for (const name of ["Student list", "Add staff", "School fees", "Score entry"]) assert.ok(menu.includes(name), name + " in " + menu); for (const name of ["Join a school", "School Boxes", "Announcements", "Invite staff"]) assert.ok(!menu.includes(name), name);
    if (shots) { await win.waitForTimeout(1200); await win.screenshot({ path: join(shots, "school.png") }); }
    /* Every page in the menu opens without an error. */
    for (const href of await win.locator("#sb-nav a").evaluateAll(list => list.map(a => a.getAttribute("href")))) {
      await win.locator('#sb-nav a[href="' + href + '"]').first().click(); await win.waitForFunction(() => !document.querySelector(".ws-panel[aria-busy=true]")); await win.waitForTimeout(150);
      const bad = await win.locator(".status[data-tone=error]:visible").allTextContents(); assert.deepEqual(bad, [], href);
    }
    await win.click('#sb-nav a[href="#invites"]'); await win.fill("#sa-invite-email", "tolu@school.ng"); await win.click("#sa-invite-form button[type=submit]"); await win.waitForFunction(() => /is added/.test(document.getElementById("sa-invite-code").textContent)); if (shots) await win.screenshot({ path: join(shots, "staff.png") });
    /* The name is set in Settings and shows in the open window. */
    await panel.click("#nav a[data-view=settings]"); await panel.fill("#school-name", "Unity College"); await panel.click("#school-name-form button"); await panel.waitForFunction(() => document.getElementById("school-name-status").textContent === "Saved.");
    await win.waitForFunction(() => document.getElementById("sb-brand")?.textContent.includes("Unity College") || document.body.innerText.includes("Unity College"));
    await win.close(); const copies = join(userData, "school-records", "copies"); for (let i = 0; i < 40 && !(readdirSync(join(userData, "school-records")).includes("copies") && readdirSync(copies).some(f => f.endsWith(".gz"))); i += 1) await panel.waitForTimeout(250); assert.ok(readdirSync(copies).some(f => f.endsWith(".gz")), "a copy was made");
    win = await enter(app, panel); await win.click('#sb-nav a[href="#invites"]'); await win.locator("#sa-staff", { hasText: "tolu@school.ng" }).waitFor();
    await app.close(); app = await launch(); panel = await panelOf(app); win = await enter(app, panel); await win.click('#sb-nav a[href="#invites"]'); await win.locator("#sa-staff", { hasText: "tolu@school.ng" }).waitFor();
    assert.deepEqual(errors, []);
  } finally { await app.close().catch(() => {}); rmSync(userData, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); }
});
