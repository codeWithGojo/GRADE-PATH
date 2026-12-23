// Phase 3: School Box device identity and result sync, on a real Postgres engine (PGlite) as a non-superuser role.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createDevices, checkResult } from "../server/devices.mjs";
import { examResults, schoolDevices, deviceCredentials } from "../server/tenancy-schema.mjs";
import { migratedDatabase, ulid } from "./helpers/pglite.mjs";

const result = (n, extra = {}) => ({
  id: ulid(n), examId: "EXAM1", examTitle: "SS3 JAMB mock 1", template: "jamb", studentRef: "STU" + n,
  studentLoginId: "gp-" + n, studentName: "Student " + n, className: "SS3A", score: 200 + n, maxScore: 400,
  submittedAt: Date.UTC(2026, 11, 20, 10), detail: { subjects: [{ name: "Use of English", score: 60 }] }, ...extra
});

let db, tenancy, devices, alpha, bravo;
const owner = { id: "u-owner" }, other = { id: "u-other" }, teacher = { id: "u-teacher" };

before(async () => {
  ({ db } = await migratedDatabase({ users: ["u-owner", "u-other", "u-teacher", "u-staff"], admins: ["u-staff"] }));
  let n = 0, clock = Date.UTC(2026, 11, 20, 12);
  tenancy = createTenancy(db, { now: () => clock });
  devices = createDevices(tenancy, { now: () => clock, newId: () => "dev-" + ++n });
  alpha = await tenancy.createSchool(owner, { name: "Alpha College", slug: "alpha" });
  bravo = await tenancy.createSchool(other, { name: "Bravo Academy", slug: "bravo" });
  await tenancy.withContext({ schoolId: alpha.id, platform: true }, tx => tx.execute(sql`INSERT INTO gradepath.school_memberships
    VALUES (${alpha.id}, 'u-teacher', 'teacher', 'active', 1, 1)`));
});

async function linkedBox(school, user, name = "ICT lab") {
  const { code } = await devices.issue(user, school.id, { name });
  return devices.register({ code, appVersion: "0.2.0" });
}

test("only a school owner or admin can issue a link code", async () => {
  await assert.rejects(devices.issue(teacher, alpha.id, { name: "Lab" }), { status: 403 });
  await assert.rejects(devices.issue(other, alpha.id, { name: "Lab" }), { status: 403 });
  await assert.rejects(devices.issue(owner, alpha.id, { name: " " }), { status: 400 });
  const issued = await devices.issue(owner, alpha.id, { name: "Library PC" });
  assert.match(issued.code, /^[A-Z2-9]{5}(-[A-Z2-9]{5}){3}$/);
  assert.equal(issued.device.status, "pending");
});

test("a box registers with its code once and learns its school from the code", async () => {
  const { code } = await devices.issue(owner, alpha.id, { name: "Hall PC" });
  const linked = await devices.register({ code: code.toLowerCase().replaceAll("-", " "), appVersion: "0.2.0", schoolId: bravo.id });
  assert.equal(linked.school.id, alpha.id, "a school id sent by the box is ignored");
  assert.equal(linked.deviceName, "Hall PC");
  assert.match(linked.secret, /^[\w-]{43}$/);
  await assert.rejects(devices.register({ code }), { status: 400 }, "a code works only once");
  const listed = await devices.list(owner, alpha.id);
  assert.equal(listed.find(d => d.id === linked.deviceId).status, "active");
  assert.equal("secretHash" in listed[0], false, "hashes are never listed");
});

test("wrong and expired codes are refused", async () => {
  await assert.rejects(devices.register({ code: "AAAAA-AAAAA-AAAAA-AAAAA" }), { status: 400 });
  let clock = Date.UTC(2026, 11, 20, 12);
  const timed = createDevices(tenancy, { now: () => clock, newId: () => "dev-timed" });
  const { code } = await timed.issue(owner, alpha.id, { name: "Old code" });
  clock += 25 * 3_600_000;
  await assert.rejects(timed.register({ code }), { status: 400 });
});

test("invalid secrets are refused", async () => {
  await assert.rejects(devices.status("nope"), { status: 401 });
  await assert.rejects(devices.status("x".repeat(43)), { status: 401 });
});

test("results upload once; a retry is a duplicate, changed content is a conflict, bad rows are rejected", async () => {
  const box = await linkedBox(alpha, owner);
  const first = await devices.sync(box.secret, { batchId: ulid(100), results: [result(1), result(2)] });
  assert.deepEqual(first.counts, { accepted: 2, duplicates: 0, conflicts: 0, rejected: 0 });
  const retry = await devices.sync(box.secret, { batchId: ulid(100), results: [result(1), result(2)] });
  assert.deepEqual(retry.counts, { accepted: 0, duplicates: 2, conflicts: 0, rejected: 0 });
  const mixed = await devices.sync(box.secret, { batchId: ulid(101), results: [result(1, { score: 399 }), result(3, { score: 500 }), { id: "bad" }] });
  assert.deepEqual(mixed.results.map(r => r.status), ["conflict", "rejected", "rejected"]);
  const kept = await devices.results(owner, alpha.id);
  assert.deepEqual(kept.map(r => [r.studentLoginId, r.score]).sort(), [["GP-1", 201], ["GP-2", 202]], "the first copy wins");
  const history = await devices.history(owner, alpha.id);
  assert.equal(history.conflicts.length, 1);
  assert.equal(history.conflicts[0].incoming.score, 399);
  assert.ok(history.batches.some(b => b.id === ulid(100) && b.accepted === 2), "a retried batch keeps its first counts");
});

test("a box's uploads land in its own school only, and each school sees only its own", async () => {
  const boxB = await linkedBox(bravo, other, "Bravo lab");
  const sent = await devices.sync(boxB.secret, { batchId: ulid(200), results: [result(1)] });
  assert.equal(sent.counts.accepted, 1, "the same result id in another school is a different record");
  assert.equal(sent.school.id, bravo.id);
  const alphaSees = (await devices.results(owner, alpha.id)).map(r => r.deviceId);
  const bravoSees = (await devices.results(other, bravo.id)).map(r => r.deviceId);
  assert.ok(!alphaSees.includes(boxB.deviceId));
  assert.deepEqual([...new Set(bravoSees)], [boxB.deviceId]);
  await assert.rejects(devices.results(other, alpha.id), { status: 403 });
  await assert.rejects(devices.revoke(other, alpha.id, boxB.deviceId), { status: 403 });
  await assert.rejects(devices.revoke(owner, alpha.id, boxB.deviceId), { status: 404 }, "can't revoke another school's box");
});

test("a batch id can't be reused by another box", async () => {
  const boxA = await linkedBox(alpha, owner, "Second lab");
  await assert.rejects(devices.sync(boxA.secret, { batchId: ulid(200), results: [] }), { status: 409 });
});

test("a revoked box is refused, and its synced results stay", async () => {
  const box = await linkedBox(alpha, owner, "To remove");
  await devices.sync(box.secret, { batchId: ulid(300), results: [result(30)] });
  await assert.rejects(devices.revoke(teacher, alpha.id, box.deviceId), { status: 403 });
  assert.equal((await devices.revoke(owner, alpha.id, box.deviceId)).status, "revoked");
  await assert.rejects(devices.sync(box.secret, { batchId: ulid(301), results: [result(31)] }), error => error.status === 401 && error.reason === "revoked");
  await assert.rejects(devices.revoke(owner, alpha.id, box.deviceId), { status: 404 });
  assert.ok((await devices.results(owner, alpha.id)).some(r => r.id === ulid(30)));
});

test("a suspended school's box can't upload", async () => {
  const box = await linkedBox(bravo, other, "Suspend test");
  const setStatus = status => tenancy.asPlatform("u-staff", tx => tx.execute(sql`UPDATE gradepath.schools SET status = ${status} WHERE id = ${bravo.id}`));
  await setStatus("suspended");
  await assert.rejects(devices.sync(box.secret, { batchId: ulid(400), results: [] }), error => error.status === 403 && error.reason === "suspended");
  await assert.rejects(tenancy.inSchool(other.id, bravo.id, ["owner"], () => null), { status: 403 }, "a suspended school's staff are locked out too");
  const unsigned = await tenancy.withContext({ schoolId: bravo.id }, tx => tx.execute(sql`UPDATE gradepath.schools SET status = 'active' WHERE id = ${bravo.id} RETURNING id`));
  assert.equal(unsigned.rows.length, 0, "nobody signed in changes nothing");
  await assert.rejects(tenancy.withContext({ userId: other.id, schoolId: bravo.id }, tx => tx.execute(sql`UPDATE gradepath.schools SET status = 'active' WHERE id = ${bravo.id}`)),
    error => /Only GradePath/.test(error.message + (error.cause?.message ?? "")), "a school can't reactivate itself");
  await setStatus("active");
});

test("device tables are walled off: no context sees nothing, a credential hash finds only its own row", async () => {
  assert.equal((await db.select().from(schoolDevices)).length, 0);
  assert.equal((await db.select().from(deviceCredentials)).length, 0);
  assert.equal((await db.select().from(examResults)).length, 0);
  const rows = await tenancy.withContext({ credentialHash: "0".repeat(64) }, tx => tx.select().from(deviceCredentials));
  assert.equal(rows.length, 0);
  // The app role has no UPDATE or DELETE privilege on synced results at all (migration 009).
  const denied = error => /permission denied/.test(error.cause?.message ?? error.message);
  await assert.rejects(tenancy.withContext({ schoolId: alpha.id }, tx => tx.execute(sql`UPDATE gradepath.exam_results SET score = 0`)), denied, "results can't be edited");
  await assert.rejects(tenancy.withContext({ schoolId: alpha.id }, tx => tx.execute(sql`DELETE FROM gradepath.exam_results`)), denied, "results can't be deleted");
});

test("result validation", () => {
  const now = Date.UTC(2026, 11, 20);
  assert.ok(checkResult(result(5), now).row);
  assert.match(checkResult(result(5, { score: -1 }), now).reason, /Score/);
  assert.match(checkResult(result(5, { template: "x" }), now).reason, /exam type/);
  assert.match(checkResult(result(5, { submittedAt: now + 3 * 86_400_000 }), now).reason, /time/);
  assert.match(checkResult(result(5, { studentName: "" }), now).reason, /missing/);
});
