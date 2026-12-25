// GradePath Student desktop app (Electron). One window shows the study site from this computer; a second, separate one
// opens the school's exam server on the school's own network. What the pages may ask for is in app.js.
import { app, BrowserWindow, dialog, protocol, shell } from "electron";
import { join } from "node:path";
import updaterPackage from "electron-updater";
import { createUpdates } from "../src/updates.js";
import { createStudentApp, fileStore } from "./app.js";

const NAME = "GradePath Student", ORIGIN = "gradepath://app", ONLINE = "https://gradepath-theta.vercel.app/workspace";
const WEB = { contextIsolation: true, nodeIntegration: false, sandbox: true };
let main = null, exam = null;

app.setName(NAME);
/* Its own scheme, not a web port: the address never changes, so saved work is always found, and other computers can't reach it. */
protocol.registerSchemesAsPrivileged([{ scheme: "gradepath", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on("second-instance", () => { if (main) { if (main.isMinimized()) main.restore(); main.focus(); } });

const outside = url => { if (/^https:\/\//.test(url)) shell.openExternal(url); };

/* The exam window has its own storage and may only move between pages of the same School Box. */
function openExam(address) {
  const host = new URL(address).hostname;
  if (exam) exam.destroy();
  exam = new BrowserWindow({ width: 1200, height: 860, title: NAME + " · School exam", backgroundColor: "#f5f5f6", webPreferences: { ...WEB, partition: "persist:school" } });
  exam.removeMenu(); exam.maximize();
  const allowed = url => { try { const to = new URL(url); return to.protocol === "http:" && to.hostname === host; } catch { return false; } };
  exam.webContents.on("will-navigate", (event, url) => { if (!allowed(url)) event.preventDefault(); });
  exam.webContents.on("will-redirect", (event, url) => { if (!allowed(url)) event.preventDefault(); });
  exam.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  exam.on("closed", () => { exam = null; });
  exam.loadURL(address);
}

function openMain() {
  main = new BrowserWindow({ width: 1240, height: 860, minWidth: 380, minHeight: 560, title: NAME, backgroundColor: "#0a0a0b", show: false, webPreferences: WEB });
  main.removeMenu();
  main.once("ready-to-show", () => main.show());
  main.webContents.on("will-navigate", (event, url) => { if (!url.startsWith(ORIGIN + "/")) { event.preventDefault(); outside(url); } });
  main.webContents.setWindowOpenHandler(({ url }) => { outside(url); return { action: "deny" }; });
  main.on("closed", () => { main = null; });
  main.loadURL(ORIGIN + "/workspace");
}

app.whenReady().then(async () => {
  const updates = createUpdates({ updater: updaterPackage.autoUpdater, enabled: app.isPackaged && !process.env.PORTABLE_EXECUTABLE_DIR, isServerRunning: () => Boolean(exam), busy: "Close the school exam window first." });
  const student = createStudentApp({ store: fileStore(join(app.getPath("userData"), "school.json")), openExam, openOnline: () => shell.openExternal(ONLINE), updates, version: app.getVersion() });
  if (process.argv.includes("--verify")) {
    const page = await student.respond(new Request(ORIGIN + "/study-notes")), notes = await student.respond(new Request(ORIGIN + "/notes/physics.json"));
    if (!page.ok || !notes.ok) throw new Error("The study site didn't load.");
    console.log("GradePath Student " + app.getVersion() + " loaded its study site.");
    return app.quit();
  }
  protocol.handle("gradepath", request => new URL(request.url).host === "app" ? student.respond(request).catch(error => { console.error(error); return new Response("Something went wrong.", { status: 500 }); }) : new Response("Not found", { status: 404 }));
  student.refresh().catch(() => {});
  openMain();
  updates.start();
}).catch(error => {
  console.error(error);
  if (!process.argv.includes("--verify")) dialog.showErrorBox(NAME + " couldn't start", String(error?.message || error));
  app.exit(1);
});

app.on("window-all-closed", () => app.quit());
