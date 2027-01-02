// The newest installers, read from the file electron-updater uses (latest.yml on GitHub Releases), and the Android app,
// read from android.json on its own release, which the Android release workflow writes last.
// GradePath Student is for anyone. School Box (the exam server) needs the code the owner gives out: it is a server setting,
// never in this repository, which is public. The releases page is public too, so the code decides who the website gives
// School Box to; it doesn't lock the file itself. docs/DOWNLOADS.md
import { createHash, timingSafeEqual } from "node:crypto";
import { AppError, clean } from "./store.mjs";

const RELEASES = "https://github.com/codeWithGojo/GRADE-PATH/releases";
const KEEP_MS = 10 * 60_000;

export function parseLatest(text) {
  const field = name => new RegExp("^" + name + ": *['\"]?([^'\"\\r\\n]+)", "m").exec(text)?.[1].trim() || "";
  const version = field("version"), file = field("path"), size = Number(/^ +size: *(\d+)/m.exec(text)?.[1]) || null;
  if (!/^\d+\.\d+\.\d+$/.test(version) || !/^[\w.-]+\.exe$/.test(file)) return null;
  return { version, size, url: RELEASES + "/download/school-box-v" + version + "/" + file };
}

/* The Android app keeps one release of its own, never marked latest, so the Windows apps' updates don't see it. */
const ANDROID = RELEASES + "/download/gradepath-android/";
export function parseAndroid(text) {
  let found; try { found = JSON.parse(text); } catch { return null; }
  const { version, size } = found || {};
  if (typeof version !== "string" || !/^\d+\.\d+\.\d+$/.test(version) || !Number.isSafeInteger(size) || size <= 0) return null;
  const notes = (Array.isArray(found.notes) ? found.notes : []).filter(n => typeof n === "string" && n.trim()).slice(0, 8).map(n => clean(n, 200));
  return { version, size, url: ANDROID + "GradePath-" + version + ".apk", ...(notes.length ? { notes } : {}) };
}

const digest = value => createHash("sha256").update(value).digest();
/* Published together, so the Student installer has the same version and folder. */
const studentUrl = ({ url, version }) => url.slice(0, url.lastIndexOf("/") + 1) + "GradePath-Student-Setup-" + version + ".exe";

export function createDownloads(fetcher, { now = () => Date.now(), code = "" } = {}) {
  let latest = null, at = 0, phone = null, phoneAt = -Infinity;
  const api = {
    /* What the download page shows to everyone: no School Box address. */
    async list() {
      const [found, android] = await Promise.all([api.schoolBox(), api.android()]);
      return { version: found.version, size: found.size, codeReady: Boolean(code), student: { url: studentUrl(found) }, android };
    },
    /* null until an Android version is published. A release that isn't there is remembered too; GitHub being down keeps the last answer. */
    async android() {
      if (now() - phoneAt < KEEP_MS) return phone;
      try {
        const response = await fetcher(ANDROID + "android.json", { signal: AbortSignal.timeout(8000) });
        if (response.ok) { phone = parseAndroid(await response.text()) || phone; phoneAt = now(); }
        else if (response.status === 404) { phone = null; phoneAt = now(); }
      } catch { /* keep the last answer */ }
      return phone;
    },
    async withCode(typed) {
      if (!code) throw new AppError(503, "School Box downloads aren't open yet. Please check back soon.");
      const given = clean(typed, 40).replace(/\s/g, "");
      if (!given) throw new AppError(400, "Type the code GradePath gave you.");
      if (!timingSafeEqual(digest(given), digest(code))) throw new AppError(403, "That code isn't right. Check it with the person who gave it to you.");
      return api.schoolBox();
    },
    async schoolBox() {
      if (latest && now() - at < KEEP_MS) return latest;
      try {
        const response = await fetcher(RELEASES + "/latest/download/latest.yml", { signal: AbortSignal.timeout(8000) });
        const found = response.ok ? parseLatest(await response.text()) : null;
        if (found) { latest = found; at = now(); }
      } catch { /* keep the last answer */ }
      if (!latest) throw new AppError(503, "The newest version could not be checked right now.");
      return latest;
    }
  };
  return api;
}
