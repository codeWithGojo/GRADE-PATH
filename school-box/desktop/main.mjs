// School Box Exam Server, GradePath's desktop app (Electron). The window is a control panel: start/stop the exam server,
// show the address and QR code students use, health, backups, and the staff page. Logic is in src/controller.js.
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, safeStorage, session, shell, utilityProcess } from "electron";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import QRCode from "qrcode";
import { createController } from "../src/controller.js";
import { isDamaged, putExamCopyBack } from "../src/exam-restore.js";
import { createUpdates } from "../src/updates.js";
import { createSchoolRecords } from "./school-records.js";
import { openSite } from "./online-window.js";
import updaterPackage from "electron-updater";

let controller, panel, splash, school, records;

async function withQr(state) {
  return { ...state, qr: state.studentUrl ? await QRCode.toDataURL(state.studentUrl, { margin: 1, width: 280 }) : null };
}

/* The theme chosen in the control panel. Colours match --bg in public/theme.css, so no window flashes the wrong one. */
const BACKGROUND = { light: "#f5f5f6", dark: "#151619" };
const savedTheme = () => { const theme = controller?.service.setting("theme"); return ["light", "dark"].includes(theme) ? theme : "system"; };
const background = () => { const theme = savedTheme(); return BACKGROUND[theme === "system" ? (nativeTheme.shouldUseDarkColors ? "dark" : "light") : theme]; };

const pickExamCopy = (parent, folder) => dialog.showOpenDialog(...[parent, { title: "Choose an exam backup", ...(folder ? { defaultPath: folder } : {}), properties: ["openFile"], filters: [{ name: "Exam backup", extensions: ["sqlite"] }] }].filter(Boolean));

/* The exam database can't be read (a failing disk, for example), so the control panel can't open: offer a backup here instead. */
async function openExams(options) {
  let used = null;
  for (;;) {
    try {
      const opened = createController(options);
      if (used) opened.service.log(null, "backup.restore", { file: used.name, madeAt: used.madeAt });
      return opened;
    } catch (error) {
      if (!isDamaged(error)) throw error;
      const { response } = await dialog.showMessageBox({ type: "warning", title: "School Box Exam Server", buttons: ["Close School Box", "Choose a backup"], defaultId: 1, cancelId: 0, message: "The exams on this computer can't be read.", detail: "The file may be damaged. You can put a backup back: choose a file named gradepath-box from your backup folder. The damaged file is kept, not deleted." });
      if (response !== 1) return null;
      const picked = await pickExamCopy();
      if (picked.canceled) continue;
      try { used = await putExamCopyBack({ databasePath: options.databasePath, file: picked.filePaths[0], unprotect: options.cloud.unprotect }); }
      catch (problem) { await dialog.showMessageBox({ type: "error", title: "School Box Exam Server", message: "That backup couldn't be used.", detail: problem.message }); }
    }
  }
}

/* Shown from launch until the control panel has something to draw. */
function createSplash() {
  splash = new BrowserWindow({ width: 440, height: 280, frame: false, resizable: false, center: true, title: "School Box Exam Server", backgroundColor: "#14243a",
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  splash.on("closed", () => { splash = null; });
  splash.loadFile(fileURLToPath(new URL("./splash.html", import.meta.url)));
}

function createPanel() {
  panel = new BrowserWindow({
    width: 980, height: 760, minWidth: 720, minHeight: 560, title: "School Box Exam Server", backgroundColor: background(), show: false,
    webPreferences: { preload: fileURLToPath(new URL("./preload.cjs", import.meta.url)), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  panel.removeMenu();
  /* The timer is a safety net: the panel must appear even if it never reports itself ready. */
  const reveal = () => { clearTimeout(late); if (panel && !panel.isDestroyed() && !panel.isVisible()) panel.show(); splash?.close(); };
  const late = setTimeout(reveal, 5000);
  panel.once("ready-to-show", reveal);
  panel.loadFile(fileURLToPath(new URL("./panel.html", import.meta.url)));
  // Links open in the system browser, never inside the control panel.
  panel.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); return { action: "deny" }; });
}

/* One copy at a time: a second copy would fight over port 3000 and the same database, and staff could end up
   signing in to the old copy. Opening it again just brings the existing window forward. */
if (!process.argv.includes("--verify-native-sqlite") && !app.requestSingleInstanceLock()) app.exit(0);
app.on("second-instance", () => { if (!panel) return; if (panel.isDestroyed()) createPanel(); else { if (panel.isMinimized()) panel.restore(); panel.focus(); } }); // the panel may have been closed while School management stayed open

app.whenReady().then(async () => {
  if (process.argv.includes("--verify-native-sqlite")) {
    try {
      const { openDatabase } = await import("../src/db.js");
      const { sqlite } = openDatabase(":memory:");
      const row = sqlite.prepare("SELECT sqlite_version() AS version").get();
      if (!row?.version) throw new Error("SQLite returned no version.");
      sqlite.close();
      const { Bank, CBT } = await import("../src/shared.js");
      const { siteDir } = await import("../src/shared.js");
      if (!siteDir()) throw new Error("The Study room site is missing from this package.");
      if (typeof Bank.normalizeQuestion !== "function" || !CBT) throw new Error("Shared question engine did not load.");
      const { openSchoolHere } = await import("../src/school-here.js"), { mkdtempSync, rmSync } = await import("node:fs"), trial = mkdtempSync(join(app.getPath("temp"), "school-box-check-"));
      const here = await openSchoolHere({ dataDir: join(trial, "database"), port: 0 });
      const page = await fetch(here.url + "/school", { headers: { cookie: here.cookie } }); await here.close(); rmSync(trial, { recursive: true, force: true });
      if (page.status !== 200) throw new Error("School management did not open.");
      console.log("Packaged better-sqlite3 opened and migrated successfully (SQLite " + row.version + ").");
      app.quit();
    } catch (error) {
      console.error("Packaged better-sqlite3 smoke check failed:", error);
      app.exit(1);
    }
    return;
  }
  createSplash();
  /* The GradePath device secret is encrypted with the Windows user's key (DPAPI via safeStorage) before it is saved. */
  const canEncrypt = safeStorage.isEncryptionAvailable();
  controller = await openExams({
    databasePath: join(app.getPath("userData"), "school-box.sqlite"), port: Number(process.env.PORT) || 3000,
    cloud: {
      appVersion: app.getVersion(),
      protect: canEncrypt ? text => safeStorage.encryptString(text).toString("base64") : null,
      unprotect: canEncrypt ? text => safeStorage.decryptString(Buffer.from(text, "base64")) : null
    }
  });
  if (!controller) { app.exit(0); return; }
  ipcMain.handle("box:ai-status", async () => controller.assistant.status());
  ipcMain.handle("box:ai-key", async (event, key) => controller.assistant.saveKey(key));
  ipcMain.handle("box:cloud-status", async () => controller.cloud.status());
  ipcMain.handle("box:cloud-link", async (event, input) => {
    const state = await controller.cloud.link({ url: String(input?.url || ""), code: String(input?.code || "") });
    controller.cloud.syncNow().catch(() => {});
    return state;
  });
  ipcMain.handle("box:cloud-sync", async () => controller.cloud.syncNow({ force: true }));
  ipcMain.handle("box:cloud-cards", async () => controller.cloud.takeCards());
  ipcMain.handle("box:cloud-retry", async () => controller.cloud.retryFailed());
  ipcMain.handle("box:cloud-unlink", async () => controller.cloud.unlink());
  /* Installed copies update from GitHub Releases; the portable .exe sets PORTABLE_EXECUTABLE_DIR and cannot. */
  const updates = createUpdates({
    updater: updaterPackage.autoUpdater,
    enabled: app.isPackaged && !process.env.PORTABLE_EXECUTABLE_DIR,
    isServerRunning: () => controller.status().running,
    onChange: state => { if (panel && !panel.isDestroyed()) panel.webContents.send("box:update", state); }
  });
  ipcMain.handle("box:update-state", async () => updates.state());
  ipcMain.handle("box:update-check", async () => updates.check());
  ipcMain.handle("box:update-install", async () => {
    if (school && !school.isDestroyed()) throw new Error("Close the School management window first.");
    await records.close(); // the records finish saving before the app is replaced
    return updates.install();
  });
  ipcMain.handle("box:status", async () => withQr(controller.status()));
  ipcMain.handle("box:start", async () => withQr(await controller.start()));
  ipcMain.handle("box:stop", async () => withQr(await controller.stop()));
  ipcMain.handle("box:create-admin", async (event, input) => withQr(controller.createAdmin(input)));
  ipcMain.handle("box:list-admins", async () => controller.listAdmins());
  ipcMain.handle("box:reset-admin-pin", async (event, staffId) => controller.resetAdminPin(staffId));
  ipcMain.handle("box:backup", async (event, choose) => {
    let folder;
    if (choose) {
      const picked = await dialog.showOpenDialog(panel, { title: "Choose a backup folder (USB drive or second disk)", properties: ["openDirectory", "createDirectory"] });
      if (picked.canceled) return withQr(controller.status());
      folder = join(picked.filePaths[0], "GradePath backups");
    }
    const state = await withQr(await controller.backupNow(folder));
    await records.backupTo(state.backup.folder); // the school records go to the same place
    return state;
  });
  ipcMain.handle("box:exam-restore", async () => {
    const { running, backup } = controller.status();
    if (running) throw new Error("Stop the exam server first. Students can't write while exams are put back.");
    const picked = await pickExamCopy(panel, backup.folder);
    if (picked.canceled) return null;
    const file = picked.filePaths[0], copy = controller.checkCopy(file);
    const inside = c => [[c.exams, "exam"], [c.students, "student"], [c.submitted, "paper"], [c.writing, "unfinished paper"]].map(([n, what]) => n.toLocaleString() + " " + what + (n === 1 ? "" : "s")).join(", ").replace(/(\d papers?),/, "$1 handed in,");
    const { response } = await dialog.showMessageBox(panel, { type: "question", title: "School Box Exam Server", buttons: ["Cancel", "Use this copy"], defaultId: 0, cancelId: 0,
      message: "Put the exams back as they were on " + new Date(copy.madeAt).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" }) + "?",
      detail: "In the copy: " + inside(copy) + ".\nOn this computer now: " + (copy.here ? inside(copy.here) + "." : "the exams can't be read.") +
        "\n\nAnything done after the copy was made won't be there, answers included. What is on this computer now is kept in a separate file. Staff and students sign in with the PINs they had when the copy was made." });
    if (response !== 1) return null;
    const done = await controller.restore(file);
    return { ...done, state: await withQr(controller.status()) };
  });
  ipcMain.handle("box:set-theme", async (event, choice, dark) => {
    if (!["light", "dark", "system"].includes(choice)) return false;
    if (controller.service.setting("theme") !== choice) controller.service.saveSetting("theme", choice);
    if (panel && !panel.isDestroyed()) panel.setBackgroundColor(BACKGROUND[dark === true ? "dark" : "light"]);
    return true;
  });
  ipcMain.handle("box:open-staff", async () => {
    const { port, running } = controller.status();
    if (!running) throw new Error("Start the exam server first.");
    const staff = new BrowserWindow({ width: 1200, height: 860, title: "School Box Exam Server · Staff", backgroundColor: background(),
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
    staff.removeMenu();
    staff.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    staff.loadURL("http://127.0.0.1:" + port + "/admin.html?theme=" + savedTheme());
    return true;
  });
  /* School management: the school's records on this computer. Whoever opens School Box is already in, as with the admin PINs above. */
  const dataFolder = app.getPath("userData"), SCHOOL = "School Box · School management";
  records = createSchoolRecords({
    dataDir: join(dataFolder, "school-records", "database"), safetyDir: join(dataFolder, "school-records", "copies"),
    fork: () => utilityProcess.fork(fileURLToPath(new URL("./school-process.mjs", import.meta.url)), [], { serviceName: "School Box records" }),
    onLost: () => { if (school && !school.isDestroyed()) school.destroy(); dialog.showMessageBox({ type: "warning", title: SCHOOL, message: "School management stopped.", detail: "What you saved is safe. Open it again from School Box." }); }
  });
  const schoolName = () => controller.service.setting("school-name") || controller.service.setting("brand")?.name || controller.cloud.status().school?.name || "";
  ipcMain.handle("box:open-school", async () => {
    if (school && !school.isDestroyed()) { if (school.isMinimized()) school.restore(); school.focus(); return true; }
    const { url, cookie } = await records.open(schoolName()), partition = "persist:school-records", at = cookie.indexOf("=");
    if (school && !school.isDestroyed()) { school.focus(); return true; } // pressed twice while it was starting
    await session.fromPartition(partition).cookies.set({ url, name: cookie.slice(0, at), value: cookie.slice(at + 1), httpOnly: true, sameSite: "lax" });
    school = openSite({ BrowserWindow, openExternal: link => shell.openExternal(link), address: url + "/school", title: SCHOOL, partition, backgroundColor: background(), maximize: true });
    school.on("closed", () => { school = null; records.close(); });
    return true;
  });
  ipcMain.handle("box:school-info", async () => ({ name: schoolName(), exists: records.exists() }));
  ipcMain.handle("box:school-name", async (event, input) => {
    const name = String(input || "").replace(/\s+/g, " ").trim().slice(0, 120); if (name.length < 2) throw new Error("Enter your school's name.");
    const wasOpen = records.isOpen(); await records.open(name);
    try { await records.rename(name); } finally { if (!wasOpen) await records.close(); }
    controller.service.saveSetting("school-name", name); if (school && !school.isDestroyed()) school.webContents.reload();
    return { name, exists: true };
  });
  ipcMain.handle("box:school-restore", async () => {
    if (school && !school.isDestroyed()) throw new Error("Close the School management window first.");
    const picked = await dialog.showOpenDialog(panel, { title: "Choose a copy of the school records", defaultPath: join(dataFolder, "school-records", "copies"), properties: ["openFile"], filters: [{ name: "School records", extensions: ["gz"] }] });
    if (picked.canceled) return null;
    const { response } = await dialog.showMessageBox(panel, { type: "question", title: SCHOOL, buttons: ["Cancel", "Use this copy"], defaultId: 0, cancelId: 0, message: "Put these school records back?", detail: "School management will show the school as it was when the copy was made. The records there now are kept in a separate folder on this computer." });
    if (response !== 1) return null;
    const done = await records.restore(picked.filePaths[0]); controller.service.saveSetting("school-name", done.name);
    return done;
  });
  createPanel();
  updates.start();
  if (process.env.SCHOOL_BOX_AUTOSTART !== "0") await controller.start();
}).catch(error => {
  console.error(error);
  if (panel) return; // the control panel shows its own errors
  splash?.close();
  dialog.showErrorBox("School Box Exam Server couldn't start", String(error?.message || error));
  app.exit(1);
});

app.on("window-all-closed", async () => { await records?.close(); await controller?.close(); app.quit(); });
