import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { openSite, siteOrigin } from "../desktop/online-window.js";

/* A stand-in for Electron's window that remembers what it was told. */
function fake() {
  const made = {}, on = {}, windowOn = {}, visited = [], outside = [];
  const page = { session: { setPermissionRequestHandler: f => { made.ask = f; }, setPermissionCheckHandler: f => { made.check = f; } }, on: (name, f) => { on[name] = f; }, setWindowOpenHandler: f => { made.open = f; }, loadURL: async url => { visited.push(url); }, getURL: () => visited.at(-1), reload: () => visited.push("reload") };
  class BrowserWindow { constructor(options) { made.options = options; this.webContents = page; } removeMenu() {} maximize() {} show() {} isDestroyed() { return false; } once() {} on(name, f) { windowOn[name] = f; } loadFile(file, options) { made.file = [file, options.query.to]; } }
  const event = () => ({ stopped: false, preventDefault() { this.stopped = true; } });
  openSite({ BrowserWindow, openExternal: url => outside.push(url), address: "https://gradepath.example/school", title: "School", partition: "persist:x" });
  return { made, on, visited, outside, go(name, url) { const e = event(); on[name](e, url); return e.stopped; } };
}

test("the window stays on its own website; other secure links open in the browser and nothing else opens at all", () => {
  const w = fake();
  assert.deepEqual(w.visited, ["https://gradepath.example/school"]);
  assert.equal(w.go("will-navigate", "https://gradepath.example/account"), false);
  for (const name of ["will-navigate", "will-redirect"]) for (const url of ["https://evil.example/school", "http://gradepath.example/school", "https://gradepath.example.evil.example/", "file:///C:/Windows/win.ini", "javascript:alert(1)", "not a link"]) assert.equal(w.go(name, url), true, name + " " + url);
  assert.deepEqual([...new Set(w.outside)], ["https://evil.example/school", "https://gradepath.example.evil.example/"]);
  assert.deepEqual(w.made.open({ url: "https://gradepath.example/account" }), { action: "deny" }); assert.equal(w.visited.at(-1), "https://gradepath.example/account");
  assert.deepEqual(w.made.open({ url: "file:///C:/" }), { action: "deny" }); assert.ok(!w.outside.includes("file:///C:/"));
});

test("the page gets no access to the computer", () => {
  const { made } = fake(), web = made.options.webPreferences, asked = {};
  assert.deepEqual([web.contextIsolation, web.nodeIntegration, web.sandbox, web.preload], [true, false, true, undefined]);
  for (const what of ["media", "geolocation", "notifications", "clipboard-read", "openExternal", "clipboard-sanitized-write"]) made.ask(null, what, ok => { asked[what] = ok; });
  assert.deepEqual(asked, { media: false, geolocation: false, notifications: false, "clipboard-read": false, openExternal: false, "clipboard-sanitized-write": true });
});

test("with no internet a plain page offers another try, at the page that failed", () => {
  const w = fake();
  w.on["did-fail-load"]({}, -3, "", "https://gradepath.example/school", true); w.on["did-fail-load"]({}, -106, "", "https://gradepath.example/picture.png", false);
  assert.equal(w.made.file, undefined, "not for a page left on purpose, or for a picture");
  w.on["did-fail-load"]({}, -106, "", "https://gradepath.example/school#fees", true); assert.match(w.made.file[0], /offline\.html$/); assert.equal(w.made.file[1], "https://gradepath.example/school#fees");
  w.on["did-fail-load"]({}, -106, "", "https://evil.example/", true); assert.equal(w.made.file[1], "https://gradepath.example/school");
});

test("only secure addresses, and Super Admin never goes to the public releases page or carries school software", () => {
  assert.throws(() => siteOrigin("http://gradepath.example/"), /secure/); assert.equal(siteOrigin("http://127.0.0.1:4300/school"), "http://127.0.0.1:4300");
  const builder = createRequire(import.meta.url)("../superadmin/builder.cjs"), main = readFileSync(new URL("../superadmin/main.mjs", import.meta.url), "utf8");
  assert.equal(builder.publish, null); assert.ok(builder.files.includes("!node_modules/**") && !builder.files.some(f => /src|shared|student|drizzle/.test(f)));
  assert.match(main, /!app\.isPackaged && process\.env\.SUPER_ADMIN_URL/, "an installed copy can't be pointed somewhere else");
  assert.ok(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).build.files.includes("!superadmin/**"));
  assert.ok(!readFileSync(new URL("../../.github/workflows/school-box-release.yml", import.meta.url), "utf8").includes("superadmin"));
});
