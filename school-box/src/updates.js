// Automatic updates from GitHub Releases (electron-updater). Kept free of Electron so it can be tested.
// Rules: only the installed (NSIS) app updates itself; checks need internet and fail quietly offline;
// an update is never installed while the exam server is running.
/* Only a real connection problem is reported as "no internet"; anything else (no release yet, GitHub busy) says so. */
const NO_INTERNET = /ERR_(INTERNET|NETWORK|NAME|CONNECTION|ADDRESS|PROXY|TIMED|TUNNEL)|ENOTFOUND|EAI_AGAIN|ECONN|ENETUNREACH|EHOSTUNREACH|ETIMEDOUT/;
const SIX_HOURS = 6 * 60 * 60_000;

export function createUpdates({ updater, enabled, isServerRunning, onChange = () => {}, setTimer = setInterval, busy = "Stop the exam server first. Updates never install during an exam." }) {
  const state = { enabled: Boolean(enabled), status: enabled ? "idle" : "unavailable", version: null, percent: 0, error: null };
  const set = patch => { Object.assign(state, patch); onChange({ ...state }); };

  const failed = error => NO_INTERNET.test(String(error?.code) + " " + String(error?.message ?? error))
    ? set({ status: "offline", error: "Could not check for updates. This is normal without internet." })
    : set({ status: "failed", error: "Could not get the update. Try again later." });

  if (enabled) {
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = false; // never swap files behind a school's back; installing is a choice
    updater.on("checking-for-update", () => set({ status: "checking", error: null }));
    updater.on("update-available", info => set({ status: "downloading", version: info?.version || null }));
    updater.on("update-not-available", () => set({ status: "current" }));
    updater.on("download-progress", progress => set({ status: "downloading", percent: Math.round(progress?.percent || 0) }));
    updater.on("update-downloaded", info => set({ status: "ready", version: info?.version || state.version, percent: 100 }));
    updater.on("error", failed);
  }

  async function check() {
    if (!enabled || ["downloading", "ready"].includes(state.status)) return { ...state };
    try { await updater.checkForUpdates(); } catch (error) { failed(error); }
    return { ...state };
  }

  function install() {
    if (state.status !== "ready") throw new Error("No update is ready yet.");
    if (isServerRunning()) throw new Error(busy);
    updater.quitAndInstall(false, true);
    return { ...state };
  }

  function start() {
    if (!enabled) return;
    check();
    const timer = setTimer(check, SIX_HOURS);
    timer?.unref?.();
  }

  return { state: () => ({ ...state }), check, install, start };
}
