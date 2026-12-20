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
