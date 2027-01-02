import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createStudentApp, fileStore, schoolAddress } from "../student/app.js";
import { createServer } from "../src/server.js";

function setup(options = {}) {
  const dir = mkdtempSync(join(tmpdir(), "student-")), site = join(dir, "site");
  mkdirSync(join(site, "notes"), { recursive: true });
  writeFileSync(join(site, "index.html"), "<!DOCTYPE html><html><head><title>GradePath</title></head><body>site</body></html>");
  writeFileSync(join(site, "app.js"), "/* app */"); writeFileSync(join(site, "sw.js"), "/* worker */");
  writeFileSync(join(site, "notes", "physics.json"), "{}"); mkdirSync(join(dir, "bank")); writeFileSync(join(dir, "bank", "physics.json"), '{"drafts":true}'); writeFileSync(join(dir, "secret.json"), "{}");
  writeFileSync(join(site, "pages.json"), JSON.stringify([{ page: "overview", path: "/workspace" }, { page: "topics", path: "/study-notes" }, { page: "schools", path: "/for-schools" }, { page: "account", path: "/account" }]));
  const opened = [], file = join(dir, "school.json");
  const app = createStudentApp({ store: fileStore(file), siteDir: site, bankDir: join(dir, "bank"), openExam: address => opened.push(address), ...options });
  const ask = (path, body) => app.respond(new Request("gradepath://app" + path, body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }));
  return { app, ask, opened, file, site, done: () => rmSync(dir, { recursive: true, force: true }) };
}

test("pages, scripts and notes load; staff and account pages lead back to the workspace", async () => {
  const { ask, done } = setup();
  try {
    const page = await ask("/study-notes");
    assert.equal(page.status, 200);
    assert.match(await page.text(), /<head>\s*<script src="\/app-session\.js">/);
    assert.match(page.headers.get("content-security-policy"), /script-src 'self'/);
    for (const path of ["/", "/account", "/for-schools"]) { const r = await ask(path); assert.deepEqual([r.status, r.headers.get("location")], [302, "/workspace"], path); }
    assert.match((await ask("/app.js")).headers.get("content-type"), /javascript/);
    assert.equal((await ask("/notes/physics.json")).status, 200);
    assert.deepEqual(await (await ask("/qbank/physics.json")).json(), { drafts: true });
    assert.equal((await ask("/qbank/art.json")).status, 404);
    for (const path of ["/sw.js", "/index.html", "/pages.json", "/nothing.js", "/..%2fsecret.json", "/..%5csecret.json"]) assert.equal((await ask(path)).status, 404, path);
    const session = await (await ask("/app-session.js")).text();
    assert.match(session, /^window\.GradePathApp = \{"school":null,"brand":null/);
    new Function(session.replace("window.GradePathApp", "var app")); // it parses
  } finally { done(); }
});

test("the assistant answers from the library, and online services say so", async () => {
  const { ask, done } = setup();
  try {
    const answer = await (await ask("/api/tutor", { mode: "explain", question: "What is Boyle's law?" })).json();
    assert.match(answer.answer, /not the AI/); assert.match(answer.answer, /Boyle's law/);
    assert.equal((await ask("/api/tutor", { mode: "explain", question: "" })).status, 400);
    for (const mode of ["solve", "diagram"]) assert.equal((await ask("/api/tutor", { mode, question: "photosynthesis" })).status, 503, mode);
    assert.equal((await (await ask("/api/status")).json()).aiOffline, true);
    assert.equal((await ask("/api/practice", {})).status, 404);
    assert.equal((await (await ask("/api/status")).json()).account.id, "this-computer");
  } finally { done(); }
});

test("only addresses on the school's own network are accepted", () => {
  assert.equal(schoolAddress(" 192.168.1.20:3000/ "), "http://192.168.1.20:3000");
  assert.equal(schoolAddress("10.0.0.4"), "http://10.0.0.4:3000");
  assert.equal(schoolAddress("http://lab-pc:80"), "http://lab-pc:80");
  for (const bad of ["", "8.8.8.8", "example.com", "https://192.168.1.2", "http://user:pw@192.168.1.2", "192.168.1.2/admin.html", "172.40.0.1", "file:///c:/x", "134744072"]) assert.equal(schoolAddress(bad), null, bad);
});

test("joining a school opens its exam page and takes on its look, which is remembered", async () => {
  let now = Date.now();
  const box = createServer(), http = await box.listen(0, "127.0.0.1"), address = "127.0.0.1:" + http.address().port;
  const { app, ask, opened, file, site, done } = setup({ clock: () => now });
  try {
    assert.equal((await ask("/api/app/school", { address: "8.8.8.8" })).status, 400);
    assert.equal((await ask("/api/app/school", { address: "127.0.0.1:9" })).status, 502);
    assert.deepEqual(opened, []);
    assert.equal((await (await ask("/api/app/school", { address })).json()).brand, null, "no plan: GradePath's own look");
    box.service.saveSetting("cloud", { secret: "s", school: { brandingUntil: now * 2 } });
    box.brand.save({ name: "Valencia College", colour: "#c8102e" });
    const joined = await (await ask("/api/app/school", { address })).json();
    assert.deepEqual([joined.brand.letters, joined.school.name], ["V", "Valencia College"]);
    assert.deepEqual(opened, ["http://" + address, "http://" + address]);
    const again = createStudentApp({ store: fileStore(file), siteDir: site, clock: () => now });
    assert.equal(again.view().brand.name, "Valencia College", "kept after closing the app");
    box.service.saveSetting("cloud", {});
    assert.equal(await app.refresh(), true);
    assert.equal(app.view().brand, null, "the school's plan ended");
    box.service.saveSetting("cloud", { secret: "s", school: { brandingUntil: now * 2 } }); await app.refresh();
    now += 91 * 86_400_000;
    assert.equal(app.view().brand, null, "not seen for three months");
    await ask("/api/app/leave", {});
    assert.equal(app.view().school, null);
  } finally { await box.close(); done(); }
});

test("a student can check for an update and restart into it, but not during a school exam", async () => {
  const state = { status: "idle", version: null, percent: 0, error: null };
  let exam = true, installed = 0;
  const updates = { state: () => ({ ...state }), check: async () => { Object.assign(state, { status: "ready", version: "9.9.9" }); return { ...state }; }, install() { if (exam) throw new Error("Close the school exam window first."); installed += 1; return { ...state }; } };
  const { ask, done } = setup({ updates, version: "9.9.8" });
  try {
    const before = await (await ask("/api/app/state")).json();
    assert.deepEqual([before.version, before.update.status], ["9.9.8", "idle"]);
    const found = await (await ask("/api/app/check-update", {})).json();
    assert.deepEqual([found.update.status, found.update.version], ["ready", "9.9.9"]);
    const refused = await ask("/api/app/update", {});
    assert.equal(refused.status, 409); assert.match((await refused.json()).error, /exam window/);
    exam = false;
    assert.equal((await ask("/api/app/update", {})).status, 200); assert.equal(installed, 1);
  } finally { done(); }
  const plain = setup();
  try { assert.equal((await (await plain.ask("/api/app/check-update", {})).json()).update, null); } finally { plain.done(); }
});
