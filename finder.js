/* Ctrl+K: one box that finds pages at once and, where there is a list to ask, records too. Used by GradePath Student (its pages and study
   notes) and School Box online (its pages and the school's records). It only shows what it is given: the server decides what a person may see. */
(function () {
  "use strict";
  if (!window.GradePathKit) return; // the shared code did not arrive (a weak network): the page works, without search
  const { h } = window.GradePathKit;
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || ""), KEYS = (mac ? "⌘" : "Ctrl") + " K";

  /* pages(): [{ title, about, open }]   records(text): Promise<[{ name, results: [{ title, about, open }], more }]>   opener: buttons that open it */
  function finder({ name, placeholder, pages, records, hint, openers = [], ready = () => true, filters = [], recent, forget, used, ranked = false }) {
    let box = null, input, list, note, results = [], at = -1, turn = 0, timer = 0, picked = {};
    const matches = (text, words) => { const s = text.toLowerCase(); return words.every(w => s.includes(w)); };
    function build() {
      input = h("input", { type: "search", id: "finder-input", autocomplete: "off", spellcheck: false, maxLength: 60, placeholder, role: "combobox", "aria-expanded": "true", "aria-controls": "finder-list", "aria-autocomplete": "list", "aria-label": name });
      list = h("div", { id: "finder-list", role: "listbox", "aria-label": "Results" }); note = h("p", { className: "finder-note help", role: "status" });
      box = h("dialog", { className: "finder", "aria-label": name },
        h("div", { className: "finder-top" }, input, h("button", { type: "button", className: "quiet", onclick: () => box.close() }, "Close")), filters.length ? h("div", { className: "finder-filters" }) : null, list, note,
        h("p", { className: "finder-keys help", "aria-hidden": "true" }, "↑ ↓ to choose · Enter to open · Esc to close"));
      input.addEventListener("input", changed);
      input.addEventListener("keydown", event => {
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (step && results.length) { event.preventDefault(); choose((at + step + results.length) % results.length); }
        else if (event.key === "Escape") { event.preventDefault(); box.close(); } // a search field would only empty itself
        else if (event.key === "Enter") { event.preventDefault(); if (results[at]) go(results[at]); }
      });
      box.addEventListener("click", event => { if (event.target === box) box.close(); }); // a click outside the box
      box.addEventListener("close", () => { turn++; clearTimeout(timer); });
      document.body.append(box);
    }
    function choose(n) {
      at = n;
      [...list.querySelectorAll("[role=option]")].forEach((el, i) => { el.setAttribute("aria-selected", String(i === n)); if (i === n) el.scrollIntoView({ block: "nearest" }); });
      n >= 0 ? input.setAttribute("aria-activedescendant", "finder-" + n) : input.removeAttribute("aria-activedescendant");
    }
    function go(result) { if (used && input.value.trim()) used(input.value); box.close(); result.open(); }
    /* Choices that narrow the search, drawn again when one of them changes what the others offer. */
    function drawFilters() {
      const row = box.querySelector(".finder-filters"); if (!row) return;
      row.replaceChildren(...filters.filter(f => !f.when || f.when(picked)).map(f => h("label", {}, f.label + " ", h("select", { onchange: event => { picked[f.id] = event.target.value; for (const x of filters) if (x.when && !x.when(picked)) delete picked[x.id]; drawFilters(); changed(); } }, f.options().map(([v, t]) => h("option", { value: v, selected: v === (picked[f.id] || "") }, t))))));
    }
    const search = text => { input.value = text; input.focus(); changed(); };
    function start() {
      const past = recent?.() || []; if (!past.length) return;
      list.prepend(h("div", { className: "finder-recent" }, h("p", { className: "finder-group" }, "Recent searches"), h("div", { className: "st-chips" }, past.map(t => h("button", { type: "button", onclick: () => search(t) }, t)), h("button", { type: "button", className: "quiet", onclick: () => { forget(); changed(); } }, "Clear history"))));
    }
    function draw(groups, message) {
      const keep = results[at]; results = [];
      list.replaceChildren(...groups.filter(g => g.results.length).map((g, n) => h("div", { role: "group", "aria-labelledby": "finder-g" + n }, h("p", { id: "finder-g" + n, className: "finder-group" }, g.name),
        g.results.map(r => { const i = results.push(r) - 1; return h("div", { role: "option", id: "finder-" + i, "aria-selected": "false", onclick: () => go(r), onpointermove: () => { if (at !== i) choose(i); } }, h("span", { className: "finder-title" }, r.title), r.about ? h("span", { className: "help" }, r.about) : null); }),
        g.more ? h("p", { className: "help finder-more" }, ranked ? "More match. Type another word, or choose where to look." : "More match. Type more of the name.") : null)));
      note.textContent = message; choose(results.length ? Math.max(0, results.findIndex(r => keep && r.title === keep.title && r.about === keep.about)) : -1);
    }
    function changed() {
      const text = input.value.replace(/\s+/g, " ").trim(), words = text.toLowerCase().split(" ").filter(Boolean), mine = ++turn, all = pages();
      const found = all.filter(p => matches(p.title + " " + (p.about || "") + " " + (p.words || ""), words)), own = { name: "Pages", results: found.slice(0, words.length ? 6 : all.length) };
      const said = groups => { const n = groups.reduce((sum, g) => sum + g.results.length, 0); return n ? n + (n === 1 ? " result" : " results") : "Nothing matches “" + text + "”. Check the spelling, or try fewer words."; };
      clearTimeout(timer);
      if (!records || text.length < 2) { draw([own], words.length ? (own.results.length ? said([own]) : records ? "Type at least two letters." : said([own])) : hint); if (!words.length) start(); return; }
      draw([own], "Searching…"); // never leave the last list up: a quick tap or Enter would open something they did not search for
      timer = setTimeout(async () => {
        try { const more = await records(text, picked), groups = ranked ? more : [own, ...more]; if (mine !== turn) return;
          draw(groups, ranked && more.total ? more.total + (more.total === 1 ? " result" : " results") : said(groups));
          if (more.better) list.append(h("p", { className: "finder-group" }, "Did you mean ", h("button", { type: "button", onclick: () => search(more.better) }, more.better), "?"));
          else if (ranked && !results.length && (picked.cat || picked.uni)) list.append(h("p", {}, h("button", { type: "button", onclick: () => { picked = {}; drawFilters(); changed(); } }, "Look everywhere instead"))); }
        catch (error) { if (mine === turn) draw([own], error.message); }
      }, 200);
    }
    function open() {
      if (!ready() || document.querySelector("dialog[open]")) return;
      if (!box) build();
      results = []; at = -1; input.value = ""; picked = {}; drawFilters(); box.showModal(); input.focus(); changed();
    }
    document.addEventListener("keydown", event => {
      if (event.key.toLowerCase() !== "k" || event.shiftKey || event.altKey || !(mac ? event.metaKey : event.ctrlKey) || !ready()) return;
      event.preventDefault(); box?.open ? box.close() : open();
    });
    for (const b of openers) { b.hidden = false; b.title = name + " (" + KEYS + ")"; b.setAttribute("aria-keyshortcuts", mac ? "Meta+K" : "Control+K"); b.append(h("kbd", { "aria-hidden": "true" }, KEYS)); b.addEventListener("click", open); }
    return { open };
  }
  window.GradePathFinder = finder;

  /* ---------- GradePath Student: pages, courses, notes, questions, illustrations, past questions, funding and saved items ---------- */
  const nav = document.getElementById("workspace-navigation"), Search = window.GradePathSearch, GP = window.GP;
  if (!nav || !Search || !GP) return;
  const words = { waec: "wassce ssce theory mock hard questions syllabus", cbt: "jamb mock exam utme challenge", grades: "cgpa gpa", practice: "questions quiz mistakes", library: "past questions waec neco jamb", topics: "notes summary revision cram course university", tutor: "ai help", account: "sign in plus password", calendar: "exam dates timetable", study: "tasks revision plan", myschool: "assignments timetable results", formulas: "laws calculator",
    roadmap: "courses curriculum units prerequisites graduation university programme", past: "past questions lecturer repeated topics", solver: "maths equation solve steps homework", diagrams: "flowchart mind map draw concept", illustrations: "simulation animation interactive", saved: "bookmarks library" };
  const KEY = "gradepath-searches", recent = () => { try { const list = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(list) ? list.filter(x => typeof x === "string").slice(0, 8) : []; } catch { return []; } }, store = list => { try { list.length ? localStorage.setItem(KEY, JSON.stringify(list)) : localStorage.removeItem(KEY); } catch { /* search still works */ } };
  const pages = () => [...nav.querySelectorAll("a[href^='#']")].filter(a => !a.hidden).map(a => ({ title: a.firstChild.textContent.trim(), about: a.closest(".nav-group")?.querySelector(".nav-label")?.textContent, words: words[a.hash.slice(1)], cat: "pages", open: () => a.click() }));

  /* What doesn't change while the page is open is prepared once. The course list comes with the long reading, so it is asked for here. */
  let fixed = null, fixedCourses = false, banked = 0, bank = [];
  async function gather() {
    if (!window.GradePathCourses) { GP.loadReading(); await new Promise(done => { window.addEventListener("gradepath-reading", done, { once: true }); setTimeout(done, 4000); }); }
    const R = window.GradePathCourses;
    if (!fixed || !fixedCourses && R) {
      let topics = []; try { const r = await fetch("/notes/topics.json"); if (r.ok) topics = (await r.json()).topics; } catch { /* the rest still works */ }
      const list = topics.map(t => ({ title: t.title, about: t.subject, words: t.course ? "university course cram notes " + t.course : "jamb notes", cat: "notes", open: () => window.GradePathNotes.open(t.slug, t.id) }));
      for (const [slug, subject] of new Map(topics.map(t => [t.slug, t.subject]))) list.push({ title: subject, about: "All its study notes", words: "notes subject jamb", cat: "notes", open: () => window.GradePathNotes.open(slug) });
      if (R) { const names = Object.fromEntries(R.universities.map(u => [u.id, u.name])), programme = slug => () => GP.open("roadmap", { slug });
        for (const p of R.list()) list.push({ title: p.name, about: names[p.university] + " · Faculty of " + p.faculty + " · " + p.department, words: "programme degree department faculty courses university roadmap", cat: "courses", uni: p.university, open: programme(p.slug) });
        for (const c of R.search()) list.push({ title: c.code + " " + c.title, about: c.level + " level · " + names[c.university] + (c.about ? " · " + c.about : ""), cat: "courses", uni: c.university, open: () => GP.open("roadmap", { slug: c.programme, level: String(c.level) }) }); }
      for (const x of window.GradePathIllustrations?.list || []) list.push({ title: x.title, about: "Illustration · " + x.subject, words: x.words, cat: "tools", open: () => GP.open("illustrations", { item: x.id }) });
      for (const t of window.GradePathDiagrams?.TEMPLATES || []) list.push({ title: t.name, about: "Diagram · " + t.course, words: "diagram flowchart", cat: "tools", open: () => GP.open("diagrams", { outline: t.text, type: t.type, source: "example", course: t.course }) });
      for (const l of Search.LINKS) list.push({ ...l, about: l.about + " · opens " + new URL(l.url).hostname, cat: "money", open: () => window.open(l.url, "_blank", "noopener") });
      fixed = topics.length ? Search.prepare(list) : null; fixedCourses = Boolean(R); if (!fixed) return Search.prepare(list);
    }
    return fixed;
  }
  function questions() {
    const all = window.GradePathBankStore?.questions || [];
    if (all.length !== banked) { banked = all.length; bank = Search.prepare(all.filter(q => q.review?.status !== "retired").map(q => ({ title: q.stem.replace(/<[^>]+>|\\\(|\\\)|\$/g, "").slice(0, 140), about: [q.subject, q.topic, q.source?.exam || q.exam].filter(Boolean).join(" · "), cat: "questions", open: () => window.GradePathLibrary.show(q.id) }))); }
    return bank;
  }
  const own = () => Search.prepare((GP.state.saved || []).map(x => ({ title: x.title, about: [window.GradePathStudy.KINDS[x.kind], x.course, x.topic].filter(Boolean).join(" · "), words: x.note.slice(0, 300), cat: x.kind === "past" ? "past" : "saved", open: () => x.kind === "past" ? GP.open("past", { course: x.course }) : (GP.go("saved")) })));
  const universities = () => window.GradePathCourses?.universities.map(u => [u.id, u.name]) || [["nuc", "National minimum (NUC)"], ["ui", "University of Ibadan"]];
  finder({
    name: "Search GradePath", placeholder: "Course, topic, question or page", hint: "Try a course code such as CSC 301, a topic such as “nutrition”, or “scholarship”.",
    openers: [...document.querySelectorAll("[data-finder]")], ready: () => !document.querySelector(".shell").hidden && !document.body.classList.contains("cbt-active") && !document.querySelector("#exam .cbt-screen"),
    filters: [{ id: "cat", label: "Look in", options: () => [["", "Everything"], ...Object.entries(Search.CATEGORIES)] }, { id: "uni", label: "University", options: () => [["", "Any university"], ...universities()], when: v => !v.cat || v.cat === "courses" }],
    recent, forget: () => store([]), used: text => store(Search.remember(recent(), text)), pages, ranked: true,
    records: async (text, chosen) => {
      const index = [...(chosen.uni ? [] : Search.prepare(pages())), ...await gather(), ...questions(), ...own()], found = Search.search(index, text, chosen), groups = found.groups.map(g => ({ name: g.name + (g.all > g.results.length ? " (" + g.all + ")" : ""), results: g.results, more: g.all > g.results.length, cat: g.cat }));
      const better = found.total ? "" : Search.suggest(index, text);
      return Object.assign(groups, { total: found.total, better: better && Search.search(index, better, chosen).total ? better : "" });
    }
  });
})();
