// Puts a copy of the exam database back (docs/CBT_RELIABILITY_AND_INTEGRATIONS.md). Free of Electron, so it can be tested.
// The copy is brought here, checked and prepared first; the exams in use change in one step at the end, and are kept, never deleted.
import { chmodSync, constants, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { openDatabase } from "./db.js";
import { Database } from "./sqlite.js";

const SIDE_FILES = ["-wal", "-shm"]; // SQLite's own files beside a database
const TABLES = ["answers", "exams", "meta", "sessions", "staff", "students"];
const migrations = () => JSON.parse(readFileSync(fileURLToPath(new URL("../drizzle/meta/_journal.json", import.meta.url)), "utf8")).entries;
const remove = path => { for (const end of ["", ...SIDE_FILES]) rmSync(path + end, { force: true }); };

const readSetting = (sqlite, key) => { const row = sqlite.prepare("SELECT value FROM meta WHERE key = ?").get(key); return row ? JSON.parse(row.value) : null; };
const writeSetting = (sqlite, key, value) => sqlite.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(value));

export function countExams(sqlite) {
  const count = (from, ...values) => sqlite.prepare("SELECT count(*) AS n FROM " + from).get(...values).n;
  return { exams: count("exams"), students: count("students"), submitted: count("sessions WHERE status = 'submitted'"), writing: count("sessions WHERE status = 'active'") };
}

/* Backup names carry the time in UTC; a renamed file falls back to its own date. */
function madeAt(file) {
  const [, y, m, d, h, min, s] = /^gradepath-box-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)/.exec(basename(file)) || [];
  return y ? Date.UTC(y, m - 1, d, h, min, s) : Math.round(statSync(file).mtimeMs);
}

/* Brings the copy beside the database (the USB drive may be pulled out or read-only) and refuses what can't be used. */
function bringIn(file, trial) {
  if (existsSync(file + "-wal") && statSync(file + "-wal").size) throw new Error("That file is still in use, so it may be incomplete. Choose a file named gradepath-box from your backup folder.");
  remove(trial);
  try { copyFileSync(file, trial); } catch (error) {
    throw new Error(error.code === "ENOSPC" ? "This computer's disk is full. Free some space and try again." : "That file couldn't be read. Check the USB drive and try again.", { cause: error });
  }
  chmodSync(trial, 0o666);
  let sqlite, newest;
  try {
    sqlite = new Database(trial);
    const tables = new Set(sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(row => row.name));
    if (!TABLES.every(name => tables.has(name))) throw new Error("not exams");
    if (sqlite.pragma("integrity_check", { simple: true }) !== "ok") throw new Error("damaged");
    newest = sqlite.prepare("SELECT max(created_at) AS at FROM __drizzle_migrations").get().at;
  } catch (error) { throw new Error("That file isn't a School Box exam backup, or it is damaged. Choose another copy.", { cause: error }); }
  finally { sqlite?.close(); }
  if (newest > migrations().at(-1).when) throw new Error("That copy was made by a newer School Box. Update School Box on this computer first.");
}

/* What is inside a copy. Changes nothing. */
export function checkExamCopy({ databasePath, file }) {
  const trial = databasePath + ".checking";
  try {
    bringIn(file, trial);
    const { sqlite, close } = openDatabase(trial); // an older copy is brought up to date here
    try { return { ...countExams(sqlite), madeAt: madeAt(file), name: basename(file) }; } finally { close(); }
  } finally { remove(trial); }
}

/* The database itself can't be read, as opposed to any other reason School Box can't start. */
export function isDamaged(error) {
  for (let at = error; at; at = at.cause) if (/^SQLITE_(CORRUPT|NOTADB)/.test(at.code || "")) return true;
  return false;
}

/* What belongs to this computer and not to the exams. */
export function computerSettings(sqlite) {
  return Object.fromEntries(["cloud", "assistant-key", "backup-folder", "theme", "school-name"].map(key => [key, readSetting(sqlite, key)]));
}

/* Keeps this computer's settings. Where it has none, the copy's are used if they work here: secrets locked to another Windows account don't. */
function settle(sqlite, mine, unprotect) {
  const opens = secret => { try { return Boolean(unprotect?.(secret)); } catch { return false; } };
  const copied = readSetting(sqlite, "cloud") || {}, here = mine.cloud?.secret ? mine.cloud : null;
  if (here && copied.school?.id && here.school?.id && copied.school.id !== here.school.id) {
    throw new Error("That copy belongs to " + (copied.school.name || "another school") + ", but this computer is linked to " + (here.school.name || "a different school") + ". Nothing was changed.");
  }
  const link = here || (copied.secret && (!copied.secretProtected || opens(copied.secret)) ? copied : { url: copied.url, history: copied.history });
  writeSetting(sqlite, "cloud", { ...link, roster: null }); // class lists are downloaded again at the next sync
  const key = mine["assistant-key"] || readSetting(sqlite, "assistant-key"), folder = mine["backup-folder"] || readSetting(sqlite, "backup-folder");
  writeSetting(sqlite, "assistant-key", key?.value && opens(key.value) ? key : null);
  writeSetting(sqlite, "backup-folder", folder && existsSync(folder) ? folder : mine["backup-folder"] ?? null);
  for (const name of ["theme", "school-name"]) if (mine[name]) writeSetting(sqlite, name, mine[name]);
}

/* The database must be closed: `release` closes it, once the copy is ready. Returns where the replaced exams are kept ("" when there were none). */
export async function putExamCopyBack({ databasePath, file, mine = {}, unprotect = null, release = () => {}, now = new Date() }) {
  const next = databasePath + ".new";
  try {
    bringIn(file, next);
    const { sqlite, close } = openDatabase(next);
    let found;
    try { settle(sqlite, mine, unprotect); found = countExams(sqlite); } finally { close(); }
    await release();
    let kept = "";
    if (existsSync(databasePath)) {
      const folder = join(dirname(databasePath), "exam-copies");
      mkdirSync(folder, { recursive: true });
      kept = join(folder, "replaced-" + now.toISOString().replace(/[-:.Z]/g, "").replace("T", "-") + ".sqlite");
      for (const end of ["", ...SIDE_FILES]) if (existsSync(databasePath + end)) copyFileSync(databasePath + end, kept + end, constants.COPYFILE_EXCL);
    }
    for (const end of SIDE_FILES) rmSync(databasePath + end, { force: true }); // they belong to the old database, and were copied above
    renameSync(next, databasePath);
    return { ...found, madeAt: madeAt(file), name: basename(file), kept };
  } finally { remove(next); }
}
