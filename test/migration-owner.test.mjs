// Migrations as Neon runs them: the owner is not a superuser (it can bypass row security), and the app is a plain role.
// PGlite's default user is a superuser, which would hide a missing privilege.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { migratePostgres, pendingFiles } from "../server/pg-migrations.mjs";
import { runner } from "./helpers/pglite.mjs";

test("migrations 1 to 13 apply, roll back to 9 and apply again as a non-superuser owner, keeping existing rows", async () => {
  const pg = new PGlite();
  await pg.exec("CREATE ROLE neon_like_owner NOSUPERUSER BYPASSRLS CREATEROLE; GRANT CREATE ON DATABASE postgres TO neon_like_owner; SET ROLE neon_like_owner;");
  await migratePostgres(runner(pg));
  await pg.query("INSERT INTO gradepath.users(id, email, salt, password_hash, created) VALUES ('u1', 'u1@example.com', 's', 'h', 0)");
  await pg.query("INSERT INTO gradepath.schools(id, name, slug, created_at, updated_at) VALUES ('s1', 'Kept School', 'kept', 0, 0)");
  const files = (await pendingFiles()).filter(f => f.version > 9);
  assert.deepEqual(files.map(f => f.version), [10, 11, 12, 13]);
  for (const f of [...files].reverse()) {
    await pg.exec(await readFile(new URL("../migrations/postgres/" + f.name.replace(".up.sql", "") + ".down.sql", import.meta.url), "utf8"));
    await pg.query("DELETE FROM gradepath.schema_migrations WHERE version = $1", [f.version]);
  }
  await migratePostgres(runner(pg));
  assert.equal((await pg.query("SELECT name FROM gradepath.schools WHERE id = 's1'")).rows[0].name, "Kept School");
  const { rows } = await pg.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'gradepath' AND c.relkind = 'r'
    AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname IN ('school_id', 'centre_id') AND NOT a.attisdropped) AND NOT (c.relrowsecurity AND c.relforcerowsecurity)`);
  assert.deepEqual(rows, [], "every school and centre table forces row security");
  await pg.exec("RESET ROLE; SET ROLE gradepath_app;");
  for (const table of ["applications", "invoices", "centres", "exam_bookings", "billing_plans"]) {
    const exists = (await pg.query("SELECT to_regclass('gradepath." + table + "') AS t")).rows[0].t;
    if (exists) assert.equal((await pg.query("SELECT has_table_privilege('gradepath_app', 'gradepath." + table + "', 'SELECT') AS ok")).rows[0].ok, true, table);
  }
  assert.equal((await pg.query("SELECT count(*)::int AS n FROM gradepath.invoices")).rows[0].n, 0, "readable, and empty without a school");
});
