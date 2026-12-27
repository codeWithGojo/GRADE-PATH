/* School Box staff page. One screen per job, chosen by the address (#/exams, #/live/ID …). Every figure comes from the
   exam server's database. Admins see everything, teachers don't see staff accounts, invigilators see the live room. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id), Motion = window.GradePathMotion;
  const plural = (n, one, many = one + "s") => n.toLocaleString() + " " + (n === 1 ? one : many);
  const when = ms => ms ? new Date(ms).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" }) : "Never";
  const time = ms => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  const percent = (score, max) => max ? Math.round(score / max * 1000) / 10 : 0;
  /* Builds elements with text, never HTML, so names from spreadsheets can't inject markup. */
  const el = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
  const button = (label, run, className = "") => { const node = el("button", { type: "button", textContent: label, className }); node.addEventListener("click", run); return node; };
  const link = (href, text, className = "button primary") => el("a", { href, textContent: text, className });
  const facts = (list, pairs) => list.replaceChildren(...pairs.flatMap(([key, value]) => [el("dt", { textContent: key }), el("dd", { textContent: value })]));

  const ICONS = {
    overview: '<rect x="3.5" y="3.5" width="7" height="8" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="5" rx="1.5"/><rect x="13.5" y="12.5" width="7" height="8" rx="1.5"/><rect x="3.5" y="15.5" width="7" height="5" rx="1.5"/>',
    exams: '<path d="M6 3.5h8.5L19 8v12.5H6z"/><path d="M14 3.5V8h5M9 12.5h7M9 16h5"/>',
    live: '<circle cx="12" cy="12" r="2.5"/><path d="M7.4 7.4a6.5 6.5 0 0 0 0 9.2M16.6 7.4a6.5 6.5 0 0 1 0 9.2M4.6 4.6a10.5 10.5 0 0 0 0 14.8M19.4 4.6a10.5 10.5 0 0 1 0 14.8"/>',
    results: '<path d="M4 20h16M7 20v-7M12 20V5M17 20v-10"/>',
    students: '<circle cx="9" cy="8" r="3.5"/><path d="M2.8 20a6.2 6.2 0 0 1 12.4 0M16 4.9a3.5 3.5 0 0 1 0 6.2M17.5 14.3a6.2 6.2 0 0 1 3.7 5.7"/>',
    questions: '<path d="M4 5.5A2 2 0 0 1 6 3.5h13v14H6a2 2 0 0 0-2 2z"/><path d="M4 19.5a2 2 0 0 0 2 1h13v-3M8.5 8h6"/>',
    staff: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M9 3.5h6V7H9z"/><circle cx="12" cy="12" r="2"/><path d="M8.5 17a3.5 3.5 0 0 1 7 0"/>',
    activity: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    online: '<path d="m5 19 1-4L16.5 4.5l3 3L9 18z"/>', offline: '<path d="M4 4l16 16M8.5 15.5a5 5 0 0 1 6 0M5 12a10 10 0 0 1 4-2.3M19 12a10 10 0 0 0-3-2"/>', paused: '<path d="M9 6v12M15 6v12"/>', submitted: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', warned: '<path d="M12 4 2.8 19.5h18.4zM12 10v4.5M12 17h.01"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', out: '<path d="M10 4H5.5v16H10M14 8l4 4-4 4M18 12H9"/>'
  };
  const icon = name => '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[name] + "</svg>";
  $("menu").innerHTML = icon("menu"); $("sign-out").innerHTML = icon("out");

  /* need: which roles may open the screen. nav: sidebar group. parent: the entry lit up for a sub-screen. */
  const VIEWS = {
    overview: { title: "Overview", nav: "Exam hall", load: loadOverview },
    exams: { title: "Exams", nav: "Exam hall", load: loadExams },
    "new-exam": { title: "New exam", need: "teach", parent: "exams", load: loadNewExam },
    live: { title: "Live room", nav: "Exam hall", load: loadLive },
    results: { title: "Results", nav: "Exam hall", need: "teach", load: loadResults },
    students: { title: "Students", nav: "Records", need: "teach", load: loadStudents },
    questions: { title: "Question bank", nav: "Records", need: "teach", load: loadQuestions },
    staff: { title: "Staff", nav: "Administration", need: "admin", load: loadStaff },
    activity: { title: "Activity", nav: "Administration", need: "admin", load: loadActivity },
    settings: { title: "Settings", nav: "Administration", load: loadSettings }
  };

  let token = sessionStorage.getItem("box-staff-token");
  let me = JSON.parse(sessionStorage.getItem("box-staff") || "null");
  let current = null, liveExam = null, liveTimer = 0, exams = [], bank = null, students = [], page = 0, resultSet = null, visit = 0;
  const can = role => Boolean(me) && (!role || me.role === "admin" || (role === "teach" && me.role === "teacher"));

  /* ---- Talking to the exam server ---- */
  function connection(ok) {
    $("connection").className = "pill " + (ok ? "on" : "off");
    const text = ok ? "Exam server connected" : "Can't reach the exam server";
    if ($("connection").textContent !== text) $("connection").textContent = text;
  }
  async function api(path, body) {
    let response;
    try {
      response = await fetch("/api/staff" + path, {
        method: body ? "POST" : "GET",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
        body: body ? JSON.stringify(body) : undefined
      });
    } catch { connection(false); throw new Error("Can't reach the exam server. Check that it is running and that this device is on the school network."); }
    connection(true);
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 && token) { signOut("Your sign-in has ended. Sign in again."); throw Object.assign(new Error("signed out"), { silent: true }); }
    if (!response.ok) throw new Error(data.error || "Something went wrong. Try again.");
    return data;
  }
  const status = (id, text, error = false) => { $(id).textContent = text; $(id).classList.toggle("error", error); };
  let toastTimer = 0;
  function toast(text) {
    $("toast").textContent = text; $("toast").classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("show"), 5000);
  }
  const failed = error => { if (!error.silent) toast(error.message); };

  /* Runs a form once at a time and shows the outcome beside it. */
  function onSubmit(formId, statusId, run, busy = "") {
    $(formId).addEventListener("submit", async event => {
      event.preventDefault();
      const send = $(formId).querySelector("[type=submit]");
      if (send.disabled) return;
      send.disabled = true;
      status(statusId, busy);
      try { status(statusId, (await run()) || ""); } catch (error) { if (!error.silent) status(statusId, error.message, true); }
      send.disabled = false;
    });
  }

  function empty(id, show, text = "", action = null) {
    $(id).hidden = !show;
    if (show) $(id).replaceChildren(el("p", { textContent: text }), ...(action ? [action] : []));
  }

  /* ---- Dialogs ---- */
  document.querySelectorAll("[data-close]").forEach(node => node.addEventListener("click", () => node.closest("dialog").close()));
  function openForm(dialogId, formId, statusId) { $(formId).reset(); status(statusId, ""); $(dialogId).showModal(); }
  function ask({ title, text, action, danger = false }) {
    const box = $("confirm-dialog"), yes = $("confirm-yes");
    $("confirm-title").textContent = title; $("confirm-text").textContent = text;
    yes.textContent = action; yes.className = danger ? "danger" : "primary";
    box.showModal();
    $("confirm-no").focus();
    return new Promise(resolve => {
      let answer = false;
      yes.onclick = () => { answer = true; box.close(); };
      $("confirm-no").onclick = () => box.close();
      box.addEventListener("close", () => resolve(answer), { once: true });
    });
  }
  /* The clipboard API is off on plain http addresses other than this computer, so fall back to a selection. */
  async function copyPin() {
    try { await navigator.clipboard.writeText($("secret-pin").textContent); return true; } catch { /* use the fallback */ }
    const range = document.createRange(); range.selectNodeContents($("secret-pin"));
    const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range);
    return document.execCommand("copy");
  }
  function showSecret({ name, loginId, pin }) {
    $("secret-title").textContent = "New PIN for " + name;
    $("secret-text").textContent = "They sign in with ID " + loginId + ". Write the PIN down or give it to them now. It can't be shown again.";
    $("secret-pin").textContent = pin; status("secret-status", "");
    $("secret-dialog").showModal();
  }
  $("secret-copy").addEventListener("click", async () => status("secret-status", await copyPin() ? "PIN copied." : "Couldn't copy. Select the PIN and copy it yourself."));
  // Cleared on the click itself, because the dialog's close event comes a moment later; that event covers the Escape key.
  const clearPin = () => { $("secret-pin").textContent = ""; };
  $("secret-dialog").querySelectorAll("[data-close]").forEach(node => node.addEventListener("click", clearPin));
  $("secret-dialog").addEventListener("close", clearPin);

  /* ---- Signing in and moving between screens ---- */
  function signOut(message = "") {
    token = null; me = null; bank = null; students = []; exams = []; resultSet = null; current = null; hallOf = foundId = null; navShown = "";
    sessionStorage.removeItem("box-staff-token"); sessionStorage.removeItem("box-staff");
    clearInterval(liveTimer);
    document.querySelectorAll("dialog[open]").forEach(box => box.close());
    clearCards();
    render();
    status("login-status", message, Boolean(message));
  }
  $("sign-out").addEventListener("click", () => signOut());
  onSubmit("login-form", "login-status", async () => {
    const result = await api("/login", { loginId: $("login-id").value, pin: $("login-pin").value });
    token = result.token; me = result.staff;
    sessionStorage.setItem("box-staff-token", token); sessionStorage.setItem("box-staff", JSON.stringify(me));
    $("login-pin").value = "";
    render();
  }, "Signing in…");

  /* The light beside the open page: one element, so it can travel from page to page. */
  const light = el("i", { className: "menu-light", hidden: true });
  let navShown = "";
  const placeLight = () => Motion?.glide(light, $("nav").querySelector("[aria-current]"));
  window.addEventListener("resize", placeLight);
  function drawNav() {
    const groups = {};
    for (const [key, view] of Object.entries(VIEWS)) if (view.nav && can(view.need)) (groups[view.nav] ||= []).push(key);
    const active = VIEWS[current]?.parent || current, focused = document.activeElement?.closest?.("#nav a")?.getAttribute("href");
    const open = exams.filter(exam => exam.status === "open").length;
    const html = Object.entries(groups).map(([name, keys]) => "<h2>" + name + "</h2>" + keys.map(key =>
      '<a href="#/' + key + '"' + (key === active ? ' aria-current="page"' : "") + ">" + icon(key) + VIEWS[key].title + (key === "live" && open ? '<span class="count">' + open + '<span class="sr-only"> open</span></span>' : "") + "</a>").join("")).join("");
    if (html !== navShown) {
      navShown = html; $("nav").innerHTML = html; $("nav").append(light);
      if (focused) $("nav").querySelector('a[href="' + focused + '"]')?.focus({ preventScroll: true });
    }
    placeLight();
  }

  function closeMenu() { document.body.classList.remove("menu-open"); $("menu").setAttribute("aria-expanded", "false"); $("scrim").hidden = true; }
  $("menu").addEventListener("click", () => {
    if (document.body.classList.contains("menu-open")) return closeMenu();
    document.body.classList.add("menu-open"); $("menu").setAttribute("aria-expanded", "true"); $("scrim").hidden = false;
    $("nav").querySelector("a")?.focus();
  });
  $("scrim").addEventListener("click", closeMenu);
  document.addEventListener("keydown", event => { if (event.key === "Escape" && document.body.classList.contains("menu-open")) { closeMenu(); $("menu").focus(); } });

  function render() {
    $("login").hidden = Boolean(token);
    $("app").hidden = !token;
    if (!token) { document.title = "Sign in · School Box Exam Server"; return; }
    $("who").textContent = me.name; $("who-role").textContent = me.role[0].toUpperCase() + me.role.slice(1);
    $("avatar").textContent = me.name.split(/\s+/).map(part => part[0]).slice(0, 2).join("").toUpperCase();
    go();
  }

  async function go() {
    if (!token) return;
    const [, name = "", id = ""] = location.hash.split("/");
    const view = VIEWS[name] && can(VIEWS[name].need) ? name : "overview";
    const moved = view !== current, mine = ++visit;
    current = view;
    clearInterval(liveTimer);
    closeMenu();
    if (view !== "students") clearCards();
    for (const section of document.querySelectorAll(".view")) section.hidden = section.dataset.view !== view;
    $("page-title").textContent = VIEWS[view].title;
    document.title = VIEWS[view].title + " · School Box Exam Server";
    drawNav();
    if (moved) { Motion?.page([...document.querySelectorAll(".view")].find(section => !section.hidden)); window.scrollTo(0, 0); $("page-title").focus({ preventScroll: true }); }
    /* still(): false once the person has moved on, so a slow reply can't draw over another screen. */
    try {
      await VIEWS[view].load(id, () => mine === visit);
      if (moved && mine === visit) arrive(document.querySelector('.view[data-view="' + view + '"]'));
    } catch (error) { failed(error); }
  }
  /* What the exam server just answered: figures turn over, bars fill, rows come in. Only on opening a page, never on a refresh. */
  function arrive(view) {
    if (!Motion?.on()) return;
    for (const figure of view.querySelectorAll(".stat strong, .writing-now strong")) Motion.roll(figure);
    Motion.grow(view.querySelectorAll(".bar-fill")); Motion.grow(view.querySelectorAll(".columns-chart i"), false);
    if (current !== "live") Motion.rows(view.querySelectorAll(".table tbody tr, .list-row"));
    Motion.pop([...view.querySelectorAll(".seat")].slice(0, 60), .012);
  }
  window.addEventListener("hashchange", go);
  setInterval(() => { if (token) fetch("/api/health").then(reply => connection(reply.ok), () => connection(false)); }, 10_000);

  /* ---- Overview ---- */
  async function loadOverview(id, still) {
    const data = await api("/overview");
    if (!still()) return;
    exams = data.current; drawNav();
    const stat = (label, value, note, href) => el(href ? "a" : "div", { className: "stat", ...(href ? { href } : {}) },
      el("span", { textContent: label }), el("strong", { textContent: value.toLocaleString() }), el("small", { textContent: note }));
    $("overview-stats").replaceChildren(
      stat("Students", data.students, plural(data.classes, "class", "classes"), can("teach") ? "#/students" : ""),
      stat("Exams", data.exams.draft + data.exams.open + data.exams.closed, data.exams.draft + " draft, " + data.exams.open + " open, " + data.exams.closed + " closed", "#/exams"),
      stat("Papers submitted", data.papers, "across all exams"),
      stat("Questions", data.questions, data.unreviewed ? data.unreviewed.toLocaleString() + " not reviewed by a teacher" : "ready to use", can("teach") ? "#/questions" : ""));
    $("overview-writing").textContent = data.writing.toLocaleString();
    $("overview-writing").parentElement.toggleAttribute("data-on", data.writing > 0);
    $("overview-writing-text").textContent = (data.writing === 1 ? "student" : "students") + " writing now · " + plural(data.online, "device") + " online";
    $("overview-exams").replaceChildren(...data.current.map(exam => el("div", { className: "list-row" },
      el("div", {}, el("strong", { textContent: exam.title }), el("small", { textContent: exam.templateLabel + " · " + exam.minutes + " min" + (exam.paused ? " · paused" : "") })),
      link("#/live/" + exam.id, "Live room"))));
    if (!data.current.length) $("overview-exams").append(el("div", { className: "empty" }, el("p", { textContent: "No exam is open." }), can("teach") ? link("#/new-exam", "New exam") : link("#/exams", "See exams")));

    const system = data.system, rows = [];
    if (system) {
      rows.push(["Student address", system.studentUrl || "No network found"]);
      rows.push(["Last backup", system.lastBackupAt ? when(system.lastBackupAt) : system.backupFolderChosen ? "None since it was started" : "No backup folder chosen"]);
      rows.push(["GradePath online", !system.cloud.linked ? "Not linked" : system.cloud.connected ? "Connected" : "Offline, will retry"]);
      if (system.cloud.linked) rows.push(["Last sync", when(system.cloud.lastSuccessAt)]);
    }
    if (!system || system.cloud.linked || data.cloud.sent) rows.push(["Results waiting to upload", data.cloud.pending], ["Results refused", data.cloud.failed]);
    facts($("overview-system"), rows);

    const notes = [];
    if (can("teach") && !data.students) notes.push(["There are no students on this server yet. ", "#/students", "Add students"]);
    if (me.role === "admin" && system && !system.lastBackupAt) notes.push(["This server hasn't been backed up since it was started. Choose a backup folder in the School Box window on the exam server computer."]);
    if (data.cloud.failed) notes.push([plural(data.cloud.failed, "result was", "results were") + " refused by GradePath. The School Box window on the exam server computer shows why."]);
    $("overview-note").replaceChildren(...notes.map(([text, href, label]) => el("p", { className: "notice warn" }, el("span", {}, text, ...(href ? [link(href, label, "")] : [])))));
    $("overview-note").hidden = !notes.length;

    $("performance-card").hidden = !data.performance.length;
    $("performance").replaceChildren(...data.performance.map(row => {
      const fill = el("div", { className: "bar-fill" }); fill.style.width = row.average + "%";
      return el("li", { title: row.title + ": " + row.average + "% average from " + plural(row.papers, "paper") },
        el("div", {}, link("#/results/" + row.examId, row.title, ""), el("small", { textContent: plural(row.papers, "paper") })), el("div", { className: "bar-track" }, fill), el("b", { textContent: row.average + "%" }));
    }));
  }

  /* ---- Exams ---- */
  async function loadExams(id, still) {
    exams = await api("/exams");
    if (!still()) return;
    drawNav();
    $("new-exam").hidden = !can("teach");
    $("exam-rows").replaceChildren(...exams.map(exam => {
      const subjects = exam.subjects.map(s => s.name + " (" + s.count + ")").join(", ");
      const detail = exam.choice ? "Students pick " + exam.choice.pick + " with " + exam.choice.required : subjects;
      const actions = el("div", { className: "actions" });
      if (exam.status !== "closed") actions.append(button("Live room", () => { location.hash = "#/live/" + exam.id; }));
      if (can("teach") && exam.status !== "draft") actions.append(button("Results", () => { location.hash = "#/results/" + exam.id; }));
      for (const node of actions.children) node.setAttribute("aria-label", node.textContent + ", " + exam.title);
      const pill = el("span", { className: "pill " + (exam.paused ? "warn" : exam.status === "open" ? "on" : ""), textContent: exam.paused ? "paused" : exam.status });
      return el("tr", {}, el("td", {}, el("strong", { textContent: exam.title }), el("small", { textContent: detail + " · " + exam.minutes + " min", title: subjects })),
        el("td", { textContent: exam.templateLabel }), el("td", {}, pill), el("td", {}, actions));
    }));
    empty("exams-empty", !exams.length, "No exams yet.", can("teach") ? link("#/new-exam", "New exam") : null);
  }

  async function loadBank() { bank ||= await api("/bank"); return bank; }
  async function loadNewExam(id, still) {
    await loadBank();
    if (!still()) return;
    status("create-status", "");
    $("c-template").replaceChildren(...Object.entries(bank.templates).map(([key, t]) => new Option(t.label, key)));
    $("c-subjects").replaceChildren(...bank.subjects.map(({ subject, count }) => el("label", {}, el("input", { type: "checkbox", value: subject }), subject, el("small", { textContent: count }))));
    if (!bank.subjects.length) $("c-subjects").append(el("p", { className: "hint" }, "There are no questions on this server yet. ", link("#/questions", "Import a question sheet", "")));
    const unreviewed = bank.subjects.reduce((sum, row) => sum + row.unreviewed, 0);
    $("c-unreviewed").hidden = !unreviewed;
    $("c-unreviewed").replaceChildren(plural(unreviewed, "GradePath question") + " here " + (unreviewed === 1 ? "has" : "have") + " not been reviewed by a teacher yet. Use them for practice, and don't rely on them alone for marks that count. ", link("#/questions", "See each subject", ""));
    templateChanged();
  }
  /* JAMB mock: students pick their own combination, so every subject starts ticked and Use of English is always in. */
  function templateChanged() {
    const t = bank.templates[$("c-template").value];
    $("c-minutes").value = t.minutes;
    $("c-subjects-legend").textContent = t.studentChoice
      ? "Subjects to offer. Each student picks " + (t.subjects - 1) + " to write with " + t.firstSubject + "."
      : t.subjects ? "Subjects: choose " + t.subjects + (t.firstSubject ? ", including " + t.firstSubject : "") : "Subjects";
    for (const input of $("c-subjects").querySelectorAll("input")) {
      const required = Boolean(t.firstSubject) && input.value === t.firstSubject;
      input.checked = Boolean(t.studentChoice) || required;
      input.disabled = Boolean(t.studentChoice) && required;
    }
  }
  $("c-template").addEventListener("change", templateChanged);
  onSubmit("create-form", "create-status", async () => {
    const subjectNames = [...$("c-subjects").querySelectorAll("input:checked")].map(input => input.value);
    await api("/exams", { title: $("c-title").value, template: $("c-template").value, minutes: Number($("c-minutes").value), subjectNames });
    $("c-title").value = "";
    toast("Exam created as a draft. Open it when students are seated.");
    location.hash = "#/exams";
  });

  /* ---- Live room ---- */
  async function loadLive(id, still) {
    exams = await api("/exams");
    if (!still()) return;
    drawNav();
    liveExam = exams.find(exam => exam.id === id) || (id ? null : exams.find(exam => exam.status === "open")) || null;
    if (!liveExam) {
      $("live-title").textContent = "Live room"; status("live-summary", ""); $("live-actions").replaceChildren(); $("live-rows").replaceChildren(); drawHall([]);
      return empty("live-empty", true, "No exam is open. Open one from the exams list when students are seated.", link("#/exams", "See exams"));
    }
    $("live-title").textContent = liveExam.title;
    await refreshLive();
    if (still()) liveTimer = setInterval(refreshLive, 5000);
  }
  async function act(path, body = {}) {
    try { drawLive(await api("/exams/" + liveExam.id + path, body)); } catch (error) { if (!error.silent) status("live-summary", error.message, true); }
  }
  async function refreshLive() {
    const examId = liveExam?.id;
    if (!examId) return;
    try { const live = await api("/exams/" + examId + "/live"); if (current === "live" && liveExam?.id === examId) drawLive(live); }
    catch (error) { if (!error.silent) status("live-summary", error.message, true); }
  }
  const stateOf = student => student.status === "submitted" ? "submitted" : student.paused ? "paused" : student.online ? "online" : "offline";
  /* The hall from above. Seats are kept between refreshes, so a seat only changes when its student does, and someone new is seen to sit down. */
  const STATES = { online: "writing", paused: "paused", offline: "offline", submitted: "submitted" };
  let hallOf = null;
  function drawHall(list) {
    const place = $("hall-seats"), fresh = hallOf !== liveExam?.id, had = new Map(fresh ? [] : [...place.children].map(seat => [seat.dataset.student, seat])), seated = [];
    hallOf = liveExam?.id;
    $("hall-map").hidden = !list.length;
    $("hall-key").replaceChildren(...Object.entries(STATES).map(([state, word]) => el("li", { className: state }, el("i"), el("b", { textContent: list.filter(student => stateOf(student) === state).length }), word)));
    const seats = list.map(student => {
      const state = stateOf(student), known = had.get(student.studentId);
      const seat = known || button("", () => findRow(student.studentId), "seat");
      const now = [state, student.answered, student.total, student.warnings, student.name].join("|");
      if (seat.dataset.now === now) return seat;
      const changed = known && !known.classList.contains(state === "paused" ? "paused-seat" : state);
      seat.dataset.now = now; seat.dataset.student = student.studentId; seat.className = "seat " + (state === "paused" ? "paused-seat" : state);
      const mark = student.warnings && state !== "submitted" ? "warned" : state, bar = known?.querySelector("i") || el("i");
      seat.setAttribute("aria-label", student.name + ", " + STATES[state] + ", " + student.answered + " of " + student.total + " answered" + (student.warnings ? ", left the screen " + (student.warnings === 1 ? "once" : student.warnings + " times") : "") + ". Find in the list");
      seat.title = student.name + " · " + STATES[state] + (student.warnings ? " · left the screen" : "");
      const picture = el("template", { innerHTML: icon(mark) }).content.firstChild;
      if (mark === "warned") picture.style.color = "var(--warn)";
      if (known) [...seat.children].forEach(part => { if (part !== bar) part.remove(); });
      seat.prepend(el("span", { textContent: student.name }), picture, el("small", { textContent: student.answered + " / " + student.total }));
      if (!known) { seat.append(bar); if (!fresh) seated.push(seat); }
      bar.style.setProperty("--done", student.total ? student.answered / student.total : 0);
      if (changed) Motion?.pop([picture]);
      return seat;
    });
    if (seats.length !== place.children.length || seats.some((seat, i) => place.children[i] !== seat)) {
      const held = seats.find(seat => seat === document.activeElement);
      place.replaceChildren(...seats); held?.focus({ preventScroll: true });
    }
    Motion?.pop(seated);
  }
  let foundId = null;
  function findRow(id) {
    foundId = id;
    for (const row of $("live-rows").children) row.classList.toggle("found", row.dataset.student === id);
    const row = $("live-rows").querySelector(".found");
    row?.scrollIntoView({ block: "center", behavior: Motion?.on() ? "smooth" : "auto" });
    row?.querySelector("button")?.focus({ preventScroll: true });
  }
  function drawLive(live) {
    const list = live.students, focused = document.activeElement?.dataset?.key; // redrawn every 5 s: keep the keyboard where it was
    const online = list.filter(x => x.online).length, done = list.filter(x => x.status === "submitted").length;
    const closed = live.exam.status === "closed";
    $("live-where").textContent = closed ? "Stopped at" : "Now on";
    if (closed) clearInterval(liveTimer);
    status("live-summary", closed ? "This exam is closed. " + done + " submitted and marked." : list.length + " started · " + online + " online · " + done + " submitted" + (live.exam.paused ? " · EXAM PAUSED" : ""));
    const keyed = (key, node) => { node.dataset.key = key; return node; };
    const actions = [];
    if (live.exam.status === "draft") actions.push(keyed("open", button("Open exam", () => act("/open"), "primary")));
    if (live.exam.status === "open") actions.push(keyed("extend", button("+10 min for everyone", () => act("/extend", { minutes: 10 }))));
    if (live.exam.status === "open" && !live.exam.paused) actions.push(keyed("pause", button("Pause everyone", () => act("/pause"))));
    if (live.exam.paused) actions.push(keyed("pause", button("Resume everyone", () => act("/resume"), "primary")));
    if (live.exam.status !== "closed") actions.push(keyed("close", button("Close exam", async () => {
      const open = list.length - done;
      if (await ask({ title: "Close this exam?", text: (open ? plural(open, "paper") + " still being written will be submitted now. " : "") + "A closed exam can't be reopened.", action: "Close exam", danger: true })) act("/close");
    }, "danger")));
    if (live.exam.status === "closed" && can("teach")) actions.push(link("#/results/" + live.exam.id, "See results"));
    $("live-actions").replaceChildren(...actions);
    drawHall(list);
    $("live-rows").replaceChildren(...list.map(student => {
      const state = stateOf(student);
      const cell = el("div", { className: "actions" }), path = "/students/" + student.studentId;
      if (student.status !== "submitted") {
        cell.append(
          keyed(student.studentId + "pause", button(student.paused ? "Resume" : "Pause", () => act(path + (student.paused ? "/resume" : "/pause")))),
          keyed(student.studentId + "extend", button("+10 min", () => act("/extend", { studentId: student.studentId, minutes: 10 }))),
          keyed(student.studentId + "reset", button("Reset login", async () => {
            if (await ask({ title: "Let " + student.name + " use another device?", text: "The next device they sign in on takes over this exam. Their answers and time are kept.", action: "Reset login" })) act(path + "/reset");
          })));
        for (const node of cell.children) node.setAttribute("aria-label", node.textContent + ", " + student.name);
      }
      const row = el("tr", { className: student.studentId === foundId ? "found" : "" },
        el("td", {}, el("strong", { textContent: student.name }), el("small", { textContent: student.loginId + (student.className ? " · " + student.className : "") })),
        el("td", {}, el("span", { className: "pill " + ({ online: "on", offline: "off", paused: "warn" }[state] || ""), textContent: state })),
        el("td", { textContent: student.answered + " / " + student.total }), el("td", { textContent: student.positionLabel || "–" }),
        el("td", {}, student.status === "submitted" ? "Score " + (student.score ?? "–") + " / " + (student.maxScore ?? "–") : time(student.remainingMs), student.extraMinutes ? " (+" + student.extraMinutes + ")" : ""),
        el("td", {}, student.warnings ? el("span", { className: "pill warn", textContent: "Left the screen " + (student.warnings === 1 ? "once" : student.warnings + " times") }) : "–"),
        el("td", {}, cell));
      row.dataset.student = student.studentId;
      return row;
    }));
    empty("live-empty", !list.length, live.exam.status === "draft" ? "This exam is still a draft. Open it to let students start." : live.exam.status === "closed" ? "Nobody wrote this exam." : "Nobody has started yet. This list updates by itself.");
    if (focused) document.querySelector('[data-key="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true });
  }

  /* ---- Results ---- */
  async function loadResults(id, still) {
    exams = await api("/exams");
    if (!still()) return;
    drawNav();
    const exam = exams.find(item => item.id === id) || (id ? null : exams.find(item => item.status !== "draft"));
    const rows = exam ? await api("/exams/" + exam.id + "/results") : [];
    if (!still()) return;
    resultSet = { exam, rows };
    $("results-title").textContent = exam ? exam.title : "Results";
    $("print-results").disabled = $("export-results").disabled = !rows.length;
    const scores = rows.map(row => percent(row.score, row.maxScore)), sorted = [...scores].sort((a, b) => a - b), half = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
    const stat = (label, value) => el("div", { className: "stat" }, el("span", { textContent: label }), el("strong", { textContent: value }));
    const tidy = n => Math.round(n * 10) / 10 + "%";
    $("result-stats").replaceChildren(...(rows.length ? [stat("Papers", String(rows.length)), stat("Average", tidy(scores.reduce((a, b) => a + b, 0) / rows.length)), stat("Median", tidy(median)), stat("Highest", tidy(sorted.at(-1))), stat("Lowest", tidy(sorted[0]))] : []));
    const bands = Array(10).fill(0);
    for (const score of scores) bands[Math.min(9, Math.floor(score / 10))]++;
    const top = Math.max(...bands, 1);
    $("spread-card").hidden = rows.length < 5; // a spread of a few papers says nothing
    $("spread").replaceChildren(...bands.map((count, i) => {
      const bar = el("i"); bar.style.height = count / top * 85 + "%";
      const label = i * 10 + "–" + (i === 9 ? 100 : i * 10 + 9);
      return el("div", { title: label + "%: " + plural(count, "paper") }, el("div", { className: "plot" }, ...(count ? [el("b", { textContent: count }), bar] : [])), el("small", { textContent: label }));
    }));
    /* JAMB students choose their own subjects, so the columns are every subject anyone took, Use of English first. */
    const names = resultSubjects(rows);
    const head = (text, className = "") => el("th", { scope: "col", textContent: text, className });
    $("result-head").replaceChildren(head("Position"), head("Student"), head("Login ID"), ...names.map(name => head(name, "num")), head("Score", "num"), head("Percent", "num"), el("th", { scope: "col" }, el("span", { className: "sr-only", textContent: "Actions" })));
    $("result-rows").replaceChildren(...rows.map((row, i) => {
      const by = new Map(row.subjects.map(subject => [subject.name, subject]));
      const open = button("Corrections", () => showCorrections(exam, row).catch(failed)); open.setAttribute("aria-label", "Corrections for " + row.name);
      return el("tr", {}, el("td", { textContent: row.position }), el("td", {}, button(row.name, () => openProfile(row.studentId), "name"), ...(row.late ? [" ", el("span", { className: "pill warn", textContent: plural(row.late, "late answer"), title: "Reached this computer after the exam ended, so not counted" })] : [])), el("td", { textContent: row.loginId }),
        ...names.map(name => { const subject = by.get(name); return el("td", { className: "num", textContent: subject ? subject.score : "–", title: subject ? subject.correct + " of " + subject.total + " correct" : "" }); }),
        el("td", { className: "num", textContent: row.score + " / " + row.maxScore }), el("td", { className: "num", textContent: scores[i] + "%" }), el("td", {}, open));
    }));
    $("corrections-card").hidden = true; marked = null;
    empty("results-empty", !rows.length, exam ? "No papers have been submitted for this exam yet." : "Results appear here after students submit an exam.", exam ? null : link("#/exams", "See exams"));
  }
  const resultSubjects = rows => [...new Set(rows.flatMap(row => row.subjects.map(subject => subject.name)))]
    .sort((a, b) => (b === "Use of English") - (a === "Use of English") || a.localeCompare(b));
  $("print-results").addEventListener("click", () => window.print());

  /* One student's marked paper. Question text goes through bank.js richHtml, which escapes it before adding maths. */
  const B = window.GradePathBank, LETTERS = "ABCDE";
  const rich = (tag, value, className = "") => el(tag, { className, innerHTML: B.richHtml(value) });
  let marked = null;
  async function showCorrections(exam, row) {
    marked = await api("/exams/" + exam.id + "/students/" + row.studentId + "/corrections");
    $("corrections-card").hidden = false;
    $("corrections-title").textContent = "Corrections: " + marked.student.name;
    status("corrections-summary", marked.exam.title + " · " + marked.student.loginId + " · Total " + marked.score + " / " + marked.maxScore);
    drawCorrections();
    $("corrections-title").focus({ preventScroll: true }); $("corrections-card").scrollIntoView();
  }
  function drawCorrections() {
    if (!marked) return;
    const onlyWrong = $("corrections-wrong").checked;
    $("corrections-body").replaceChildren(...marked.subjects.map(subject => {
      const shown = subject.questions.filter(q => !onlyWrong || !q.correct);
      return el("section", { className: "subject-block" },
        el("h3", { textContent: subject.name + " · " + subject.score + " / 100 · " + subject.correct + " of " + subject.total + " correct, " + (subject.total - subject.answered) + " skipped" }),
        ...(shown.length ? shown.map(q => {
          if (q.missing) return el("div", { className: "marked" }, "Question " + q.number + " is no longer in the bank.");
          const verdict = q.correct ? "Correct" : q.given === null ? "Not answered. Answer " + LETTERS[q.answer] : "Chose " + LETTERS[q.given] + ". Answer " + LETTERS[q.answer];
          const card = el("div", { className: "marked" }, el("p", {}, el("strong", { textContent: "Question " + q.number + " " }), el("span", { className: "pill " + (q.correct ? "on" : q.given === null ? "warn" : "off"), textContent: verdict }), " ", el("small", { textContent: q.topic || "" })));
          if (q.passage) card.append(rich("p", q.passage.text, "passage"));
          card.append(rich("div", q.stem, "stem"));
          if (q.image) card.append(el("img", { alt: q.image.alt, src: q.image.src }));
          card.append(el("ol", {}, ...q.options.map((option, i) => { const line = rich("li", option, i === q.answer ? "key" : i === q.given ? "picked-wrong" : ""); if (i === q.answer) line.append(" ✓"); else if (i === q.given) line.append(" ✗"); return line; })));
          if (q.explanation) card.append(rich("p", q.explanation, "why"));
          return card;
        }) : [el("p", { className: "hint", textContent: "All correct." })]));
    }));
  }
  $("corrections-wrong").addEventListener("change", drawCorrections);
  $("close-corrections").addEventListener("click", () => { $("corrections-card").hidden = true; marked = null; });
  $("print-corrections").addEventListener("click", () => { document.body.classList.add("printing-corrections"); window.print(); document.body.classList.remove("printing-corrections"); });
  /* A cell that starts like a formula is quoted, so a student's name can't run in the teacher's spreadsheet. */
  const csvCell = value => { const text = String(value ?? ""); return '"' + (/^[=+\-@\t\r]/.test(text) ? "'" + text : text).replace(/"/g, '""') + '"'; };
  $("export-results").addEventListener("click", () => {
    const { exam, rows } = resultSet;
    const names = resultSubjects(rows);
    const table = [["Position", "Student", "Login ID", ...names, "Score", "Out of", "Percent"], ...rows.map(r => [r.position, r.name, r.loginId, ...names.map(name => r.subjects.find(s => s.name === name)?.score ?? ""), r.score, r.maxScore, percent(r.score, r.maxScore)])];
    const url = URL.createObjectURL(new Blob(["﻿" + table.map(row => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv" }));
    el("a", { href: url, download: (exam.title.replace(/[^\w -]+/g, "").trim() || "Exam") + " results.csv" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  /* ---- Students ---- */
  const PER_PAGE = 50;
  async function loadStudents(id, still = () => true) {
    students = await api("/students");
    if (!still()) return;
    const classes = [...new Set(students.map(s => s.className).filter(Boolean))], chosen = $("s-class").value;
    status("student-count", plural(students.length, "student") + (classes.length === 1 ? " in " + classes[0] : classes.length ? " in " + classes.length + " classes" : ""));
    $("s-class").replaceChildren(new Option("All classes", ""), ...classes.map(name => new Option(name, name)));
    $("s-class").value = classes.includes(chosen) ? chosen : "";
    $("class-list").replaceChildren(...classes.map(name => new Option(name)));
    drawStudents();
  }
  function drawStudents() {
    const text = $("s-search").value.trim().toLowerCase(), className = $("s-class").value;
    const found = students.filter(s => (!className || s.className === className) && (!text || s.name.toLowerCase().includes(text) || s.loginId.toLowerCase().includes(text)));
    const pages = Math.max(1, Math.ceil(found.length / PER_PAGE));
    page = Math.min(page, pages - 1);
    $("student-rows").replaceChildren(...found.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map(s => {
      const reset = button("New PIN", () => resetPin(s)); reset.setAttribute("aria-label", "New PIN for " + s.name);
      return el("tr", {}, el("td", {}, button(s.name, () => openProfile(s.id), "name")), el("td", { textContent: s.className || "–" }), el("td", { textContent: s.loginId }), el("td", {}, reset));
    }));
    empty("students-empty", !found.length, students.length ? "No student matches your search." : "No students yet. Import a class list or add students one by one.");
    const back = button("Previous", () => { page--; drawStudents(); }, "small"), next = button("Next", () => { page++; drawStudents(); }, "small");
    back.disabled = page === 0; next.disabled = page === pages - 1;
    $("student-pager").hidden = pages < 2;
    $("student-pager").replaceChildren("Page " + (page + 1) + " of " + pages, back, next);
  }
  for (const [id, type] of [["s-search", "input"], ["s-class", "change"]]) $(id).addEventListener(type, () => { page = 0; drawStudents(); });
  async function resetPin(student) {
    if (!(await ask({ title: "Give " + student.name + " a new PIN?", text: "Their old PIN stops working straight away.", action: "Give a new PIN" }))) return;
    try { showSecret(await api("/students/" + student.id + "/reset-pin", {})); } catch (error) { failed(error); }
  }
  async function openProfile(id) {
    try {
      const student = await api("/students/" + id), list = el("dl", { className: "facts" }), body = [list];
      $("profile-title").textContent = student.name;
      facts(list, [["Class", student.className || "None"], ["Login ID", student.loginId], ["Linked to GradePath", student.onGradePath ? "Yes" : "No"]]);
      if (student.history.length) {
        const head = el("thead"); head.innerHTML = '<tr><th scope="col">Exam</th><th scope="col">Started</th><th scope="col">Score</th></tr>';
        const rows = student.history.map(h => el("tr", {}, el("td", { textContent: h.title }), el("td", { textContent: when(h.startedAt) }), el("td", { textContent: h.status === "submitted" ? h.score + " / " + h.maxScore + " (" + h.percent + "%)" : "Writing now" })));
        body.push(el("div", { className: "table-wrap" }, el("table", { className: "table" }, head, el("tbody", {}, ...rows))));
      } else body.push(el("p", { className: "hint", textContent: "This student hasn't written an exam on this server." }));
      $("profile-body").replaceChildren(...body);
      $("profile-reset").onclick = () => { $("profile-dialog").close(); resetPin(student); };
      $("profile-dialog").showModal();
    } catch (error) { failed(error); }
  }

  $("open-import").addEventListener("click", () => openForm("import-dialog", "import-form", "import-status"));
  $("open-add").addEventListener("click", () => openForm("add-dialog", "add-form", "add-status"));
  async function fileBody(file) {
    if (!/\.xlsx$/i.test(file.name)) return { format: "csv", text: await file.text() };
    const url = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error("Couldn't read that file."));
      reader.readAsDataURL(file);
    });
    return { format: "xlsx", base64: url.slice(url.indexOf(",") + 1) };
  }
  onSubmit("import-form", "import-status", async () => {
    const { cards } = await api("/students/import", await fileBody($("import-file").files[0]));
    $("import-dialog").close();
    showCards(cards);
    toast(plural(cards.length, "student") + " imported. Print their login cards now.");
    await loadStudents();
  }, "Importing…");
  onSubmit("add-form", "add-status", async () => {
    const { cards } = await api("/students", { name: $("n-name").value, className: $("n-class").value, loginId: $("n-login").value });
    $("add-dialog").close();
    showCards(cards);
    await loadStudents();
  }, "Adding…");
  function clearCards() { $("cards-card").hidden = true; $("login-cards").replaceChildren(); }
  function showCards(cards) {
    $("cards-card").hidden = false; setTimeout(() => Motion?.group($("login-cards").children));
    $("login-cards").replaceChildren(...cards.map(card => {
      const list = el("dl");
      facts(list, [["Login ID", card.loginId], ["PIN", card.pin]]);
      return el("div", { className: "login-card" }, el("strong", { textContent: card.name }), el("span", { textContent: card.className }), list, el("small", { textContent: "Open the exam address your teacher gives you, then sign in. Keep your PIN private." }));
    }));
    window.scrollTo(0, 0);
  }
  $("close-cards").addEventListener("click", async () => { if (await ask({ title: "Finished with these cards?", text: "The PINs can't be shown again.", action: "Close cards" })) clearCards(); });
  $("print-cards").addEventListener("click", () => { document.body.classList.add("printing-cards"); window.print(); document.body.classList.remove("printing-cards"); });

  /* ---- Question bank ---- */
  const TEMPLATE = "Subject,Topic,Question,A,B,C,D,Answer,Explanation,Difficulty,Exam\r\nPhysics,Motion,What is the SI unit of force?,Joule,Newton,Watt,Pascal,B,Force is measured in newtons.,easy,JAMB\r\n";
  $("question-template").href = "data:text/csv;charset=utf-8," + encodeURIComponent(TEMPLATE);
  async function loadQuestions(id, still = () => true) {
    await loadBank();
    if (!still()) return;
    $("question-rows").replaceChildren(...bank.subjects.map(row => el("tr", {}, el("td", { textContent: row.subject }), el("td", { textContent: row.count.toLocaleString() }), el("td", { textContent: row.unreviewed.toLocaleString() }))));
    $("question-total").textContent = plural(bank.subjects.reduce((sum, row) => sum + row.count, 0), "question") + " in " + plural(bank.subjects.length, "subject");
    empty("questions-empty", !bank.subjects.length, "No questions yet. Import a sheet above.");
  }
  onSubmit("qimport-form", "qimport-status", async () => {
    const result = await api("/questions/import", await fileBody($("qimport-file").files[0]));
    $("qimport-file").value = ""; bank = null;
    await loadQuestions();
    return "Imported " + plural(result.count, "question") + ". You can use them in new exams now.";
  }, "Importing…");

  /* ---- Staff accounts (admins) ---- */
  async function loadStaff(id, still = () => true) { const list = await api("/team"); if (still()) drawStaff(list); }
  function drawStaff(list) {
    $("staff-rows").replaceChildren(...list.map(person => {
      const actions = el("div", { className: "actions" }), self = person.id === me.id;
      if (person.role !== "admin") actions.append(button("New PIN", async () => {
        if (!(await ask({ title: "Give " + person.name + " a new PIN?", text: "Their old PIN stops working and they are signed out.", action: "Give a new PIN" }))) return;
        try { showSecret(await api("/team/" + person.id + "/reset-pin", {})); } catch (error) { failed(error); }
      }));
      if (!self) actions.append(button(person.disabledAt ? "Switch on" : "Switch off", async () => {
        if (!person.disabledAt && !(await ask({ title: "Switch off " + person.name + "'s account?", text: "They are signed out and can't sign in until you switch it on again. Their past work is kept.", action: "Switch off", danger: true }))) return;
        try { drawStaff(await api("/team/" + person.id + (person.disabledAt ? "/enable" : "/disable"), {})); } catch (error) { failed(error); }
      }));
      for (const node of actions.children) node.setAttribute("aria-label", node.textContent + ", " + person.name);
      return el("tr", {}, el("td", {}, el("strong", { textContent: person.name + (self ? " (you)" : "") })), el("td", { textContent: person.loginId }), el("td", { textContent: person.role }),
        el("td", {}, el("span", { className: "pill " + (person.disabledAt ? "" : "on"), textContent: person.disabledAt ? "off" : "active" })), el("td", {}, actions));
    }));
  }
  $("open-staff").addEventListener("click", () => openForm("staff-dialog", "staff-form", "staff-status"));
  onSubmit("staff-form", "staff-status", async () => {
    const made = await api("/team", { name: $("t-name").value, loginId: $("t-login").value, role: $("t-role").value });
    $("staff-dialog").close();
    showSecret(made);
    await loadStaff();
  }, "Adding…");

  /* ---- Activity (admins) ---- */
  const ACTIONS = {
    "study.settings": "Changed the Study room settings", "brand.save": "Changed the school logo and colour",
    "exam.create": "Created an exam", "exam.open": "Opened an exam", "exam.pause": "Paused an exam", "exam.resume": "Resumed an exam", "exam.extend": "Added time", "exam.close": "Closed an exam", "answers.late": "Answers arrived too late to count", "backup.restore": "Put an exam backup back",
    "student.pause": "Paused a student", "student.resume": "Resumed a student", "student.reset-login": "Reset a student's device", "student.reset-pin": "Gave a student a new PIN",
    "students.import": "Added students", "students.roster": "Updated class lists from GradePath", "questions.import": "Imported questions",
    "staff.create": "Added staff", "staff.reset-pin": "Gave staff a new PIN", "staff.disable": "Switched off an account", "staff.enable": "Switched on an account",
    "staff.change-pin": "Changed their own PIN", "staff.admin-pin-reset-on-server-pc": "Reset an admin PIN on the server computer"
  };
  async function loadActivity(id, still) {
    const [log, all, people] = await Promise.all([api("/changes"), api("/exams"), api("/students")]);
    if (!still()) return;
    const titles = new Map(all.map(exam => [exam.id, exam.title])), names = new Map(people.map(person => [person.id, person.name]));
    const detail = d => [d.title || titles.get(d.examId), d.studentId === "all" ? "everyone" : names.get(d.studentId), d.minutes && "+" + d.minutes + " min", d.count && d.count.toLocaleString(), d.loginId, d.madeAt && "copy from " + when(d.madeAt),
      d.added !== undefined && d.added + " added, " + d.updated + " updated"].filter(Boolean).join(" · ");
    $("activity-rows").replaceChildren(...log.map(row => el("tr", {}, el("td", { textContent: when(row.at) }), el("td", { textContent: row.staffName || "This server" }), el("td", { textContent: ACTIONS[row.action] || row.action }), el("td", { textContent: detail(row.detail) || "–" }))));
    empty("activity-empty", !log.length, "Nothing has been changed yet.");
  }

  /* ---- Settings ---- */
  const ROUTES = {
    own: "The assistant uses your school's own AI key. Students' questions are sent to OpenAI without their names.",
    linked: "The assistant uses your school's GradePath link. Students' questions are sent to GradePath's AI provider without their names.",
    offline: "No AI is connected, so the assistant searches GradePath's library. Connect an AI in the School Box window, under Study room."
  };
  function drawStudy(study) {
    $("study-card").hidden = !can("admin");
    $("st-room").checked = study.room; $("st-assistant").checked = study.assistant; $("st-limit").value = study.perDay;
    $("st-route").textContent = ROUTES[study.route] + (study.lastError ? " " + study.lastError : "");
    const [text, tone] = { open: ["Open", "on"], exam: ["Closed for an exam", "warn"], off: ["Off", ""], unavailable: ["Not available", "off"] }[study.state];
    $("study-state").textContent = text; $("study-state").className = "pill " + tone;
  }
  onSubmit("study-form", "study-status", async () => {
    drawStudy(await api("/study", { room: $("st-room").checked, assistant: $("st-assistant").checked, perDay: Number($("st-limit").value) }));
    return "Saved.";
  }, "Saving…");
  /* The school's own look (brand.js). Drawn as you choose, saved only with Save. */
  let logo = "";
  const chosenBrand = () => ({ name: $("b-name").value, colour: $("b-colour").value, letters: $("b-letters").value, shape: document.querySelector("[name=b-shape]:checked").value, logo });
  function previewBrand() {
    const { brand, problem } = window.GradePathBrand.check({ ...chosenBrand(), name: $("b-name").value.trim() || "Your school" });
    $("b-clear").hidden = !logo;
    if (problem) return status("brand-status", problem, true);
    status("brand-status", "");
    const button = el("span", { className: "brand-sample", textContent: "Start exam" });
    button.style.setProperty("--sample", window.GradePathBrand.shades(brand.colour, false).accent);
    $("b-preview").replaceChildren(window.GradePathBrand.badge(brand), el("span", { className: "school-words" }, el("span", { className: "school-name", textContent: brand.name }), el("small", { textContent: "Powered by GradePath" })), button);
  }
  function drawBrand(state) {
    const saved = state.design || { name: state.schoolName, colour: "#1f4fd1", shape: "tile", letters: "", logo: "" };
    $("brand-card").hidden = !can("admin");
    $("b-name").value = saved.name || ""; $("b-colour").value = saved.colour; $("b-letters").value = saved.letters || ""; logo = saved.logo || ""; $("b-logo").value = "";
    document.querySelector("[name=b-shape][value=" + saved.shape + "]").checked = true;
    $("b-on").checked = state.design ? state.design.on : true;
    $("brand-state").textContent = state.showing ? "Showing" : state.design?.on ? "Saved, not showing" : "GradePath's look"; $("brand-state").className = "pill " + (state.showing ? "on" : state.design?.on ? "warn" : "");
    $("b-plan").textContent = state.entitled ? "Your GradePath plan covers this until " + new Date(state.until).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" }) + "."
      : state.linked ? "You can design it now. Students will see it once your school has an active GradePath plan."
      : "You can design it now. Students will see it once this computer is linked to your school's GradePath account and the school has an active plan.";
    if ($("b-name").value) previewBrand(); else $("b-preview").replaceChildren();
  }
  for (const id of ["b-name", "b-colour", "b-letters"]) $(id).addEventListener("input", previewBrand);
  for (const input of document.querySelectorAll("[name=b-shape]")) input.addEventListener("change", previewBrand);
  $("b-clear").addEventListener("click", () => { logo = ""; $("b-logo").value = ""; previewBrand(); });
  $("b-logo").addEventListener("change", () => {
    const file = $("b-logo").files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.addEventListener("load", () => { logo = String(reader.result); previewBrand(); });
    reader.readAsDataURL(file);
  });
  onSubmit("brand-form", "brand-status", async () => {
    drawBrand(await api("/brand", $("b-on").checked ? chosenBrand() : { on: false }));
    return "Saved.";
  }, "Saving…");
  function loadSettings() {
    $("brand-card").hidden = true;
    if (can("admin")) api("/brand").then(drawBrand).catch(failed);
    $("study-card").hidden = true; // shown once filled in, so Save can't switch everything off
    if (can("admin")) api("/study").then(drawStudy).catch(failed);
    $("p-user").value = me.loginId || ""; status("pin-status", "");
    facts($("account-facts"), [["Name", me.name], ["Staff ID", me.loginId || "–"], ["Role", me.role]]);
  }
  onSubmit("pin-form", "pin-status", async () => {
    await api("/me/pin", { currentPin: $("p-current").value, newPin: $("p-new").value });
    $("p-current").value = $("p-new").value = "";
    return "PIN changed. Use the new one next time you sign in.";
  }, "Changing…");

  render();
})();
