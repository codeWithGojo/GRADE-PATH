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

  /* Forgotten admin PIN (server PC only). The list refreshes when the admin count changes. */
  let adminsShown = -1;
  async function loadAdmins() {
    const admins = await window.box.listAdmins();
    adminsShown = admins.length;
    $("r-admin").replaceChildren(...admins.map(a => Object.assign(document.createElement("option"), { value: a.id, textContent: a.loginId + " · " + a.name })));
    $("admin-recovery").hidden = admins.length === 0;
  }
  $("recovery-form").addEventListener("submit", async event => {
    event.preventDefault();
    const choice = $("r-admin").selectedOptions[0];
    if (!choice || !window.confirm("Give " + choice.textContent + " a new PIN? The old PIN will stop working.")) return;
    try {
      const result = await window.box.resetAdminPin(choice.value);
      say("recovery-status", "New PIN for " + result.loginId + ": " + result.pin + " — write it down now; it is shown only once.");
    } catch (error) { say("recovery-status", String(error.message).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""), true); }
  });
  setInterval(() => { if (state && (state.needsAdmin ? 0 : 1) !== Math.min(adminsShown, 1)) loadAdmins().catch(() => {}); }, 3000);
  loadAdmins().catch(() => {});

  /* Updates: downloaded in the background when online; installed only on request, never during an exam. */
  const updateText = {
    unavailable: "This copy does not update itself (portable or test build). Install School Box with the installer to get automatic updates.",
    idle: "Updates are checked automatically when this computer is online.",
    checking: "Checking for updates…", current: "School Box is up to date.",
    offline: "Could not check for updates (no internet). School Box works normally offline.",
    ready: "is ready to install. Stop the exam server, then restart to install."
  };
  function renderUpdate(u) {
    $("update-text").textContent = u.status === "downloading" ? "Downloading update" + (u.version ? " " + u.version : "") + "… " + u.percent + "%"
      : u.status === "ready" ? "Version " + u.version + " " + updateText.ready : updateText[u.status] || "";
    $("update-install").hidden = u.status !== "ready";
    $("update-check").hidden = !u.enabled || ["downloading", "ready"].includes(u.status);
  }
  window.box.onUpdate(renderUpdate);
  window.box.updateState().then(renderUpdate).catch(() => {});
  $("update-check").addEventListener("click", () => window.box.checkForUpdate().then(renderUpdate).catch(() => {}));
  $("update-install").addEventListener("click", async () => {
    try { await window.box.installUpdate(); }
    catch (error) { say("update-status", String(error.message).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""), true); }
  });

  /* GradePath cloud link (Phase 3). */
  const when = ms => ms ? new Date(ms).toLocaleString() : "Never";
  const clean = error => String(error.message).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
  let cloudShown = false;
  function renderCloud(c) {
    const pill = $("cloud-pill");
    const [text, tone] = !c.linked ? ["Not linked", "off"] : c.revoked ? ["Removed by school", "off"] : c.suspended ? ["School suspended", "warn"]
      : c.syncing ? ["Syncing…", "on"] : c.connected ? ["Connected", "on"] : ["Offline — will retry", "warn"];
    pill.textContent = text; pill.className = "pill " + tone;
    $("cloud-form").hidden = c.linked && !c.revoked;
    $("cloud-linked").hidden = !c.linked;
    if (!cloudShown) { $("c-url").value = c.url; cloudShown = true; }
    $("c-school").textContent = c.school ? c.school.name : "–";
    $("c-device").textContent = c.device ? c.device.name : "–";
    $("c-last").textContent = when(c.lastSuccessAt);
    $("c-pending").textContent = c.counts.pending;
    $("c-sent").textContent = c.counts.sent + (c.counts.conflicts ? " (" + c.counts.conflicts + " already on GradePath with different marks)" : "");
    $("c-failed").textContent = c.counts.failed;
    $("c-next").textContent = c.revoked ? "Stopped" : c.nextAttemptAt ? when(c.nextAttemptAt) : "–";
    $("c-sync").disabled = c.syncing || c.revoked;
    $("c-retry").hidden = !c.counts.failed;
    $("c-roster").textContent = !c.roster ? "Not downloaded yet" : !c.roster.term ? "Your school has no current term on GradePath yet"
      : c.roster.students + " students in " + c.roster.classes + " classes · " + c.roster.term.session + " term " + c.roster.term.number + " · " + when(c.roster.at);
    $("c-cards").hidden = !c.newCards;
    $("c-cards-note").hidden = !c.newCards;
    $("c-cards-note").textContent = c.newCards ? "New students from GradePath: " + c.newCards + ". Print their login cards now: the PINs are shown only once and are lost if School Box closes." : "";
    $("c-failed-list").replaceChildren(...c.failed.map(f => Object.assign(document.createElement("li"), { textContent: f.student + " · " + f.exam + ": " + f.reason })));
    // While linked, the line shows the last sync problem (or nothing). Unlinked, it keeps the last link error.
    if (c.linked) say("cloud-status", c.lastError || "", Boolean(c.lastError));
  }
  async function cloud(fn) {
    try { renderCloud(await fn()); }
    catch (error) { say("cloud-status", clean(error), true); window.box.cloudStatus().then(renderCloud).catch(() => {}); }
  }
  $("cloud-form").addEventListener("submit", event => {
    event.preventDefault();
    say("cloud-status", "Linking…");
    cloud(() => window.box.cloudLink({ code: $("c-code").value.trim(), url: $("c-url").value.trim() })).then(() => { $("c-code").value = ""; });
  });
  $("c-sync").addEventListener("click", () => { say("cloud-status", "Syncing…"); cloud(() => window.box.cloudSync()); });
  $("c-retry").addEventListener("click", () => cloud(() => window.box.cloudRetry()));
  /* New students' cards: fetched once from the app, printed, then cleared from the page. */
  $("c-cards").addEventListener("click", async () => {
    const cards = await window.box.cloudCards();
    $("cards-print").replaceChildren(...cards.map(card => {
      const box = document.createElement("div");
      box.className = "login-card";
      box.append(Object.assign(document.createElement("strong"), { textContent: card.name }), card.className, document.createElement("br"),
        "Login ID: ", Object.assign(document.createElement("code"), { textContent: card.loginId }), document.createElement("br"),
        "PIN: ", Object.assign(document.createElement("code"), { textContent: card.pin }));
      return box;
    }));
    window.print();
    $("cards-print").replaceChildren();
    await window.box.cloudStatus().then(renderCloud).catch(() => {});
    say("cloud-status", "Login cards for " + cards.length + " new students sent to the printer. If printing failed, reset those PINs on the staff page.");
  });
  $("c-unlink").addEventListener("click", () => {
    if (window.confirm("Unlink this box from GradePath? Results stay on this computer. To upload again you'll need a new link code.")) cloud(() => window.box.cloudUnlink());
  });
  cloud(() => window.box.cloudStatus());
  setInterval(() => window.box.cloudStatus().then(renderCloud).catch(() => {}), 5000);

  act(() => window.box.status());
  setInterval(() => act(() => window.box.status()), 3000);
})();
