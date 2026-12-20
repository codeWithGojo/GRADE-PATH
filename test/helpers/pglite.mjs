// A migrated Postgres (PGlite, in process) that the app reaches as a plain role, the way production must.
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migratePostgres } from "../../server/pg-migrations.mjs";
import { tenancySchema } from "../../server/tenancy-schema.mjs";

export const runner = pg => ({ exec: script => pg.exec(script), query: async text => (await pg.query(text)).rows });

export async function migratedDatabase({ users = [], admins = [], appRole = true } = {}) {
  const pg = new PGlite();
  await migratePostgres(runner(pg));
  for (const id of users) await addUser(pg, id);
  for (const id of admins) await pg.query("UPDATE gradepath.users SET role = 'admin' WHERE id = $1", [id]);
  if (appRole) {
    await pg.exec(`CREATE ROLE gradepath_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
      GRANT USAGE ON SCHEMA gradepath TO gradepath_app;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA gradepath TO gradepath_app;
      SET ROLE gradepath_app;`);
  }
  return { pg, db: drizzle(pg, { schema: tenancySchema }) };
}

/* Users live in the core tables, which have no row-level security. Works before or after SET ROLE. */
export async function addUser(pg, id, email = id + "@example.com") {
  await pg.query("INSERT INTO gradepath.users(id, email, salt, password_hash, created) VALUES ($1, $2, 's', 'h', 0) ON CONFLICT DO NOTHING", [id, email]);
}

/* Valid, sortable ULID-shaped ids for tests. */
export const ulid = n => "01JF" + String(n).padStart(22, "0");
