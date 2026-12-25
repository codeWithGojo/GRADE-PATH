// School management on this computer: a real database in a folder, opened, used, copied and put back.
import test from "node:test";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { openSchoolHere, restoreSchool, listSchoolBackups } from "../src/school-here.js";
import { createSchoolRecords } from "../desktop/school-records.js";

const client = (here, cookie = here.cookie) => async (path, body, origin = here.url) => {
  const r = await fetch(here.url + "/api" + path, { method: body ? "POST" : "GET", headers: { ...(cookie ? { cookie } : {}), ...(body ? { origin, "content-type": "application/json" } : {}) }, body: body && JSON.stringify(body) });
  return { status: r.status, data: await r.json() };
};
const folder = t => { const f = mkdtempSync(join(tmpdir(), "school-here-")); t.after(() => rmSync(f, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })); return f; };

test("the school opens signed in, keeps its records, and lets nobody else in", async t => {
  const at = folder(t), dataDir = join(at, "database"), copies = join(at, "copies");
  let here = null; t.after(() => here?.close());
  here = await openSchoolHere({ dataDir, name: "  Unity   College ", port: 0 }); let api = client(here);
  const status = (await api("/status")).data; assert.equal(status.account.name, "School owner"); assert.equal(status.thisComputer, true);
  const [school] = (await api("/schools")).data.schools, s = "/schools/" + school.id; assert.deepEqual([school.name, school.status, school.roles], ["Unity College", "active", ["owner"]]);

  const stranger = client(here, "");
  assert.equal((await stranger(s + "/overview")).status, 401);
  assert.equal((await stranger("/register", { email: "a@b.ng", password: "correct horse battery" })).status, 403, "nobody can sign up here");
  assert.equal((await stranger("/login", { email: "owner@this-computer.invalid", password: "correct horse battery" })).status, 401);
  assert.equal((await api(s + "/subjects", { name: "Biology" }, "https://evil.example")).status, 403, "another website can't write");

  /* A teacher is added without an email being sent, one at a time or from a list, and can be given a class. */
  assert.deepEqual((await api(s + "/invites", { email: "Tolu@school.ng", role: "teacher" })).data, { joined: true });
  const staff = (await api(s + "/overview")).data.staff, tolu = staff.find(p => p.email === "tolu@school.ng"); assert.ok(tolu, "the teacher is on the staff list"); assert.ok(staff.some(p => p.name === "School owner"));
  assert.deepEqual((await api(s + "/invites")).data.invites.filter(i => !i.acceptedAt), []);
  const made = await api(s + "/sessions", { name: "2026/2027" }); assert.equal(made.status, 201); const { term } = (await api(s + "/terms", { sessionId: made.data.session.id, number: 1 })).data; await api(s + "/terms/" + term.id + "/current", {});
  const klass = (await api(s + "/classes", { name: "SS1 Gold", level: "SS1", formTeacherId: tolu.userId })).data.class;
  assert.equal((await api(s + "/students", { students: [{ admissionNo: "001", fullName: "Ada Obi", classId: klass.id }] })).status, 201);
  assert.equal(here.changed(), true); await here.backup(copies); assert.equal(here.changed(), false);
  await api(s + "/students", { students: [{ admissionNo: "002", fullName: "Added Later", classId: klass.id }] }); await here.rename("Unity Comprehensive"); await here.close();

  here = await openSchoolHere({ dataDir, name: "Ignored now", port: 0 }); api = client(here);
  assert.equal((await here.school()).name, "Unity Comprehensive"); assert.equal((await api(s + "/students")).data.students.length, 2);
  assert.ok((await api(s + "/overview")).data.staff.some(p => p.email === "tolu@school.ng")); await here.close();

  /* Putting a copy back keeps what it replaced. A wrong file changes nothing. */
  const wrong = join(at, "wrong.tar.gz"); writeFileSync(wrong, "not a copy"); await assert.rejects(restoreSchool({ dataDir, file: wrong }), /isn't a School Box copy/);
  const back = await restoreSchool({ dataDir, file: listSchoolBackups(copies)[0].path }); assert.equal(back.name, "Unity College"); assert.ok(readdirSync(at).includes(back.kept));
  here = await openSchoolHere({ dataDir, port: 0 }); assert.equal((await client(here)(s + "/students")).data.students.length, 1); await here.close();
});

test("the app copies changed records when the window closes, and says when they stop", async t => {
  const at = folder(t), dataDir = join(at, "database"), safetyDir = join(at, "copies"), usb = join(at, "usb"); let child = null, lost = 0;
  const entry = join(at, "entry.mjs");
  /* Node's child process, dressed as Electron's utility process. */
  writeFileSync(entry, `import { EventEmitter } from "node:events"; const port = new EventEmitter(); port.postMessage = m => process.send(m); process.on("message", data => port.emit("message", { data })); process.parentPort = port; await import(${JSON.stringify(new URL("../desktop/school-process.mjs", import.meta.url).href)}); process.send({ ready: true });`);
  const records = createSchoolRecords({ dataDir, safetyDir, onLost: () => { lost += 1; }, fork: () => { const c = child = fork(entry), queue = []; let ready = false; c.on("message", m => { if (m.ready) { ready = true; queue.splice(0).forEach(q => c.send(q)); } }); c.postMessage = m => ready ? c.send(m) : queue.push(m); return c; } });
  assert.equal(records.exists(), false); assert.equal(await records.backupTo(usb), "", "nothing to copy yet");
  const [first, second] = await Promise.all([records.open("Unity College"), records.open("Unity College")]); assert.equal(first, second, "two presses open one school");
  await records.close(); assert.equal(records.isOpen(), false); assert.equal(listSchoolBackups(safetyDir).length, 1); assert.equal(listSchoolBackups(usb).length, 1);
  assert.deepEqual(readFileSync(listSchoolBackups(usb)[0].path), readFileSync(listSchoolBackups(safetyDir)[0].path));
  await records.open(); await assert.rejects(records.restore("x"), /Close School management first/); const gone = new Promise(done => child.once("exit", done)); child.kill(); await gone; assert.equal(lost, 1);
  assert.equal((await records.open()).name, "Unity College", "it opens again after stopping"); await records.close();
});

test("the button is at the top right of every screen, and there is no sign-in step", () => {
  const panel = readFileSync(fileURLToPath(new URL("../desktop/panel.html", import.meta.url)), "utf8"), head = panel.slice(panel.indexOf('<header class="head">'), panel.indexOf("</header>"));
  assert.match(head, /id="open-school"/); assert.equal(panel.match(/id="open-school"/g).length, 1); assert.doesNotMatch(panel, /data-view="school"|Sign in with your GradePath account/);
});
