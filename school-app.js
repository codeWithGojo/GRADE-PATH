/* GradePath School Box online: the frame around a school's work. It draws the menu, opens one page at a time, keeps the page
   in the address (/school#payroll), and wears the school's badge and colour. What appears depends on the person's roles and the
   modules the school uses; hiding an item here changes the menu only, never what someone may do. */
(function () {
  "use strict";
  const K = window.GradePathKit, Brand = window.GradePathBrand, $ = id => document.getElementById(id);
  const { h, button, status, act, form, more, heading } = K;
  /* The order of the menu. Pages made elsewhere are named by id; "in" names a part of this document. */
  const GROUPS = [
    ["Home", ["today", "notices", "approvals", "trends"]],
    ["Students", [{ id: "roll", label: "Student list", in: "sa-students-section" }, "admissions", "students", "attendance", { id: "guardians", label: "Parents and guardians", in: "pg-guardians-section" }]],
    ["Teaching", ["timetable", "calendar", "assignments", "programmes", "courses"]],
    ["Results", [{ id: "scores", label: "Score entry", in: "ac-scores-section" }, { id: "results", label: "Results and report cards", in: "ac-results-section" }, { id: "insights", label: "Class insights", in: "in-section" }, { id: "grading", label: "Assessment and grading", in: "ac-scheme-section" }]],
    ["Exams", ["jamb", { id: "boxes", label: "School Boxes", in: "sa-boxes" }]],
    ["Finance", ["fees", "money", "accounting"]],
    ["Documents", ["documents", "my-documents"]],
    ["Staff", ["staff", { id: "invites", label: "Invite staff", in: "sa-staff-section" }, "roles", "leave", "payroll", "payslips"]],
    ["Communication", ["messages", { id: "news", label: "Announcements", in: "pg-news-section" }]],
    ["School", [{ id: "terms", label: "Year and terms", in: "sa-year" }, { id: "classes", label: "Classes and subjects", in: "sa-classes-section" }, "campuses", "setup", "look", "import-export", "activity", "plan", "organisation", { id: "groups", label: "Groups of schools", in: "organisations" }, { id: "join", label: "Join a school", in: "join-school" }, { id: "help", label: "Help", in: "help-desk" }]]
  ];
  const NAMES = { students: "Student profiles" }, FIXED = ["today", "setup", "look"], WITH_TERM = ["scores", "results", "insights", "grading"];
  const counts = {};
  let items = [], open = null, school = null, look = { design: null, menu: { hidden: [], start: "today" } }, api = null, host = null, panel = null, turn = 0;

  /* ---------- a person's own shortcuts, kept in this browser ---------- */
  const KEY = "gradepath-school-pins";
  const pins = () => { try { return (JSON.parse(localStorage.getItem(KEY) || "{}")[school?.id] || []).filter(id => typeof id === "string"); } catch { return []; } };
  const savePins = list => { try { localStorage.setItem(KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(KEY) || "{}"), [school.id]: list })); } catch { /* storage is off */ } };

  /* ---------- the menu ---------- */
  const shown = item => !item.in || !$(item.in).hidden;
  const find = id => items.find(i => i.id === id && shown(i));
  /* What a school on one computer can't use: these reach other people through GradePath online. */
  const ONLINE = ["admissions", "guardians", "messages", "news", "jamb", "boxes", "plan", "organisation", "groups", "join", "help"], here = () => document.body.classList.contains("sb-here");
  function collect(pages) {
    const made = new Map(pages.map(p => [p.id, p])), list = [];
    for (const [group, ids] of GROUPS) for (const entry of ids) {
      const item = typeof entry === "string" ? made.get(entry) : entry;
      if (item) list.push({ ...item, label: NAMES[item.id] || item.label, group });
      if (typeof entry === "string") made.delete(entry);
    }
    const all = [...list, ...[...made.values()].map(p => ({ ...p, group: "School" }))];
    return here() ? all.filter(i => !ONLINE.includes(i.id)).map(i => i.id === "invites" ? { ...i, label: "Add staff" } : i) : all;
  }
  const PICTURES = { Home: "home", Pinned: "pin", Students: "people", Teaching: "teach", Results: "results", Exams: "exam", Finance: "money", Documents: "papers", Staff: "staff", Communication: "talk", School: "school" }, folds = new Map();
  function drawMenu() {
    const nav = $("sb-nav"), mine = pins(), link = i => h("a", { href: "#" + i.id, "aria-current": open === i.id ? "page" : null }, i.label, counts[i.id] ? h("span", { className: "sb-count" }, String(counts[i.id]), h("span", { className: "sr-only" }, " new")) : null);
    const visible = items.filter(i => shown(i) && !look.menu.hidden.includes(i.id)), top = mine.map(id => visible.find(i => i.id === id)).filter(Boolean);
    /* Home, the pinned pages and the group you are in are open. A group someone opened or closed stays that way until they leave the page. */
    const group = (name, list, n) => {
      if (!list.length) return null;
      const current = list.some(i => i.id === open), on = folds.get(name) ?? (current || ["Home", "Pinned"].includes(name)), fresh = list.reduce((sum, i) => sum + (counts[i.id] || 0), 0);
      return h("div", { className: "sb-group", role: "group", "aria-labelledby": "sb-g" + n, "data-here": current ? "" : null },
        h("button", { type: "button", id: "sb-g" + n, "aria-expanded": String(on), "aria-controls": "sb-l" + n, onclick: () => { folds.set(name, !on); drawMenu(); $("sb-g" + n).focus(); } }, K.icon(PICTURES[name] || "pin"), h("span", { className: "sb-name" }, name), !on && fresh ? h("span", { className: "sb-count" }, String(fresh), h("span", { className: "sr-only" }, " new")) : null),
        h("div", { id: "sb-l" + n }, list.map(link)));
    };
    $("sb-settings").toggleAttribute("data-open", ["settings", "my-menu"].includes(open));
    nav.replaceChildren(...[top.length ? ["Pinned", top] : null, ...GROUPS.map(([name]) => [name, visible.filter(i => i.group === name && !top.includes(i))])].filter(Boolean).map(([name, list], n) => group(name, list, n)).filter(Boolean), light);
    placeLight();
  }
  /* The light beside the open page: one element, kept when the menu is redrawn, so it travels from page to page. */
  const light = h("i", { className: "sb-light", "aria-hidden": "true" }); light.hidden = true;
  const placeLight = () => window.GradePathMotion?.glide(light, $("sb-nav").querySelector("a[aria-current]"));
  window.addEventListener("resize", placeLight);
  /* How many new things are on a page, shown beside its name. */
  const count = (id, n) => { if ((counts[id] || 0) !== n) { counts[id] = n; if (items.length) drawMenu(); } };
  /* On a phone the bar at the top opens into the whole menu. The page keeps the bar's room, so it doesn't jump underneath. */
  const Motion = window.GradePathMotion;
  let bar = 0;
  function openMenu() {
    const app = $("sb-app"), rail = document.querySelector(".sb-rail");
    if (!app.classList.contains("closing")) bar = rail.offsetHeight;
    app.classList.remove("closing"); app.classList.add("open"); app.style.paddingTop = bar + "px"; $("sb-menu").setAttribute("aria-expanded", "true");
    placeLight(); Motion?.unfold(rail, bar);
  }
  /* Figures turn over, charts fill and rows come in when a page opens; never when it is only refreshed. */
  function arrive(page) {
    if (!Motion?.on()) return;
    for (const figure of page.querySelectorAll(".ws-stats dd:not(.help)")) if (!figure.childElementCount) Motion.roll(figure);
    Motion.grow([...page.querySelectorAll(".bar-fill")].filter(bar => !bar.hidden).slice(0, 80), false);
    Motion.rows(page.querySelectorAll(".ws-table tbody tr, .sb-todo li, .sb-notices li"));
  }
  function closeMenu() {
    const app = $("sb-app"), wasOpen = app.classList.contains("open");
    app.classList.remove("open"); $("sb-menu").setAttribute("aria-expanded", "false");
    if (!wasOpen) return;
    app.classList.add("closing");
    const out = Motion?.unfold(document.querySelector(".sb-rail"), bar, true), shut = () => { app.classList.remove("closing"); if (!app.classList.contains("open")) app.style.paddingTop = ""; };
    if (out) out.then(shut); else shut();
  }

  /* ---------- opening a page ---------- */
  function only(id) {
    for (const part of ["school-ops", "school-admin", "organisations", "join-school", "help-desk"]) $(part).classList.toggle("sb-off", part !== id);
  }
  /* The shape each page will have, for the wait before it. Anything not named is a heading and a table. */
  const SHAPES = { today: ["stats", "list", "table"], notices: ["list"], approvals: ["list", "table"], trends: ["head", "chart", "chart"], attendance: ["form", "table"], assignments: ["button", "list"], messages: ["list"], calendar: ["head", "list"], fees: ["stats", "table"], money: ["stats", "table"], accounting: ["stats", "table"], payroll: ["stats", "table"], jamb: ["button", "list"], documents: ["cards"], setup: ["head", "form"], look: ["head", "form"], plan: ["stats", "cards"], settings: ["list"], "my-menu": ["cards"], roles: ["cards"] }; let settle = () => {};
  async function show(id, { focus = false } = {}) {
    const item = find(id) || find("today") || items.find(shown);
    if (!item) return;
    if (open && item.id !== open && K.unsaved() && !window.confirm("What you typed on this page isn't saved. Leave without saving it?")) { history.replaceState(null, "", "#" + open); return; }
    const mine = ++turn, moved = item.id !== open;
    if (moved) folds.clear();
    open = item.id; drawMenu(); closeMenu();
    $("sb-title").textContent = item.label; $("sb-crumb").textContent = item.group && item.group !== "Home" ? item.group : ""; document.title = item.label + " | " + (school?.name || "School Box");
    if (location.hash.slice(1) !== open) history.replaceState(null, "", "#" + open);
    if (item.in) {
      const part = $(item.in), record = part.classList.contains("sa-section");
      only(record ? "school-admin" : item.in);
      if (record) {
        for (const s of document.querySelectorAll("#sa-school > .sa-section")) { s.classList.toggle("sb-off", s !== part); if (s === part && "open" in s) s.open = true; }
        $("ac-term-field").classList.toggle("sb-off", !WITH_TERM.includes(item.id)); $("sa-term").classList.toggle("sb-off", item.id !== "terms");
        $("sa-status").textContent = "";
      }
    } else {
      only("school-ops"); panel.setAttribute("aria-busy", "true");
      const calm = moved ? K.waiting(panel, ...(SHAPES[item.id] || ["head", "table"])) : () => {};
      settle(); settle = calm; // the last page's wait is over
      const next = h("div", { className: "ws-stack" });
      next.append = (...parts) => Element.prototype.append.apply(next, parts.flat().filter(Boolean)); // skip parts a role doesn't see
      try { await item.render(next, () => show(item.id)); }
      catch (error) {
        const term = /current term/i.test(error.message) && find("terms"); // a new school hasn't set one yet: say where
        next.replaceChildren(...(term ? [h("p", { className: "notice" }, "This page needs a current term. ", h("a", { href: "#terms" }, "Open Year and terms"), " to add the school year and choose one.")] : [h("p", { className: "status", role: "alert", "data-tone": "error" }, error.message), button("Try again", () => show(item.id))]));
      }
      calm();
      if (mine !== turn) return; // a later page was opened while this one loaded
      panel.replaceChildren(next); panel.removeAttribute("aria-busy");
      if (moved) { Motion?.page(next); arrive(next); }
    }
    if (item.in && moved) Motion?.page($(item.in));
    /* A heading that only repeats the page's title is kept for nobody to see. */
    for (const part of $("schools").children) if (!part.hidden && !part.classList.contains("sb-off")) { const first = [...part.querySelectorAll("h2, h3")].find(e => e.getClientRects().length); if (first) first.classList.toggle("sr-only", first.textContent.trim() === item.label); }
    if (focus) { $("sb-title").focus({ preventScroll: true }); window.scrollTo(0, 0); }
  }
  window.addEventListener("hashchange", () => { const id = location.hash.slice(1); if (id === "main") return; if (school && id !== open) show(id, { focus: true }); });
  $("sb-brand").addEventListener("click", event => { event.preventDefault(); show("today", { focus: true }); });
  $("sb-nav").addEventListener("click", event => { const a = event.target.closest("a"); if (a && a.hash.slice(1) === open) { event.preventDefault(); show(open, { focus: true }); } });
  $("sb-menu").addEventListener("click", () => ($("sb-app").classList.contains("open") ? closeMenu : openMenu)());
  document.addEventListener("keydown", event => { if (event.key === "Escape" && $("sb-app").classList.contains("open")) { closeMenu(); $("sb-menu").focus(); } });

  /* Called by school-ops-ui.js once it knows the person's roles. Same shape as the kit's tabs. */
  function menu(place, pages, detail, at) {
    if (school?.id !== detail.id) { open = null; for (const id of Object.keys(counts)) delete counts[id]; }
    school = detail; host = place; api = (path, method, data) => K.api("/schools/" + school.id + "/" + path, method, data);
    if (detail.wide?.includes("settings.manage")) pages = [...pages, { id: "look", label: "Badge and menu", render: lookPage }];
    items = [...collect(pages), SETTINGS, { id: "my-menu", label: "Edit menu", render: menuPage, group: "Settings" }];
    panel = h("div", { className: "ws-panel" }); host.replaceChildren(panel);
    paint();
    show(at || (location.hash.length > 1 && location.hash !== "#main" ? location.hash.slice(1) : look.menu.start));
    return { show, reload: () => show(open), current: () => open };
  }
  /* No school yet, or one GradePath hasn't opened: only setting up, joining and help make sense. */
  function waiting() {
    school = null; items = collect([]).filter(i => ["groups", "join", "help"].includes(i.id));
    items.unshift({ id: "start", label: "Your school", in: "school-admin", group: "Home" });
    look = { design: null, menu: { hidden: [], start: "today" } }; panel = h("div", { className: "ws-panel" }); $("school-ops-body").replaceChildren(panel); items.push(SETTINGS); paint();
    for (const s of document.querySelectorAll("#school-admin .sb-off")) s.classList.remove("sb-off");
    show(["groups", "join", "help", "settings"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "start");
  }
  async function loadLook(detail) {
    try { look = await K.api("/schools/" + detail.id + "/look"); } catch { look = { design: null, menu: { hidden: [], start: "today" } }; }
  }
  /* Parts of the document appear once the server has said what this person may do. */
  new MutationObserver(() => { if (items.length) drawMenu(); }).observe($("schools"), { subtree: true, attributes: true, attributeFilter: ["hidden"] });

  /* ---------- the school's badge and colour ---------- */
  const design = () => look.design?.shown ? look.design : null;
  function paint() {
    const d = design(), brand = $("sb-brand"), name = $("sa-pick").selectedOptions[0]?.textContent || school?.name || "";
    const dark = document.documentElement.dataset.theme === "dark", colour = d && Brand.shades(d.colour, dark);
    for (const [key, value] of [["--brand", colour?.accent], ["--brand-ink", colour?.ink], ["--sb-light", colour?.chrome]]) value ? document.documentElement.style.setProperty(key, value) : document.documentElement.style.removeProperty(key);
    brand.replaceChildren(d ? Brand.badge(d) : h("img", { src: "/favicon.svg", alt: "", width: 34, height: 34 }), h("div", {}, h("strong", {}, name || "GradePath"), h("span", {}, "School Box")));
    brand.title = "Go to " + (find("today") ? "Today" : "the first page");
    if (items.length) drawMenu();
  }
  new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  /* For the top of an invoice, payslip or report card. */
  const badge = () => { const d = design(); return d ? Brand.badge(d) : null; };

  /* ---------- badge and menu, for the whole school ---------- */
  /* Any picture is redrawn at no more than 256 px, so it is small, and nothing hidden in the file is kept. */
  async function shrink(file) {
    let picture; try { picture = await createImageBitmap(file); } catch { throw new Error("Upload the logo as a PNG, JPEG or WebP picture."); }
    const scale = Math.min(1, 256 / Math.max(picture.width, picture.height)), canvas = h("canvas", { width: Math.max(1, Math.round(picture.width * scale)), height: Math.max(1, Math.round(picture.height * scale)) });
    canvas.getContext("2d").drawImage(picture, 0, 0, canvas.width, canvas.height);
    const best = [canvas.toDataURL("image/png"), canvas.toDataURL("image/webp", .85), canvas.toDataURL("image/webp", .6)].find(url => url.length <= 140_000);
    if (!best) throw new Error("That picture is too detailed. Use a simpler one.");
    return best;
  }
  function lookPage(page, reload) {
    const d = look.design || { colour: "#1f4fd1", shape: "tile", letters: "", logo: "", shown: true }, preview = h("div", { className: "sb-preview" }), line = status(); let logo = d.logo;
    const pick = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp" }), remove = button("Remove picture", () => { logo = ""; pick.value = ""; draw(); }, "quiet");
    const f = form({ submit: "Save badge", keep: true, fields: [{ name: "shown", label: "Show our badge and colour in School Box", type: "checkbox", value: d.shown }, { name: "colour", label: "School colour", type: "color", value: d.colour }, { name: "shape", label: "Badge shape", type: "select", value: d.shape, options: [["tile", "Square"], ["shield", "Shield"], ["circle", "Circle"]] },
      { name: "letters", label: "Letters on the badge (up to 3)", max: 3, value: d.letters, placeholder: Brand.letterFor(school.name) }], onsubmit: async v => { look = await api("look", "POST", { ...v, logo }); paint(); reload(); } });
    const draw = () => { const v = f.inputs, letters = v.letters.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, ""); remove.hidden = !logo; preview.replaceChildren(Brand.badge({ colour: v.colour.value, shape: v.shape.value, letters: letters || Brand.letterFor(school.name), logo }), h("strong", {}, school.name)); };
    f.querySelector(".ws-fields").after(h("div", { className: "ws-row" }, h("label", { className: "field" }, "Your own logo (optional)", pick), remove), preview, line.el);
    f.addEventListener("input", draw); pick.addEventListener("change", () => pick.files[0] && act(line, async () => { logo = await shrink(pick.files[0]); draw(); }, "", pick)); draw();
    page.append(...heading("Badge", "Staff see it here and on printed invoices, payslips and report cards. Students see it on My school while your GradePath plan is active."), f);

    const boxes = {}, list = items.filter(i => i.id !== "my-menu" && !FIXED.includes(i.id) && !["groups", "join", "help"].includes(i.id));
    const start = h("select", {}, items.filter(i => ["today", "scores", "attendance", "timetable", "roll"].includes(i.id)).map(i => h("option", { value: i.id, selected: i.id === look.menu.start }, i.label))), save = status();
    page.append(...heading("Menu for everyone", "Untick what your school doesn't want in the menu. This only tidies the menu: people keep the access their roles give them. To stop using a part, switch its module off in School setup."),
      h("div", { className: "ws-tick-groups" }, GROUPS.map(([name]) => [name, list.filter(i => i.group === name)]).filter(([, l]) => l.length).map(([name, l]) => h("fieldset", { className: "ws-ticks" }, h("legend", {}, name), l.map(i => h("label", { className: "ws-check" }, boxes[i.id] = h("input", { type: "checkbox", checked: !look.menu.hidden.includes(i.id) }), h("span", {}, i.label)))))),
      h("label", { className: "field ws-narrow" }, "Page staff start on", start), h("div", { className: "actions" }, button("Save menu", e => act(save, async () => {
        const kept = look.menu.hidden.filter(id => !boxes[id]); // items this person can't see stay as they were
        look = await api("menu", "POST", { hidden: [...kept, ...Object.keys(boxes).filter(id => !boxes[id].checked)], start: start.value }); drawMenu(); }, "Saved.", e.currentTarget), "primary")), save.el);
  }
  /* ---------- a person's own menu ---------- */
  function menuPage(page) {
    const boxes = {}, line = status(), list = items.filter(i => shown(i) && i.id !== "my-menu"), mine = pins(), hidden = list.filter(i => look.menu.hidden.includes(i.id));
    page.append(h("p", { className: "help" }, "Tick the pages you use most. They move to the top of your menu, on this device only."),
      h("div", { className: "ws-tick-groups" }, GROUPS.map(([name]) => [name, list.filter(i => i.group === name && !hidden.includes(i))]).filter(([, l]) => l.length).map(([name, l]) => h("fieldset", { className: "ws-ticks" }, h("legend", {}, name), l.map(i => h("label", { className: "ws-check" }, boxes[i.id] = h("input", { type: "checkbox", checked: mine.includes(i.id) }), h("span", {}, i.label)))))),
      h("div", { className: "actions" }, button("Save my menu", e => act(line, async () => { savePins([...mine.filter(id => boxes[id]?.checked), ...Object.keys(boxes).filter(id => boxes[id].checked && !mine.includes(id))]); drawMenu(); }, "Saved.", e.currentTarget), "primary")), line.el,
      hidden.length ? more("Pages your school left out of the menu", h("ul", { className: "ws-list" }, hidden.map(i => h("li", {}, h("a", { href: "#" + i.id }, i.label))))) : null);
  }
  /* ---------- settings: this person's own choices, then the school's for those who manage it ---------- */
  async function settingsPage(page) {
    const go = (id, text, about) => find(id) ? h("li", {}, h("a", { href: "#" + id }, text), h("span", { className: "help ws-block" }, about)) : null, list = (...rows) => { const kept = rows.filter(Boolean); return kept.length ? h("ul", { className: "sb-settings" }, kept) : null; };
    const mine = list(go("notices", "Notifications", "What you are told about."), go("my-menu", "Edit menu", "Pin the pages you use most."));
    const ours = list(go("setup", "School setup", "The school's name and type, and the parts of GradePath it uses."), go("look", "Badge and menu", "The school's logo and colour, and the menu everyone sees."), go("terms", "Year and terms", "The school year and the current term."), go("grading", "Assessment and grading", "How subjects are marked, and the grades."), go("roles", "Roles", "What each kind of staff can see and do."), go("plan", "GradePath plan", "What the school has and uses."));
    await find("setup")?.typeOf?.(page);
    page.append(...heading("Appearance"), window.GradePathSettings.appearance(), mine && h("h3", {}, "Just for you"), mine, ours && h("h3", {}, "For the whole school"), ours);
    if (here()) page.append(h("h3", {}, "On this computer"), h("p", {}, "This school is kept on this computer. To make a copy or put one back, open Backups in the main School Box window."));
    else page.append(h("h3", {}, "Your account"), h("p", {}, "Signed in as " + $("sb-who").textContent + "."), h("div", { className: "actions" }, h("a", { className: "button", href: "/account" }, "Password and account"), button("Sign out", () => $("sb-out").click())));
  }
  const SETTINGS = { id: "settings", label: "Settings", render: settingsPage, group: "" };
  $("sb-settings").addEventListener("click", () => show("settings", { focus: true }));

  /* ---------- search (Ctrl+K) ---------- */
  /* The record someone picked. Its page takes it once with wanted(page); anything marked data-record is then brought into view. */
  let sought = null;
  const wanted = page => { if (sought?.page !== page) return null; const it = sought; sought = null; return it; };
  async function openRecord(it) {
    sought = it; await show(it.page, { focus: true }); sought = null;
    if (it.page === "roll" && it.find) { const filter = $("sa-student-filter"), box = $("sa-student-find"); box.value = it.find; if (filter.value) { filter.value = ""; filter.dispatchEvent(new Event("change")); } else box.dispatchEvent(new Event("input")); }
    for (let i = 0; i < 20; i++) {
      const el = [...document.querySelectorAll("[data-record]")].find(e => e.dataset.record === it.id && e.getClientRects().length);
      if (el) { if (el.localName === "details") el.open = true; el.tabIndex = -1; el.focus({ preventScroll: true }); el.scrollIntoView({ block: "start" }); return; }
      await new Promise(done => setTimeout(done, 100));
    }
  }
  const KINDS = { student: "Students", staff: "Staff", guardian: "Parents and guardians", application: "Applications", class: "Classes", programme: "Programmes", course: "Courses", invoice: "Invoices and receipts", document: "Documents" };
  window.GradePathFinder({ name: "Search School Box", placeholder: "Name, number or page", hint: "Pick a page, or type a name, admission number, invoice or document number.", openers: [$("sb-find")], ready: () => items.length > 0 && !$("sb-app").hidden,
    pages: () => items.filter(shown).map(i => ({ title: i.label, about: i.group, open: () => show(i.id, { focus: true }) })),
    records: async q => school ? (await api("search", "POST", { q })).groups.map(g => ({ name: KINDS[g.kind] || g.kind, more: g.more, results: g.results.filter(r => find(r.page)).map(r => ({ ...r, open: () => openRecord(r) })) })) : [] });

  window.GradePathShell = { wanted, count, has: id => Boolean(find(id)), menu, waiting, loadLook, badge, paint };
})();
