// Starts, backs up and stops the school's records for the desktop app. Free of Electron, so it can be tested: `fork` starts the process.
import { copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { hasSchoolRecords, listSchoolBackups } from "../src/school-here.js";
const SAFETY_MS = 10 * 60_000, KEEP = 10;

export function createSchoolRecords({ fork, dataDir, safetyDir, onLost = () => {} }) {
  let child = null, opened = null, closing = null, timer = null, last = 0, copyFolder = "";
  const waiting = new Map();
  function start() {
    if (child) return;
    const mine = child = fork();
    mine.on("message", message => { const w = waiting.get(message.id); waiting.delete(message.id); if (w) message.error ? w.no(new Error(message.error)) : w.yes(message.result); });
    mine.on("exit", () => {
      if (child !== mine) return;
      const lost = Boolean(opened) && !closing; child = null; opened = null; clearInterval(timer);
      for (const w of waiting.values()) w.no(new Error("The school records stopped. Try again.")); waiting.clear();
      if (lost) onLost();
    });
  }
  const ask = (what, input) => new Promise((yes, no) => { if (!child) { no(new Error("The school records aren't open.")); return; } const id = ++last; waiting.set(id, { yes, no }); child.postMessage({ id, what, input }); });
  const stop = () => { const old = child; child = null; old?.kill(); };
  /* A copy on this computer after every change, and one in the folder chosen under Backups. */
  async function safety() {
    if (!opened || !(await ask("changed")) && listSchoolBackups(safetyDir).length) return;
    const file = await ask("backup", { folder: safetyDir, keep: KEEP }); if (copyFolder) copyTo(copyFolder, file);
  }
  function copyTo(folder, file = listSchoolBackups(safetyDir)[0]?.path) { if (!file) return ""; mkdirSync(folder, { recursive: true }); const to = join(folder, file.split(/[\\/]/).at(-1)); copyFileSync(file, to); return to; }
  return {
    exists: () => hasSchoolRecords(dataDir), isOpen: () => Boolean(opened),
    async open(name) {
      await closing;
      opened ??= (async () => { start(); const result = await ask("open", { dataDir, name }); timer = setInterval(() => safety().catch(() => {}), SAFETY_MS); timer.unref?.(); return result; })().catch(error => { opened = null; stop(); throw error; });
      return opened;
    },
    async rename(name) { return ask("rename", name); },
    async backupTo(folder) { copyFolder = folder; if (!hasSchoolRecords(dataDir)) return ""; await opened; if (opened) await safety(); return copyTo(folder); },
    async restore(file) { if (opened) throw new Error("Close School management first."); await closing; start(); try { return await ask("restore", { dataDir, file }); } finally { stop(); } },
    /* Copies what changed, then stops. The records are safe even when the copy fails: they are already on disk. */
    close() {
      if (!opened) return closing ?? Promise.resolve();
      return closing ??= (async () => { clearInterval(timer); try { await opened; await safety(); } catch { /* the next start tries again */ } try { await ask("close"); } catch { /* it already stopped */ } opened = null; stop(); })().finally(() => { closing = null; });
    }
  };
}
