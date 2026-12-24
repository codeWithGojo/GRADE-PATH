// Shared pieces for the school features: permission checks, dates, numbering, uploads, paging and in-app notices.
// Every query still runs inside tenancy.withContext, so row-level security applies whatever these helpers do.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";

export const STAFF = ["owner", "admin", "teacher"];
export const rows = async (tx, query) => (await tx.execute(query)).rows;
export const one = async (tx, query) => (await tx.execute(query)).rows[0] || null;
export const hash = value => createHash("sha256").update(value).digest("hex");
export const num = value => value === null || value === undefined ? null : Number(value);
export const text = (value, max) => clean(value, max).replace(/\s+/g, " ").trim();
export const inList = values => sql.join(values.map(value => sql`${value}`), sql`, `);
export const textArray = values => values.length ? sql`ARRAY[${inList(values)}]::text[]` : sql`'{}'::text[]`;
export const EMAIL = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,120}\.[a-z]{2,}$/i;

/* SQL: a person's name as this school knows them. */
export const staffName = id => sql`(SELECT coalesce(nullif(p.full_name, ''), nullif(u.display_name, ''), split_part(u.email, '@', 1)) FROM gradepath.users u LEFT JOIN gradepath.staff_profiles p ON p.user_id = u.id AND p.school_id = gradepath.tenant_school() WHERE u.id = ${id})`;

const errorCode = error => error?.code ?? error?.cause?.code;
const errorRule = error => error?.constraint ?? error?.cause?.constraint ?? "";

/* Rules about campuses and staff access that any write can meet (migration 014). */
const STRUCTURE_RULES = {
  enrolments_same_campus: "That class is at another campus. Transfer the student to that campus first.",
  classes_campus_fixed: "This class has students, so it can't move to another campus.",
  staff_owner_stays: "The school's owner can't be suspended or marked as left.",
  membership_suspended: "This person is suspended or marked as left. Change that in their staff record first.",
  fee_payments_reversed: "That payment was already reversed."
};

/* Turns database rule violations into messages people can act on. `rules` maps a constraint name to a message. */
export async function guarded(work, { duplicate, missing, invalid, rules = {} } = {}) {
  try { return await work(); }
  catch (error) {
    const code = errorCode(error), name = errorRule(error), rule = rules[name] || STRUCTURE_RULES[name];
    if (code === "23505") throw new AppError(409, rule || duplicate || "That already exists.");
    if (code === "23503") throw new AppError(400, rule || missing || "Something it refers to doesn't exist here.");
    if (["23514", "22P02", "22003", "22007", "22008"].includes(code)) throw new AppError(400, rule || invalid || "Some details aren't valid.");
    if (code === "42501") throw Object.assign(new AppError(403, "You don't have permission to do that."), { cause: error.cause ?? error });
    throw error;
  }
}

/* Managing someone's staff record or access. The owner manages everyone; nobody else can touch the owner, or another
   person who manages staff. Someone who runs one campus can only manage people placed there. */
export async function needRank(tx, schoolId, user, roles, targetId) {
  if (roles.includes("owner")) return;
  const target = await one(tx, sql`SELECT coalesce(bool_or(m.role = 'owner'), false) AS owner, coalesce(bool_or(m.role = 'admin'), false)
      OR EXISTS (SELECT 1 FROM gradepath.role_assignments a JOIN gradepath.role_permissions p ON p.role_id = a.role_id AND p.permission = 'staff.manage'
        WHERE a.school_id = ${schoolId} AND a.user_id = ${targetId} AND a.revoked_at IS NULL) AS manager
    FROM gradepath.school_memberships m WHERE m.school_id = ${schoolId} AND m.user_id = ${targetId} AND m.status IN ('active', 'suspended')`);
  if (target.owner) throw new AppError(403, "Only the owner can change their own record.");
  if (target.manager && targetId !== user.id) throw new AppError(403, "Only the school owner can change someone who manages staff.");
}
export async function needAuthority(tx, schoolId, user, roles, access, targetId) {
  await needRank(tx, schoolId, user, roles, targetId);
  const mine = access.campuses("staff.manage");
  if (mine === null) return;
  const place = await one(tx, sql`SELECT (SELECT p.campus_id FROM gradepath.staff_profiles p WHERE p.school_id = ${schoolId} AND p.user_id = ${targetId}) AS home,
    array(SELECT DISTINCT coalesce(a.campus_id, '') FROM gradepath.role_assignments a WHERE a.school_id = ${schoolId} AND a.user_id = ${targetId} AND a.revoked_at IS NULL) AS roles`);
  const places = [...(place.home ? [place.home] : []), ...place.roles];
  if (!places.length || places.some(id => !mine.includes(id))) throw new AppError(403, "You can only manage staff who work at your campus.");
}

/* A real calendar date (2026-02-30 is refused). Blank gives null unless required. */
export function day(value, { required = false, name = "date" } = {}) {
  if (value === undefined || value === null || value === "") {
    if (required) throw new AppError(400, "Enter the " + name + ".");
    return null;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
  const date = match ? new Date(Date.UTC(+match[1], +match[2] - 1, +match[3])) : null;
  if (!date || date.toISOString().slice(0, 10) !== value) throw new AppError(400, "Use a real date for the " + name + ", like 2026-09-14.");
  return value;
}
/* Nigeria is UTC+1 all year. */
export const lagosDay = ms => new Date(ms + 3_600_000).toISOString().slice(0, 10);

/* Naira typed by a person ("25,000" or 25000.50) to whole kobo. */
export function kobo(value, name = "amount") {
  const plain = String(value ?? "").replace(/[,\s₦]/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(plain)) throw new AppError(400, "Enter the " + name + " in naira, like 25000.");
  const [whole, part = ""] = plain.split(".");
  const total = Number(whole) * 100 + Number(part.padEnd(2, "0"));
  if (total < 100) throw new AppError(400, "The " + name + " must be at least ₦1.");
  return total;
}

export function page({ limit, offset } = {}, most = 100) {
  const size = Number(limit) || Math.min(50, most), from = Number(offset) || 0;
  return { limit: Math.min(most, Math.max(1, Math.trunc(size))), offset: Math.min(1_000_000, Math.max(0, Math.trunc(from))) };
}

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
/* `groups` groups of five unambiguous characters. Four groups carry about 99 bits. */
export function secretCode(groups = 4) {
  const chars = [];
  while (chars.length < groups * 5) for (const byte of randomBytes(32)) if (byte < 248 && chars.length < groups * 5) chars.push(ALPHABET[byte % 31]);
  return chars.join("").match(/.{5}/g).join("-");
}
export const normalCode = value => clean(value, 60).toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/(.{5})(?=.)/g, "$1-");

/* Uploads: base64 in JSON, at most 2 MB. The type comes from the file's own first bytes, not from its name. */
export const MAX_FILE = 2_097_152;
export function readUpload(input = {}) {
  const base64 = String(input.data || "");
  if (!base64 || base64.length > MAX_FILE * 1.34 + 8 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new AppError(400, "Choose a file up to 2 MB.");
  const data = Buffer.from(base64, "base64");
  if (!data.length || data.length > MAX_FILE) throw new AppError(400, "Choose a file up to 2 MB.");
  const mime = data.subarray(0, 5).toString("latin1") === "%PDF-" ? "application/pdf"
    : data.subarray(0, 3).toString("hex") === "ffd8ff" ? "image/jpeg"
    : data.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" ? "image/png" : "";
  if (!mime) throw new AppError(400, "Upload a PDF, JPEG or PNG.");
  const ending = { "application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png" }[mime];
  const base = text(input.name, 100).replace(/[^\w .()-]/g, "_").replace(/\.[a-z0-9]{1,5}$/i, "").trim() || "file";
  return { data, mime, size: data.length, name: base.slice(0, 100) + ending, sha256: createHash("sha256").update(data).digest("hex"), label: text(input.label, 60) };
}

const OWNER_COLUMNS = { application: "application_id", assignment: "assignment_id", submission: "submission_id", resource: "resource_id" };

export function createKit(tenancy, { now = () => Date.now(), newId = () => randomUUID() } = {}) {
  /* Staff who hold this permission (or one of these). work(tx, roles, access). Migration 015's policies check again. */
  const withPermission = (user, schoolId, permission, work) => tenancy.may(user.id, schoolId, permission, work);

  /* SQL: the row is at one of these campuses (null = any), from access.campuses(). */
  const atCampus = (column, campuses) => campuses === null ? sql`true` : campuses.length ? sql`${column} IN (${inList(campuses)})` : sql`false`;

  /* The next number, or the last of `count` numbers taken together. */
  async function nextNumber(tx, schoolId, name, count = 1) {
    return (await one(tx, sql`INSERT INTO gradepath.school_counters AS c (school_id, name, value) VALUES (${schoolId}, ${name}, ${count})
      ON CONFLICT (school_id, name) DO UPDATE SET value = c.value + excluded.value RETURNING value`)).value;
  }

  const TERM = sql`SELECT t.id, t.number, gradepath.term_name(t.school_id, t.number) AS name, t.session_id, t.starts_on::text AS starts_on, t.ends_on::text AS ends_on, s.name AS session_name
    FROM gradepath.terms t JOIN gradepath.academic_sessions s ON s.id = t.session_id WHERE t.school_id = gradepath.tenant_school()`;
  const currentTerm = tx => one(tx, sql`${TERM} AND t.is_current`);
  async function needTerm(tx, termId = "") {
    const term = termId ? await one(tx, sql`${TERM} AND t.id = ${String(termId)}`) : await currentTerm(tx);
    if (!term) throw new AppError(termId ? 404 : 400, termId ? "Term not found." : "Set the current term first.");
    return term;
  }

  /* owner: { application | assignment | submission | resource: id }. */
  async function saveFile(tx, schoolId, userId, owner, input) {
    const file = readUpload(input);
    const id = newId();
    await guarded(() => tx.execute(sql`INSERT INTO gradepath.school_files(id, school_id, application_id, assignment_id, submission_id, resource_id, label, name, mime, size, sha256, data, uploaded_by, created_at)
      VALUES (${id}, ${schoolId}, ${owner.application ?? null}, ${owner.assignment ?? null}, ${owner.submission ?? null}, ${owner.resource ?? null},
        ${file.label}, ${file.name}, ${file.mime}, ${file.size}, ${file.sha256}, decode(${file.data.toString("hex")}, 'hex'), ${userId}, ${now()})`));
    return { id, name: file.name, mime: file.mime, size: file.size, label: file.label, verified: "pending" };
  }

  async function filesFor(tx, kind, ids) {
    if (!ids.length) return [];
    const column = sql.raw(OWNER_COLUMNS[kind]);
    return (await rows(tx, sql`SELECT id, ${column} AS owner, label, name, mime, size, verified, created_at FROM gradepath.school_files
      WHERE ${column} IN (${inList(ids)}) ORDER BY created_at, id`))
      .map(f => ({ id: f.id, owner: f.owner, label: f.label, name: f.name, mime: f.mime, size: f.size, verified: f.verified, createdAt: num(f.created_at) }));
  }

  /* Row-level security decides who may open it: a file is as visible as the record it belongs to. */
  async function fileContent(tx, fileId) {
    const file = await one(tx, sql`SELECT name, mime, encode(data, 'base64') AS data FROM gradepath.school_files WHERE id = ${String(fileId)}`);
    if (!file) throw new AppError(404, "File not found.");
    return { name: file.name, mime: file.mime, data: file.data.replace(/\n/g, "") };
  }

  /* In-app notices to the students' own accounts. `ref` makes repeats add nothing. */
  async function notifyStudents(tx, schoolId, studentIds, { kind, title, body = "", ref = "" }) {
    if (!studentIds.length) return 0;
    const targets = await rows(tx, sql`SELECT id, user_id FROM gradepath.students WHERE user_id IS NOT NULL AND status = 'active' AND id IN (${inList(studentIds)})`);
    let created = 0;
    for (const target of targets) {
      // No RETURNING: a teacher may write a student's notice but only the student may read it back.
      await tx.execute(sql`INSERT INTO gradepath.notifications(id, school_id, user_id, kind, title, body, student_id, ref, created_at, email_status)
        VALUES (${newId()}, ${schoolId}, ${target.user_id}, ${kind}, ${title.slice(0, 160)}, ${body.slice(0, 2000)}, ${target.id}, ${ref ? "student:" + ref : ""}, ${now()}, 'off')
        ON CONFLICT (user_id, kind, ref) WHERE ref <> '' DO NOTHING`);
      created++;
    }
    return created;
  }

  const audit = (tx, schoolId, user, action, target = "", detail = {}) => tenancy.audit(tx, { schoolId, actorId: user?.id ?? null, action, target, detail });
  return { tenancy, now, newId, withPermission, atCampus, nextNumber, currentTerm, needTerm, saveFile, filesFor, fileContent, notifyStudents, audit, limits: null };
}
