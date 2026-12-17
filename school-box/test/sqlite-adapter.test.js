import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Database } from "../src/sqlite.js";
import { openDatabase } from "../src/db.js";

test("adapter: run/get/all, raw arrays keep duplicate column names, transactions roll back", () => {
  const db = new Database();
  db.exec("CREATE TABLE a (id TEXT, n INTEGER); CREATE TABLE b (id TEXT, a_id TEXT)");
  assert.equal(db.prepare("INSERT INTO a VALUES (?, ?)").run("x", 1).changes, 1);
  db.prepare("INSERT INTO b VALUES (?, ?)").run("y", "x");
  assert.deepEqual({ ...db.prepare("SELECT * FROM a").get() }, { id: "x", n: 1 });
  assert.deepEqual([...db.prepare("SELECT a.id, b.id FROM a JOIN b ON b.a_id = a.id").raw().get()], ["x", "y"]);
  const fail = db.transaction(() => { db.prepare("INSERT INTO a VALUES ('z', 2)").run(); throw new Error("boom"); });
  assert.throws(() => fail.immediate(), /boom/);
  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM a").get().c, 1, "rolled back");
  assert.equal(db.transaction(() => 7).deferred(), 7);
  db.close();
});

test("online backup copies a live database to a separate file", async () => {
  const dir = mkdtempSync(join(tmpdir(), "schoolbox-"));
  try {
    const box = openDatabase(join(dir, "box.sqlite"));
    box.db.insert(box.schema.answers).values({ sessionId: "s", questionId: "q", choice: 2, answeredAt: 1 }).run();
    await box.sqlite.backup(join(dir, "copy.sqlite"));
    box.close();
    const copy = openDatabase(join(dir, "copy.sqlite"));
    assert.equal(copy.db.select().from(copy.schema.answers).get().choice, 2);
    copy.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
