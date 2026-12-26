import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
const read = file => readFile(new URL("../" + file, import.meta.url), "utf8");

/* A small stand-in for a page: what motion-ui.js needs, and what it did. */
function setUp({ still = false, lib = true } = {}) {
  const played = [], timers = [];
  const element = () => ({ hidden: false, inert: false, style: { removeProperty(name) { delete this[name]; } }, classList: { list: new Set(), add(x) { this.list.add(x); }, remove(x) { this.list.delete(x); } },
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 300, height: 400, bottom: 420 }), getClientRects: () => [1], querySelectorAll: () => [], matches: () => false, contains: () => false });
  const window = { innerHeight: 800, matchMedia: () => ({ matches: still }) };
  if (lib) window.MotionLib = { stagger: () => () => 0, animate(list, frames) { let finish; const one = { list, frames, finished: new Promise(done => { finish = done; }), cancel() { one.cancelled = true; }, finish: () => finish() }; played.push(one); return one; } };
  const context = vm.createContext({ window, document: { hidden: false }, Element: { prototype: { animate() {} } }, setTimeout: run => timers.push(run), clearTimeout() {}, Promise, Map, WeakMap, Object });
  return read("motion-ui.js").then(code => { vm.runInContext(code, context); return { M: window.GradePathMotion, played, timers, element }; });
}

test("with reduce motion on, or without the library, nothing is animated and nothing waits", async () => {
  for (const how of [{ still: true }, { lib: false }]) {
    const { M, played, element } = await setUp(how), el = element();
    M.page(el); M.group([el]); M.open(el); const away = M.leave(el); el.hidden = true; away();
    assert.equal(M.close(element()), null); assert.equal(M.unfold(el, 60), null); assert.equal(M.gone(el), null);
    assert.equal(played.length, 0); assert.equal(el.classList.list.size, 0); assert.equal(el.inert, false);
  }
});

test("the page being left is already hidden while it fades, and comes back clean", async () => {
  const { M, played, element } = await setUp(), el = element(), away = M.leave(el);
  el.hidden = true; away();
  assert.ok(el.classList.list.has("is-leaving") && el.inert && el.hidden); assert.equal(el.style.top, "20px");
  M.back(el);
  assert.ok(!el.classList.list.has("is-leaving") && !el.inert); assert.equal(el.style.top, undefined); assert.ok(played[0].cancelled);
});

test("a second animation ends the first, and an animation that never finishes is still tidied up", async () => {
  const { M, played, timers, element } = await setUp(), el = element();
  const first = M.close(el); M.open(el); await first; assert.ok(played[0].cancelled, "the wait for the first is over");
  const stuck = M.close(el); timers.at(-1)(); await stuck;
});

test("the menu's light is moved at once and seen to travel; the same place twice is left alone", async () => {
  const { M, played, element } = await setUp(), at = (top, shown = true) => ({ getClientRects: () => shown ? [1] : [], getBoundingClientRect: () => ({ left: 0, top, width: 200, height: 40 }) });
  const light = { ...element(), hidden: true, parentElement: at(100) }; light.getBoundingClientRect = () => ({ left: 0, top: 100 + parseFloat(light.style.top), width: 200, height: 40 });
  M.glide(light, at(100)); assert.equal(light.hidden, false); assert.equal(played.length, 0, "the first time it is simply there");
  M.glide(light, at(180)); assert.equal(light.style.top, "80px"); assert.equal(played.length, 1); assert.match(played[0].frames.transform[0], /translate\(0px, -80px\)/);
  M.glide(light, at(180)); assert.equal(played.length, 1); M.glide(light, at(0, false)); assert.equal(light.hidden, true);
});

test("a figure says its new value at once, with or without movement", async () => {
  const { M, played, element } = await setUp({ still: true }), el = { ...element(), textContent: "1" };
  M.roll(el, 42); assert.equal(el.textContent, "42"); M.grow([el]); M.pop([el]); M.rows([el]); assert.equal(played.length, 0);
});

test("only opacity, transform and clip-path are animated, every app has the motion files, and the library matches the package", async () => {
  const code = await read("motion-ui.js");
  assert.deepEqual([...new Set([...code.matchAll(/(\w+): (?:\[[^\]]*\]|shut \? \[[^\]]*\] : )/g)].map(m => m[1]))].filter(name => /^(width|height|top|left|margin|padding|filter)/.test(name)), []);
  for (const page of ["index.html", "school.html", "demo.html", "admin/index.html", "school-box/public/index.html", "school-box/public/admin.html"]) { const html = await read(page); assert.ok(html.indexOf("motion-lib.js") > 0 && html.indexOf("motion-lib.js") < html.indexOf("motion-ui.js"), page); }
  const { version } = JSON.parse(await read("node_modules/motion/package.json")), lib = await read("motion-lib.js");
  assert.ok(lib.startsWith("/* Motion " + version)); assert.match(lib.slice(0, 200), /MIT licence/); assert.ok(lib.length < 20_000, "small enough for a phone");
});
