/* Settings: the window opened from the top bar on the study site, and the pieces School Box online puts on its Settings page. */
(function () {
  "use strict";
  const make = (tag, props = {}, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };
  let made = 0;
  /* One choice out of a few, as joined buttons that are really radio buttons. */
  function choice(label, options, value, change) {
    const name = "setting-" + ++made, inputs = options.map(([key, text]) => { const input = make("input", { type: "radio", name, value: key, checked: key === value }); input.addEventListener("change", () => change(key)); return [input, make("label", {}, input, make("span", { textContent: text }))]; });
    const el = make("fieldset", { className: "ws-choose settings-choice" }, make("legend", { className: "sr-only", textContent: label }), ...inputs.map(([, node]) => node));
    return { el, show: key => { for (const [input] of inputs) input.checked = input.value === key; } };
  }
  function appearance() {
    const theme = window.GradePathTheme, line = make("p", { className: "status", role: "status" });
    const pick = choice("Appearance", [["light", "Light"], ["dark", "Dark"], ["system", "Same as this device"]], theme.get(), key => { line.textContent = theme.set(key) ? "" : "Changed for this visit only. This browser isn't keeping settings."; });
    window.addEventListener("gradepath-theme", () => pick.show(theme.get()));
    return make("div", {}, pick.el, line);
  }
  window.GradePathSettings = { appearance, choice };

  /* ---------- the study site ---------- */
  const dialog = document.getElementById("settings"), GP = window.GP;
  if (!dialog || !GP) return;
  const $ = GP.byId;
  $("settings-theme").append(appearance());
  /* ---------- education mode ---------- */
  const NAMES = { university: "University", secondary: "Secondary school" }, KNOWN = "gradepath-mode-known", body = $("settings-mode-body"), { C } = GP;
  const ABOUT = { university: "Courses and credit units, semesters, GPA and CGPA, carryovers, timetable, assignments and final year projects.", secondary: "Classes and terms, CA and exam marks, WAEC, NECO and JAMB plans, CBT mocks, study notes and the question library." };
  const known = () => { try { return localStorage.getItem(KNOWN) === "1"; } catch { return false; } }, press = (text, run, className = "") => { const b = make("button", { type: "button", textContent: text, className }); b.addEventListener("click", run); return b; };
  const actions = (...list) => make("div", { className: "actions" }, ...list), online = () => Boolean(GP.online?.session?.()?.account) && !window.GradePathBox && !window.GradePathApp;
  const held = mode => { const n = C.holdings(GP.state)[mode], part = (count, one, many = one + "s") => count ? count + " " + (count === 1 ? one : many) : "", list = (mode === "university" ? [part(n.semesters, "semester result"), part(n.registered, "registered semester"), part(n.assignments, "assignment")] : [part(n.schoolTerms, "term"), part(n.exams, "exam plan")]).concat(part(n.tasks, "study task"), part(n.notes, "note")).filter(Boolean); return list.length ? "Saved here: " + list.join(", ") + "." : "Nothing saved here yet."; };
  function showModes() {
    const now = GP.state.mode, other = C.otherMode(now), option = mode => make("div", { className: "mode-option" }, make("strong", { textContent: NAMES[mode] }), ...(mode === now ? [make("span", { className: "tag", textContent: "In use" })] : []), make("p", { className: "help", textContent: ABOUT[mode] }), make("p", { className: "help", textContent: held(mode) }));
    body.replaceChildren(option(now), option(other), actions(press("Switch to " + NAMES[other], () => known() ? change(other) : confirmMode(other), "primary")));
  }
  /* Explained once. After that, switching takes one press. */
  function confirmMode(mode) {
    const title = make("h4", { tabIndex: -1, textContent: "Switch to " + NAMES[mode] + "?" });
    body.replaceChildren(title, make("ul", { className: "mode-changes" }, ...(mode === "university" ? ["The dashboard shows your semester, CGPA, classes and assignments.", "The menu brings in My courses, Grades and Final Year Projects, and leaves out the WAEC, NECO and JAMB pages.", "Subjects and terms become courses and semesters."] : ["The dashboard shows your term average and exam countdown.", "The menu brings in School results, Exam preparation, JAMB mocks and Study notes, and leaves out the university pages.", "Courses and semesters become subjects and terms."]).map(textContent => make("li", { textContent }))),
      make("p", { className: "help", textContent: "Your " + NAMES[C.otherMode(mode)] + " records stay saved, apart from your " + NAMES[mode] + " ones. Switch back any time and carry on where you stopped." }), actions(press("Switch to " + NAMES[mode], () => change(mode), "primary"), press("Not now", () => { showModes(); $("settings-mode-title").focus(); })));
    title.focus();
  }
  async function change(mode) {
    const back = C.otherMode(mode);
    try { localStorage.setItem(KNOWN, "1"); } catch { /* asked again next time */ }
    if (GP.page() !== "overview" && window.GradePathRoutes.modeFor(GP.page())) GP.go("overview"); // the page they were on belongs to the other mode
    const kept = GP.setMode(mode), title = make("h4", { tabIndex: -1, textContent: "You're in " + NAMES[mode] + " mode" }), line = make("p", { className: "status", role: "status" });
    const tell = (text, tone) => { line.textContent = text; line.dataset.tone = tone; }, again = press("Try again", () => share());
    again.hidden = true;
    async function share() {
      if (!online()) { if (!kept) tell("It holds for this visit, but this browser couldn't save it. Download a backup below before you leave.", "error"); return; }
      again.hidden = true; tell("Saving your choice to your account…", "");
      try { await GP.online.api("/account/study-profile", "PUT", { mode }); await GP.online.refresh(); tell(kept ? "Saved to your account too." : "Saved to your account, but not in this browser.", kept ? "success" : "error"); }
      catch { tell("Switched on this device. Your account couldn't be reached, so your other devices keep the old mode for now.", "error"); again.hidden = false; }
    }
    body.replaceChildren(title, make("p", { textContent: ABOUT[mode] }), line, actions(press("Go to my dashboard", () => { dialog.close(); GP.go("overview"); }, "primary"), press("Switch back to " + NAMES[back], () => change(back)), again));
    title.focus(); await share();
  }
  window.addEventListener("gradepath-mode", () => { if (!dialog.open) showModes(); });
  /* A new device with nothing on it follows the account. A device with work on it keeps its own mode. */
  let followed = false;
  window.addEventListener("gradepath-session", event => {
    const wanted = event.detail?.account?.studyProfile?.mode; if (followed || !online() || !wanted) return;
    followed = true;
    if (wanted !== GP.state.mode && !Object.values(C.holdings(GP.state)).some(n => Object.values(n).some(Boolean)) && !window.GradePathRoutes.modeFor(GP.page())) GP.setMode(wanted);
  });
  const account = session => {
    const who = session?.account;
    $("settings-account").textContent = who ? "Signed in as " + who.email + "." : session?.online === false ? "Accounts can't be reached right now. Your study tools still work." : "You don't need an account to study. Sign in to keep your work on more than one device.";
    $("settings-account-link").textContent = who ? "Open your account" : "Sign in or create an account";
  };
  account(GP.online?.session?.());
  window.addEventListener("gradepath-session", event => account(event.detail));
  let opener = null;
  const open = event => { opener = event.currentTarget; const atMode = opener.dataset.settings === "mode", menu = $("profile-sheet"); if (menu.open) { menu.close(); opener = $("menu-toggle"); } showModes(); dialog.showModal(); $(atMode ? "settings-mode-title" : "settings-title").focus(); };
  for (const button of document.querySelectorAll("[data-settings]")) button.addEventListener("click", open);
  dialog.addEventListener("click", event => { if (event.target === dialog || event.target.closest("[data-settings-close], a[href]")) dialog.close(); });
  dialog.addEventListener("close", () => opener?.focus({ preventScroll: true }));
})();
