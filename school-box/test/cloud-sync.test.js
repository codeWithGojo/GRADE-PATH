// Phase 3: a real School Box (SQLite file) syncing to a real GradePath server (Node HTTP + PGlite Postgres with
// row-level security). Covers registration, offline exams, reconnection, duplicates, revocation and restarts.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { openDatabase } from "../src/db.js";
import { createExamService } from "../src/exam-service.js";
import { createCloudSync, backoffMs, checkCloudUrl } from "../src/cloud.js";
import { createApp } from "../../server.mjs";
import { settings } from "../../server/config.mjs";
import { createTenancy } from "../../server/tenancy.mjs";
import { migratedDatabase, addUser } from "../../test/helpers/pglite.mjs";

const require = createRequire(import.meta.url);
const content = require("../../bank-content.js");
const subjectIds = name => content.questions.filter(q => q.subject === name && q.type === "objective").map(q => q.id);

let cloud, cloudUrl, pg, dir, ownerCookie, schoolId, online = true;
/* fetch that can be "unplugged" to simulate the school losing internet. */
const net = (url, init) => online ? fetch(url, init) : Promise.reject(new TypeError("fetch failed"));

before(async () => {
  dir = mkdtempSync(join(tmpdir(), "gp-sync-"));
  const database = await migratedDatabase();
  pg = database.pg;
  const config = settings({});
  config.database = ":memory:";
  ({ server: cloud } = createApp(config, undefined, { tenancy: createTenancy(database.db) }));
  await new Promise(resolve => cloud.listen(0, "127.0.0.1", resolve));
  cloudUrl = "http://127.0.0.1:" + cloud.address().port;
  const post = (path, body, cookie) => fetch(cloudUrl + path, { method: "POST", headers: { "content-type": "application/json", origin: cloudUrl, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
  const signed = await post("/api/register", { email: "head@unity.example", password: "correct horse battery" });
  ownerCookie = signed.headers.get("set-cookie").split(";")[0];
  await addUser(pg, (await signed.json()).account.id);
  schoolId = (await (await post("/api/schools", { name: "Unity College", slug: "unity" }, ownerCookie)).json()).school.id;
});
after(async () => { await new Promise(resolve => cloud.close(resolve)); rmSync(dir, { recursive: true, force: true }); });

async function linkCode(name = "Lab PC") {
  const response = await fetch(cloudUrl + "/api/schools/" + schoolId + "/devices", { method: "POST",
    headers: { "content-type": "application/json", origin: cloudUrl, cookie: ownerCookie }, body: JSON.stringify({ name }) });
  return (await response.json()).code;
}
async function cloudResults() {
  return (await (await fetch(cloudUrl + "/api/schools/" + schoolId + "/results", { headers: { cookie: ownerCookie } })).json()).results;
}

function openBox(file, clockStart = Date.now()) {
  const box = openDatabase(join(dir, file));
  let now = clockStart;
  const service = createExamService({ ...box, schoolId: "school-1", clock: () => now });
  // Reversible stand-in for Electron safeStorage, to prove the secret is not stored as plain text.
  const protect = text => "enc:" + Buffer.from(text).toString("base64"), unprotect = text => Buffer.from(text.slice(4), "base64").toString();
  const sync = createCloudSync({ service, fetch: net, clock: () => now, protect, unprotect, appVersion: "0.2.0", random: () => 0.5 });
  return { box, service, sync, advance: ms => { now += ms; } };
}

/* Runs one weekly test for n students, fully offline, and submits it. */
function runExam(service, n, prefix) {
  service.addQuestions(content.questions.filter(q => q.subject === "Mathematics"), content.passages);
  const exam = service.createExam({ title: "Weekly maths " + prefix, template: "weekly", minutes: 30, subjects: [{ name: "Mathematics", questionIds: subjectIds("Mathematics").slice(0, 5) }] });
  service.setExamStatus(exam, "open");
  for (let i = 1; i <= n; i++) {
    const id = service.addStudent({ loginId: prefix + "-00" + i, pin: "1234", name: prefix + " student " + i, className: "SS2B" });
    const view = service.startSession(exam, id, "device-" + i);
    service.submit(view.sessionId, id);
  }
}

test("addresses and retry timing", () => {
  assert.equal(checkCloudUrl("https://gradepath.example/x"), "https://gradepath.example");
  assert.equal(checkCloudUrl("http://localhost:3000"), "http://localhost:3000");
  assert.throws(() => checkCloudUrl("http://gradepath.example"), /https/);
  assert.deepEqual([1, 2, 3, 10].map(n => backoffMs(n, () => 0.5)), [30_000, 60_000, 120_000, 1_800_000]);
});

test("exams run offline, results wait, then upload once when the box reconnects", async () => {
  const { box, service, sync, advance } = openBox("a.sqlite");
  try {
    await assert.rejects(sync.syncNow(), /Link this box/);
    await assert.rejects(sync.link({ url: cloudUrl, code: "WRONG-CODE0-00000-00000" }), /wrong or has expired/);
    const linked = await sync.link({ url: cloudUrl, code: await linkCode() });
    assert.equal(linked.school.name, "Unity College");
    assert.equal(linked.secretProtected, true);
    assert.match(service.setting("cloud").secret, /^enc:/, "the secret is stored encrypted");

    online = false;
    runExam(service, 3, "OFF");
    await assert.rejects(sync.syncNow(), /Can't reach GradePath/);
    let state = sync.status();
    assert.deepEqual(state.counts, { pending: 3, failed: 0, sent: 0, conflicts: 0 }, "nothing is lost offline");
    assert.equal(state.connected, false);
    assert.ok(state.nextAttemptAt > Date.now(), "the next try is scheduled with backoff");

    online = true;
    advance(60_000);
    state = await sync.syncNow();
    assert.deepEqual(state.counts, { pending: 0, failed: 0, sent: 3, conflicts: 0 });
    assert.equal(state.connected, true);
    assert.equal(state.history[0].accepted, 3);
    const uploaded = await cloudResults();
    assert.equal(uploaded.length, 3);
    assert.deepEqual(uploaded.map(r => r.className), ["SS2B", "SS2B", "SS2B"]);

    // A box that crashed after the upload but before marking it sent re-sends: GradePath counts duplicates, not new rows.
    box.sqlite.prepare("UPDATE outbox SET sent_at = NULL, cloud_status = ''").run();
    state = await sync.syncNow();
    assert.equal(state.history[0].duplicates, 3);
    assert.equal((await cloudResults()).length, 3);
  } finally { box.close(); }
});

test("after a restart the box still knows its link and its queue", async () => {
  let opened = openBox("restart.sqlite");
  await opened.sync.link({ url: cloudUrl, code: await linkCode("Restart PC") });
  online = false;
  runExam(opened.service, 2, "RST");
  await assert.rejects(opened.sync.syncNow());
  opened.box.close();

  online = true;
  opened = openBox("restart.sqlite");
  try {
    assert.equal(opened.sync.status().linked, true);
    assert.equal(opened.sync.status().counts.pending, 2);
    assert.equal((await opened.sync.syncNow()).counts.sent, 2);
  } finally { opened.box.close(); }
});

test("a result GradePath rejects is kept, explained, and can be retried", async () => {
  const { box, service, sync } = openBox("reject.sqlite");
  try {
    await sync.link({ url: cloudUrl, code: await linkCode("Reject PC") });
    runExam(service, 1, "REJ");
    box.sqlite.prepare("UPDATE students SET name = ''").run(); // a damaged local record the cloud must refuse
    const state = await sync.syncNow();
    assert.deepEqual([state.counts.failed, state.counts.pending], [1, 0]);
    assert.match(state.failed[0].reason, /missing/);
    box.sqlite.prepare("UPDATE students SET name = 'Fixed name'").run();
    assert.equal(sync.retryFailed().counts.pending, 1);
    assert.equal((await sync.syncNow()).counts.sent, 1);
  } finally { box.close(); }
});

test("class lists come down from GradePath; results go up linked to the cloud student", async () => {
  const post = async (path, body) => (await fetch(cloudUrl + "/api/schools/" + schoolId + path, { method: "POST",
    headers: { "content-type": "application/json", origin: cloudUrl, cookie: ownerCookie }, body: JSON.stringify(body) })).json();
  const { box, service, sync } = openBox("roster.sqlite");
  try {
    await sync.link({ url: cloudUrl, code: await linkCode("Roster PC") });
    // Before the school sets a current term there is nothing to download.
    assert.equal((await sync.syncNow({ force: true })).roster.term, null);

    const { session } = await post("/sessions", { name: "2026/2027" });
    const { term } = await post("/terms", { sessionId: session.id, number: 1 });
    await post("/terms/" + term.id + "/current", {});
    await post("/classes", { name: "SS3 Gold", level: "SS3" });
    await post("/students", { students: [
      { admissionNo: "UC/2024/001", fullName: "Amaka Okafor", className: "SS3 Gold" },
      { admissionNo: "UC/2024/002", fullName: "Musa Bello", className: "SS3 Gold" }
    ] });
    // A student the school already typed into the box with the same login ID is linked, not duplicated, and keeps their PIN.
    const existing = service.addStudent({ loginId: "UC-2024-002", pin: "8642", name: "Musa B.", className: "SS3" });

    let state = await sync.syncNow({ force: true });
    assert.equal(state.roster.students, 2);
    assert.equal(state.newCards, 1);
    const cards = sync.takeCards();
    assert.deepEqual(cards.map(c => [c.name, c.loginId, c.className]), [["Amaka Okafor", "UC-2024-001", "SS3 Gold"]]);
    assert.match(cards[0].pin, /^\d{4}$/);
    assert.equal(sync.takeCards().length, 0, "cards are handed over once");
    assert.equal(service.login("UC-2024-002", "8642").id, existing, "existing PIN still works");
    assert.equal(service.login("UC-2024-001", cards[0].pin).name, "Amaka Okafor");
    assert.equal(service.listStudents().find(s => s.id === existing).name, "Musa Bello", "name follows GradePath");

    // Running it again changes nothing; the cloud doesn't push PINs or delete box students.
    state = await sync.syncNow({ force: true });
    assert.equal(service.listStudents().length, 2);
    assert.equal(state.newCards, 0);

    // A result from a roster student arrives in GradePath linked to that student.
    service.addQuestions(content.questions.filter(q => q.subject === "Mathematics"), content.passages);
    const exam = service.createExam({ title: "SS3 test", template: "weekly", minutes: 30, subjects: [{ name: "Mathematics", questionIds: subjectIds("Mathematics").slice(0, 3) }] });
    service.setExamStatus(exam, "open");
    const view = service.startSession(exam, existing, "dev-r");
    service.submit(view.sessionId, existing);
    await sync.syncNow();
    const uploaded = (await cloudResults()).find(r => r.id === view.sessionId);
    const roll = await (await fetch(cloudUrl + "/api/schools/" + schoolId + "/students", { headers: { cookie: ownerCookie } })).json();
    assert.equal(uploaded.studentId, roll.students.find(s => s.admissionNo === "UC/2024/002").id);
  } finally { box.close(); }
});

test("a revoked box stops syncing, keeps its results, and can be linked again", async () => {
  const { box, service, sync } = openBox("revoked.sqlite");
  try {
    const linked = await sync.link({ url: cloudUrl, code: await linkCode("Old PC") });
    await fetch(cloudUrl + "/api/schools/" + schoolId + "/devices/" + linked.device.id + "/revoke", { method: "POST", headers: { origin: cloudUrl, cookie: ownerCookie } });
    runExam(service, 1, "REV");
    await assert.rejects(sync.syncNow(), /removed this School Box/);
    let state = sync.status();
    assert.equal(state.revoked, true);
    assert.equal(state.counts.pending, 1, "the result stays on the box");
    await assert.rejects(sync.syncNow(), /removed this box/);
    sync.unlink();
    state = await sync.link({ url: cloudUrl, code: await linkCode("New PC") });
    assert.equal(state.revoked, false);
    assert.equal((await sync.syncNow()).counts.sent, 1);
  } finally { box.close(); }
});
