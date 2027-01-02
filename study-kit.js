/* What the study pages share: the saved library (kept in the workspace, so it goes with the student's account and backups), the AI tutor's
   structured answers, and drawing safe SVG. Also draws the Saved items page. */
(function () {
  "use strict";
  const GP = window.GP, Kit = window.GradePathKit;
  if (!GP || !Kit) return;
  const { state, C } = GP, { h, button } = Kit;
  const KINDS = { topic: "Study notes", diagram: "Diagrams", solution: "Worked solutions", question: "Questions", past: "Past questions" };
  const saved = kind => (state.saved ||= []).filter(item => !kind || item.kind === kind), find = (kind, ref) => saved(kind).find(item => item.ref === ref);

  /* Keeps one item, or changes the one with the same kind and ref. Throws with a plain reason if it can't. */
  function keep(item) {
    const old = item.id ? saved().find(x => x.id === item.id) : item.ref ? find(item.kind, item.ref) : null;
    const [clean] = C.savedList([{ ...old, ...item, id: old?.id || item.id || C.id(), at: old?.at || Date.now() }]);
    if (!clean) throw new Error("This couldn't be saved. Give it a title.");
    if (item.data && !clean.data) throw new Error("This is too large to save. Make it shorter.");
    if (!old && saved().length >= 400) throw new Error("Your saved library is full (400 items). Remove something first.");
    const before = state.saved;
    state.saved = old ? before.map(x => x.id === old.id ? clean : x) : [clean, ...before];
    /* The whole workspace must fit the account backup (3.5 MB), so the library takes at most 1.5 MB of it. */
    if (JSON.stringify(state.saved).length > 1_500_000) { state.saved = before; throw new Error("Your saved library is full. Remove something first."); }
    if (!GP.commit()) { state.saved = before; throw new Error("This browser couldn't save it. Free some space, or download a backup in Settings."); }
    return clean;
  }
  function drop(id) { state.saved = saved().filter(x => x.id !== id); GP.commit(); }

  /* ---------- the AI tutor ---------- */
  const session = () => GP.online?.session() || {}, answers = new Map();
  const ai = {
    on: () => Boolean(session().online && session().aiConfigured), signedIn: () => Boolean(session().account),
    /* Why it can't be used now, or "" when it can. */
    why() { return !ai.on() ? "The AI tutor isn't switched on yet." : session().aiOffline ? "This needs the AI tutor on the GradePath website. This app's own helper only searches its library." : !ai.signedIn() ? "Sign in to use the AI tutor." : ""; },
    /* The same question in one visit is answered from memory, so it costs nothing. fresh asks again. */
    async ask(input, { fresh = false } = {}) {
      if (ai.why()) throw new Error(ai.why());
      const key = JSON.stringify(input) + session().account.id;
      if (!fresh && answers.has(key)) return answers.get(key);
      let response, body = {};
      try { response = await fetch("/api/tutor", { method: "POST", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(75_000), headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) }); } catch { throw new Error("The tutor didn't answer. Check your connection and try again."); }
      try { body = await response.json(); } catch { /* not JSON */ }
      if (!response.ok) throw new Error(body.error || "The tutor couldn't answer. Try again in a moment.");
      if (answers.size > 20) answers.delete(answers.keys().next().value);
      answers.set(key, body); return body;
    }
  };

  /* Drawings are made as text by the pure modules, then read as SVG, never as page HTML. */
  function drawing(text) { const el = new DOMParser().parseFromString(text, "image/svg+xml").documentElement; if (el.nodeName !== "svg") throw new Error("This picture couldn't be drawn."); return document.importNode(el, true); }
  /* Pressing a part of a drawing, by pointer or keyboard. */
  const press = (el, name, work) => { const at = event => event.target.closest?.("[" + name + "]"); el.addEventListener("click", event => { const p = at(event); if (p) work(p.getAttribute(name)); }); el.addEventListener("keydown", event => { const p = at(event); if (p && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); work(p.getAttribute(name)); } }); };
  const file = text => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "gradepath";
  /* Runs draw(asked) each time a page comes on screen. asked is what another page sent, once. */
  function page(id, draw) { let first = true; const show = () => { const section = document.getElementById(id); if (!section || section.hidden) return; const asked = GP.asked(id); if (first || asked) { const was = first; first = false; draw(asked, was); } }; GP.onPage(show); show(); }
  /* Fills a place, leaving out what is null or false: replaceChildren would print the word "null". */
  const put = (host, ...parts) => host.replaceChildren(...parts.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false && x !== ""));
  /* A Save button for a question from the bank. Its source label is kept with it, so practice is never mistaken for an official paper. */
  function questionButton(q) {
    const B = window.GradePathBank, plain = t => { const box = document.createElement("div"); box.innerHTML = B.richHtml(t || ""); return box.textContent.trim(); };
    const name = () => find("question", q.id) ? "Remove from saved" : "Save question";
    return button(name(), event => { const old = find("question", q.id); try { if (old) drop(old.id); else keep({ kind: "question", ref: q.id, title: plain(q.stem).slice(0, 160), course: q.subject, topic: q.topic, data: { stem: plain(q.stem), options: (q.options || []).map(plain), answer: q.answer, answerText: q.modelAnswer ? plain(q.modelAnswer) : "", explanation: plain(q.explanation), source: B.sourceLabel(q.source) } }); event.target.textContent = name(); GP.notify(old ? "Removed from your saved items." : "Saved. Find it under Saved items."); } catch (error) { GP.notify(error.message, "error"); } }, "st-save");
  }
  /* A link to a course's notes, shown only once the notes list says there are some. */
  let courses = null;
  function notesButton(code) {
    const tidy = t => t.toUpperCase().replace(/\s+/g, ""), link = button("Study notes", () => window.GradePathNotes.open(link.dataset.slug), "quiet"); link.hidden = true;
    courses ||= fetch("/notes/index.json").then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(r => r.courses || []).catch(() => { courses = null; return []; });
    courses.then(list => { const c = list.find(x => tidy(x.code) === tidy(code)); if (c) { link.dataset.slug = c.slug; link.hidden = false; } });
    return link;
  }
  window.GradePathStudy = { KINDS, put, questionButton, notesButton, saved, find, keep, drop, ai, drawing, press, file, page };

  /* ---------- Saved items (/saved) ---------- */
  const host = document.getElementById("saved-host");
  if (!host) return;
  let kind = "", words = "";
  const open = {
    topic: item => { const [slug, id] = item.ref.split("/"); window.GradePathNotes.open(slug, id); },
    diagram: item => GP.open("diagrams", { saved: item.id }), solution: item => GP.open("solver", { saved: item.id }), past: item => GP.open("past", { course: item.course })
  };
  function row(item) {
    const note = h("textarea", { rows: 2, maxLength: 2000, value: item.note, "aria-label": "Your note on " + item.title, placeholder: "Your own note", onchange: event => { try { keep({ ...item, note: event.target.value }); } catch (error) { GP.notify(error.message, "error"); } } });
    const q = item.kind === "question" && item.data;
    return h("li", {}, h("div", {}, h("strong", {}, item.title), h("span", { className: "help" }, [KINDS[item.kind], item.course, item.topic, item.data?.source && item.kind === "question" ? item.data.source : "", item.at ? "saved " + Kit.date(item.at) : ""].filter(Boolean).join(" · ")),
      q ? Kit.more("Show the question and answer", q.stem?.length > 160 ? h("p", {}, q.stem) : null, q.options?.length ? h("ol", { type: "A" }, q.options.map(o => h("li", {}, o))) : null, h("p", {}, h("strong", {}, "Answer: "), q.options?.[q.answer] || q.answerText || ""), q.explanation ? h("p", { className: "help" }, q.explanation) : null) : null,
      Kit.more(item.note ? "Your note" : "Add a note", note)),
    h("div", { className: "st-tools" }, open[item.kind] ? button("Open", () => open[item.kind](item)) : null, button("Remove", () => { if (!window.confirm("Remove “" + item.title + "” from your saved items?")) return; drop(item.id); list(); })));
  }
  function list() {
    const q = words.toLowerCase().trim(), all = saved(), shown = all.filter(x => (!kind || x.kind === kind) && (!q || [x.title, x.course, x.topic, x.note].join(" ").toLowerCase().includes(q)));
    const chip = (id, name, n) => h("button", { type: "button", "aria-pressed": String(kind === id), onclick: () => { kind = id; list(); } }, name + " (" + n + ")");
    if (!all.length) { host.replaceChildren(h("p", { className: "empty" }, "Nothing saved yet. Open a note, a diagram or a worked solution and press Save."), h("div", { className: "actions" }, button("Open study notes", () => GP.go("topics"), "primary"), button("Solve a problem", () => GP.go("solver")))); return; }
    const search = host.querySelector("input[type=search]"), had = document.activeElement === search;
    const box = h("input", { type: "search", value: words, placeholder: "Title, course or note", oninput: event => { words = event.target.value; list(); } });
    put(host, h("label", { className: "field" }, "Find a saved item", box), h("div", { className: "st-chips", role: "group", "aria-label": "Kind" }, chip("", "Everything", all.length), Object.entries(KINDS).filter(([id]) => saved(id).length).map(([id, name]) => chip(id, name, saved(id).length))),
      shown.length ? h("ul", { className: "st-list" }, shown.slice(0, 100).map(row)) : h("p", { className: "empty" }, "No saved item matches that."), shown.length > 100 ? h("p", { className: "help" }, "The first 100 are shown. Type a word to narrow the list.") : null);
    if (had) { box.focus(); box.setSelectionRange(words.length, words.length); }
  }
  GP.onPage(current => { if (current === "saved") list(); });
  if (!document.getElementById("saved").hidden) list();
})();
