// Drizzle definitions for the tenancy tables (migrations/postgres/004_tenancy.up.sql is the source of truth for
// the database; keep the two in step). Times are epoch milliseconds, ids are text, as in the rest of GradePath.
import { pgSchema, text, bigint, integer, primaryKey, index } from "drizzle-orm/pg-core";

const gradepath = pgSchema("gradepath");
const ms = name => bigint(name, { mode: "number" });

export const SCHOOL_ROLES = ["owner", "admin", "teacher", "student", "parent"];

export const schools = gradepath.table("schools", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  status: text("status", { enum: ["active", "suspended", "closed"] }).notNull().default("active"),
  createdBy: text("created_by"),
  createdAt: ms("created_at").notNull(),
  updatedAt: ms("updated_at").notNull()
});

export const schoolMemberships = gradepath.table("school_memberships", {
  schoolId: text("school_id").notNull(),
  userId: text("user_id").notNull(),
  role: text("role", { enum: SCHOOL_ROLES }).notNull(),
  status: text("status", { enum: ["invited", "active", "removed"] }).notNull().default("active"),
  createdAt: ms("created_at").notNull(),
  updatedAt: ms("updated_at").notNull()
}, t => [primaryKey({ columns: [t.schoolId, t.userId, t.role] }), index("school_memberships_user").on(t.userId)]);

export const auditLog = gradepath.table("audit_log", {
  id: text("id").primaryKey(),
  schoolId: text("school_id"),
  actorId: text("actor_id"),
  action: text("action").notNull(),
  target: text("target").notNull().default(""),
  detail: text("detail").notNull().default("{}"),
  at: ms("at").notNull()
});

/* Phase 3 (migrations/postgres/005_school_devices.up.sql). */
export const schoolDevices = gradepath.table("school_devices", {
  id: text("id").primaryKey(),
  schoolId: text("school_id").notNull(),
  name: text("name").notNull(),
  status: text("status", { enum: ["pending", "active", "revoked"] }).notNull().default("pending"),
  appVersion: text("app_version").notNull().default(""),
  createdBy: text("created_by"),
  createdAt: ms("created_at").notNull(),
  activatedAt: ms("activated_at"),
  revokedAt: ms("revoked_at"),
  revokedBy: text("revoked_by"),
  lastSeenAt: ms("last_seen_at"),
  lastSyncAt: ms("last_sync_at")
});

export const deviceCredentials = gradepath.table("device_credentials", {
  deviceId: text("device_id").primaryKey(),
  schoolId: text("school_id").notNull(),
  provisionHash: text("provision_hash"),
  provisionExpiresAt: ms("provision_expires_at"),
  secretHash: text("secret_hash"),
  revokedAt: ms("revoked_at")
});

export const syncBatches = gradepath.table("sync_batches", {
  id: text("id").primaryKey(),
  schoolId: text("school_id").notNull(),
  deviceId: text("device_id").notNull(),
  receivedAt: ms("received_at").notNull(),
  received: integer("received").notNull(),
  accepted: integer("accepted").notNull(),
  duplicates: integer("duplicates").notNull(),
  conflicts: integer("conflicts").notNull(),
  rejected: integer("rejected").notNull()
});

export const examResults = gradepath.table("exam_results", {
  schoolId: text("school_id").notNull(),
  id: text("id").notNull(),
  deviceId: text("device_id").notNull(),
  batchId: text("batch_id").notNull(),
  examId: text("exam_id").notNull(),
  examTitle: text("exam_title").notNull(),
  template: text("template").notNull(),
  studentRef: text("student_ref").notNull(),
  studentLoginId: text("student_login_id").notNull(),
  studentName: text("student_name").notNull(),
  className: text("class_name").notNull().default(""),
  score: integer("score").notNull(),
  maxScore: integer("max_score").notNull(),
  submittedAt: ms("submitted_at").notNull(),
  detail: text("detail").notNull().default("{}"),
  payloadHash: text("payload_hash").notNull(),
  receivedAt: ms("received_at").notNull()
}, t => [primaryKey({ columns: [t.schoolId, t.id] })]);

export const syncConflicts = gradepath.table("sync_conflicts", {
  id: text("id").primaryKey(),
  schoolId: text("school_id").notNull(),
  resultId: text("result_id").notNull(),
  deviceId: text("device_id").notNull(),
  existingHash: text("existing_hash").notNull(),
  incomingHash: text("incoming_hash").notNull(),
  incoming: text("incoming").notNull(),
  at: ms("at").notNull(),
  resolvedAt: ms("resolved_at"),
  resolvedBy: text("resolved_by")
});

export const tenancySchema = { schools, schoolMemberships, auditLog, schoolDevices, deviceCredentials, syncBatches, examResults, syncConflicts };
