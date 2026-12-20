// Owner-run only: applies pending Postgres migrations to DATABASE_URL. Never runs on deploy.
// Usage: DATABASE_URL=postgres://... node scripts/migrate-postgres.mjs [--dry-run]
import pg from "pg";
import { existsSync } from "node:fs";
import { pendingFiles, migratePostgres } from "../server/pg-migrations.mjs";

if (existsSync(".env")) process.loadEnvFile(".env");
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL to the database you mean to migrate.");
  process.exit(1);
}
const client = new pg.Client({ connectionString: url });
await client.connect();
const db = { exec: sql => client.query(sql), query: async sql => (await client.query(sql)).rows };
try {
  if (process.argv.includes("--dry-run")) {
    const ready = (await db.query("SELECT to_regclass('gradepath.schema_migrations') IS NOT NULL AS ready"))[0].ready;
    const done = new Set(ready ? (await db.query("SELECT version FROM gradepath.schema_migrations")).map(row => Number(row.version)) : []);
    const todo = (await pendingFiles()).filter(file => !done.has(file.version));
    console.log(todo.length ? "Would apply: " + todo.map(file => file.name).join(", ") : "Nothing to apply.");
  } else {
    const applied = await migratePostgres(db, { log: console.log });
    if (!applied.length) console.log("Nothing to apply.");
  }
} finally {
  await client.end();
}
