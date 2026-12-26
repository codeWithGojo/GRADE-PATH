// Everything the desktop window does, without Electron: start/stop the LAN server, health, first admin,
// backups (manual and every 10 minutes while the server runs). desktop/main.mjs only wires this to the UI.
import { statfsSync } from "node:fs";
import { dirname } from "node:path";
import { createServer } from "./server.js";
import { lanAddresses } from "./lan.js";
import { backupTo, listBackups } from "./backups.js";
import { createCloudSync } from "./cloud.js";

const AUTO_BACKUP_MS = 10 * 60_000;

export function createController({ databasePath, port = 3000, host = "0.0.0.0", interfaces, clock = () => Date.now(), withQuestionPack = true, cloud: cloudOptions = {}, autoSync = true, siteDir } = {}) {
  let box = createServer({ databasePath, clock, withQuestionPack, siteDir });
  /* GradePath cloud link (Phase 3). Runs whether or not the exam server is on; exams never depend on it. */
  const cloud = createCloudSync({ service: box.service, clock, ...cloudOptions });
  box.assistant.connect({ cloud, protect: cloudOptions.protect, unprotect: cloudOptions.unprotect });
  if (autoSync) cloud.startAuto();
  /* What the staff page may know about this computer: no folder paths, addresses or link details. */
  box.systemStatus = () => {
    const link = cloud.status();
    return { studentUrl: http ? status().studentUrl : null, lastBackupAt: lastBackup?.at ?? null, backupFolderChosen: Boolean(backupFolder),
      cloud: { linked: Boolean(link.linked && !link.revoked), connected: Boolean(link.connected), syncing: Boolean(link.syncing), lastSuccessAt: link.lastSuccessAt ?? null } };
  };
  let http = null, startedAt = null, backupFolder = box.service.setting("backup-folder") || null, lastBackup = null, autoTimer = null, lastError = "";

  async function start() {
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
    await new Promise(resolve => http.close(resolve));
    http = null; startedAt = null;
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
    const result = await backupTo(box.box.sqlite, folder);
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

  async function close() { cloud.stopAuto(); await stop(); await box.close(); }

  return { start, stop, status, createAdmin, listAdmins, resetAdminPin, backupNow, close, cloud, assistant: box.assistant, get service() { return box.service; } };
}
