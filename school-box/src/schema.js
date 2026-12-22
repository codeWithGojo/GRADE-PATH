// One table definition, two databases: SQLite on the School Box, Postgres (Neon) in the cloud.
// Rules from the roadmap: ULID text ids (offline records never clash), updated_at / synced_at on synced tables,
// JSON stored as text, no Postgres-only types, school_id on everything so one cloud can hold many schools/branches.
import * as sqlite from "drizzle-orm/sqlite-core";
import * as pg from "drizzle-orm/pg-core";

function define({ table, text, int, ms, index, uniqueIndex, primaryKey }) {
  const synced = () => ({ updatedAt: ms("updated_at").notNull(), syncedAt: ms("synced_at") });

  const schools = table("schools", {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    branch: text("branch").notNull().default(""),
    logo: text("logo"), // data URI for white-label screens and slips
    ...synced()
  });

  const staff = table("staff", {
    id: text("id").primaryKey(),
    schoolId: text("school_id").notNull(),
    name: text("name").notNull(),
    loginId: text("login_id").notNull(),
    pinHash: text("pin_hash").notNull(),
    role: text("role", { enum: ["admin", "teacher", "invigilator"] }).notNull(),
    disabledAt: ms("disabled_at"), // set when an admin switches the account off; the history keeps its name
    ...synced()
  }, t => [uniqueIndex("staff_login").on(t.schoolId, t.loginId)]);

  const students = table("students", {
    id: text("id").primaryKey(),
    schoolId: text("school_id").notNull(),
    loginId: text("login_id").notNull(),
    pinHash: text("pin_hash").notNull(),
    name: text("name").notNull(),
    className: text("class_name").notNull().default(""),
    accessibility: text("accessibility").notNull().default("{}"), // JSON: { largeText, highContrast, extraTimePercent }
    cloudId: text("cloud_id"), // GradePath student id, set by the roster download (Phase 2); null for box-only students
    ...synced()
  }, t => [uniqueIndex("student_login").on(t.schoolId, t.loginId), uniqueIndex("student_cloud").on(t.schoolId, t.cloudId)]);

  const questions = table("questions", {
    id: text("id").primaryKey(),
    schoolId: text("school_id"), // null = from a GradePath question pack
    subject: text("subject").notNull(),
    topic: text("topic").notNull(),
    type: text("type", { enum: ["objective", "theory", "practical"] }).notNull(),
    data: text("data").notNull(), // JSON: the full bank.js question (stem, options, answer, passage, image, source, review)
    ...synced()
  }, t => [index("question_subject").on(t.subject, t.topic)]);

  const exams = table("exams", {
    id: text("id").primaryKey(),
    schoolId: text("school_id").notNull(),
    title: text("title").notNull(),
    template: text("template", { enum: ["jamb", "waec-objective", "term", "weekly", "practice"] }).notNull(),
    minutes: int("minutes").notNull(),
    subjects: text("subjects").notNull(), // JSON: [{ name, questionIds: [] }]
    shuffle: int("shuffle").notNull().default(1),
    status: text("status", { enum: ["draft", "open", "paused", "closed"] }).notNull().default("draft"),
    pausedAt: ms("paused_at"),
    pauses: text("pauses").notNull().default("[]"), // JSON [[start, end], ...]: whole-exam pauses, not charged
    ...synced()
  });

  /* One session per student per exam. state holds the cbt.js session (answers, flags, clock). */
  const sessions = table("sessions", {
    id: text("id").primaryKey(),
    schoolId: text("school_id").notNull(),
    examId: text("exam_id").notNull(),
    studentId: text("student_id").notNull(),
    state: text("state").notNull(),
    status: text("status", { enum: ["active", "submitted"] }).notNull().default("active"),
    device: text("device").notNull().default(""),
    startedAt: ms("started_at").notNull(),
    lastSeen: ms("last_seen").notNull(),
    submittedAt: ms("submitted_at"),
    score: int("score"),
    maxScore: int("max_score"),
    pausedAt: ms("paused_at"),
    pauses: text("pauses").notNull().default("[]"), // JSON: this student's pauses, not charged
    extraMs: int("extra_ms").notNull().default(0),  // time added by an invigilator
    warnings: int("warnings").notNull().default(0), // times the student left the exam screen
    position: text("position").notNull().default(""), // "subject:question" last reported by the device
    ...synced()
  }, t => [uniqueIndex("one_session_per_student").on(t.examId, t.studentId), index("session_exam").on(t.examId, t.status)]);

  /* Every answer is written the moment it is chosen, so a power cut loses nothing. */
  const answers = table("answers", {
    sessionId: text("session_id").notNull(),
    questionId: text("question_id").notNull(),
    choice: int("choice"),
    answeredAt: ms("answered_at").notNull()
  }, t => [primaryKey({ columns: [t.sessionId, t.questionId] })]);

  /* Unsent results for the cloud; marked sent when Neon confirms. */
  const outbox = table("outbox", {
    id: text("id").primaryKey(),
    entity: text("entity").notNull(),
    entityId: text("entity_id").notNull(),
    payload: text("payload").notNull(),
    createdAt: ms("created_at").notNull(),
    sentAt: ms("sent_at"),
    /* Cloud sync bookkeeping (Phase 3). A row GradePath rejected keeps failed_at + last_error and is not retried
       automatically; "Retry failed" clears them. Rows are never deleted. */
    attempts: int("attempts").notNull().default(0),
    lastError: text("last_error").notNull().default(""),
    failedAt: ms("failed_at"),
    cloudStatus: text("cloud_status").notNull().default("") // accepted | duplicate | conflict after upload
  }, t => [index("outbox_unsent").on(t.sentAt, t.createdAt)]);

  const changeLog = table("change_log", {
    id: text("id").primaryKey(),
    schoolId: text("school_id").notNull(),
    staffId: text("staff_id"),
    action: text("action").notNull(),
    detail: text("detail").notNull().default("{}"),
    at: ms("at").notNull()
  });

  /* Box-local settings: heartbeat and outage log used to keep exam clocks fair across power cuts. Not synced. */
  const meta = table("meta", {
    key: text("key").primaryKey(),
    value: text("value").notNull()
  });

  return { schools, staff, students, questions, exams, sessions, answers, outbox, changeLog, meta };
}

export const sqliteSchema = define({
  table: sqlite.sqliteTable, text: sqlite.text, int: sqlite.integer,
  ms: name => sqlite.integer(name), // epoch milliseconds
  index: sqlite.index, uniqueIndex: sqlite.uniqueIndex, primaryKey: sqlite.primaryKey
});

export const pgSchema = define({
  table: pg.pgTable, text: pg.text, int: pg.integer,
  ms: name => pg.bigint(name, { mode: "number" }),
  index: pg.index, uniqueIndex: pg.uniqueIndex, primaryKey: pg.primaryKey
});
