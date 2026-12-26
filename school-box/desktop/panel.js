/* Control panel page. Talks to the app only through window.box (desktop/preload.cjs). */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const say = (id, text, error = false) => { $(id).textContent = text; $(id).classList.toggle("error", error); };
  const gb = bytes => bytes == null ? "–" : (bytes / 1e9).toFixed(1) + " GB";
  let state = null;

  const clean = error => String(error.message).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

  /* One screen at a time; the address keeps the place. */
  const titles = { server: "Exam server", cloud: "GradePath online", study: "Study room", backups: "Backups", access: "Admin access", settings: "Settings" };
  const light = Object.assign(document.createElement("i"), { className: "menu-light", hidden: true });
  $("nav").append(light);
  /* The light beside the open page, once Motion is here (motion-load.js). Until then, and without it, it is placed by the same call. */
  const placeLight = () => window.GradePathMotion?.glide(light, document.querySelector("#nav [aria-current]"));
  window.addEventListener("motion-ready", placeLight); window.addEventListener("resize", placeLight);
  let shown = null;
  const figure = (id, value) => window.GradePathMotion ? window.GradePathMotion.roll($(id), value) : void ($(id).textContent = value);
  function go() {
    const view = titles[location.hash.slice(1)] ? location.hash.slice(1) : "server";
    for (const panel of document.querySelectorAll("[data-panel]")) panel.hidden = panel.dataset.panel !== view;
    for (const link of document.querySelectorAll("#nav a")) link.dataset.view === view ? link.setAttribute("aria-current", "page") : link.removeAttribute("aria-current");
    $("page-title").textContent = titles[view];
    if (view !== "access") hidePin();
    placeLight();
    if (shown && shown !== view) window.GradePathMotion?.page(document.querySelector('[data-panel="' + view + '"]'));
    shown = view;
  }
  window.addEventListener("hashchange", go);

  function ask({ title, text, action, danger = false }) {
    const box = $("confirm-dialog"), yes = $("confirm-yes");
    $("confirm-title").textContent = title; $("confirm-text").textContent = text; yes.textContent = action; yes.className = danger ? "danger" : "primary";
    box.showModal(); $("confirm-no").focus();
    return new Promise(resolve => {
      let answer = false;
      yes.onclick = () => { answer = true; box.close(); };
      $("confirm-no").onclick = () => box.close();
      box.addEventListener("close", () => resolve(answer), { once: true });
    });
  }
  async function copyFrom(id) {
    try { await navigator.clipboard.writeText($(id).textContent); return true; } catch { /* fall back to a selection */ }
    const range = document.createRange(); range.selectNodeContents($(id));
    getSelection().removeAllRanges(); getSelection().addRange(range);
    return document.execCommand("copy");
  }
  const hidePin = () => { $("recovery-secret").hidden = true; $("recovery-pin").textContent = ""; };

  /* The app remembers the theme so the window opens in the right colour next time. */
  const keepTheme = () => window.box.setTheme(window.BoxTheme.get(), document.documentElement.dataset.theme === "dark").catch(() => {});
  window.addEventListener("box-theme", keepTheme);
  keepTheme();

  function render(next) {
    const started = state && !state.running && next.running;
    state = next;
    $("state").textContent = state.running ? "Exam server running" : "Exam server stopped";
    $("state").className = "pill " + (state.running ? "on" : "off");
    $("admin-setup").hidden = !state.needsAdmin;
    $("url").textContent = state.running ? (state.studentUrl || "No network found: connect this computer to the Wi-Fi or LAN") : "Start the exam server";
    $("url").classList.toggle("idle", !(state.running && state.studentUrl));
    $("copy-url").disabled = !(state.running && state.studentUrl);
    $("other-urls").textContent = state.running && state.addresses.length > 1 ? "Other addresses: " + state.addresses.slice(1).map(a => a.url).join(", ") : "";
    $("qr").hidden = !(state.running && state.qr);
    if (state.qr) $("qr").src = state.qr;
    if (started) { window.GradePathMotion?.pop([$("qr")]); window.GradePathMotion?.open($("url"), 12); }
    $("toggle").textContent = state.running ? "Stop exam server" : "Start exam server";
    $("toggle").className = state.running ? "" : "primary"; $("staff").className = state.running ? "primary" : "";
    $("staff").disabled = !state.running;
    if (state.error) say("server-status", state.error, true);
    figure("online", state.health.online);
    figure("writing", state.health.writing);
    figure("disk", gb(state.health.diskFreeBytes));
    $("study-pill").textContent = ROOM[state.study][0]; $("study-pill").className = "pill " + ROOM[state.study][1];
    $("backup-folder").textContent = state.backup.folder ? "Backing up to: " + state.backup.folder : "No backup folder chosen yet.";
    $("backup-dot").hidden = Boolean(state.backup.folder);
    $("backup-dot").title = "No backup folder chosen";
    $("backup-now").disabled = !state.backup.folder;
    $("backup-list").replaceChildren(...state.backup.recent.map(b => Object.assign(document.createElement("li"), { textContent: b.name + " · " + (b.bytes / 1e6).toFixed(1) + " MB" })));
  }

  async function act(fn, statusId) {
    try { render(await fn()); if (statusId) say(statusId, ""); }
    catch (error) { if (statusId) say(statusId, clean(error), true); }
  }

  $("toggle").addEventListener("click", async () => {
    if (state?.running && state.health.writing && !(await ask({ title: "Stop the exam server?", text: state.health.writing + (state.health.writing === 1 ? " paper is" : " papers are") + " still being written. Students can't continue until you start the server again. Their answers are saved.", action: "Stop exam server", danger: true }))) return;
    say("server-status", "");
    act(() => state?.running ? window.box.stop() : window.box.start());
  });
  $("copy-url").addEventListener("click", async () => say("server-status", await copyFrom("url") ? "Address copied." : "Couldn't copy. Select the address and copy it yourself."));
  /* School management opens straight into the school. The first time takes a few seconds longer. */
  $("open-school").addEventListener("click", async () => {
    const b = $("open-school"), text = $("open-school-text"); say("school-status", ""); b.disabled = true; text.textContent = "Opening…";
    const slow = setTimeout(() => say("school-status", "Setting up your school on this computer. This happens once."), 2500);
    try { await window.box.openSchool(); say("school-status", ""); } catch (error) { say("school-status", clean(error), true); }
    clearTimeout(slow); b.disabled = false; text.textContent = "School management";
  });
  window.box.schoolInfo().then(info => { $("school-name").value = info.name; }).catch(() => {});
  $("school-name-form").addEventListener("submit", async event => {
    event.preventDefault(); const b = event.submitter; b.disabled = true; say("school-name-status", "Saving…");
    try { $("school-name").value = (await window.box.nameSchool($("school-name").value)).name; say("school-name-status", "Saved."); } catch (error) { say("school-name-status", clean(error), true); }
    b.disabled = false;
  });
  $("restore-school").addEventListener("click", async () => {
    const b = $("restore-school"); b.disabled = true; say("restore-status", "");
    try { const done = await window.box.restoreSchool(); if (done) { say("restore-status", done.name + " is back. Open School management to check it."); $("school-name").value = done.name; } } catch (error) { say("restore-status", clean(error), true); }
    b.disabled = false;
  });
  $("restore-exams").addEventListener("click", async () => {
    const b = $("restore-exams"); b.disabled = true; say("exam-restore-status", "");
    try {
      const done = await window.box.restoreExams();
      if (done) {
        render(done.state); loadAdmins().catch(() => {}); window.box.cloudStatus().then(renderCloud).catch(() => {});
        say("exam-restore-status", "The exams from " + when(done.madeAt) + " are back. " + (done.writing ? "Start the exam server when students are ready: unfinished papers continue with the time they had left." : "Start the exam server to use them.") + (done.kept ? " What was here before is kept in " + done.kept : ""));
      }
    } catch (error) { say("exam-restore-status", clean(error), true); }
    b.disabled = false;
  });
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
    hidePin();
    if (!choice || !(await ask({ title: "Give " + choice.textContent + " a new PIN?", text: "The old PIN stops working and they are signed out.", action: "Give a new PIN" }))) return;
    try {
      const result = await window.box.resetAdminPin(choice.value);
      say("recovery-status", "New PIN for " + result.loginId + ". Write it down now. It is shown only once.");
      /* On its own, so copying it can't pick up a neighbouring space (docs/SCHOOL_BOX_AUTHENTICATION_FIX.md). */
      $("recovery-pin").textContent = result.pin; $("recovery-secret").hidden = false;
    } catch (error) { say("recovery-status", clean(error), true); }
  });
  $("recovery-copy").addEventListener("click", async () => say("recovery-status", await copyFrom("recovery-pin") ? "PIN copied." : "Couldn't copy. Select the PIN and copy it yourself."));
  $("recovery-hide").addEventListener("click", () => { hidePin(); say("recovery-status", ""); });
  setInterval(() => { if (state && (state.needsAdmin ? 0 : 1) !== Math.min(adminsShown, 1)) loadAdmins().catch(() => {}); }, 3000);
  loadAdmins().catch(() => {});

  /* Updates: downloaded in the background when online; installed only on request, never during an exam. */
  const updateText = {
    unavailable: "This copy does not update itself (portable or test build). Install School Box with the installer to get automatic updates.",
    idle: "Updates are checked automatically when this computer is online.",
    checking: "Checking for updates…", current: "School Box is up to date.",
    failed: "Could not get an update right now. Try again later. School Box works normally without it.",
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
    catch (error) { say("update-status", clean(error), true); }
  });

  /* GradePath cloud link (Phase 3). */
  const when = ms => ms ? new Date(ms).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" }) : "Never";
  let cloudShown = false;
  function renderCloud(c) {
    const pill = $("cloud-pill");
    const [text, tone] = !c.linked ? ["Not linked", ""] : c.revoked ? ["Removed by school", "off"] : c.suspended ? ["School suspended", "warn"]
      : c.syncing ? ["Syncing…", "on"] : c.connected ? ["Connected", "on"] : ["Offline, will retry", "warn"];
    pill.textContent = text; pill.className = "pill " + tone;
    $("cloud-dot").hidden = !(c.counts.failed || c.newCards || c.revoked);
    $("cloud-dot").title = "Needs attention";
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
  $("c-unlink").addEventListener("click", async () => {
    if (await ask({ title: "Unlink from GradePath?", text: "Results stay on this computer. To upload again you'll need a new link code.", action: "Unlink", danger: true })) cloud(() => window.box.cloudUnlink());
  });
  cloud(() => window.box.cloudStatus());
  setInterval(() => window.box.cloudStatus().then(renderCloud).catch(() => {}), 5000);

  /* Study room and assistant. The key goes straight to the app, which encrypts it; this page never gets it back. */
  const AI = {
    own: ["Using your key", "on", "Questions go to OpenAI with your school's key, without students' names."],
    linked: ["Using GradePath", "on", "Questions go through your school's GradePath link, without students' names. Add your own key to use that instead."],
    offline: ["Offline answers only", "warn", "No AI is connected. The assistant searches GradePath's own questions and formulas instead. For AI answers, add an OpenAI key here or link this computer under GradePath online."]
  };
  const ROOM = { open: ["Open", "on"], exam: ["Closed for an exam", "warn"], off: ["Off", ""], unavailable: ["Not running", "off"] };
  function renderAi(ai) {
    const [text, tone, about] = ai.assistant ? AI[ai.route] : ["Off", "", "The assistant is switched off on the staff page, under Settings."];
    $("ai-pill").textContent = text; $("ai-pill").className = "pill " + tone;
    $("ai-text").textContent = about + (ai.lastError ? " " + ai.lastError : "");
    $("ai-remove").hidden = !ai.keySaved;
  }
  $("ai-form").addEventListener("submit", async event => {
    event.preventDefault();
    const key = $("ai-key").value; $("ai-key").value = "";
    try { renderAi(await window.box.saveAiKey(key)); say("ai-status", "Key saved."); } catch (error) { say("ai-status", clean(error), true); }
  });
  $("ai-remove").addEventListener("click", async () => {
    if (await ask({ title: "Remove the AI key?", text: "The assistant stops using it straight away.", action: "Remove key", danger: true })) { renderAi(await window.box.saveAiKey("")); say("ai-status", "Key removed."); }
  });
  const loadAi = () => window.box.aiStatus().then(renderAi).catch(() => {});
  loadAi(); setInterval(loadAi, 5000);

  go();
  act(() => window.box.status());
  setInterval(() => act(() => window.box.status()), 3000);
})();
