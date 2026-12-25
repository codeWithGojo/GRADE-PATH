// Watches the animations in a real browser, frame by frame: node scripts/motion-check.mjs
// Checks that pages fade over, cards follow one another, sheets and menus leave as smoothly as they come, nothing is pushed about,
// nothing is left half shown, and that "reduce motion" switches it all off.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";
const { chromium } = createRequire(new URL("../school-box/package.json", import.meta.url))("playwright");
const config = settings({}); config.database = ":memory:";
const { server } = createApp(config); await new Promise(done => server.listen(0, "127.0.0.1", done));
const base = "http://127.0.0.1:" + server.address().port, browser = await chromium.launch(), problems = [];

const open = async (path, { width = 1280, height = 860, still = false } = {}) => {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: still ? "reduce" : "no-preference", serviceWorkers: "block", hasTouch: width < 600 });
  const page = await context.newPage(); page.setDefaultTimeout(8000);
  page.on("pageerror", error => problems.push(path + ": " + error.message));
  await page.goto(base + path); await page.waitForFunction(() => window.GradePathMotion && window.GP); await page.waitForTimeout(500);
  await page.evaluate(() => {
    /* Runs something, then notes what each element looks like on every frame for a while. */
    window.watch = async (act, names, time = 700) => {
      const shift = []; const seen = new PerformanceObserver(list => shift.push(...list.getEntries().map(e => e.value))); seen.observe({ type: "layout-shift" });
      const frames = [], from = performance.now(); act();
      while (performance.now() - from < time) {
        frames.push({ t: performance.now() - from, at: names.map(name => { const el = document.querySelector(name), s = el && el.getClientRects().length ? getComputedStyle(el) : null; return s ? { o: Number(s.opacity), y: s.transform, clip: s.clipPath } : null; }) });
        await new Promise(requestAnimationFrame);
      }
      seen.disconnect();
      const gaps = frames.slice(1).map((f, i) => f.t - frames[i].t).sort((a, b) => a - b);
      return { frames, shift: shift.reduce((a, b) => a + b, 0), slow: gaps[Math.floor(gaps.length * .95)] };
    };
    window.left = () => [...document.querySelectorAll(".is-leaving, [inert]")].length + document.getAnimations().filter(a => a.playState === "running" && !(a instanceof CSSAnimation)).length
      + [...document.querySelectorAll(".page, .card, .home-tool, .lp-path, .lp-app, .ws-box, dialog")].filter(e => e.style.opacity || e.style.transform || e.style.clipPath || e.style.position).length;
  });
  return { page, end: () => context.close() };
};
const slides = list => new Set(list.filter(Boolean).map(x => x.y)).size;
const between = list => list.filter(x => x && x.o > .02 && x.o < .98).length;
const line = (name, r, note = "") => console.log(name.padEnd(34), String(r.frames.length).padStart(3) + " frames, slow frame " + r.slow.toFixed(0) + " ms, shift " + r.shift.toFixed(3), note);

const checks = {
  async pages(width) {
    const { page, end } = await open("/practice", { width });
    const r = await page.evaluate(() => watch(() => GP.go("overview"), ["#practice", "#overview", "#overview .home-tool:not([hidden])", "#home-streak"]));
    const col = i => r.frames.map(f => f.at[i]);
    line("pages " + width, r);
    assert.ok(between(col(0)) >= 2, "the old page fades"); assert.ok(between(col(1)) >= 3, "the new page comes in");
    assert.equal(col(0).at(-1), null, "the old page has gone"); assert.equal(col(1).at(-1).o, 1);
    assert.equal(col(1).at(-1).y, "none"); assert.ok(r.shift < .1, "layout shift " + r.shift);
    assert.equal(await page.evaluate(() => left()), 0, "nothing left behind");
    /* The switch itself doesn't wait, and hurried moves end cleanly. */
    assert.deepEqual(await page.evaluate(() => { GP.go("study"); const a = [document.getElementById("study").hidden, document.getElementById("overview").hidden]; GP.go("overview"); GP.go("grades"); GP.go("overview"); return [...a, document.getElementById("overview").hidden]; }), [false, true, false]);
    await page.waitForTimeout(900);
    assert.equal(await page.evaluate(() => left()), 0, "hurried moves leave nothing");
    assert.equal(await page.evaluate(() => [...document.querySelectorAll(".page")].filter(p => p.getClientRects().length).length), 1);
    await end();
  },
  async cards() {
    const { page, end } = await open("/practice");
    const names = await page.evaluate(() => { GP.go("overview"); const n = [...document.querySelectorAll("#overview .home-tool")].filter(e => e.getClientRects().length).map((e, i) => { e.dataset.n = i; return `[data-n="${i}"]`; }); return n; });
    await page.evaluate(() => GP.go("practice")); await page.waitForTimeout(700);
    const r = await page.evaluate(n => watch(() => GP.go("overview"), n), names), start = names.map((_, i) => r.frames.find(f => f.at[i]?.o > .2)?.t ?? -1);
    line("cards", r, "each starts at " + start.map(t => t.toFixed(0)).join(", ") + " ms");
    assert.ok(names.length >= 3 && start.every((t, i) => !i || t >= start[i - 1]) && start.at(-1) - start[0] > 40, "one after another");
    const card = page.locator(names[0]); await card.scrollIntoViewIfNeeded(); await card.hover(); await page.waitForTimeout(350);
    assert.match(await card.evaluate(e => getComputedStyle(e).transform), /matrix\(1\.01/, "a card lifts under the mouse"); await end();
  },
  async sheet() {
    const { page, end } = await open("/workspace", { width: 390, height: 800 });
    const up = await page.evaluate(() => watch(() => document.getElementById("menu-toggle").click(), ["#profile-sheet"], 500)); line("phone menu in", up);
    assert.ok(slides(up.frames.map(f => f.at[0])) >= 5, "comes in");
    const down = await page.evaluate(() => watch(() => document.querySelector("#profile-sheet [data-sheet-close]").click(), ["#profile-sheet", "#profile-sheet #workspace-menu"], 500)); line("phone menu out", down);
    assert.ok(slides(down.frames.map(f => f.at[0])) >= 4, "goes out"); assert.ok(down.frames[2].at[1], "its contents stay until it has gone"); assert.equal(down.frames.at(-1).at[0], null);
    assert.ok(await page.evaluate(() => !document.getElementById("profile-sheet").contains(document.getElementById("workspace-menu"))), "the menu is put back");
    await page.evaluate(() => { const b = document.getElementById("menu-toggle"); b.click(); document.getElementById("profile-sheet").close(); b.click(); }); await page.waitForTimeout(600);
    assert.ok(await page.evaluate(() => document.getElementById("profile-sheet").contains(document.getElementById("workspace-menu"))), "opened again at once, it still has its contents"); await end();
  },
  async home() {
    for (const width of [1280, 390]) {
      const { page, end } = await open("/", { width });
      if (width < 600) {
        const inn = await page.evaluate(() => watch(() => document.getElementById("lp-menu").click(), ["#lp-links"], 400)), out = await page.evaluate(() => watch(() => document.getElementById("lp-menu").click(), ["#lp-links"], 400));
        assert.ok(between(inn.frames.map(f => f.at[0])) >= 3 && between(out.frames.map(f => f.at[0])) >= 2 && out.frames.at(-1).at[0] === null, "the menu comes and goes");
      }
      const r = await page.evaluate(() => watch(() => document.querySelector(".lp-path-grid").scrollIntoView({ behavior: "instant", block: "center" }), [".lp-path", ".lp-path:last-child"], 800)); line("home cards " + width, r);
      const grows = r.frames.some(f => /matrix\(0\.9[6-9]/.test(f.at[0]?.y || "")); assert.ok(grows, "the ways in grow into place");
      const high = await page.evaluate(() => document.body.scrollHeight); for (let y = 0; y < high; y += 500) { await page.evaluate(v => scrollTo({ top: v, behavior: "instant" }), y); await page.waitForTimeout(60); }
      await page.waitForTimeout(700); assert.equal(await page.evaluate(() => [...document.querySelectorAll("#landing [data-reveal]")].filter(e => getComputedStyle(e).opacity !== "1").length), 0, "everything is shown");
      assert.equal(await page.evaluate(() => left()), 0); await end();
    }
  },
  async still() {
    const { page, end } = await open("/practice", { width: 390, still: true });
    const r = await page.evaluate(() => watch(() => GP.go("overview"), ["#practice", "#overview"], 300)); line("reduce motion", r);
    assert.equal(r.frames[0].at[0], null); assert.ok(r.frames.every(f => f.at[1].o === 1 && f.at[1].y === "none"), "the page is simply there");
    await page.evaluate(() => { document.getElementById("menu-toggle").click(); document.querySelector("#profile-sheet [data-sheet-close]").click(); }); await page.waitForTimeout(60);
    assert.ok(await page.evaluate(() => !document.getElementById("profile-sheet").getClientRects().length)); await end();
  }
};
let failed = 0;
for (const run of [["pages", 1280], ["pages", 390], ["cards"], ["sheet"], ["home"], ["still"]]) try { await checks[run[0]](run[1]); } catch (error) { failed++; console.log("PROBLEM in " + run.join(" ") + ": " + error.message.split("\n")[0]); }
for (const text of new Set(problems)) { failed++; console.log("PAGE ERROR " + text); }
console.log(failed ? failed + " problems." : "All animations behave.");
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
