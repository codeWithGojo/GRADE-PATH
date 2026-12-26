// Everything the desktop window does, without Electron: start/stop the LAN server, health, first admin,
// backups (manual and every 10 minutes while the server runs) and putting one back. desktop/main.mjs only wires this to the UI.
import { statfsSync } from "node:fs";
import { dirname } from "node:path";
import { createServer } from "./server.js";
import { lanAddresses } from "./lan.js";
import { backupTo, listBackups } from "./backups.js";
import { closeServer } from "./close-server.js";
import { checkExamCopy, computerSettings, countExams, putExamCopyBack } from "./exam-restore.js";
import { createCloudSync } from "./cloud.js";

const AUTO_BACKUP_MS = 10 * 60_000;

export function createController({ databasePath, port = 3000, host = "0.0.0.0", interfaces, clock = () => Date.now(), withQuestionPack = true, cloud: cloudOptions = {}, autoSync = true, siteDir } = {}) {
  let box, cloud, http = null, startedAt = null, backupFolder = null, lastBackup = null, autoTimer = null, lastError = "", copying = null, restoring = null;
  open();

  /* Opens the exam database. Runs again after a backup is put back. */
  function open() {
    box = createServer({ databasePath, clock, withQuestionPack, siteDir });
    /* GradePath cloud link (Phase 3). Runs whether or not the exam server is on; exams never depend on it. */
    cloud = createCloudSync({ service: box.service, clock, ...cloudOptions });
    box.assistant.connect({ cloud, protect: cloudOptions.protect, unprotect: cloudOptions.unprotect });
    if (autoSync) cloud.startAuto();
    /* What the staff page may know about this computer: no folder paths, addresses or link details. */
    box.systemStatus = () => {
      const link = cloud.status();
      return { studentUrl: http ? status().studentUrl : null, lastBackupAt: lastBackup?.at ?? null, backupFolderChosen: Boolean(backupFolder),
        cloud: { linked: Boolean(link.linked && !link.revoked), connected: Boolean(link.connected), syncing: Boolean(link.syncing), lastSuccessAt: link.lastSuccessAt ?? null } };
    };
    backupFolder = box.service.setting("backup-folder") || null;
  }

  async function start() {
    await restoring?.catch(() => {});
    if (http) return status();
    try {
      http = await box.listen(port, host);
      startedAt = clock();
      const examPort = http.address().port;
      await box.study.listen(port ? port + 1 : 0, host, examPort);
      lastError = "";
      if (backupFolder) scheduleBackups();
    } catch (error) {
      http = null;
      lastError = error.code === "EADDRINUSE" ? "Port " + port + " is already in use. Close the other program or restart the computer." : error.message;
    }
    return status();
  }

  async function stop() {
    if (!http) return status();
    clearInterval(autoTimer);
    await box.study.close();
    await closeServer(http);
    http = null; startedAt = null;
    box.rest();
    return status();
  }

  function diskFreeBytes() {
    try { const s = statfsSync(databasePath === ":memory:" ? "." : dirname(databasePath)); return s.bavail * s.bsize; } catch { return null; }
  }

  function status() {
    const listening = http?.address?.()?.port ?? null;
    const addresses = lanAddresses(interfaces, listening || port);
    return {
      running: Boolean(http), port: listening || port, startedAt, addresses, studentUrl: addresses[0]?.url || null,
      needsAdmin: box.service.staffCount() === 0, health: { ...box.service.health(), diskFreeBytes: diskFreeBytes() },
      backup: { folder: backupFolder, last: lastBackup, recent: backupFolder ? listBackups(backupFolder).slice(0, 5) : [] },
      error: lastError, study: box.study.state()
    };
  }

  function createAdmin({ loginId, pin, name }) {
    if (box.service.staffCount() > 0) throw new Error("An admin already exists. Add more staff from the staff page.");
    box.service.addStaff({ loginId, pin, name, role: "admin" });
    return status();
  }

  function listAdmins() { return box.service.listAdmins(); }

  /* Desktop window only: new PIN for a chosen admin, shown once on the server PC. */
  function resetAdminPin(staffId) {
    const result = box.service.resetAdminPin(staffId);
    box.signOutStaff(result.id);
    return result;
  }

  async function backupNow(folder = backupFolder) {
    if (!folder) throw new Error("Choose a backup folder first (a USB drive or a second disk).");
    await restoring?.catch(() => {});
    copying = backupTo(box.box.sqlite, folder);
    const result = await copying;
    if (folder !== backupFolder) box.service.saveSetting("backup-folder", folder); // still chosen after a restart
    backupFolder = folder;
    lastBackup = { at: clock(), file: result.file };
    if (lastError.startsWith("Automatic backup failed")) lastError = "";
    if (http) scheduleBackups();
    return status();
  }

  function scheduleBackups() {
    clearInterval(autoTimer);
    autoTimer = setInterval(() => { backupNow().catch(error => { lastError = "Automatic backup failed: " + error.message; }); }, AUTO_BACKUP_MS);
    autoTimer.unref?.();
  }

  /* Desktop window only. What is in a copy, and what is here now, so whoever is asked can compare. */
  function checkCopy(file) {
    if (http) throw new Error("Stop the exam server first. Students can't write while exams are put back.");
    let here = null;
    try { here = countExams(box.box.sqlite); } catch { /* damaged: the copy is still good */ }
    return { ...checkExamCopy({ databasePath, file }), here };
  }

  /* The exams in use are kept in "exam-copies" beside the database. If anything fails, they stay in use. */
  function restore(file) {
    if (restoring) throw new Error("A copy is already being put back.");
    if (http) throw new Error("Stop the exam server first. Students can't write while exams are put back.");
    if (cloud.status().syncing) throw new Error("School Box is sending results to GradePath. Try again in a minute.");
    return restoring = (async () => {
      let released = false;
      const release = async () => {
        await copying?.catch(() => {});
        cloud.stopAuto(); released = true;
        try { await box.close(); } catch { box.box.close(); } // a damaged database can't take its last heartbeat
      };
      try {
        let mine = {};
        try { mine = computerSettings(box.box.sqlite); } catch { /* damaged */ }
        const done = await putExamCopyBack({ databasePath, file, mine, unprotect: cloudOptions.unprotect, release });
        open();
        box.service.log(null, "backup.restore", { file: done.name, madeAt: done.madeAt });
        lastError = "";
        return done;
      } catch (error) { if (released) try { open(); } catch { /* damaged, as before */ } throw error; }
    })().finally(() => { restoring = null; });
  }

  async function close() { await restoring?.catch(() => {}); cloud.stopAuto(); await stop(); await box.close(); }

  return { start, stop, status, createAdmin, listAdmins, resetAdminPin, backupNow, checkCopy, restore, close,
    get cloud() { return cloud; }, get assistant() { return box.assistant; }, get service() { return box.service; } }; // replaced when a backup is put back
}
