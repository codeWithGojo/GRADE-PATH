// A window onto one GradePath website: school management in School Box, and the Super Admin app. It has its own sign-in, can't leave
// that website, gives the page no access to the computer, and shows a plain page when there is no internet. Kept free of Electron so it can be tested.
import { fileURLToPath } from "node:url";

const OFFLINE = fileURLToPath(new URL("./offline.html", import.meta.url));
/* The page may put a code on the clipboard and nothing more: no camera, microphone, location or notifications. */
const MAY = new Set(["clipboard-sanitized-write"]);

export function siteOrigin(address) {
  const url = new URL(address);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname))) throw new Error("GradePath opens only over a secure connection.");
  return url.origin;
}
const sameSite = (url, origin) => { try { return new URL(url).origin === origin; } catch { return false; } };

export function openSite({ BrowserWindow, openExternal, address, title, partition, backgroundColor = "#f5f5f6", maximize = false }) {
  const origin = siteOrigin(address);
  const win = new BrowserWindow({ width: 1280, height: 860, minWidth: 380, minHeight: 560, title, backgroundColor, show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, partition } });
  const page = win.webContents;
  win.removeMenu();
  if (maximize) win.maximize();
  win.once("ready-to-show", () => win.show());
  win.on("page-title-updated", event => event.preventDefault()); // the window keeps the app's name
  page.session.setPermissionRequestHandler((contents, permission, answer) => answer(MAY.has(permission)));
  page.session.setPermissionCheckHandler((contents, permission) => MAY.has(permission));
  const outside = url => { if (/^https:\/\//.test(url)) openExternal(url); };
  const stay = (event, url) => { if (!sameSite(url, origin)) { event.preventDefault(); outside(url); } };
  page.on("will-navigate", stay);
  page.on("will-redirect", stay);
  page.setWindowOpenHandler(({ url }) => { if (sameSite(url, origin)) page.loadURL(url); else outside(url); return { action: "deny" }; });
  page.on("before-input-event", (event, input) => { if (input.type === "keyDown" && (input.key === "F5" || ((input.control || input.meta) && input.key.toLowerCase() === "r"))) { event.preventDefault(); if (sameSite(page.getURL(), origin)) page.reload(); else page.loadURL(address); } });
  page.on("did-fail-load", (event, code, reason, url, main) => { if (main && code !== -3 && !win.isDestroyed()) win.loadFile(OFFLINE, { query: { to: sameSite(url, origin) ? url : address, name: title } }); }); // -3: another page was opened first
  page.loadURL(address).catch(() => { /* did-fail-load shows the page for this */ });
  return win;
}
