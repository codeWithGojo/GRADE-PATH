import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { getTableConfig as sqliteConfig } from "drizzle-orm/sqlite-core";
import { getTableConfig as pgConfig } from "drizzle-orm/pg-core";
import { ulid } from "ulid";
import { openDatabase } from "../src/db.js";
import { sqliteSchema, pgSchema } from "../src/schema.js";

test("SQLite and Postgres schemas have the same tables and columns", () => {
  assert.deepEqual(Object.keys(sqliteSchema), Object.keys(pgSchema));
  for (const name of Object.keys(sqliteSchema)) {
    const a = sqliteConfig(sqliteSchema[name]), b = pgConfig(pgSchema[name]);
    assert.equal(a.name, b.name);
    assert.deepEqual(a.columns.map(c => [c.name, c.notNull]), b.columns.map(c => [c.name, c.notNull]), name);
  }
});

test("migrations apply and one session per student per exam is enforced", () => {
  const { db, schema, close } = openDatabase();
  try {
    const now = Date.now();
    const session = { id: ulid(), schoolId: "s1", examId: "e1", studentId: "st1", state: "{}", startedAt: now, lastSeen: now, updatedAt: now };
    db.insert(schema.sessions).values(session).run();
    assert.throws(() => db.insert(schema.sessions).values({ ...session, id: ulid() }).run(), /UNIQUE/);
    db.insert(schema.answers).values({ sessionId: session.id, questionId: "q1", choice: 2, answeredAt: now }).run();
    db.insert(schema.answers).values({ sessionId: session.id, questionId: "q1", choice: 1, answeredAt: now + 1 })
      .onConflictDoUpdate({ target: [schema.answers.sessionId, schema.answers.questionId], set: { choice: 1, answeredAt: now + 1 } }).run();
    assert.equal(db.select().from(schema.answers).where(eq(schema.answers.sessionId, session.id)).get().choice, 1);
  } finally { close(); }
});

test("answers survive closing and reopening the database file (power-cut stand-in)", () => {
  const dir = mkdtempSync(join(tmpdir(), "schoolbox-"));
  try {
    const path = join(dir, "box.sqlite");
    const first = openDatabase(path);
    first.db.insert(first.schema.answers).values({ sessionId: "x", questionId: "q", choice: 3, answeredAt: 1 }).run();
    first.close();
    const second = openDatabase(path); // migrations are idempotent on reopen
    assert.equal(second.db.select().from(second.schema.answers).get().choice, 3);
    second.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
