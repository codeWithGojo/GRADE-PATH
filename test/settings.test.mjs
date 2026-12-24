import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
const read = file => readFile(new URL("../" + file, import.meta.url), "utf8");

/* appearance.js runs before anything else, so it is tried in a page of its own making. */
async function page({ saved, dark = false, blocked = false }) {
  const root = { dataset: {} }, stored = new Map(saved ? [["gradepath-theme", saved]] : []), heard = []; let change = null;
  const device = { matches: dark, addEventListener: (_, run) => { change = run; } };
  const localStorage = { getItem: k => { if (blocked) throw new Error("off"); return stored.get(k) ?? null; }, setItem: (k, v) => { if (blocked) throw new Error("off"); stored.set(k, v); } };
  const window = { matchMedia: () => device, dispatchEvent: event => heard.push(event.type) };
  vm.runInNewContext(await read("appearance.js"), { window, document: { documentElement: root }, localStorage, Event: class { constructor(type) { this.type = type; } } });
  return { root, stored, heard, theme: window.GradePathTheme, turnDark(on) { device.matches = on; change(); } };
}

test("the appearance is light until someone chooses, and the choice is kept", async () => {
  const p = await page({ dark: true });
  assert.deepEqual([p.root.dataset.theme, p.root.dataset.mode, p.theme.get()], ["light", "university", "light"]);
  assert.equal(p.theme.set("dark"), true);
  assert.deepEqual([p.root.dataset.theme, p.stored.get("gradepath-theme"), p.heard], ["dark", "dark", ["gradepath-theme"]]);
  p.theme.set("purple"); assert.equal(p.root.dataset.theme, "dark");
});

test("'Same as this device' follows the device as it changes; a fixed choice doesn't", async () => {
  const p = await page({ saved: "system", dark: true });
  assert.equal(p.root.dataset.theme, "dark"); p.turnDark(false); assert.equal(p.root.dataset.theme, "light");
  p.theme.set("light"); p.turnDark(true); assert.equal(p.root.dataset.theme, "light");
});

test("with storage switched off the page still opens, and Settings is told the choice won't be kept", async () => {
  const p = await page({ blocked: true });
  assert.equal(p.root.dataset.theme, "light"); assert.equal(p.theme.set("dark"), false); assert.equal(p.root.dataset.theme, "dark");
});

test("both apps have a Settings button, and nothing links to what it replaced", async () => {
  const [index, school, app] = await Promise.all(["index.html", "school.html", "school-app.js"].map(read));
  assert.equal(index.match(/<button[^>]*data-settings /g).length, 2); assert.match(index, /<dialog id="settings"/);
  assert.match(school, /id="sb-settings"[^>]*>.*Settings</); assert.match(app, /id: "settings", label: "Settings"/);
  for (const gone of ["theme-toggle", "sb-theme", "sb-edit"]) for (const file of ["index.html", "school.html", "experience.js", "school-app.js", "school-start.js"]) assert.ok(!(await read(file)).includes(gone), gone + " in " + file);
  assert.ok(!/>[^<]*[↗→]/.test(index.replace(/<!--[\s\S]*?-->/g, "")), "links that stay on the site have no 'leaving' arrow");
});
