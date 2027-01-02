/* Shared UI, local storage, navigation, and the overview page. */
(function () {
  "use strict";
  const C = window.GradePathCore;
  const catalog = window.GradePathCatalog;
  if (!window.GradePathBox && !window.GradePathApp && "serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
  }
  const byId = id => document.getElementById(id);
  const value = id => byId(id).value;
  const number = id => byId(id).valueAsNumber;
  const listeners = [];
  const pageListeners = [];
  const defaults = ["Programming", "Web development", "Maths", "Databases", "Operating systems", "Networking", "Writing"];
  const MODES_KEY = "gradepath-modes";
  let state = C.blankState();
  let storageError = false;

  function el(tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  let pressed = false;
  for (const type of ["click", "submit", "input"]) document.addEventListener(type, () => { pressed = type !== "input"; }, true);

  function status(id, message, tone = "") {
    const element = byId(id);
    element.textContent = message;
    element.dataset.tone = tone;
    /* Totals that change while someone types stay where they are. The answer to a button comes to them if its line is out of sight. */
    if (message && tone && pressed && element.getClientRects().length) window.GradePathKit?.follow(element, message, tone);
  }

  function notify(message, tone = "info") {
    const notice = byId("global-status");
    notice.textContent = message;
    notice.hidden = !message;
    notice.dataset.tone = tone;
    if (message) window.GradePathKit?.follow(notice, message, tone);
  }

  try {
    const backup = localStorage.getItem(C.storageKey) ?? localStorage.getItem("gradepath-v1");
    if (backup) {
      /* A tab open since before the modes had separate records saves without them. This copy puts them back. */
      let kept = null; try { kept = JSON.parse(localStorage.getItem(MODES_KEY)); } catch { /* nothing kept */ }
      state = C.normalizeState(C.keepFromOlder(kept, JSON.parse(backup)));
    }
  } catch {
    notify("Saved data could not be loaded. Import a GradePath backup if you have one.", "error");
  }

  function commit(render = true) {
    try {
      localStorage.setItem(C.storageKey, JSON.stringify(state));
      try { localStorage.setItem(MODES_KEY, JSON.stringify({ version: 4, mode: state.mode, bookmarks: state.bookmarks, university: state.university, spaces: state.spaces })); } catch { localStorage.removeItem(MODES_KEY); }
      if (storageError) notify("");
      storageError = false;
      localStorage.setItem("gradepath-device-revision", C.id());
      window.dispatchEvent(new Event("gradepath-saved"));
    } catch {
      storageError = true;
      notify("Browser storage could not save this change. Export study data before you refresh.", "error");
    }
    if (render) listeners.forEach(fn => fn());
    return !storageError;
  }

  function onChange(fn) {
    listeners.push(fn);
    fn();
  }

  function onPage(fn) {
    pageListeners.push(fn);
    fn(page());
  }

  function clickButton(label, handler, className = "") {
    const harms = /^(Delete|Remove|Discard)\b/.test(label); // same colour for the same kind of act, as in School management
    const button = el("button", label, (className + (harms ? " danger" : "")).trim());
    button.type = "button";
    button.addEventListener("click", handler);
    return button;
  }

  function link(label, href, className = "") {
    const anchor = el("a", label, className);
    anchor.href = href;
    if (/^https?:/i.test(href)) {
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
    }
    return anchor;
  }

  function row(title, detail, ...actions) {
    const item = el("div", undefined, "row row-layout");
    const content = el("div");
    content.append(el("strong", title, "row-title"));
    if (detail) content.append(el("p", detail, "secondary"));
    item.append(content);
    if (actions.length) {
      const controls = el("div", undefined, "actions");
      controls.append(...actions);
      item.append(controls);
    }
    return item;
  }

  function renderList(id, items, message) {
    byId(id).replaceChildren(...(items.length ? items : [el("p", message, "empty")]));
  }

  /* A long list, a part at a time. draw(item) makes each entry. */
  function showSome(host, items, draw, message, step = 12) {
    if (host.nextElementSibling?.matches(".show-more")) host.nextElementSibling.remove();
    host.replaceChildren(...(items.length ? [] : [el(host.matches("ol, ul") ? "li" : "p", message, "empty")]));
    let shown = 0;
    const button = clickButton("", () => { const first = add(); if (!button.isConnected) { first.tabIndex = -1; first.focus({ preventScroll: true }); } }, "show-more");
    function add() {
      const made = items.slice(shown, shown + step).map(draw), left = items.length - (shown += made.length);
      host.append(...made);
      if (left > 0) { button.textContent = "Show " + Math.min(step, left) + " more (" + left + " left)"; if (!button.isConnected) host.after(button); } else button.remove();
      return made[0];
    }
    if (items.length) add();
  }

  /* What is chosen on a page (a tab, filters) stays in its address, so a refresh or a shared link opens the same view. */
  const chosen = name => new URLSearchParams(location.search).get(name) || "";
  function choose(current, values) {
    if (page() !== current || location.pathname !== Routes.pathFor(current)) return;
    const query = new URLSearchParams(Object.entries(values).filter(([, value]) => value).map(([name, value]) => [name, String(value)])).toString();
    history.replaceState(null, "", location.pathname + (query ? "?" + query : ""));
  }

  function download(filename, blob) {
    const url = URL.createObjectURL(blob);
    const anchor = el("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function replaceOptions(select, options, placeholder) {
    const selected = select.value;
    select.replaceChildren();
    if (placeholder) select.append(new Option(placeholder, ""));
    for (const [key, label] of options) select.append(new Option(label, key));
    if ([...select.options].some(option => option.value === selected)) select.value = selected;
  }

  function knownCourses() {
    const names = new Map(state.semesters.flatMap(term => term.courses)
      .filter(course => course.code).map(course => [course.code, course.subject || course.code]));
    for (const course of state.profiles) names.set(course.code, course.name || course.code);
    return names;
  }

  function weekTasks(start = C.weekStart()) {
    const end = C.shiftDay(6, start);
    return state.tasks.filter(task => task.date >= start && task.date <= end)
      .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  }

  const pageNames = Object.fromEntries([...document.querySelectorAll(".nav a")]
    .map(anchor => [anchor.getAttribute("href").slice(1), anchor.textContent.trim()]));
  // Pages people reach from a link rather than the menu.
  Object.assign(pageNames, { apply: "Apply to a school", exam: "Exam hall" });

  const Routes = window.GradePathRoutes, MODE_NAMES = { university: "University", secondary: "Secondary school" };
  /* The page comes from the web address (/nigerian-history); old #history links still work. */
  const opened = () => Routes.pageFor(location.pathname) || location.hash.slice(1);
  function page() {
    const current = opened(), needed = Routes.modeFor(current);
    return Object.hasOwn(pageNames, current) && (!needed || needed === state.mode) ? current : "overview";
  }

  /* Someone opened an address: a Secondary page opens in Secondary, a University page in University. Settings changes it back. */
  function follow() {
    const needed = Routes.modeFor(opened());
    if (needed) setMode(needed, true);
    route(true);
  }

  function applyMode() {
    const school = state.mode === "secondary";
    document.documentElement.dataset.mode = state.mode;
    document.querySelectorAll("[data-mode-only]").forEach(element => { element.hidden = element.dataset.modeOnly !== state.mode; });
    /* Left out of the other mode's menu, but its address still opens: JAMB practice is for anyone. */
    document.querySelectorAll("[data-menu-mode]").forEach(element => { element.hidden = element.dataset.menuMode !== state.mode; });
    document.querySelectorAll("[data-uni]").forEach(element => { element.textContent = school ? element.dataset.sec : element.dataset.uni; });
    pageNames.myschool = school ? "My school" : "My institution";
    byId("mode-now").textContent = school ? "Secondary mode" : "University mode";
    byId("workspace-label").textContent = school ? "Secondary school" : "University";
    const results = school ? "#school" : "#grades";
    byId("home-breakdown").href = results;
    byId("strength-results-link").href = results;
    byId("hero-score-label").textContent = school ? "Latest term average" : "Current CGPA";
    byId("profile-code").placeholder = school ? "MATHS" : "CSC 304";
    byId("profile-name").placeholder = school ? "Mathematics" : "Operating Systems";
    byId("profile-topic").placeholder = school ? "Quadratic equations" : "CPU scheduling";
    byId("task-title").placeholder = school ? "Ten quadratic equations" : "Solve five scheduling questions";
    for (const id of ["task-course", "resource-course"]) byId(id).placeholder = school ? "MATHS" : "CSC 304";
    byId("tutor-question").placeholder = school ? "Help me understand quadratic equations, step by step." : "Explain CPU scheduling using an example.";
  }

  /* Returns false when the browser couldn't save the change; it still holds for this visit. told: they followed a link, so say what changed. */
  function setMode(mode, told = false) {
    if (!C.enterMode(state, mode)) return true;
    const saved = commit();
    route();
    byId("mode-announcement").textContent = "You're in " + MODE_NAMES[mode] + " mode. " + (saved ? "Your " + MODE_NAMES[C.otherMode(mode)] + " records are kept." : "This browser couldn't save the change. Download a backup before you leave.");
    window.dispatchEvent(new Event("gradepath-mode"));
    if (told && saved) { notify("This page is part of " + MODE_NAMES[mode] + " mode, so GradePath switched to it. You can change it back in Settings."); toldMode = true; }
    return saved;
  }
  let toldMode = false;

  const Motion = window.GradePathMotion;
  let lastPage = null; // the page on screen, or "" for the home page
  function route(focus = false) {
    applyMode();
    const atRoot = ["/", "/index.html"].includes(location.pathname);
    const landing = atRoot && (!location.hash || location.hash === "#") && !new URLSearchParams(location.search).has("reference") && !new URLSearchParams(location.search).has("trxref");
    const at = landing ? "" : page(), moved = at !== lastPage, old = moved && lastPage && !byId(lastPage).querySelector(".exam-live") ? byId(lastPage) : null;
    const away = Motion?.leave(old); if (moved && at) Motion?.back(byId(at));
    byId("landing").hidden = !landing;
    document.querySelector(".shell").hidden = landing;
    document.body.classList.toggle("on-landing", landing);
    if (landing) { window.scrollTo(0, 0); if (focus) byId("landing-heading").focus(); }
    const current = page();
    /* Show the page's own address: turn old #page links (and fallbacks) into /page-name. */
    if (!landing && location.pathname !== Routes.pathFor(current) && location.hash !== "#main") {
      history.replaceState(null, "", Routes.pathFor(current) + location.search);
    }
    for (const section of document.querySelectorAll(".page")) section.hidden = section.id !== current;
    for (const anchor of document.querySelectorAll(".nav a, .phone-dock a")) {
      const dockGroup = anchor.closest(".phone-dock") && (
        (anchor.hash === "#study" && ["exams", "projects", "coding", "tutor", "calendar"].includes(current)) ||
        (anchor.hash === "#topics" && ["history", "formulas", "illustrations", "diagrams", "solver", "saved"].includes(current)) ||
        (anchor.hash === "#courses" && ["roadmap", "past"].includes(current)) ||
        (anchor.hash === "#practice" && ["cbt", "waec", "library"].includes(current)));
      if (anchor.getAttribute("href") === "#" + current || dockGroup) anchor.setAttribute("aria-current", "page");
      else anchor.removeAttribute("aria-current");
    }
    const found = Routes.routes.find(r => r.page === current);
    document.title = landing ? Routes.home.title : (found.noindex ? pageNames[current] : found.title) + " | GradePath";
    if (toldMode && Routes.modeFor(current) !== state.mode) { toldMode = false; notify(""); }
    pageListeners.forEach(fn => fn(current));
    away?.();
    if (!landing && focus && location.hash !== "#main") {
      byId(current).querySelector("h1").focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    /* The first page is already on screen; only a move is animated. */
    if (moved && lastPage !== null) Motion?.page(byId(landing ? "landing" : current));
    lastPage = at;
  }

  /* Moves to a page without reloading; other modules can listen for "gradepath-navigate". */
  function go(current, part = "") {
    const target = Routes.pathFor(current);
    if (location.pathname !== target || location.hash || part) history.pushState(null, "", target + (part ? "?part=" + part : ""));
    follow();
    window.dispatchEvent(new CustomEvent("gradepath-navigate", { detail: current }));
  }

  /* Moves to a page and hands it something to show, once: open("solver", { question }). The page takes it with asked(). */
  let wanted = null;
  function open(current, detail) { wanted = { page: current, detail }; go(current); }
  function asked(current) { if (wanted?.page !== current) return null; const { detail } = wanted; wanted = null; return detail; }

  /* In-app links are written as href="#page"; follow them as real addresses. The home page's links are real addresses already,
     so search engines can follow them. */
  document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const anchor = event.target.closest("a[href^='#'], #landing a[href^='/']"), href = anchor?.getAttribute("href");
    const id = href?.startsWith("/") ? Routes.pageFor(href) : href?.slice(1);
    if (!id || !Object.hasOwn(pageNames, id)) return;
    event.preventDefault();
    go(id, anchor.dataset.part);
  });
  window.addEventListener("popstate", follow);

  /* Streak (one automatic freeze per week) and weekly goal pace. */
  function renderStreak(today) {
    const R = window.GradePathRetention;
    let mocks = [];
    /* JAMB mocks and Practice Centre sets are Secondary work, so they count in that streak only. */
    if (state.mode === "secondary") try { mocks = JSON.parse(localStorage.getItem("gradepath-cbt-history") || "[]").map(mock => ({ day: C.localDay(mock.at) })); } catch { /* no history */ }
    if (state.mode === "secondary") try { mocks.push(...JSON.parse(localStorage.getItem("gradepath-practice-days") || "[]").map(day => ({ day }))); } catch { /* no practice yet */ }
    const days = R.activeDays({ tasks: state.tasks, attempts: state.attempts, mocks });
    const streak = R.streak(days, today);
    byId("hs-streak").textContent = streak.current + (streak.current === 1 ? " day" : " days");
    byId("hs-streak-note").textContent = streak.current === 0 ? "Finish a task or practice set to start one."
      : (streak.todayDone ? "Done for today. " : "Study today to keep it going. ")
        + (streak.frozenDays.length ? "Freeze used on " + streak.frozenDays.map(C.dateText).join(", ") + ". " : "")
        + (streak.freezeLeft ? "1 freeze left this week." : "No freeze left this week.");
    const pace = R.weekPace(state.tasks, state.weeklyGoal, today);
    byId("hs-week").textContent = pace.minutes + " / " + pace.goal + " min";
    byId("hs-meter").value = pace.percent;
    byId("hs-week-note").textContent = { done: "Weekly goal reached.", "on-track": "On pace for your weekly goal.",
      "slightly-behind": "A little behind pace: " + (pace.expected - pace.minutes) + " min to catch up.",
      behind: "Behind pace: " + (pace.expected - pace.minutes) + " min to catch up." }[pace.status];
  }

  function renderOverview() {
    applyMode();
    const today = C.localDay();
    const school = state.mode === "secondary";
    const current = C.overall(state);
    const summary = C.schoolSummary(state.schoolTerms);
    const hasResults = school ? summary.average !== null : current.units > 0;
    const exams = school ? Object.entries(state.exams).map(([name, exam]) => ({ name, date: exam.date }))
      : state.profiles.map(profile => ({ name: profile.name || profile.code, date: profile.date }));
    const exam = exams.filter(item => item.date && item.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
    if (school && exam) byId("hero-results-link").dataset.exam = exam.name;
    else delete byId("hero-results-link").dataset.exam;
    const days = exam ? C.daysBetween(today, exam.date) : Infinity;
    const revision = days <= 7;
    const tasks = state.tasks.filter(task => task.date === today && !task.completed);
    const lastQuiz = state.attempts.find(attempt => school ? Boolean(attempt.exam) : !attempt.exam);
    const priorities = C.priorityList(state, today);
    const action = byId("hero-results-link");
    byId("overview-heading").textContent = revision ? "Time to revise" : hasResults ? "Overview" : school ? "Term results calculator" : "CGPA calculator";
    byId("overview-intro").textContent = revision
      ? exam.name + (days === 0 ? " is today. Review your priority topics." : " is in " + days + (days === 1 ? " day." : " days."))
      : hasResults ? "" : school
        ? "Add your latest term to see your average and which subjects need work."
        : "Enter your grades and units on a 5.0 or 4.0 scale.";
    byId("hero-action-label").textContent = revision ? "Start revision" : !hasResults ? (school ? "Add term results" : "Calculate CGPA") : tasks.length ? "Open today’s tasks" : "Plan a study session";
    action.href = revision ? (school ? "#exams" : "#study") : !hasResults ? (school ? "#school" : "#grades") : "#study";
    action.dataset.entry = !hasResults && !revision ? (school ? "school-form" : "grade-form") : "";
    /* Once there is a result, the way in for newcomers makes room for it. */
    byId("overview").toggleAttribute("data-started", hasResults);
    byId("home-summary").hidden = !hasResults && !exam && !tasks.length && !lastQuiz;
    byId("home-breakdown").hidden = !hasResults;
    byId("home-details").hidden = !hasResults && !revision;
    const score = byId("hero-cgpa");
    const previous = score.textContent;
    score.textContent = !hasResults ? "" : school ? summary.average.toFixed(1) + "%" : current.gpa.toFixed(2) + " / " + state.scale.toFixed(1);
    if (previous && previous !== score.textContent && score.textContent &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      score.animate([{ opacity: .55 }, { opacity: 1 }], { duration: 170 });
    }
    byId("hero-units").textContent = !hasResults ? "" : school ? state.schoolClass + " · View results" : current.units + " units · View results";
    const fill = (id, text, note, label, href) => byId(id).replaceChildren(...(text ? [text, ...(note ? [el("small", note)] : [])] : [link(label, href)]));
    fill("home-exam", exam && exam.name + (days === 0 ? " is today" : " in " + days + (days === 1 ? " day" : " days")), exam && C.dateText(exam.date), school ? "Add your exam date" : "Add an assessment date", school ? "#exams" : "#study");
    if (!school && !exam) byId("home-exam").querySelector("a").dataset.part = "courses";
    fill("home-task", tasks[0]?.title, tasks.length > 1 ? "and " + (tasks.length - 1) + " more" : "", "Plan a study task", "#study");
    fill("home-quiz", lastQuiz && lastQuiz.correct + " / " + lastQuiz.total, lastQuiz?.topic, "Take a practice quiz", "#practice");

    renderStreak(today);

    renderList("priorities", priorities.slice(0, 3).map(priority =>
      row(priority.topic || priority.name || priority.code, [priority.code, ...priority.reasons].join(" · "))
    ), "Add a course, confidence rating, or assessment date in the Study Room.");
    const insights = C.subjectInsights(state);
    const repeat = insights.filter(insight => insight.count > 1);
    const strongest = repeat[0];
    const weakest = repeat[repeat.length - 1];
    const distinguish = strongest && weakest && strongest.gpa - weakest.gpa > 0.00001;
    renderList("strengths", insights.map(insight => {
      const label = insight.count === 1 ? "Early signal"
        : distinguish && insight.gpa === strongest.gpa ? "Strongest so far"
        : distinguish && insight.gpa === weakest.gpa ? "Area to work on" : "Subject average";
      const evidence = C.letters.filter(grade => insight.grades[grade])
        .map(grade => insight.grades[grade] + " × " + grade).join(", ");
      const trend = insight.termGpas.length > 1
        ? "Last two results " + insight.termGpas.slice(-2).map(gpa => gpa.toFixed(2)).join(" → ") : "";
      return row(insight.subject + " · " + insight.gpa.toFixed(2) + " / " + state.scale.toFixed(1),
        [label, evidence, insight.units + " units", trend].filter(Boolean).join(" · "));
    }), "Tag courses by subject when you save a semester to see which areas you’re doing well in.");

    if (school) {
      renderList("strengths", summary.subjects.map((subject, index) => row(subject.name + " · " + subject.score + "%",
        subject.score >= state.schoolTarget ? "At or above your personal target" : (state.schoolTarget - subject.score).toFixed(1) + " points below your personal target")), "Save your term results to discover your strongest subjects and where to improve.");
      const examPlan = state.exams[state.selectedExam];
      const examPriorities = examPlan ? C.examInsights(examPlan, state.selectedExam).order.slice(0, 3) : [];
      const termPriorities = [...summary.subjects].reverse().filter(subject => subject.score < state.schoolTarget).slice(0, 3);
      renderList("priorities", examPriorities.length ? examPriorities.map(subject => row(subject.name,
        state.selectedExam + " · " + (subject.topic || "Choose a topic to revise") + " · Confidence " + subject.confidence + "/5", link("Revise", "#exams", "button quiet")))
        : termPriorities.map(subject => row(subject.name, "Latest mark " + subject.score + "% · Personal target " + state.schoolTarget + "%", link("Plan a session", "#study", "button quiet"))), "Add term results or an exam subject plan to choose your next revision topic.");
    }

    byId("subjects").replaceChildren(...[...new Set([...defaults, ...insights.map(insight => insight.subject)])]
      .map(subject => new Option(subject, subject)));
    byId("known-courses").replaceChildren(...[...knownCourses()].map(([code, name]) => new Option(name, code)));
  }

  byId("export-data").addEventListener("click", () => {
    download("gradepath-backup-" + C.localDay() + ".json", new Blob([JSON.stringify(state, null, 2)], { type: "application/json" }));
  });
  const importInput = byId("import-data");
  importInput.addEventListener("change", async () => {
    const file = importInput.files[0];
    if (!file) return;
    try {
      if (file.size > 7_000_000) throw new Error("This backup is too large.");
      const imported = C.normalizeState(JSON.parse(await file.text()));
      if (!window.confirm("Replace this workspace with the imported backup? Export your current data first if you want to keep it.")) return;
      Object.assign(state, imported);
      window.dispatchEvent(new Event("gradepath-import"));
      const stored = commit();
      route();
      window.dispatchEvent(new Event("gradepath-mode"));
      if (stored) notify("GradePath backup imported.", "success");
    } catch {
      notify("Import failed. Choose a GradePath JSON backup.", "error");
    } finally {
      importInput.value = "";
    }
  });
  importInput.addEventListener("focus", () => document.querySelector(".upload-label").classList.add("keyboard-focus"));
  importInput.addEventListener("blur", () => document.querySelector(".upload-label").classList.remove("keyboard-focus"));
  window.addEventListener("hashchange", follow);
  /* The history stories and formula calculators are long, so they come when one of their pages opens, or once everything else is ready. */
  let reading = false, toolsIn = false;
  /* Its pages are built with the practice and school tools, which come in the file after this one. A quick or saved copy
     could arrive before them and leave its pages on "Loading…" for good, so it is asked for only once they are in. */
  document.addEventListener("DOMContentLoaded", () => { toolsIn = true; });
  function loadReading() {
    if (!toolsIn) { document.addEventListener("DOMContentLoaded", loadReading, { once: true }); return; }
    const address = document.querySelector('meta[name="app-reading"]')?.content;
    if (reading || !address) return;
    reading = true;
    const script = Object.assign(el("script"), { src: address });
    script.addEventListener("error", () => {
      reading = false;
      script.remove();
      const message = "This part didn't load. Check your connection, then open the page again.";
      byId("history-count").textContent = message;
      byId("formula-detail").replaceChildren(el("p", message));
      document.querySelectorAll("[data-reading]").forEach(place => { place.textContent = message; });
    });
    document.head.append(script);
  }
  onPage(current => { if (["history", "formulas", "roadmap", "past", "solver", "diagrams", "illustrations"].includes(current)) loadReading(); });
  window.addEventListener("load", () => setTimeout(loadReading, 1500));
  /* The practice and school tools come in one file after this one. If it was lost on the way, say so. */
  document.addEventListener("DOMContentLoaded", () => {
    if (!window.GradePathKit) notify("Some tools didn't load. Your saved work is safe. Check your connection, then refresh this page.", "error");
  });
  /* A link to the other mode's page opens in that mode. It isn't saved until they change something: a visitor only followed a link. */
  const ledHere = C.enterMode(state, Routes.modeFor(opened()) || state.mode) && localStorageHas(C.storageKey);
  onChange(renderOverview);
  route();

  function localStorageHas(key) { try { return localStorage.getItem(key) !== null; } catch { return false; } }
  if (ledHere) { notify("This page is part of " + MODE_NAMES[state.mode] + " mode. Your " + MODE_NAMES[C.otherMode(state.mode)] + " records are kept, and Settings changes the mode."); toldMode = true; }

  /* Free-tier limits (quota.js). Plus status comes from the signed-in account, when online services exist. */
  function useQuota(kind) {
    let storage = null;
    try { storage = window.localStorage; } catch { /* private mode */ }
    const plus = Boolean(window.GradePathBox || window.GradePathApp || window.GP?.online?.session?.()?.account?.billing?.active);
    return window.GradePathQuota.tryUse(kind, { storage, plus });
  }

  window.GP = { showSome, chosen, choose, C, catalog, byId, value, number, el, status, notify, state, commit, onChange, onPage, clickButton, link,
    row, renderList, download, replaceOptions, weekTasks, go, open, asked, loadReading, page, setMode, useQuota };
})();
