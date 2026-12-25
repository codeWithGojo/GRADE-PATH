// The newest installers, read from the file electron-updater uses (latest.yml on GitHub Releases).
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

const digest = value => createHash("sha256").update(value).digest();
/* Published together, so the Student installer has the same version and folder. */
const studentUrl = ({ url, version }) => url.slice(0, url.lastIndexOf("/") + 1) + "GradePath-Student-Setup-" + version + ".exe";

export function createDownloads(fetcher, { now = () => Date.now(), code = "" } = {}) {
  let latest = null, at = 0;
  const api = {
    /* What the download page shows to everyone: no School Box address. */
    async list() {
      const found = await api.schoolBox();
      return { version: found.version, size: found.size, codeReady: Boolean(code), student: { url: studentUrl(found) } };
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
