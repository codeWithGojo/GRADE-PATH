/* Ctrl+K: one box that finds pages at once and, where there is a list to ask, records too. Used by GradePath Student (its pages and study
   notes) and School Box online (its pages and the school's records). It only shows what it is given: the server decides what a person may see. */
(function () {
  "use strict";
  if (!window.GradePathKit) return; // the shared code did not arrive (a weak network): the page works, without search
  const { h } = window.GradePathKit;
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || ""), KEYS = (mac ? "⌘" : "Ctrl") + " K";

  /* pages(): [{ title, about, open }]   records(text): Promise<[{ name, results: [{ title, about, open }], more }]>   opener: buttons that open it */
  function finder({ name, placeholder, pages, records, hint, openers = [], ready = () => true }) {
    let box = null, input, list, note, results = [], at = -1, turn = 0, timer = 0;
    const matches = (text, words) => { const s = text.toLowerCase(); return words.every(w => s.includes(w)); };
    function build() {
      input = h("input", { type: "search", id: "finder-input", autocomplete: "off", spellcheck: false, maxLength: 60, placeholder, role: "combobox", "aria-expanded": "true", "aria-controls": "finder-list", "aria-autocomplete": "list", "aria-label": name });
      list = h("div", { id: "finder-list", role: "listbox", "aria-label": "Results" }); note = h("p", { className: "finder-note help", role: "status" });
      box = h("dialog", { className: "finder", "aria-label": name },
        h("div", { className: "finder-top" }, input, h("button", { type: "button", className: "quiet", onclick: () => box.close() }, "Close")), list, note,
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
    function go(result) { box.close(); result.open(); }
    function draw(groups, message) {
      const keep = results[at]; results = [];
      list.replaceChildren(...groups.filter(g => g.results.length).map((g, n) => h("div", { role: "group", "aria-labelledby": "finder-g" + n }, h("p", { id: "finder-g" + n, className: "finder-group" }, g.name),
        g.results.map(r => { const i = results.push(r) - 1; return h("div", { role: "option", id: "finder-" + i, "aria-selected": "false", onclick: () => go(r), onpointermove: () => { if (at !== i) choose(i); } }, h("span", { className: "finder-title" }, r.title), r.about ? h("span", { className: "help" }, r.about) : null); }),
        g.more ? h("p", { className: "help finder-more" }, "More match. Type more of the name.") : null)));
      note.textContent = message; choose(results.length ? Math.max(0, results.findIndex(r => keep && r.title === keep.title && r.about === keep.about)) : -1);
    }
    function changed() {
      const text = input.value.replace(/\s+/g, " ").trim(), words = text.toLowerCase().split(" ").filter(Boolean), mine = ++turn, all = pages();
      const found = all.filter(p => matches(p.title + " " + (p.about || "") + " " + (p.words || ""), words)), own = { name: "Pages", results: found.slice(0, words.length ? 6 : all.length) };
      const said = groups => { const n = groups.reduce((sum, g) => sum + g.results.length, 0); return n ? n + (n === 1 ? " result" : " results") : "Nothing matches “" + text + "”. Check the spelling, or try fewer words."; };
      clearTimeout(timer);
      if (!records || text.length < 2) return draw([own], words.length ? (own.results.length ? said([own]) : records ? "Type at least two letters." : said([own])) : hint);
      draw([own], "Searching…");
      timer = setTimeout(async () => {
        try { const groups = [own, ...await records(text)]; if (mine === turn) draw(groups, said(groups)); }
        catch (error) { if (mine === turn) draw([own], error.message); }
      }, 200);
    }
    function open() {
      if (!ready() || document.querySelector("dialog[open]")) return;
      if (!box) build();
      results = []; at = -1; input.value = ""; box.showModal(); input.focus(); changed();
    }
    document.addEventListener("keydown", event => {
      if (event.key.toLowerCase() !== "k" || event.shiftKey || event.altKey || !(mac ? event.metaKey : event.ctrlKey) || !ready()) return;
      event.preventDefault(); box?.open ? box.close() : open();
    });
    for (const b of openers) { b.hidden = false; b.title = name + " (" + KEYS + ")"; b.setAttribute("aria-keyshortcuts", mac ? "Meta+K" : "Control+K"); b.append(h("kbd", { "aria-hidden": "true" }, KEYS)); b.addEventListener("click", open); }
    return { open };
  }
  window.GradePathFinder = finder;

  /* ---------- GradePath Student: every page in the menu, and the study notes by topic ---------- */
  const nav = document.getElementById("workspace-navigation");
  if (!nav) return;
  let topics = null;
  const loadTopics = async () => { if (topics) return topics; const r = await fetch("/notes/topics.json"); if (!r.ok) throw new Error(); topics = (await r.json()).topics; return topics; };
  const words = { waec: "wassce ssce theory mock hard questions syllabus", cbt: "jamb mock exam utme", grades: "cgpa gpa", practice: "questions quiz mistakes", library: "past questions waec neco", topics: "notes summary revision", tutor: "ai help", account: "sign in plus password", calendar: "exam dates timetable", study: "tasks revision plan", myschool: "assignments timetable results", formulas: "laws calculator" };
  finder({
    name: "Search GradePath", placeholder: "Page or study topic", hint: "Pick a page, or type a topic such as “nutrition”.",
    openers: [...document.querySelectorAll("[data-finder]")], ready: () => !document.querySelector(".shell").hidden && !document.body.classList.contains("cbt-active") && !document.querySelector("#exam .cbt-screen"),
    pages: () => [...nav.querySelectorAll("a[href^='#']")].filter(a => !a.hidden).map(a => ({ title: a.textContent.trim(), about: a.closest(".nav-group")?.querySelector(".nav-label")?.textContent, words: words[a.hash.slice(1)], open: () => a.click() })),
    records: async text => {
      let all; try { all = await loadTopics(); } catch { return []; }
      const parts = text.toLowerCase().split(" "), found = all.filter(t => matchesAll(t.title + " " + t.subject, parts));
      found.sort((a, b) => matchesAll(b.title, parts) - matchesAll(a.title, parts));
      return [{ name: "Study notes", more: found.length > 8, results: found.slice(0, 8).map(t => ({ title: t.title, about: t.subject, open: () => window.GradePathNotes.open(t.slug, t.id) })) }];
    }
  });
  function matchesAll(text, parts) { const s = text.toLowerCase(); return parts.every(p => s.includes(p)); }
})();
