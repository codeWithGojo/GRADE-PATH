// Phase 6 over HTTP: guardian linking, published-only report cards, notifications. Its own file and server so the
// per-IP sign-up limit isn't shared with the other API tests. School data in PGlite (real Postgres + row-level security).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";
import { createTenancy } from "../server/tenancy.mjs";
import { migratedDatabase, addUser } from "./helpers/pglite.mjs";

let server, base, pg;
before(async () => {
  const database = await migratedDatabase();
  pg = database.pg;
  const config = settings({});
  config.database = ":memory:";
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

test("Phase 6 over HTTP: a parent links with a code and consent, sees a card only once published, and outsiders see nothing", async () => {
  const owner = await person("parents-owner@school.example");
  const parent = await person("parent@home.example");
  const stranger = await person("parents-stranger@home.example");
  const schoolId = (await call("/api/schools", { method: "POST", cookie: owner, body: { name: "Grace School", slug: "grace" } })).data.school.id;
  const at = path => "/api/schools/" + schoolId + "/" + path;
  const sessionId = (await call(at("sessions"), { method: "POST", cookie: owner, body: { name: "2026/2027" } })).data.session.id;
  const termId = (await call(at("terms"), { method: "POST", cookie: owner, body: { sessionId, number: 2 } })).data.term.id;
  await call(at("terms/" + termId + "/current"), { method: "POST", cookie: owner });
  const classId = (await call(at("classes"), { method: "POST", cookie: owner, body: { name: "PRY5 Gold", level: "PRY5" } })).data.class.id;
  const subjectId = (await call(at("subjects"), { method: "POST", cookie: owner, body: { name: "English" } })).data.subject.id;
  await call(at("classes/" + classId + "/subjects"), { method: "POST", cookie: owner, body: { subjects: [{ subjectId }] } });
  const [kid] = (await call(at("students"), { method: "POST", cookie: owner, body: { students: [{ admissionNo: "G/1", fullName: "Tobi Ade", className: "PRY5 Gold" }] } })).data.students;
  const [exam] = (await call(at("assessment"), { method: "POST", cookie: owner, body: { components: [{ name: "Exam", maxScore: 100 }] } })).data.components;
  await call(at("scores"), { method: "POST", cookie: owner, body: { classId, subjectId, entries: [{ studentId: kid.id, componentId: exam.id, score: 72 }] } });

  assert.equal((await call(at("guardians"), { method: "POST", cookie: stranger, body: { fullName: "Spy", email: "spy@home.example", children: [{ studentId: kid.id, relationship: "other" }] } })).status, 403);
  const added = await call(at("guardians"), { method: "POST", cookie: owner, body: { fullName: "Bola Ade", email: "parent@home.example", children: [{ studentId: kid.id, relationship: "mother" }] } });
  assert.equal(added.status, 201);
  const strangerPreview = await call("/api/guardian/preview", { method: "POST", cookie: stranger, body: { token: added.data.token } });
  assert.equal(strangerPreview.status, 403, JSON.stringify(strangerPreview.data));
  const preview = await call("/api/guardian/preview", { method: "POST", cookie: parent, body: { token: added.data.token } });
  assert.deepEqual(preview.data.children.map(c => c.fullName), ["Tobi Ade"]);
  assert.equal((await call("/api/guardian/accept", { method: "POST", cookie: parent, body: { token: added.data.token } })).status, 400, "consent required");
  assert.equal((await call("/api/guardian/accept", { method: "POST", cookie: parent, body: { token: added.data.token, consent: true } })).status, 200);

  assert.deepEqual((await call("/api/guardian/children", { cookie: parent })).data.children.map(c => c.fullName), ["Tobi Ade"]);
  assert.deepEqual((await call("/api/guardian/children", { cookie: stranger })).data.children, []);
  assert.equal((await call("/api/guardian/children/" + kid.id, { cookie: stranger })).status, 404);
  assert.equal((await call("/api/guardian/children/" + kid.id + "/report-cards/" + termId, { cookie: parent })).status, 404, "not published yet");

  const published = await call(at("result-locks"), { method: "POST", cookie: owner, body: { classId, status: "published" } });
  assert.deepEqual([published.data.lock.status, published.data.notified], ["published", 1]);
  const card = await call("/api/guardian/children/" + kid.id + "/report-cards/" + termId, { cookie: parent });
  assert.deepEqual([card.status, card.data.subjects[0].total, card.data.overall.positionText], [200, 72, "1st"]);
  const notices = await call("/api/notifications", { cookie: parent });
  assert.match(notices.data.notifications[0].title, /Tobi's Second term 2026\/2027 report card is ready/);
  assert.equal((await call("/api/notifications/read", { method: "POST", cookie: parent, body: { all: true } })).data.marked, 1);

  assert.equal((await call("/api/guardian/children/" + kid.id + "/withdraw", { method: "POST", cookie: parent, body: { reason: "Testing" } })).status, 200);
  assert.equal((await call("/api/guardian/children/" + kid.id, { cookie: parent })).status, 404);
  const log = await call(at("guardian-log"), { cookie: owner });
  assert.ok(log.data.log.some(row => row.action === "consent.withdraw"));
});
