// Encrypted copies of the hosted database, kept outside Neon (docs/DATABASE_BACKUP_AND_RECOVERY.md).
//   npm run backup -- key --out FOLDER            make the two keys, once
//   npm run backup -- save --out FOLDER           needs BACKUP_DATABASE_URL and GRADEPATH_BACKUP_PUBLIC_KEY; only reads the database
//   npm run backup -- check FILE --key KEYFILE    put a copy into a throwaway database on this computer and compare every row
//   npm run backup -- restore FILE --key KEYFILE  the same, into the empty database in RESTORE_DATABASE_URL
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join, relative, resolve, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { exportLines, newKeys, openCopy, restoreCopy, writeCopy } from "../server/backup.mjs";
import { assertSafeConnection } from "../server/postgres.mjs";

const { values: { out, key }, positionals: [action, file] } = parseArgs({ allowPositionals: true, options: { out: { type: "string" }, key: { type: "string" } } });
const need = (value, message) => { if (!value) throw new Error(message); return value; };
const summary = done => `${done.accounts} accounts, ${done.rows} rows in ${done.tables} tables, migration ${done.version}, from ${new Date(done.takenAt).toISOString()}`;

async function connect(url) {
  assertSafeConnection(url);
  const { default: pg } = await import("pg"), client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 20_000 });
  await client.connect();
  return { exec: sql => client.query(sql), query: async (sql, values) => (await client.query(sql, values)).rows, close: () => client.end() };
}
async function throwaway() {
  const { PGlite } = await import("@electric-sql/pglite"), lite = new PGlite();
  return { exec: sql => lite.exec(sql), query: async (sql, values) => (await lite.query(sql, values)).rows, close: () => lite.close() };
}
async function using(db, work) { try { return await work(db); } finally { await db.close(); } }

const actions = {
  async key() {
    const folder = resolve(need(out, "Say where to keep the keys: --out FOLDER.")), inside = relative(fileURLToPath(new URL("..", import.meta.url)), folder);
    if (!inside || (!inside.startsWith("..") && !isAbsolute(inside))) throw new Error("Choose a folder outside the code. The private key must never be in Git.");
    await mkdir(folder, { recursive: true });
    const { publicKey, privateKey } = newKeys(), at = join(folder, "gradepath-backup-private.pem");
    await writeFile(at, privateKey, { flag: "wx", mode: 0o600 }); // never replaces a key: older copies need it
    await writeFile(join(folder, "gradepath-backup-public.pem"), publicKey, { flag: "wx" });
    console.log("Made two keys in " + folder + ".\nKeep gradepath-backup-private.pem in two safe places and share it with nobody. Without it, no copy can be opened, by anyone.\ngradepath-backup-public.pem goes in GitHub.");
  },
  async save() {
    const folder = resolve(need(out, "Say where to put the copy: --out FOLDER.")), url = need(process.env.BACKUP_DATABASE_URL, "Set BACKUP_DATABASE_URL.");
    const publicKey = need(process.env.GRADEPATH_BACKUP_PUBLIC_KEY, "Set GRADEPATH_BACKUP_PUBLIC_KEY.");
    await mkdir(folder, { recursive: true });
    const path = join(folder, "gradepath-db-" + new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15) + ".gpbackup"), part = path + ".part";
    try {
      const made = await using(await connect(url), db => writeCopy(part, exportLines(db), publicKey));
      const done = await using(await throwaway(), async db => restoreCopy(db, await openCopy(part, made))); // the file itself, not what was in memory
      await rename(part, path);
      console.log("Saved and checked " + path + " (" + ((await stat(path)).size / 1e6).toFixed(1) + " MB): " + summary(done) + ".");
    } catch (error) { await rm(part, { force: true }); throw error; }
  },
  async check() { await putBack(await throwaway(), "The copy is good"); },
  async restore() { await putBack(await connect(need(process.env.RESTORE_DATABASE_URL, "Set RESTORE_DATABASE_URL to an empty database.")), "Put back"); }
};
async function putBack(db, said) {
  console.log(said + ": " + summary(await using(db, async db => restoreCopy(db, await openCopy(need(file, "Say which copy to use."), { privateKey: await readFile(need(key, "Add --key and the private key file."), "utf8") })))) + ".");
}

try { await need(Object.hasOwn(actions, action || "") && actions[action], "Use key, save, check or restore.")(); }
catch (error) { console.error("Backup failed: " + error.message); process.exitCode = 1; }
