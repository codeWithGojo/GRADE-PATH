// School Box Exam Server, GradePath's desktop app (Electron). The window is a control panel: start/stop the exam server,
// show the address and QR code students use, health, backups, and the staff page. Logic is in src/controller.js.
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, safeStorage, shell } from "electron";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import QRCode from "qrcode";
import { createController } from "../src/controller.js";
import { createUpdates } from "../src/updates.js";
import { DEFAULT_CLOUD_URL } from "../src/cloud.js";
import { openSite } from "./online-window.js";
import updaterPackage from "electron-updater";

let controller, panel, splash, school;

async function withQr(state) {
  return { ...state, qr: state.studentUrl ? await QRCode.toDataURL(state.studentUrl, { margin: 1, width: 280 }) : null };
}

/* The theme chosen in the control panel. Colours match --bg in public/theme.css, so no window flashes the wrong one. */
const BACKGROUND = { light: "#f5f5f6", dark: "#151619" };
const savedTheme = () => { const theme = controller?.service.setting("theme"); return ["light", "dark"].includes(theme) ? theme : "system"; };
const background = () => { const theme = savedTheme(); return BACKGROUND[theme === "system" ? (nativeTheme.shouldUseDarkColors ? "dark" : "light") : theme]; };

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
  controller = createController({
    databasePath: join(app.getPath("userData"), "school-box.sqlite"), port: Number(process.env.PORT) || 3000,
    cloud: {
      appVersion: app.getVersion(),
      protect: canEncrypt ? text => safeStorage.encryptString(text).toString("base64") : null,
      unprotect: canEncrypt ? text => safeStorage.decryptString(Buffer.from(text, "base64")) : null
    }
  });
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
  ipcMain.handle("box:update-install", async () => updates.install());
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
    return withQr(await controller.backupNow(folder));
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
  /* School management is the school's own GradePath records, the same on every computer. Exams don't depend on it. */
  ipcMain.handle("box:open-school", async () => {
    if (school && !school.isDestroyed()) { if (school.isMinimized()) school.restore(); school.focus(); return true; }
    const linked = controller.cloud.status().url;
    school = openSite({ BrowserWindow, openExternal: url => shell.openExternal(url), address: new URL("/school", linked || DEFAULT_CLOUD_URL).href, title: "School Box · School management", partition: "persist:school-management", backgroundColor: background(), maximize: true });
    school.on("closed", () => { school = null; });
    return true;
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

app.on("window-all-closed", async () => { await controller?.close(); app.quit(); });
