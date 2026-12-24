// Phase 3 over HTTP: school creation, School Box link codes, device registration and result upload.
// Accounts live in the usual SQLite store; school data in PGlite (real Postgres + row-level security).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";
import { createTenancy } from "../server/tenancy.mjs";
import { migratedDatabase, addUser, ulid } from "./helpers/pglite.mjs";

let server, base, pg;
before(async () => {
  const database = await migratedDatabase();
  pg = database.pg;
  const config = settings({});
  config.database = ":memory:"; config.siteAdmin = true; // the old admin routes, kept behind GRADEPATH_SITE_ADMIN
  ({ server } = createApp(config, undefined, { tenancy: createTenancy(database.db) }));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  base = "http://127.0.0.1:" + server.address().port;
});
after(() => new Promise(resolve => server.close(resolve)));

async function call(path, { method = "GET", body, cookie, headers = {} } = {}) {
  const response = await fetch(base + path, {
    method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(method !== "GET" && !path.startsWith("/api/device/") ? { origin: base } : {}),
      ...(cookie ? { cookie } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: response.status, data: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
}

async function person(email) {
  const signed = await call("/api/register", { method: "POST", body: { email, password: "correct horse battery" } });
  await addUser(pg, signed.data.account.id, email);
  return signed.cookie;
}

const result = n => ({ id: ulid(n), examId: "EX1", examTitle: "Mock 1", template: "jamb", studentRef: "S" + n, studentLoginId: "GP-" + n,
  studentName: "Student " + n, className: "SS3A", score: 250, maxScore: 400, submittedAt: Date.now() - 60_000, detail: {} });

test("end to end: create a school, issue a code, link a box, upload, revoke", async () => {
  const owner = await person("owner@school.example");
  const stranger = await person("stranger@school.example");

  assert.equal((await call("/api/schools")).status, 401);
  const created = await call("/api/schools", { method: "POST", cookie: owner, body: { name: "Unity College", slug: "unity" } });
  assert.equal(created.status, 201);
  const schoolId = created.data.school.id;
  assert.deepEqual((await call("/api/schools", { cookie: owner })).data.schools.map(s => s.slug), ["unity"]);
  assert.deepEqual((await call("/api/schools", { cookie: stranger })).data.schools, []);

  const issued = await call("/api/schools/" + schoolId + "/devices", { method: "POST", cookie: owner, body: { name: "Lab PC" } });
  assert.equal(issued.status, 201);
  assert.equal((await call("/api/schools/" + schoolId + "/devices", { method: "POST", cookie: stranger, body: { name: "X" } })).status, 403);
  assert.equal((await call("/api/schools/" + schoolId + "/devices", { cookie: stranger })).status, 403);

  const registered = await call("/api/device/register", { method: "POST", body: { code: issued.data.code, appVersion: "0.2.0" } });
  assert.equal(registered.status, 201);
  assert.equal(registered.data.school.name, "Unity College");
  const device = { authorization: "Device " + registered.data.secret };

  assert.equal((await call("/api/device/status", { headers: device })).data.school.id, schoolId);
  assert.equal((await call("/api/device/status")).status, 401);
  const synced = await call("/api/device/sync", { method: "POST", headers: device, body: { batchId: ulid(900), results: [result(1), result(2)] } });
  assert.deepEqual(synced.data.counts, { accepted: 2, duplicates: 0, conflicts: 0, rejected: 0 });
  assert.equal((await call("/api/schools/" + schoolId + "/results", { cookie: owner })).data.results.length, 2);
  assert.equal((await call("/api/schools/" + schoolId + "/results", { cookie: stranger })).status, 403);
  assert.equal((await call("/api/schools/" + schoolId + "/sync-history", { cookie: owner })).data.batches.length, 1);

  const revoked = await call("/api/schools/" + schoolId + "/devices/" + registered.data.deviceId + "/revoke", { method: "POST", cookie: owner });
  assert.equal(revoked.data.device.status, "revoked");
  const refused = await call("/api/device/sync", { method: "POST", headers: device, body: { batchId: ulid(901), results: [] } });
  assert.equal(refused.status, 401);
  assert.equal(refused.data.reason, "revoked");
});

test("school records over HTTP: term, class, students, teacher invite, and the box roster", async () => {
  const owner = await person("head@records.example");
  const teacherEmail = "teacher@records.example";
  const teacher = await person(teacherEmail);
  const schoolId = (await call("/api/schools", { method: "POST", cookie: owner, body: { name: "Records High", slug: "records-high" } })).data.school.id;
  const post = (path, body, cookie = owner) => call("/api/schools/" + schoolId + path, { method: "POST", cookie, body: body ?? {} });

  const session = (await post("/sessions", { name: "2026/2027" })).data.session;
  const term = (await post("/terms", { sessionId: session.id, number: 1 })).data.term;
  assert.equal((await post("/terms/" + term.id + "/current")).data.currentTerm.number, 1);
  const klass = (await post("/classes", { name: "SS1 Blue", level: "SS1" })).data.class;
  const added = await post("/students", { students: [
    { admissionNo: "RH/001", fullName: "Ngozi Ade", className: "SS1 Blue" }, { admissionNo: "RH/002", fullName: "Tunde Bello", className: "SS1 Blue" },
    { admissionNo: "RH/003", fullName: "Not Placed" }] });
  assert.equal(added.status, 201);
  assert.equal((await call("/api/schools/" + schoolId + "/students?classId=" + klass.id, { cookie: owner })).data.students.length, 2);
  assert.equal((await post("/classes", { name: "Bad", level: "SS9" })).status, 400);
  assert.equal((await call("/api/schools/" + schoolId + "/nothing-here", { cookie: owner })).status, 404);

  // Invite a teacher; they accept with the token while signed in as the invited email.
  const invited = await post("/invites", { email: teacherEmail, role: "teacher" });
  assert.equal((await call("/api/schools/" + schoolId + "/overview", { cookie: teacher })).status, 403);
  const accepted = await call("/api/invites/accept", { method: "POST", cookie: teacher, body: { token: invited.data.token } });
  assert.equal(accepted.data.role, "teacher");
  assert.deepEqual((await call("/api/schools/" + schoolId + "/overview", { cookie: teacher })).data.classes, [], "no classes assigned yet");
  assert.equal((await post("/classes", { name: "T", level: "SS1" }, teacher)).status, 403);

  // A linked box downloads the roster (placed, active students only) and its uploads link to cloud students.
  const code = (await post("/devices", { name: "Lab" })).data.code;
  const box = { authorization: "Device " + (await call("/api/device/register", { method: "POST", body: { code } })).data.secret };
  const roster = (await call("/api/device/roster", { headers: box })).data;
  assert.equal(roster.term.session, "2026/2027");
  assert.deepEqual(roster.students.map(s => [s.admissionNo, s.className]), [["RH/001", "SS1 Blue"], ["RH/002", "SS1 Blue"]]);
  assert.equal(Object.keys(roster.students[0]).sort().join(), "admissionNo,className,fullName,id", "only what the box needs");
  const item = { ...result(50), studentCloudId: roster.students[0].id };
  const outsider = { ...result(51), studentCloudId: "someone-elses-student" };
  await call("/api/device/sync", { method: "POST", headers: box, body: { batchId: ulid(950), results: [item, outsider] } });
  const stored = (await call("/api/schools/" + schoolId + "/results", { cookie: owner })).data.results;
  assert.equal(stored.find(r => r.id === item.id).studentId, roster.students[0].id);
  assert.equal(stored.find(r => r.id === outsider.id).studentId, null);
});

test("school routes still need a same-site browser request", async () => {
  const owner = await person("csrf@school.example");
  const response = await fetch(base + "/api/schools", { method: "POST", headers: { "content-type": "application/json", cookie: owner, origin: "https://evil.example" },
    body: JSON.stringify({ name: "Evil", slug: "evil" }) });
  assert.equal(response.status, 403);
});

test("without the hosted database, school routes say so", async () => {
  const config = settings({});
  config.database = ":memory:";
  const { server: plain } = createApp(config);
  await new Promise(resolve => plain.listen(0, "127.0.0.1", resolve));
  const response = await fetch("http://127.0.0.1:" + plain.address().port + "/api/device/status");
  assert.equal(response.status, 503);
  await new Promise(resolve => plain.close(resolve));
});

test("Phase 4 over HTTP: scheme, score entry, broadsheet, lock, report card, and outsiders refused", async () => {
  const owner = await person("academics-owner@school.example");
  const stranger = await person("academics-stranger@school.example");
  const schoolId = (await call("/api/schools", { method: "POST", cookie: owner, body: { name: "Hope Academy", slug: "hope" } })).data.school.id;
  const at = path => "/api/schools/" + schoolId + "/" + path;
  const sessionId = (await call(at("sessions"), { method: "POST", cookie: owner, body: { name: "2026/2027" } })).data.session.id;
  const termId = (await call(at("terms"), { method: "POST", cookie: owner, body: { sessionId, number: 1 } })).data.term.id;
  await call(at("terms/" + termId + "/current"), { method: "POST", cookie: owner });
  const classId = (await call(at("classes"), { method: "POST", cookie: owner, body: { name: "JSS1 Blue", level: "JSS1" } })).data.class.id;
  const subjectId = (await call(at("subjects"), { method: "POST", cookie: owner, body: { name: "Basic Science" } })).data.subject.id;
  await call(at("classes/" + classId + "/subjects"), { method: "POST", cookie: owner, body: { subjects: [{ subjectId }] } });
  const added = await call(at("students"), { method: "POST", cookie: owner, body: { students: [
    { admissionNo: "H/1", fullName: "Amaka Nwosu", className: "JSS1 Blue" }, { admissionNo: "H/2", fullName: "Tunde Bello", className: "JSS1 Blue" }] } });
  const [amaka, tunde] = added.data.students;

  assert.equal((await call(at("assessment"), { method: "POST", cookie: owner, body: { components: [{ name: "CA", maxScore: 30 }] } })).status, 400);
  const scheme = await call(at("assessment"), { method: "POST", cookie: owner, body: { components: [{ name: "CA", maxScore: 40 }, { name: "Exam", maxScore: 60 }] } });
  assert.equal(scheme.status, 200);
  const [ca, exam] = scheme.data.components.map(c => c.id);
  assert.equal((await call(at("assessment"), { cookie: stranger })).status, 403);

  const saved = await call(at("scores"), { method: "POST", cookie: owner, body: { classId, subjectId, entries: [
    { studentId: amaka.id, componentId: ca, score: 35 }, { studentId: amaka.id, componentId: exam, score: 50 },
    { studentId: tunde.id, componentId: ca, score: 20 }, { studentId: tunde.id, componentId: exam, score: 25 }] } });
  assert.deepEqual(saved.data, { saved: 4, cleared: 0 });
  assert.equal((await call(at("scores"), { method: "POST", cookie: stranger, body: { classId, subjectId, entries: [{ studentId: amaka.id, componentId: ca, score: 1 }] } })).status, 403);

  const sheet = await call(at("scores") + "?classId=" + classId + "&subjectId=" + subjectId, { cookie: owner });
  assert.equal(sheet.data.students.find(s => s.id === amaka.id).scores[exam], 50);
  const broadsheet = await call(at("broadsheet") + "?classId=" + classId, { cookie: owner });
  assert.deepEqual(broadsheet.data.students.map(s => [s.fullName, s.average, s.positionText]), [["Amaka Nwosu", 85, "1st"], ["Tunde Bello", 45, "2nd"]]);
  assert.equal((await call(at("broadsheet") + "?classId=" + classId, { cookie: stranger })).status, 403);

  assert.equal((await call(at("result-locks"), { method: "POST", cookie: owner, body: { classId, status: "locked" } })).data.lock.status, "locked");
  const blocked = await call(at("scores"), { method: "POST", cookie: owner, body: { classId, subjectId, entries: [{ studentId: amaka.id, componentId: ca, score: 1 }] } });
  assert.equal(blocked.status, 409);

  assert.equal((await call(at("report-cards/" + amaka.id), { method: "POST", cookie: owner, body: { formComment: "Keep it up.", principalComment: "Excellent." } })).status, 200);
  const card = await call(at("report-cards/" + amaka.id), { cookie: owner });
  assert.deepEqual([card.data.overall.positionText, card.data.subjects[0].grade, card.data.comments.principalComment], ["1st", "A1", "Excellent."]);
  assert.equal((await call(at("report-cards/" + amaka.id), { cookie: stranger })).status, 403);
});

test("platform routes: signed-in GradePath admins only", async () => {
  const user = await person("someone@school.example");
  assert.equal((await call("/api/platform/schools")).status, 401);
  assert.equal((await call("/api/platform/schools", { cookie: user })).status, 403);
  assert.equal((await call("/api/platform/schools/x/status", { method: "POST", cookie: user, body: { status: "active" } })).status, 403);
  await pg.exec("RESET ROLE");
  await pg.query("UPDATE gradepath.users SET role = 'admin' WHERE email = $1", ["someone@school.example"]);
  await pg.exec("SET ROLE gradepath_app");
  const listed = await call("/api/platform/schools", { cookie: user });
  assert.equal(listed.status, 200);
  assert.ok(listed.data.schools.length >= 1);
});
