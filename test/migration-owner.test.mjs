// Migrations as Neon runs them: the owner is not a superuser (it can bypass row security), and the app is a plain role.
// PGlite's default user is a superuser, which would hide a missing privilege.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { migratePostgres, pendingFiles } from "../server/pg-migrations.mjs";
import { runner } from "./helpers/pglite.mjs";

test("migrations 1 to 32 apply, roll back to 9 and apply again as a non-superuser owner, keeping existing rows", async () => {
  const pg = new PGlite();
  await pg.exec("CREATE ROLE neon_like_owner NOSUPERUSER BYPASSRLS CREATEROLE; GRANT CREATE ON DATABASE postgres TO neon_like_owner; SET ROLE neon_like_owner;");
  await migratePostgres(runner(pg));
  await pg.query("INSERT INTO gradepath.users(id, email, salt, password_hash, created) VALUES ('u1', 'u1@example.com', 's', 'h', 0)");
  await pg.query("INSERT INTO gradepath.schools(id, name, slug, created_at, updated_at) VALUES ('s1', 'Kept School', 'kept', 0, 0)");
  const files = (await pendingFiles()).filter(f => f.version > 9);
  assert.deepEqual(files.map(f => f.version), [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]);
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

/* Every rule the database enforces, as Postgres itself prints it. */
const rulesOf = async pg => ({
  policies: (await pg.query("SELECT tablename, policyname, permissive, cmd, qual, with_check FROM pg_policies WHERE schemaname = 'gradepath' ORDER BY 1, 2")).rows,
  functions: (await pg.query("SELECT p.proname, regexp_replace(p.prosrc, '\\s+', ' ', 'g') AS body FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'gradepath' ORDER BY 1, 2")).rows,
  triggers: (await pg.query("SELECT tgrelid::regclass::text AS t, tgname FROM pg_trigger WHERE NOT tgisinternal ORDER BY 1, 2")).rows,
  checks: (await pg.query("SELECT conrelid::regclass::text AS t, conname, pg_get_constraintdef(oid) AS rule FROM pg_constraint WHERE connamespace = 'gradepath'::regnamespace AND contype <> 'n' ORDER BY 1, 2")).rows,
  columns: (await pg.query("SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = 'gradepath' ORDER BY 1, 2")).rows,
  grants: (await pg.query("SELECT table_name, column_name, privilege_type FROM information_schema.column_privileges WHERE table_schema = 'gradepath' AND grantee = 'gradepath_app' ORDER BY 1, 2, 3")).rows
});

test("014 onwards convert existing schools, and rolling them back restores every rule exactly", async () => {
  const pg = new PGlite(), db = runner(pg), files = await pendingFiles();
  const read = (f, way) => readFile(f.path.replace(".up.sql", "." + way + ".sql"), "utf8");
  for (const f of files.filter(f => f.version <= 13)) await db.exec(await read(f, "up"));
  await pg.exec(`SET search_path = gradepath;
    INSERT INTO users(id, email, salt, password_hash, created) SELECT x, x || '@example.com', 's', 'h', 0 FROM unnest(ARRAY['boss', 'admin', 'bursar', 'gone', 'away']) x;
    INSERT INTO schools(id, name, slug, created_at, updated_at) VALUES ('s1', 'Old School', 'old', 5, 5);
    INSERT INTO school_memberships(school_id, user_id, role, created_at, updated_at) VALUES ('s1', 'boss', 'owner', 0, 0), ('s1', 'admin', 'admin', 0, 0), ('s1', 'bursar', 'teacher', 0, 0), ('s1', 'gone', 'teacher', 0, 0), ('s1', 'away', 'teacher', 0, 0);
    INSERT INTO staff_profiles(school_id, user_id, employment_status, duties, created_at, updated_at) VALUES ('s1', 'boss', 'suspended', '{}', 0, 0), ('s1', 'bursar', 'active', '{finance,calendar}', 0, 0), ('s1', 'gone', 'left', '{admissions}', 0, 0), ('s1', 'away', 'on_leave', '{}', 0, 0);
    INSERT INTO classes(id, school_id, name, level, created_at, updated_at) VALUES ('c1', 's1', 'JSS1A', 'JSS1', 0, 0);
    INSERT INTO students(id, school_id, admission_no, full_name, created_at, updated_at) VALUES ('p1', 's1', 'A/1', 'Ada Obi', 0, 0);
    RESET search_path;`);
  const before = await rulesOf(pg);
  for (const f of files.filter(f => f.version > 13)) await db.exec(await read(f, "up"));

  const campus = (await pg.query("SELECT id, name, is_default FROM gradepath.campuses")).rows;
  assert.equal(campus.length, 1); assert.equal(campus[0].name, "Main campus");
  assert.deepEqual((await pg.query("SELECT (SELECT campus_id FROM gradepath.classes) = (SELECT campus_id FROM gradepath.students) AS same")).rows, [{ same: true }]);
  assert.deepEqual((await pg.query("SELECT user_id, status FROM gradepath.school_memberships ORDER BY user_id")).rows.map(r => r.user_id + " " + r.status),
    ["admin active", "away active", "boss active", "bursar active", "gone suspended"], "former staff lose access, the owner and staff on leave don't");
  assert.deepEqual((await pg.query("SELECT user_id, role_id FROM gradepath.role_assignments ORDER BY 1, 2")).rows.map(r => r.user_id + " " + r.role_id),
    ["bursar bursar", "bursar calendar_officer", "gone registrar"], "duties become roles");

  await pg.exec("SET app.platform = 'on'; UPDATE gradepath.schools SET status = 'reviewing', checking_by = 'boss', checking_at = 7; RESET app.platform");
  const review = files.find(f => f.version === 29); await db.exec(await read(review, "down"));
  assert.equal((await pg.query("SELECT status FROM gradepath.schools")).rows[0].status, "pending", "a school under review goes back to waiting");
  await db.exec(await read(review, "up")); await pg.exec("SET app.platform = 'on'; UPDATE gradepath.schools SET status = 'active'; RESET app.platform");
  for (const f of files.filter(f => f.version > 13).reverse()) await db.exec(await read(f, "down"));
  const after = await rulesOf(pg);
  for (const part of Object.keys(before)) assert.deepEqual(after[part], before[part], part + " are exactly as before");
  assert.equal((await pg.query("SELECT status FROM gradepath.school_memberships WHERE user_id = 'gone'")).rows[0].status, "removed", "rolling back lets nobody back in");
  assert.equal((await pg.query("SELECT count(*)::int AS n FROM gradepath.students")).rows[0].n, 1);
  for (const f of files.filter(f => f.version > 13)) await db.exec(await read(f, "up"));
});
