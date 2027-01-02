/* Everything the app asks the phone for. Each piece also works, or quietly does nothing, in an ordinary browser, so the app can be developed and tested there. */
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { BiometricAuth } from "@aparajita/capacitor-biometric-auth";
import { Browser } from "@capacitor/browser";
import { Camera } from "@capacitor/camera";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { FileViewer } from "@capacitor/file-viewer";
import { KeychainAccess, SecureStorage } from "@aparajita/capacitor-secure-storage";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Network } from "@capacitor/network";
import { Preferences } from "@capacitor/preferences";
import { Share } from "@capacitor/share";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";
import type { FileData } from "./types.ts";
import type { Reminder } from "./reminders.ts";

export const native = Capacitor.isNativePlatform(), platform = Capacitor.getPlatform() as "android" | "ios" | "web";
const quietly = async (work: Promise<unknown>) => { try { await work; } catch { /* the phone doesn't offer this, and the app works without it */ } };

/* ---------- the sign-in token: Android Keystore or iOS Keychain, never ordinary storage ---------- */
const TOKEN = "session";
export async function readToken(): Promise<{ token: string; expires: number } | null> {
  try {
    /* An iPhone keeps keychain items after an app is deleted. A fresh install must not open someone's old account. */
    if (native && !(await Preferences.get({ key: "installed" })).value) { await SecureStorage.clear(); await Preferences.set({ key: "installed", value: "1" }); return null; }
    const saved = await SecureStorage.get(TOKEN) as { token?: unknown; expires?: unknown } | null;
    return saved && typeof saved.token === "string" && /^[\w-]{43}$/.test(saved.token) ? { token: saved.token, expires: Number(saved.expires) || 0 } : null;
  } catch { return null; } // a keystore that can't be read means signing in again, never a crash
}
export const saveToken = (value: { token: string; expires: number }) => SecureStorage.set(TOKEN, value, false, false, KeychainAccess.whenUnlockedThisDeviceOnly);
export const dropToken = () => quietly(SecureStorage.remove(TOKEN));

/* ---------- fingerprint and face ---------- */
export async function lockOffered(): Promise<string> {
  if (!native) return "";
  try { const b = await BiometricAuth.checkBiometry(); return b.isAvailable ? "fingerprint or face" : b.deviceIsSecure ? "screen lock" : ""; } catch { return ""; }
}
export async function unlock(): Promise<boolean> {
  if (!native) return true;
  try { await BiometricAuth.authenticate({ reason: "Open GradePath", androidTitle: "Open GradePath", cancelTitle: "Cancel", allowDeviceCredential: true, iosFallbackTitle: "Use passcode" }); return true; } catch { return false; }
}

/* ---------- connection ---------- */
let connected = navigator.onLine, metered = false;
const listeners = new Set<(online: boolean) => void>();
const heard = (online: boolean) => { if (online === connected) return; connected = online; for (const f of listeners) f(online); };
export const online = () => connected;
export const onNetwork = (f: (online: boolean) => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const lowData = () => metered || Boolean((navigator as { connection?: { saveData?: boolean } }).connection?.saveData);
export async function watchNetwork() {
  await quietly(Network.getStatus().then(s => { connected = s.connected; metered = s.connectionType === "cellular"; }));
  await quietly(Network.addListener("networkStatusChange", s => { metered = s.connectionType === "cellular"; heard(s.connected); }));
}

/* ---------- app life ---------- */
export const onResume = (f: () => void) => void quietly(App.addListener("appStateChange", s => { if (s.isActive) f(); }));
export const onPause = (f: () => void) => void quietly(App.addListener("appStateChange", s => { if (!s.isActive) f(); }));
export const onBack = (f: () => void) => void quietly(App.addListener("backButton", f));
export const onLink = (f: (url: string) => void) => { void quietly(App.addListener("appUrlOpen", e => f(e.url))); void quietly(App.getLaunchUrl().then(e => { if (e?.url) f(e.url); })); };
export const leaveApp = () => void quietly(platform === "android" ? App.minimizeApp() : Promise.resolve());
export async function version() { if (!native) return __VERSION__; try { return (await App.getInfo()).version; } catch { return __VERSION__; } }

export const ready = () => quietly(SplashScreen.hide({ fadeOutDuration: 200 }));
/* The bar at the top of the phone sits on navy on every main screen, so its icons are always light. */
export const lightBar = (light: boolean) => quietly(StatusBar.setStyle({ style: light ? Style.Dark : Style.Light }));

export const openWeb = (url: string) => native ? quietly(Browser.open({ url })) : Promise.resolve(void window.open(url, "_blank", "noopener"));
/* The page opened by openWeb was closed. */
export const onWebClosed = (f: () => void) => void quietly(Browser.addListener("browserFinished", f));
export async function openStore() {
  const url = platform === "ios" ? __IOS_STORE__ : __FROM_WEBSITE__ ? __SITE__ + "/download" : "https://play.google.com/store/apps/details?id=com.gradepath.app";
  await openWeb(url || __SITE__);
}

/* ---------- files: kept in the app's own folder, which other apps can't read ---------- */
const safe = (name: string) => name.replace(/[^\w. -]+/g, "_").replace(/^\.+/, "_").slice(-80) || "file";
export const filePath = (owner: string, id: string, name: string) => `files/${safe(owner)}/${safe(id)}-${safe(name)}`;
export async function keepFile(path: string, data: string) { await Filesystem.writeFile({ path, data, directory: Directory.Data, recursive: true }); }
export async function readFile(path: string) { return String((await Filesystem.readFile({ path, directory: Directory.Data })).data); }
export async function hasFile(path: string) { try { await Filesystem.stat({ path, directory: Directory.Data }); return true; } catch { return false; } }
export const dropFile = (path: string) => quietly(Filesystem.deleteFile({ path, directory: Directory.Data }));
export const dropFiles = (owner: string) => quietly(Filesystem.rmdir({ path: "files/" + safe(owner), directory: Directory.Data, recursive: true }));

const toBlob = async ({ data, mime }: FileData) => (await fetch(`data:${mime};base64,${data}`)).blob();
export async function viewFile(path: string, file: () => Promise<FileData>) {
  if (native) { await FileViewer.openDocumentFromLocalPath({ path: (await Filesystem.getUri({ path, directory: Directory.Data })).uri.replace(/^file:\/\//, "") }); return; }
  const url = URL.createObjectURL(await toBlob(await file())); window.open(url, "_blank", "noopener"); setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
export async function shareFile(path: string, title: string) {
  try { await Share.share({ title, files: [(await Filesystem.getUri({ path, directory: Directory.Data })).uri] }); }
  catch (error) { if (!/cancel|abort/i.test(String((error as Error)?.message))) throw new Error("This phone couldn't share the file."); }
}
export async function shareText(title: string, text: string) {
  try { await Share.share({ title, text }); } catch (error) { if (!/cancel|abort/i.test(String((error as Error)?.message))) throw new Error("This phone couldn't open sharing."); }
}

/* A photo is made smaller before it is sent, to save data, and drawn afresh, so where and when it was taken is left out. */
export async function takePhoto(): Promise<{ name: string; data: string } | null> {
  let source = "";
  try { const photo = await Camera.takePhoto({ quality: 80, targetWidth: 1600, targetHeight: 1600, correctOrientation: true, saveToGallery: false }); source = photo.webPath || ""; }
  catch (error) {
    const message = String((error as Error)?.message);
    if (/cancel/i.test(message)) return null;
    throw new Error(/denied|permission/i.test(message) ? "GradePath can't use the camera. Allow it in your phone's settings, or choose a file instead." : "The camera couldn't be opened. Choose a file instead.");
  }
  return source ? { name: "photo-" + new Date().toISOString().slice(0, 10) + ".jpg", data: await shrink(await (await fetch(source)).blob()) } : null;
}
export const LIMIT = 2_000_000;
async function shrink(blob: Blob): Promise<string> {
  const image = await createImageBitmap(blob);
  for (const [side, quality] of [[1600, .8], [1280, .7], [1000, .6]]) {
    const scale = Math.min(1, side / Math.max(image.width, image.height)), canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", quality).split(",")[1];
    if (data.length * .75 < LIMIT) return data;
  }
  throw new Error("That photo is too large. Try again with less in the picture.");
}
/* PDF, JPEG and PNG up to 2 MB: the same rule the server checks again. Large photos are made smaller. */
export async function readUpload(file: File): Promise<{ name: string; data: string }> {
  if (!/^(application\/pdf|image\/(jpeg|png))$/.test(file.type)) throw new Error("Choose a PDF, JPEG or PNG file.");
  if (file.type !== "application/pdf") return { name: file.name.replace(/\.\w+$/, "") + ".jpg", data: await shrink(file) };
  if (file.size > LIMIT) throw new Error("That file is over 2 MB. Choose a smaller one.");
  return { name: file.name, data: await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(",")[1]); r.onerror = () => reject(new Error("That file couldn't be read.")); r.readAsDataURL(file); }) };
}

/* ---------- reminders the phone shows by itself ---------- */
export async function allowReminders(): Promise<boolean> {
  if (!native) return false;
  try { return (await LocalNotifications.requestPermissions()).display === "granted"; } catch { return false; }
}
export async function setReminders(list: Reminder[]) {
  if (!native) return;
  await quietly((async () => {
    const { notifications } = await LocalNotifications.getPending();
    if (notifications.length) await LocalNotifications.cancel({ notifications: notifications.map(n => ({ id: n.id })) });
    if (list.length) await LocalNotifications.schedule({ notifications: list.map(r => ({ id: r.id, title: r.title, body: r.body, schedule: { at: new Date(r.at) }, extra: { open: r.open } })) });
  })());
}
export const onReminder = (f: (open: string) => void) => void quietly(LocalNotifications.addListener("localNotificationActionPerformed", e => { const open = e.notification.extra?.open; if (typeof open === "string") f(open); }));

export { Preferences };
