// GradePath Super Admin for Windows (Electron): the Super Admin website in its own window, for GradePath's own team. Everything is
// checked by the website's server, as in a browser: this app holds no password, key or school record, so it is only as open as a sign-in.
import { app, BrowserWindow, dialog, shell } from "electron";
import { openSite } from "../desktop/online-window.js";

const NAME = "GradePath Super Admin", ADDRESS = !app.isPackaged && process.env.SUPER_ADMIN_URL || "https://project-wwpz7.vercel.app/";
let win = null;
app.setName(NAME);
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  win = openSite({ BrowserWindow, openExternal: url => shell.openExternal(url), address: ADDRESS, title: NAME, partition: "persist:super-admin", backgroundColor: "#f4f6f7", maximize: true });
  win.on("closed", () => { win = null; });
}).catch(error => { console.error(error); dialog.showErrorBox(NAME + " couldn't start", String(error?.message || error)); app.exit(1); });
app.on("window-all-closed", () => app.quit());
