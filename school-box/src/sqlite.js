// Keep the app's small database factory while using the native driver that
// Drizzle's better-sqlite3 adapter and migrator resolve at runtime.
import BetterSqlite3 from "better-sqlite3";

export class Database extends BetterSqlite3 {
  constructor(path = ":memory:") { super(path); }
}
