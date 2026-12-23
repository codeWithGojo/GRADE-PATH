// School Box devices: issuing one-time link codes, activating a box, revoking it, and taking its result uploads.
// A box never names its school: the school comes from the code its admin issued, then from the box's secret.
// Codes and secrets are stored only as SHA-256 digests; the plain values are shown once.
import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { schools, schoolDevices, deviceCredentials, syncBatches, examResults, syncConflicts, students } from "./tenancy-schema.mjs";

const hash = value => createHash("sha256").update(value).digest("hex");
const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/;
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
const CODE_LIFETIME = 24 * 3_600_000;
export const MAX_BATCH = 200;
const TEMPLATES = new Set(["jamb", "waec-objective", "term", "weekly", "practice"]);

function newCode() {
  let code = "";
  for (let index = 0; index < 20; index++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code.match(/.{5}/g).join("-");
}
const normalCode = value => (typeof value === "string" ? value : "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const setSchool = (tx, schoolId) => tx.execute(sql`SELECT set_config('app.school_id', ${schoolId}, true)`);

/* One uploaded result, checked field by field. Returns { row } or { reason }. */
export function checkResult(item, now) {
  if (!item || typeof item !== "object") return { reason: "Not a result." };
  const id = typeof item.id === "string" ? item.id : "";
  if (!ULID.test(id)) return { reason: "Result id must be a ULID." };
  const row = {
    id, examId: clean(item.examId, 64), examTitle: clean(item.examTitle, 120), template: String(item.template || ""),
    studentRef: clean(item.studentRef, 64), studentLoginId: clean(item.studentLoginId, 64).toUpperCase(),
    studentName: clean(item.studentName, 80), className: clean(item.className, 40),
    score: item.score, maxScore: item.maxScore, submittedAt: item.submittedAt
  };
  if (!row.examId || !row.examTitle || !row.studentRef || !row.studentLoginId || !row.studentName) return { reason: "Exam or student details are missing." };
  if (!TEMPLATES.has(row.template)) return { reason: "Unknown exam type." };
  if (!Number.isSafeInteger(row.maxScore) || row.maxScore < 1 || !Number.isSafeInteger(row.score) || row.score < 0 || row.score > row.maxScore) {
    return { reason: "Score must be a whole number between 0 and the maximum." };
  }
  if (!Number.isSafeInteger(row.submittedAt) || row.submittedAt < Date.UTC(2024, 0, 1) || row.submittedAt > now + 86_400_000) {
    return { reason: "Submission time is not valid." };
  }
  const detail = item.detail && typeof item.detail === "object" && !Array.isArray(item.detail) ? JSON.stringify(item.detail) : "{}";
  if (detail.length > 20_000) return { reason: "Result detail is too large." };
  row.detail = detail;
  row.payloadHash = hash(JSON.stringify([row.examId, row.examTitle, row.template, row.studentRef, row.studentLoginId,
    row.studentName, row.className, row.score, row.maxScore, row.submittedAt, row.detail]));
  return { row };
}

export function createDevices(tenancy, { now = () => Date.now(), newId = () => randomUUID(), code = newCode, secret = () => randomBytes(32).toString("base64url"), limits = null } = {}) {
  /* School owner/admin: a new device and its one-time link code (valid 24 hours). */
  async function issue(user, schoolId, input = {}) {
    const name = clean(input.name, 80).replace(/\s+/g, " ");
    if (!name) throw new AppError(400, "Name the School Box, for example \"ICT lab PC\".");
    const plain = code();
    const at = now();
    const device = await tenancy.mayWide(user.id, schoolId, "exams.manage", async tx => {
      await limits?.check(tx, schoolId, "devices", 1);
      const id = newId();
      await tx.insert(schoolDevices).values({ id, schoolId, name, createdBy: user.id, createdAt: at });
      await tx.insert(deviceCredentials).values({ deviceId: id, schoolId, provisionHash: hash(normalCode(plain)), provisionExpiresAt: at + CODE_LIFETIME });
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "device.issue", target: id, detail: { name } });
      return { id, name, status: "pending" };
    });
    return { device, code: plain, expiresAt: at + CODE_LIFETIME };
  }

  async function list(user, schoolId) {
    return tenancy.mayWide(user.id, schoolId, "exams.manage", tx => tx.select({
      id: schoolDevices.id, name: schoolDevices.name, status: schoolDevices.status, appVersion: schoolDevices.appVersion,
      createdAt: schoolDevices.createdAt, activatedAt: schoolDevices.activatedAt, revokedAt: schoolDevices.revokedAt,
      lastSeenAt: schoolDevices.lastSeenAt, lastSyncAt: schoolDevices.lastSyncAt
    }).from(schoolDevices).orderBy(desc(schoolDevices.createdAt)));
  }

  /* Stops the box at once: its link code and secret no longer work. Synced results stay. */
  async function revoke(user, schoolId, deviceId) {
    return tenancy.mayWide(user.id, schoolId, "exams.manage", async tx => {
      const at = now();
      const [device] = await tx.update(schoolDevices).set({ status: "revoked", revokedAt: at, revokedBy: user.id })
        .where(and(eq(schoolDevices.id, String(deviceId || "")), eq(schoolDevices.schoolId, schoolId), isNull(schoolDevices.revokedAt)))
        .returning({ id: schoolDevices.id, name: schoolDevices.name, status: schoolDevices.status });
      if (!device) throw new AppError(404, "That School Box was not found or is already removed.");
      await tx.update(deviceCredentials).set({ revokedAt: at, provisionHash: null, provisionExpiresAt: null })
        .where(eq(deviceCredentials.deviceId, device.id));
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "device.revoke", target: device.id, detail: { name: device.name } });
      return device;
    });
  }

  /* Called by the box with the code its admin typed in. Returns the box's secret, once. */
  async function register(input = {}) {
    const digest = hash(normalCode(input.code));
    const appVersion = clean(input.appVersion, 20);
    const plainSecret = secret();
    return tenancy.withContext({ credentialHash: digest }, async tx => {
      const [credential] = await tx.select().from(deviceCredentials).where(eq(deviceCredentials.provisionHash, digest));
      if (!credential || credential.revokedAt || !(credential.provisionExpiresAt > now())) {
        throw new AppError(400, "This code is wrong or has expired. Ask your school admin for a new one.");
      }
      await setSchool(tx, credential.schoolId);
      const [school] = await tx.select().from(schools).where(eq(schools.id, credential.schoolId));
      if (school?.status !== "active") throw new AppError(403, "This school's GradePath account is not active.");
      const at = now();
      await tx.update(deviceCredentials).set({ provisionHash: null, provisionExpiresAt: null, secretHash: hash(plainSecret) })
        .where(eq(deviceCredentials.deviceId, credential.deviceId));
      const [device] = await tx.update(schoolDevices).set({ status: "active", activatedAt: at, lastSeenAt: at, appVersion })
        .where(and(eq(schoolDevices.id, credential.deviceId), eq(schoolDevices.status, "pending")))
        .returning({ id: schoolDevices.id, name: schoolDevices.name });
      if (!device) throw new AppError(400, "This code is wrong or has expired. Ask your school admin for a new one.");
      await tenancy.audit(tx, { schoolId: school.id, action: "device.activate", target: device.id, detail: { appVersion } });
      return { deviceId: device.id, deviceName: device.name, secret: plainSecret, school: { id: school.id, name: school.name } };
    });
  }

  /* Runs work(tx, device) as the school the secret belongs to. */
  async function asDevice(plainSecret, work) {
    if (typeof plainSecret !== "string" || !/^[\w-]{43}$/.test(plainSecret)) throw new AppError(401, "This School Box isn't linked to GradePath.");
    const digest = hash(plainSecret);
    return tenancy.withContext({ credentialHash: digest }, async tx => {
      const [credential] = await tx.select().from(deviceCredentials).where(eq(deviceCredentials.secretHash, digest));
      if (!credential) throw new AppError(401, "This School Box isn't linked to GradePath.");
      if (credential.revokedAt) throw Object.assign(new AppError(401, "Your school removed this School Box from GradePath. Exams still work offline; ask your admin for a new link code."), { reason: "revoked" });
      await setSchool(tx, credential.schoolId);
      const [row] = await tx.select({ school: schools, device: schoolDevices }).from(schoolDevices)
        .innerJoin(schools, eq(schools.id, schoolDevices.schoolId)).where(eq(schoolDevices.id, credential.deviceId));
      if (!row || row.device.status !== "active") throw Object.assign(new AppError(401, "Your school removed this School Box from GradePath."), { reason: "revoked" });
      if (row.school.status !== "active") throw Object.assign(new AppError(403, "This school's GradePath account is not active. Results stay on the box."), { reason: "suspended" });
      await tx.update(schoolDevices).set({ lastSeenAt: now() }).where(eq(schoolDevices.id, row.device.id));
      return work(tx, { id: row.device.id, name: row.device.name, schoolId: row.school.id, schoolName: row.school.name });
    });
  }

  /* brandingUntil: when the school's plan stops covering its own logo on the box. */
  const schoolView = async (tx, device) => ({ id: device.schoolId, name: device.schoolName, brandingUntil: await limits?.brandingUntil?.(tx, device.schoolId) ?? null });

  async function status(plainSecret) {
    return asDevice(plainSecret, async (tx, device) => ({
      device: { id: device.id, name: device.name, status: "active" }, school: await schoolView(tx, device)
    }));
  }

  /* Idempotent upload. Each result: accepted (new), duplicate (same content already here), conflict (same id,
     different content: kept for review, first copy wins) or rejected (invalid; the box keeps it and shows why). */
  async function sync(plainSecret, input = {}) {
    const batchId = typeof input.batchId === "string" ? input.batchId : "";
    if (!ULID.test(batchId)) throw new AppError(400, "Batch id must be a ULID.");
    if (!Array.isArray(input.results) || input.results.length > MAX_BATCH) throw new AppError(400, "Send between 0 and " + MAX_BATCH + " results.");
    return asDevice(plainSecret, async (tx, device) => {
      const at = now();
      const [fresh] = await tx.insert(syncBatches).values({ id: batchId, schoolId: device.schoolId, deviceId: device.id, receivedAt: at,
        received: input.results.length, accepted: 0, duplicates: 0, conflicts: 0, rejected: 0 }).onConflictDoNothing().returning({ id: syncBatches.id });
      if (!fresh) {
        const [prior] = await tx.select({ deviceId: syncBatches.deviceId }).from(syncBatches).where(eq(syncBatches.id, batchId));
        if (prior?.deviceId !== device.id) throw new AppError(409, "Batch id already used. Retry with a new batch.");
      }
      const outcome = [];
      const counts = { accepted: 0, duplicates: 0, conflicts: 0, rejected: 0 };
      for (const item of input.results) {
        const { row, reason } = checkResult(item, at);
        if (!row) { counts.rejected++; outcome.push({ id: typeof item?.id === "string" ? item.id.slice(0, 26) : "", status: "rejected", reason }); continue; }
        // The cloud student the box linked this result to (Phase 2). Kept only if it is a student of this school.
        const cloudId = clean(item.studentCloudId, 64);
        const studentId = cloudId && (await tx.select({ id: students.id }).from(students).where(eq(students.id, cloudId)))[0]?.id || null;
        const [inserted] = await tx.insert(examResults).values({ ...row, studentId, schoolId: device.schoolId, deviceId: device.id, batchId, receivedAt: at })
          .onConflictDoNothing().returning({ id: examResults.id });
        if (inserted) { counts.accepted++; outcome.push({ id: row.id, status: "accepted" }); continue; }
        const [existing] = await tx.select({ payloadHash: examResults.payloadHash }).from(examResults).where(eq(examResults.id, row.id));
        if (existing.payloadHash === row.payloadHash) { counts.duplicates++; outcome.push({ id: row.id, status: "duplicate" }); continue; }
        await tx.insert(syncConflicts).values({ id: newId(), schoolId: device.schoolId, resultId: row.id, deviceId: device.id,
          existingHash: existing.payloadHash, incomingHash: row.payloadHash, incoming: JSON.stringify(row), at }).onConflictDoNothing();
        counts.conflicts++;
        outcome.push({ id: row.id, status: "conflict", reason: "A different copy of this result is already in GradePath. Your school admin can review it." });
      }
      if (fresh) await tx.update(syncBatches).set(counts).where(eq(syncBatches.id, batchId));
      await tx.update(schoolDevices).set({ lastSyncAt: at }).where(eq(schoolDevices.id, device.id));
      return { batchId, school: await schoolView(tx, device), counts, results: outcome };
    });
  }

  /* School staff: synced results, newest first. */
  async function results(user, schoolId, { limit = 100 } = {}) {
    const take = Math.min(500, Math.max(1, Number.isInteger(limit) ? limit : 100));
    return tenancy.inSchool(user.id, schoolId, ["owner", "admin", "teacher"], async (tx, roles, access) => {
      await tenancy.needModule(tx, "exams");
      return tx.select({
      id: examResults.id, examId: examResults.examId, examTitle: examResults.examTitle, template: examResults.template,
      studentLoginId: examResults.studentLoginId, studentName: examResults.studentName, className: examResults.className,
      score: examResults.score, maxScore: examResults.maxScore, submittedAt: examResults.submittedAt, deviceId: examResults.deviceId, studentId: examResults.studentId
      }).from(examResults).where(access.can("exams.manage", "results.view") && access.reach() === null ? undefined
        // Everyone else: results of students they can see. Row-level security limits the inner list by campus.
        : inArray(examResults.studentId, tx.select({ id: students.id }).from(students))).orderBy(desc(examResults.submittedAt)).limit(take);
    });
  }

  /* School owner/admin: recent uploads and unresolved conflicts. */
  async function history(user, schoolId) {
    return tenancy.mayWide(user.id, schoolId, "exams.manage", async tx => ({
      batches: await tx.select().from(syncBatches).orderBy(desc(syncBatches.receivedAt)).limit(50),
      conflicts: (await tx.select().from(syncConflicts).where(isNull(syncConflicts.resolvedAt)).orderBy(desc(syncConflicts.at)).limit(50))
        .map(({ incoming, ...rest }) => ({ ...rest, incoming: JSON.parse(incoming) }))
    }));
  }

  /* Phase 2 down-sync: the students the box should know, i.e. active students in a class for the current session,
     plus that session's classes. Names and classes only: no dates of birth or contact details leave the cloud. */
  async function roster(plainSecret) {
    return asDevice(plainSecret, async tx => {
      const term = (await tx.execute(sql`SELECT t.id, t.number, t.session_id, s.name AS session_name FROM gradepath.terms t
        JOIN gradepath.academic_sessions s ON s.id = t.session_id WHERE t.is_current`)).rows[0];
      if (!term) return { term: null, classes: [], students: [] };
      const classRows = (await tx.execute(sql`SELECT id, name, level FROM gradepath.classes WHERE status = 'active' ORDER BY name`)).rows;
      const studentRows = (await tx.execute(sql`SELECT s.id, s.admission_no, s.full_name, c.name AS class_name FROM gradepath.students s
        JOIN gradepath.enrolments e ON e.student_id = s.id AND e.session_id = ${term.session_id}
        JOIN gradepath.classes c ON c.id = e.class_id WHERE s.status = 'active' ORDER BY c.name, s.full_name`)).rows;
      return {
        term: { id: term.id, number: term.number, session: term.session_name },
        classes: classRows.map(row => ({ id: row.id, name: row.name, level: row.level })),
        students: studentRows.map(row => ({ id: row.id, admissionNo: row.admission_no, fullName: row.full_name, className: row.class_name }))
      };
    });
  }

  return { issue, list, revoke, register, status, sync, results, history, roster };
}
