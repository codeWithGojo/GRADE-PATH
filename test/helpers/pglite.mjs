// A migrated Postgres (PGlite, in process) that the app reaches as a plain role, the way production must.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migratePostgres, migrationsFolder, pendingFiles } from "../../server/pg-migrations.mjs";
import { tenancySchema } from "../../server/tenancy-schema.mjs";

export const runner = pg => ({ exec: script => pg.exec(script), query: async text => (await pg.query(text)).rows });

/* Applying every migration takes several seconds, so the first test file keeps a copy of the result and the rest load it.
   The copy is named after the content of every migration file, so any change to one makes a new copy. */
let copy;
async function migrated() {
  copy ??= (async () => {
    const digest = createHash("sha256").update(process.version);
    for (const file of await pendingFiles()) digest.update(file.name).update(await readFile(join(migrationsFolder, file.name)));
    const folder = join(tmpdir(), "gradepath-tests"), path = join(folder, digest.digest("hex").slice(0, 32) + ".tar");
    const saved = await readFile(path).catch(() => null);
    if (saved) return new Blob([saved]);
    const pg = new PGlite();
    await migratePostgres(runner(pg));
    const dump = await pg.dumpDataDir("none");
    await pg.close();
    await mkdir(folder, { recursive: true });
    const part = path + "." + process.pid;
    await writeFile(part, Buffer.from(await dump.arrayBuffer()));
    await rename(part, path).catch(() => {}); // another test file finished first
    return dump;
  })();
  const pg = new PGlite({ loadDataDir: await copy });
  open.push(pg);
  return pg;
}
// A database restored from a copy keeps a timer running, which would stop the test process from ever ending.
const open = [];
after(() => Promise.all(open.filter(pg => !pg.closed).map(pg => pg.close())));

export async function migratedDatabase({ users = [], admins = [], appRole = true, approval = false } = {}) {
  const pg = await migrated();
  // New schools wait for GradePath in production. Most tests are about what comes after, so they start open.
  if (!approval) await pg.query("UPDATE gradepath.platform_settings SET value = 'false' WHERE key = 'schools.approval'");
  for (const id of users) await addUser(pg, id);
  for (const id of admins) await pg.query("UPDATE gradepath.users SET role = 'admin' WHERE id = $1", [id]);
  if (appRole) {
    // The role and its grants come from migration 009, exactly as in production.
    await pg.exec("SET ROLE gradepath_app");
  }
  return { pg, db: drizzle(pg, { schema: tenancySchema }) };
}

/* Users live in the core tables, which have no row-level security. Works before or after SET ROLE. */
export async function addUser(pg, id, email = id + "@example.com") {
  await pg.query("INSERT INTO gradepath.users(id, email, salt, password_hash, created) VALUES ($1, $2, 's', 'h', 0) ON CONFLICT DO NOTHING", [id, email]);
}

/* Valid, sortable ULID-shaped ids for tests. */
export const ulid = n => "01JF" + String(n).padStart(22, "0");
