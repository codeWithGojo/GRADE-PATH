// Eight made-up visitors try the public site on a local copy, each with their own device, settings and goal.
// They act in Chromium with that device's size and settings, so real Safari and Firefox still need a person.
// Usage: node scripts/site-testers.mjs [screenshot-folder]   (needs Playwright, like scripts/smoke-pages.cjs)
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";
import { audit } from "./axe.mjs";
const require = createRequire(import.meta.url);
let playwright; try { playwright = require("playwright"); } catch { playwright = require("../school-box/node_modules/playwright"); }
const { chromium, devices } = playwright, out = process.argv[2], CODE = "made-up-code";
if (out) await mkdir(out, { recursive: true });

const config = settings({ GRADEPATH_SCHOOL_BOX_CODE: CODE }); config.database = ":memory:";
const release = name => "version: 9.9.9\nfiles:\n  - url: x\n    size: 142700000\npath: " + name + "\n";
const { server } = createApp(config, async url => ({ ok: true, status: 200, text: async () => /android\.json$/.test(String(url)) ? '{"version":"9.9.9","size":9000000}' : release(/student/.test(String(url)) ? "GradePath-Student-Setup-9.9.9.exe" : "GradePath-School-Box-Setup-9.9.9.exe") }));
await new Promise(done => server.listen(0, "127.0.0.1", done));
const base = "http://127.0.0.1:" + server.address().port, browser = await chromium.launch(), problems = [];

const device = name => { const { defaultBrowserType, ...rest } = devices[name]; return rest; };
async function visitor(name, options, goal) {
  const context = await browser.newContext({ serviceWorkers: "block", ...options }), page = await context.newPage(), say = text => problems.push(name + ": " + text);
  page.setDefaultTimeout(8000);
  page.on("pageerror", error => say("script error: " + error.message));
  page.on("dialog", dialog => dialog.accept());
  /* What anyone would trip over on the page now open. */
  const look = async label => {
    const found = await page.evaluate(() => {
      const seen = node => node.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) && node.getBoundingClientRect().width > 1, name = n => (n.textContent.trim() || n.getAttribute("aria-label") || n.id || n.tagName).slice(0, 40), bad = [];
      const wide = document.documentElement.scrollWidth - innerWidth; if (wide > 0) bad.push(wide + "px too wide");
      for (const n of document.querySelectorAll("a[href], button, select, input:not([type=hidden]), summary")) { if (!seen(n) || n.closest("p, li, .sr-only, .skip")) continue; const target = n.closest("label") || n, r = target.getBoundingClientRect(); if (r.height < 24 || r.width < 24) bad.push("hard to tap (" + Math.round(r.width) + "×" + Math.round(r.height) + "): " + name(n)); }
      for (const n of document.images) if (seen(n) && n.complete && !n.naturalWidth) bad.push("picture didn't load: " + n.src);
      return bad;
    });
    for (const text of found) say(label + ": " + text);
    await audit(page, name + " " + label, problems);
    if (out) await page.screenshot({ path: join(out, name + "-" + label + ".png") });
  };
  try { await page.goto(base + "/"); await page.locator("#landing-heading").waitFor(); await page.waitForTimeout(300); assert.match(await page.title(), /^GradePath: free JAMB/); await look("home"); await goal(page, look); console.log("✓ " + name); }
  catch (error) { say("got stuck: " + error.message.split("\n").slice(0, 3).join(" ")); if (out) await page.screenshot({ path: join(out, name + "-stuck.png") }); }
  await context.close();
}
const heading = (page, text) => page.locator(".page:not([hidden]) h1", { hasText: text }).waitFor();
const sample = page => page.locator(".quiz-options button, #quiz-options button, #quiz-active button").first();

await Promise.all([
  visitor("Nadia, school owner, desktop", { viewport: { width: 1440, height: 900 } }, async (page, look) => {
    await page.locator(".lp-header a", { hasText: "For schools" }).click();
    await page.waitForTimeout(900); assert.ok(await page.locator("#lp-schools").getByText("Not open yet.").isVisible()); await look("schools");
    await page.locator(".lp-header a", { hasText: "Download apps" }).click(); await page.waitForTimeout(900);
    await page.getByRole("link", { name: "Enter your code" }).click(); await heading(page, "Download GradePath");
    await page.locator("#dl-code").fill("wrong"); await page.keyboard.press("Enter"); await page.getByText("That code isn't right").waitFor();
    assert.equal(await page.locator("#dl-box").isVisible(), false);
    await page.locator("#dl-code").fill(CODE); await page.keyboard.press("Enter"); await page.getByText("Code accepted").waitFor();
    assert.match(await page.locator("#dl-link").getAttribute("href"), /School-Box-Setup-9\.9\.9\.exe$/); await look("download");
  }),
  visitor("Paul, keyboard only, dark", { viewport: { width: 1280, height: 800 }, colorScheme: "dark" }, async (page, look) => {
    const focused = () => page.evaluate(() => { const n = document.activeElement, s = getComputedStyle(n), r = n.getBoundingClientRect(); return { text: n.textContent.trim().slice(0, 40), ring: s.outlineStyle !== "none" || s.boxShadow !== "none", seen: r.width > 0 && r.bottom > 0 && r.top < innerHeight }; });
    const names = [];
    for (let i = 0; i < 14; i++) { await page.keyboard.press("Tab"); let f = await focused(); for (let wait = 0; !f.seen && wait < 12; wait++) { await page.waitForTimeout(100); f = await focused(); } /* the page scrolls smoothly */ names.push(f.text); assert.ok(f.ring, "no focus ring on " + f.text); assert.ok(f.seen, "focus is off screen on " + f.text); }
    assert.ok(names.includes("Features") && names.includes("Try a JAMB mock"), names.join(" | "));
    await page.locator("#lp-drop summary").focus(); await page.keyboard.press("Enter"); assert.ok(await page.locator("#lp-drop").evaluate(n => n.open));
    await page.keyboard.press("Escape"); assert.equal(await page.locator("#lp-drop").evaluate(n => n.open), false);
    await page.locator("#lp-faq summary").first().focus(); await page.keyboard.press("Enter"); await page.getByText("you don't need an account").first().waitFor(); await look("questions");
  }),
  visitor("Ines, parent, small laptop", { viewport: { width: 1024, height: 700 } }, async (page, look) => {
    await page.locator("#lp-paths").getByRole("link", { name: "See what parents see" }).click(); await page.waitForURL("**/demo/parent"); await page.waitForTimeout(500); assert.match(await page.locator("body").innerText(), /sample data/i); await look("demo");
  }),
  visitor("Tom, JSS 3, iPhone SE", device("iPhone SE"), async (page, look) => {
    await page.locator("#lp-menu").tap(); await page.locator("#lp-links a", { hasText: "Exam practice" }).tap(); await page.waitForTimeout(900);
    await page.locator(".lp-exam", { hasText: "BECE" }).tap(); await heading(page, "Exam preparation"); assert.equal(await page.locator('[data-exam="BECE"]').getAttribute("aria-pressed"), "true"); assert.equal(await page.getByText("switched to it").count(), 0, "told about a mode they chose themselves"); await look("exam-plan");
    await page.locator("#exam-practice-subject").selectOption("Basic Science and Technology"); await page.locator("#exam-practice button[type=submit]").tap(); await page.locator("#quiz-title").waitFor(); assert.match(await page.locator("#practice").innerText(), /BECE/); await look("bece");
  }),
  visitor("Amelie, SS 3, Pixel 7, dark", { ...device("Pixel 7"), colorScheme: "dark" }, async (page, look) => {
    await page.locator(".lp-exam", { hasText: "JAMB" }).tap(); await heading(page, "JAMB CBT mock"); await page.getByText("Practice mock", { exact: true }).tap(); await look("mock-setup");
    await page.locator("#cbt-practice-count").selectOption("10"); await page.getByRole("button", { name: "Start practice mock" }).tap(); await page.locator(".cbt-option").first().tap(); await page.locator(".cbt-why").waitFor(); await look("mock-answer");
    await page.locator("#cbt-submit").tap(); await page.locator("#cbt-total").waitFor(); await look("mock-result");
  }),
  visitor("Lena, student, big iPhone, less motion", { ...device("iPhone 15 Pro Max"), reducedMotion: "reduce" }, async (page, look) => {
    await page.locator("#lp-apps").scrollIntoViewIfNeeded(); await page.locator("#lp-apps").getByRole("link", { name: "Download for Windows" }).tap(); await heading(page, "Download GradePath"); await page.getByText("Version 9.9.9 · 64-bit").waitFor(); await look("download");
    const [request] = await Promise.all([page.waitForRequest(/Student-Setup/), page.locator("#dl-student").tap()]); assert.match(request.url(), /Student-Setup-9\.9\.9\.exe$/);
  }),
  visitor("Kofi, student, Android phone", device("Pixel 5"), async (page, look) => {
    await page.locator("#lp-apps").scrollIntoViewIfNeeded(); await page.locator("#lp-apps").getByRole("link", { name: "Get it on your phone" }).tap(); await heading(page, "Download GradePath"); await page.getByText("Version 9.9.9 · 9 MB").waitFor();
    await page.locator("#dl-android-steps").scrollIntoViewIfNeeded(); await look("android");
    const [request] = await Promise.all([page.waitForRequest(/\.apk$/), page.locator("#dl-android").tap()]); assert.match(request.url(), /gradepath-android\/GradePath-9\.9\.9\.apk$/);
  }),
  visitor("Arjun, university, large text, high contrast", { ...device("Galaxy S9+"), contrast: "more", forcedColors: "active" }, async (page, look) => {
    await page.addStyleTag({ content: "html { font-size: 130% !important; }" }).catch(() => {});
    await page.locator("#lp-mini-rows select").first().selectOption({ index: 1 }); assert.match(await page.locator("#lp-mini-result").innerText(), /\d\.\d\d/);
    await page.locator("#lp-grades").getByRole("link", { name: "Open the CGPA calculator" }).tap(); await page.locator("#grades:not([hidden])").waitFor(); await look("grades");
  })
]);
await browser.close(); server.close(); server.closeAllConnections?.();
if (problems.length) { console.error([...new Set(problems)].join("\n")); process.exit(1); }
console.log("All eight visitors did what they came for.");
