/* Control panel page. Talks to the app only through window.box (desktop/preload.cjs). */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const say = (id, text, error = false) => { $(id).textContent = text; $(id).classList.toggle("error", error); };
  const gb = bytes => bytes == null ? "–" : (bytes / 1e9).toFixed(1) + " GB";
  let state = null;

  function render(next) {
    state = next;
    $("state").textContent = state.running ? "Exam server running" : "Exam server stopped";
    $("state").className = "pill " + (state.running ? "on" : "off");
    $("admin-setup").hidden = !state.needsAdmin;
    $("url").textContent = state.running ? (state.studentUrl || "No network found: connect this computer to the Wi-Fi or LAN") : "Start the exam server";
    $("other-urls").textContent = state.running && state.addresses.length > 1 ? "Other addresses: " + state.addresses.slice(1).map(a => a.url).join(", ") : "";
    $("qr").hidden = !(state.running && state.qr);
    if (state.qr) $("qr").src = state.qr;
    $("toggle").textContent = state.running ? "Stop exam server" : "Start exam server";
    $("staff").disabled = !state.running;
    say("server-status", state.error || "", Boolean(state.error));
    $("online").textContent = state.health.online;
    $("writing").textContent = state.health.writing;
    $("disk").textContent = gb(state.health.diskFreeBytes);
    $("backup-folder").textContent = state.backup.folder ? "Backing up to: " + state.backup.folder : "No backup folder chosen yet.";
    $("backup-now").disabled = !state.backup.folder;
    $("backup-list").replaceChildren(...state.backup.recent.map(b => Object.assign(document.createElement("li"), { textContent: b.name + " · " + (b.bytes / 1e6).toFixed(1) + " MB" })));
  }

  async function act(fn, statusId) {
    try { render(await fn()); if (statusId) say(statusId, ""); }
    catch (error) { if (statusId) say(statusId, String(error.message).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""), true); }
  }

  $("toggle").addEventListener("click", () => act(() => state?.running ? window.box.stop() : window.box.start(), "server-status"));
  $("staff").addEventListener("click", () => act(async () => { await window.box.openStaff(); return window.box.status(); }, "server-status"));
  $("choose-backup").addEventListener("click", () => act(() => window.box.backup(true), "backup-status"));
  $("backup-now").addEventListener("click", () => act(() => window.box.backup(false), "backup-status"));
  $("admin-form").addEventListener("submit", event => {
    event.preventDefault();
    act(() => window.box.createAdmin({ loginId: $("a-id").value.trim(), name: $("a-name").value.trim(), pin: $("a-pin").value }), "admin-status");
  });

  act(() => window.box.status());
  setInterval(() => act(() => window.box.status()), 3000);
})();
