// Entry point for drizzle-kit: exports only the SQLite tables.
import { sqliteSchema } from "./schema.js";
export const { schools, staff, students, questions, exams, sessions, answers, outbox, changeLog, meta } = sqliteSchema;
