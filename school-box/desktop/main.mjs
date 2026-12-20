// GradePath School Box desktop app (Electron). The window is a control panel: start/stop the exam server,
// show the address and QR code students use, health, backups, and the staff page. Logic is in src/controller.js.
import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import QRCode from "qrcode";
import { createController } from "../src/controller.js";

let controller, panel;

async function withQr(state) {
  return { ...state, qr: state.studentUrl ? await QRCode.toDataURL(state.studentUrl, { margin: 1, width: 280 }) : null };
}

function createPanel() {
  panel = new BrowserWindow({
    width: 980, height: 760, minWidth: 720, minHeight: 560, title: "GradePath School Box", backgroundColor: "#0b0b0c",
    webPreferences: { preload: fileURLToPath(new URL("./preload.cjs", import.meta.url)), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  panel.removeMenu();
  panel.loadFile(fileURLToPath(new URL("./panel.html", import.meta.url)));
  // Links open in the system browser, never inside the control panel.
  panel.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); return { action: "deny" }; });
}

app.whenReady().then(async () => {
  if (process.argv.includes("--verify-native-sqlite")) {
    try {
      const { openDatabase } = await import("../src/db.js");
      const { sqlite } = openDatabase(":memory:");
      const row = sqlite.prepare("SELECT sqlite_version() AS version").get();
      if (!row?.version) throw new Error("SQLite returned no version.");
      sqlite.close();
      const { Bank, CBT } = await import("../src/shared.js");
      if (typeof Bank.normalizeQuestion !== "function" || !CBT) throw new Error("Shared question engine did not load.");
      console.log("Packaged better-sqlite3 opened and migrated successfully (SQLite " + row.version + ").");
      app.quit();
    } catch (error) {
      console.error("Packaged better-sqlite3 smoke check failed:", error);
      app.exit(1);
    }
    return;
  }
  controller = createController({ databasePath: join(app.getPath("userData"), "school-box.sqlite"), port: Number(process.env.PORT) || 3000 });
  ipcMain.handle("box:status", async () => withQr(controller.status()));
  ipcMain.handle("box:start", async () => withQr(await controller.start()));
  ipcMain.handle("box:stop", async () => withQr(await controller.stop()));
  ipcMain.handle("box:create-admin", async (event, input) => withQr(controller.createAdmin(input)));
  ipcMain.handle("box:backup", async (event, choose) => {
    let folder;
    if (choose) {
      const picked = await dialog.showOpenDialog(panel, { title: "Choose a backup folder (USB drive or second disk)", properties: ["openDirectory", "createDirectory"] });
      if (picked.canceled) return withQr(controller.status());
      folder = join(picked.filePaths[0], "GradePath backups");
    }
    return withQr(await controller.backupNow(folder));
  });
  ipcMain.handle("box:open-staff", async () => {
    const { port, running } = controller.status();
    if (!running) throw new Error("Start the exam server first.");
    const staff = new BrowserWindow({ width: 1200, height: 860, title: "GradePath School Box · Staff", backgroundColor: "#0b0b0c" });
    staff.removeMenu();
    staff.loadURL("http://127.0.0.1:" + port + "/admin.html");
    return true;
  });
  createPanel();
  if (process.env.SCHOOL_BOX_AUTOSTART !== "0") await controller.start();
});

app.on("window-all-closed", async () => { await controller?.close(); app.quit(); });
