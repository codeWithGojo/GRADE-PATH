// The newest School Box installer, read from the file electron-updater uses (latest.yml on GitHub Releases).
import { AppError } from "./store.mjs";

const RELEASES = "https://github.com/codeWithGojo/GRADE-PATH/releases";
const KEEP_MS = 10 * 60_000;

export function parseLatest(text) {
  const field = name => new RegExp("^" + name + ": *['\"]?([^'\"\\r\\n]+)", "m").exec(text)?.[1].trim() || "";
  const version = field("version"), file = field("path"), size = Number(/^ +size: *(\d+)/m.exec(text)?.[1]) || null;
  if (!/^\d+\.\d+\.\d+$/.test(version) || !/^[\w.-]+\.exe$/.test(file)) return null;
  return { version, size, url: RELEASES + "/download/school-box-v" + version + "/" + file };
}

export function createDownloads(fetcher, { now = () => Date.now() } = {}) {
  let latest = null, at = 0;
  return {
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
}
