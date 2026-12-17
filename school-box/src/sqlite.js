// Node's built-in SQLite (node:sqlite) shaped like the small part of better-sqlite3 that Drizzle uses.
// Why: School Box ships inside Electron, and a native module would have to be compiled for each Electron
// release and for Windows. node:sqlite is part of Node (Electron 45 bundles Node 24), so nothing to compile.
import { DatabaseSync, backup as sqliteBackup } from "node:sqlite";

class Statement {
  constructor(db, sql) { this.db = db; this.sql = sql; this.stmt = db.prepare(sql); this.arrays = null; }
  run(...params) { const r = this.stmt.run(...params); return { changes: Number(r.changes), lastInsertRowid: r.lastInsertRowid }; }
  get(...params) { return this.stmt.get(...params); }
  all(...params) { return this.stmt.all(...params); }
  /* Drizzle reads joined rows as arrays (so two columns called "id" don't overwrite each other). */
  raw() {
    if (!this.arrays) { this.arrays = this.db.prepare(this.sql); this.arrays.setReturnArrays(true); }
    return { get: (...p) => this.arrays.get(...p), all: (...p) => this.arrays.all(...p) };
  }
}

export class Database {
  constructor(path = ":memory:") { this.path = path; this.db = new DatabaseSync(path); this.open = true; }
  prepare(sql) { return new Statement(this.db, sql); }
  exec(sql) { this.db.exec(sql); }
  pragma(text) { this.db.exec("PRAGMA " + text); }
  /* better-sqlite3 style: transaction(fn) returns a function with .deferred/.immediate/.exclusive variants. */
  transaction(fn) {
    const run = mode => (...args) => {
      this.db.exec("BEGIN " + mode);
      try { const result = fn(...args); this.db.exec("COMMIT"); return result; }
      catch (error) { if (this.db.isTransaction) this.db.exec("ROLLBACK"); throw error; }
    };
    const wrapped = run("DEFERRED");
    return Object.assign(wrapped, { deferred: run("DEFERRED"), immediate: run("IMMEDIATE"), exclusive: run("EXCLUSIVE") });
  }
  /* Consistent copy of a live database (SQLite online backup): safe while students are writing. */
  async backup(destination) { await sqliteBackup(this.db, destination); }
  close() { if (this.open) { this.db.close(); this.open = false; } }
}
