// Applies migrations/postgres/NNN_name.up.sql in order. Each file is one transaction that records its own version
// in gradepath.schema_migrations, so a failed file changes nothing and a re-run skips what is done.
// Never edit an applied file: add the next number. Rolling back is a manual, reviewed step (NNN_name.down.sql).
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export const migrationsFolder = fileURLToPath(new URL("../migrations/postgres/", import.meta.url));

export async function pendingFiles(folder = migrationsFolder) {
  const files = (await readdir(folder)).filter(name => /^\d{3}_[a-z0-9_]+\.up\.sql$/.test(name)).sort();
  const versions = files.map(name => Number(name.slice(0, 3)));
  versions.forEach((version, index) => {
    if (version !== index + 1) throw new Error("Postgres migrations must be numbered 001, 002, ... without gaps; check " + files[index] + ".");
  });
  return files.map((name, index) => ({ version: versions[index], name, path: folder + name }));
}

/* db: { exec(sql) runs a multi-statement script, query(sql) returns rows }. Works with a pg client or PGlite. */
export async function migratePostgres(db, { folder = migrationsFolder, log = () => {}, upTo = Infinity } = {}) {
  const exists = (await db.query("SELECT to_regclass('gradepath.schema_migrations') IS NOT NULL AS ready"))[0]?.ready;
  const done = new Set(exists ? (await db.query("SELECT version FROM gradepath.schema_migrations")).map(row => Number(row.version)) : []);
  const applied = [];
  for (const file of await pendingFiles(folder)) {
    if (done.has(file.version) || file.version > upTo) continue;
    const script = await readFile(file.path, "utf8");
    if (!script.includes("schema_migrations")) throw new Error(file.name + " does not record its version in schema_migrations.");
    try {
      await db.exec(script);
    } catch (error) {
      await db.exec("ROLLBACK").catch(() => {});
      throw new Error("Migration " + file.name + " failed: " + error.message, { cause: error });
    }
    applied.push(file.version);
    log("Applied " + file.name);
  }
  return applied;
}
