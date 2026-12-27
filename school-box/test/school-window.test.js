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
  const launch = () => electron.launch({ executablePath: packaged || require("electron"), args: ["--no-sandbox", "--user-data-dir=" + userData, ...(packaged ? [] : [root])], env: { ...process.env, PORT: String(20000 + process.pid % 20000 * 2), SCHOOL_BOX_AUTOSTART: "0" } });
  const panelOf = async app => { const is = p => p.url().endsWith("/panel.html"); return app.windows().find(is) || app.waitForEvent("window", { predicate: async p => { await p.waitForLoadState(); return is(p); } }); };
  /* The menu keeps its groups closed until one is wanted: open it first, as a person does. */
  const go = async (win, href) => { const link = win.locator('#sb-nav a[href="' + href + '"]').first(); await link.waitFor({ state: "attached" }); if (!await link.isVisible()) await link.locator("xpath=ancestor::*[contains(@class,'sb-group')]").locator("> button").click(); await link.click(); };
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
      await go(win, href); await win.waitForFunction(() => !document.querySelector(".ws-panel[aria-busy=true]")); await win.waitForTimeout(150);
      const bad = await win.locator(".status[data-tone=error]:visible").allTextContents(); assert.deepEqual(bad, [], href);
    }
    /* A new school: the year first, then its term, which becomes the current one. */
    await go(win, "#terms"); assert.equal(await win.isVisible("#sa-term-form"), false, "no term before a year"); assert.match(await win.inputValue("#sa-session-name"), /^20\d\d\/20\d\d$/);
    if (shots) await win.screenshot({ path: join(shots, "year.png") });
    await win.fill("#sa-session-name", "2026/2027"); await win.click("#sa-session-form button"); await win.waitForSelector("#sa-term-form", { state: "visible" }); assert.equal(await win.locator("#sa-session-name:user-invalid").count(), 0, "a saved form doesn't look wrong");
    assert.equal(await win.locator("#sa-term-session option:checked").textContent(), "2026/2027"); await win.click("#sa-term-form button"); await win.waitForFunction(() => /^Current term: .*2026\/2027/.test(document.getElementById("sa-term").textContent)); if (shots) await win.screenshot({ path: join(shots, "term.png") });
    /* The type of school changes in Settings, both ways, and the levels follow. */
    const level = () => win.locator("#sa-class-level option").first().textContent(), type = async (value, first) => { await win.click("#sb-settings"); await win.waitForFunction(() => !document.querySelector(".ws-panel[aria-busy=true]")); const form = win.locator("form", { has: win.getByRole("button", { name: "Change type" }) }); await form.locator("select").selectOption(value); await form.getByRole("button", { name: "Change type" }).click(); for (let i = 0; i < 40 && await level() !== first; i += 1) await win.waitForTimeout(100); assert.equal(await level(), first); assert.equal(await win.locator("#sb-title").textContent(), "Settings"); await win.waitForTimeout(400); const shown = () => win.locator("form select").first().inputValue({ timeout: 1000 }).catch(() => ""); for (let i = 0; i < 100 && await shown() !== value; i += 1) await win.waitForTimeout(100); assert.equal(await shown(), value); };
    await type("university", "100 level"); await type("secondary", "JSS 1"); if (shots) await win.screenshot({ path: join(shots, "settings.png") });
    assert.equal(await win.getByRole("button", { name: "Sign out" }).count(), 0, "nothing to sign out of");
    await go(win, "#invites"); await win.fill("#sa-invite-email", "tolu@school.ng"); await win.click("#sa-invite-form button[type=submit]"); await win.waitForFunction(() => /is added/.test(document.getElementById("sa-invite-code").textContent)); if (shots) await win.screenshot({ path: join(shots, "staff.png") });
    /* The name is set in Settings and shows in the open window. */
    await panel.click("#nav a[data-view=settings]"); await panel.fill("#school-name", "Unity College"); await panel.click("#school-name-form button"); await panel.waitForFunction(() => document.getElementById("school-name-status").textContent === "Saved.");
    await win.waitForFunction(() => document.getElementById("sb-brand")?.textContent.includes("Unity College") || document.body.innerText.includes("Unity College"));
    await win.close(); const copies = join(userData, "school-records", "copies"); for (let i = 0; i < 40 && !(readdirSync(join(userData, "school-records")).includes("copies") && readdirSync(copies).some(f => f.endsWith(".gz"))); i += 1) await panel.waitForTimeout(250); assert.ok(readdirSync(copies).some(f => f.endsWith(".gz")), "a copy was made");
    win = await enter(app, panel); await go(win, "#invites"); await win.locator("#sa-staff", { hasText: "tolu@school.ng" }).waitFor();
    await app.close(); app = await launch(); panel = await panelOf(app); win = await enter(app, panel); await go(win, "#invites"); await win.locator("#sa-staff", { hasText: "tolu@school.ng" }).waitFor();
    assert.deepEqual(errors, []);
  } finally { await app.close().catch(() => {}); rmSync(userData, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); }
});
