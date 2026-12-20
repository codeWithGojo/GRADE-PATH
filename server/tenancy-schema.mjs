// Drizzle definitions for the tenancy tables (migrations/postgres/004_tenancy.up.sql is the source of truth for
// the database; keep the two in step). Times are epoch milliseconds, ids are text, as in the rest of GradePath.
import { pgSchema, text, bigint, primaryKey, index } from "drizzle-orm/pg-core";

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

export const tenancySchema = { schools, schoolMemberships, auditLog };
