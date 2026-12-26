// Opens the School Box database and applies migrations. WAL + synchronous=FULL: every committed answer
// survives a power cut (the trade-off is a little speed, which a classroom of 50 never notices).
import { Database } from "./sqlite.js";
import { drizzle } from "./drizzle.js";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { fileURLToPath } from "node:url";
import { sqliteSchema } from "./schema.js";

const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

export function openDatabase(path = ":memory:") {
  const sqlite = new Database(path);
  try {
    sqlite.pragma("journal_mode = WAL");
    sqlite.pragma("synchronous = FULL");
    sqlite.pragma("busy_timeout = 5000");
    const db = drizzle(sqlite, { schema: sqliteSchema });
    migrate(db, { migrationsFolder });
    return { db, sqlite, schema: sqliteSchema, close: () => sqlite.close() };
  } catch (error) { sqlite.close(); throw error; } // an open file can't be replaced by a backup
}
