// Backups of the exam database to any folder (a second disk or a USB flash drive).
// Uses SQLite's online backup, so it is safe while an exam is running. Keeps the newest `keep` files.
import { mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

const PATTERN = /^gradepath-box-(\d{8}-\d{6})\.sqlite$/;
const stamp = date => date.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

export async function backupTo(sqlite, folder, { now = new Date(), keep = 20 } = {}) {
  mkdirSync(folder, { recursive: true });
  const file = join(folder, "gradepath-box-" + stamp(now) + ".sqlite");
  await sqlite.backup(file);
  const old = listBackups(folder).slice(keep);
  for (const item of old) rmSync(item.path, { force: true });
  return { file, removed: old.length };
}

export function listBackups(folder) {
  let names = [];
  try { names = readdirSync(folder); } catch { return []; }
  return names.filter(name => PATTERN.test(name))
    .map(name => ({ name, path: join(folder, name), bytes: statSync(join(folder, name)).size }))
    .sort((a, b) => b.name.localeCompare(a.name));
}
