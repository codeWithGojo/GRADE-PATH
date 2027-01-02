/* Study notes (/study-notes) and the formula and law sheets on the Formula library page.
   The notes are notes/<subject>.txt, turned into /notes/<subject>.json by scripts/notes.mjs. */
(function () {
  "use strict";
  const page = document.getElementById("topics"), Kit = window.GradePathKit;
  if (!page || !Kit) return;
  const { h, button } = Kit;
  const KEY = "gradepath-notes";
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

  /* ---------- loading ---------- */
  const cache = new Map();
  function load(name) {
    if (!cache.has(name)) cache.set(name, fetch("/notes/" + name + ".json").then(response => {
      if (!response.ok) throw new Error();
      return response.json();
    }).catch(() => { cache.delete(name); throw new Error("These notes couldn't be loaded. Check your connection and try again."); }));
    return cache.get(name);
  }
  /* Once one subject has been opened, the rest are fetched quietly so they can be read with no internet. */
  let kept = false;
  function keepOffline(subjects) {
    if (kept || window.GradePathBox || window.GradePathApp || navigator.connection?.saveData) return;
    kept = true;
    setTimeout(async () => { for (const s of subjects) await load(s.slug).catch(() => {}); }, 4000);
  }

  let state = { read: {}, subject: "", topic: "", view: "notes", recent: [] };
  function restore() { try { state = { ...state, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; state.read = state.read && typeof state.read === "object" ? state.read : {}; state.recent = Array.isArray(state.recent) ? state.recent.filter(r => r?.slug && r.id && r.title).slice(0, 8) : []; } catch { /* start fresh */ } }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* reading still works without saving */ } };
  const topicsOf = notes => notes.sections.flatMap(s => s.topics);
  const problem = (error, again) => h("div", { className: "notice", role: "alert" }, h("p", {}, error.message), button("Try again", again));

  /* ---------- pieces of a note ---------- */
  const pairs = (title, list, className) => list.length ? h("section", { className: "note-block " + className }, h("h3", {}, title), h("dl", {}, list.map(([a, b]) => h("div", {}, h("dt", {}, a), h("dd", {}, b))))) : null;
  const bullets = (title, list, className) => list.length ? h("section", { className: "note-block " + className }, h("h3", {}, title), h("ul", {}, list.map(text => h("li", {}, text)))) : null;
  /* University courses also carry longer explanations, worked examples, tables, practice questions and reading. */
  const details = list => list?.length ? h("section", { className: "note-block note-details" }, h("h3", {}, "Explained"), list.map(([title, text]) => h("div", {}, h("h4", {}, title), h("p", {}, text)))) : null;
  const examples = list => list?.length ? h("section", { className: "note-block" }, h("h3", {}, "Worked examples"), list.map(x => h("div", { className: "note-example" }, h("h4", {}, x.title), h("ol", {}, x.steps.map(s => h("li", {}, s))), x.answer ? h("p", {}, h("strong", {}, "Answer: "), x.answer) : null))) : null;
  const tables = list => list?.length ? h("section", { className: "note-block" }, h("h3", {}, "Compare"), list.map(x => Kit.table(x.head.map((name, i) => [name, row => row[i]]), x.rows, { caption: x.caption }))) : null;
  const parts = t => [
    details(t.details), examples(t.examples), tables(t.tables),
    pairs("Laws and principles", t.laws, "note-laws"), pairs("Formulas", t.formulas, "note-formulas"), bullets("Know by heart", t.points, "note-points"),
    pairs("Dates", t.dates, "note-dates"), pairs("Definitions", t.definitions, "note-definitions"), bullets("Common mistakes", t.mistakes, "note-mistakes"),
    pairs("Practice questions", t.practice || [], "note-practice"), bullets("Read more", t.reading || [], "note-reading")];

  /* Self-test: answers are covered until tapped. */
  function cover(root, on) {
    for (const answer of root.querySelectorAll("dd")) {
      answer.classList.toggle("is-covered", on);
      if (on) { answer.tabIndex = 0; answer.setAttribute("role", "button"); answer.setAttribute("aria-label", "Show the answer"); }
      else for (const name of ["tabindex", "role", "aria-label"]) answer.removeAttribute(name);
    }
  }
  const uncover = event => {
    const answer = event.target.closest("dd.is-covered");
    if (!answer || (event.type === "keydown" && !["Enter", " "].includes(event.key))) return;
    event.preventDefault();
    answer.classList.remove("is-covered");
    for (const name of ["role", "aria-label"]) answer.removeAttribute(name);
  };

  /* ---------- the page ---------- */
  const host = page.querySelector("#notes-host");
  let index = null, courses = [], notes = null, find = "", testing = false;
  const listed = () => [...index, ...courses], university = () => window.GP?.state?.mode === "university", take = result => { index = result.subjects; courses = result.courses || []; };

  async function start() {
    restore();
    const calm = Kit.waiting(host, "button", "head", "list");
    try { take(await load("index")); } catch (error) { host.replaceChildren(problem(error, start)); return; }
    if (!listed().some(s => s.slug === state.subject)) state.subject = university() && courses.length ? courses[0].slug : index.some(s => s.slug === "use-of-english") ? "use-of-english" : index[0].slug;
    await openSubject(state.subject); calm();
  }

  async function openSubject(slug, topicId = "") {
    if (slug !== state.subject) state.topic = "";
    state.subject = slug;
    if (topicId) { state.topic = topicId; state.view = "notes"; }
    find = "";
    try { notes = await load(slug); } catch (error) { host.replaceChildren(problem(error, () => openSubject(slug, topicId))); return; }
    if (state.subject !== slug) return; // another subject was chosen while this one loaded
    keep(); draw(); keepOffline(listed());
  }

  function draw() {
    const all = topicsOf(notes);
    if (!all.some(t => t.id === state.topic)) state.topic = (all.find(t => !state.read[t.id]) || all[0]).id;
    const done = all.filter(t => state.read[t.id]).length;
    const subject = h("select", { onchange: event => openSubject(event.target.value) }, (university() ? [["University courses", courses], ["JAMB subjects", index]] : [["JAMB subjects", index], ["University courses", courses]]).filter(([, list]) => list.length).map(([label, list]) => h("optgroup", { label }, list.map(s => h("option", { value: s.slug, selected: s.slug === state.subject }, s.name)))));
    const recent = state.recent.filter(r => r.id !== state.topic).slice(0, 4);
    const search = h("input", { type: "search", placeholder: "Word or topic", value: find, oninput: event => { find = event.target.value; drawList(); } });
    const view = (id, label) => h("button", { type: "button", "aria-pressed": String(state.view === id), onclick: () => { state.view = id; keep(); draw(); } }, label);
    host.replaceChildren(...[
      h("div", { className: "notes-bar" },
        h("label", { className: "field" }, "Subject or course", subject), h("label", { className: "field" }, "Find in " + notes.subject, search),
        h("div", { className: "level-switch", role: "group", "aria-label": "How to read" }, view("notes", "Full notes"), view("cram", "Cram sheet"))),
      recent.length ? h("div", { className: "notes-recent" }, h("span", { className: "help" }, "Recently studied"), recent.map(r => button(r.title, () => openSubject(r.slug, r.id), "quiet"))) : null,
      h("p", { className: "help notes-progress" }, h("progress", { max: all.length, value: done, "aria-label": "Topics read" }), h("span", {}, done + " of " + all.length + " topics read")),
      state.view === "cram" ? cramSheet() : h("div", { className: "notes-layout" }, h("nav", { className: "notes-list", "aria-label": notes.subject + " topics" }), h("article", { className: "card note" }))].filter(Boolean));
    if (state.view === "notes") { drawList(); drawTopic(); }
  }

  const matches = t => { const q = find.trim().toLowerCase(); return !q || JSON.stringify(t).toLowerCase().includes(q); };
  function drawList() {
    if (state.view === "cram") { drawCram(host.querySelector(".cram")); return; }
    const sections = notes.sections.map(s => [s.title, s.topics.filter(matches)]).filter(([, list]) => list.length);
    host.querySelector(".notes-list").replaceChildren(...(sections.length ? sections.map(([title, list]) => h("section", {}, h("h2", {}, title), h("ul", {}, list.map(t => h("li", {},
      h("button", { type: "button", "aria-current": t.id === state.topic ? "true" : null, onclick: () => show(t.id) }, h("span", {}, t.title), state.read[t.id] ? h("span", { className: "note-tick", title: "Read" }, "✓", h("span", { className: "sr-only" }, " read")) : null)))))) : [h("p", { className: "empty" }, "Nothing in " + notes.subject + " matches that.")]));
  }
  function show(id) {
    state.topic = id; keep(); drawList(); drawTopic();
    host.querySelector(".note").scrollIntoView({ block: "start", behavior: reduceMotion.matches ? "auto" : "smooth" });
    host.querySelector(".note h2").focus({ preventScroll: true });
  }

  /* The same topic as plain text, to keep or print anywhere. */
  function asText(t) {
    const pair = (title, list) => list?.length ? "\n" + title.toUpperCase() + "\n" + list.map(([a, b]) => "- " + a + ": " + b).join("\n") + "\n" : "", plain = (title, list) => list?.length ? "\n" + title.toUpperCase() + "\n" + list.map(x => "- " + x).join("\n") + "\n" : "";
    return notes.subject + "\n" + t.title + "\n\n" + t.summary + "\n" + pair("Explained", t.details) + (t.examples || []).map(x => "\nWORKED EXAMPLE: " + x.title + "\n" + x.steps.map((s, i) => (i + 1) + ". " + s).join("\n") + (x.answer ? "\nAnswer: " + x.answer : "") + "\n").join("")
      + (t.tables || []).map(x => "\n" + x.caption.toUpperCase() + "\n" + [x.head, ...x.rows].map(r => r.join(" | ")).join("\n") + "\n").join("") + pair("Laws and principles", t.laws) + pair("Formulas", t.formulas) + plain("Know by heart", t.points) + pair("Dates", t.dates) + pair("Definitions", t.definitions) + plain("Common mistakes", t.mistakes) + pair("Practice questions", t.practice) + plain("Read more", t.reading) + "\n" + sourceText() + "\n";
  }
  const sourceText = () => notes.course ? "Draft notes written by GradePath from the topics in the " + notes.course.source + ". They aren't your lecturer's notes, and no lecturer has checked them yet. Your own course outline comes first."
    : "Draft notes written by GradePath from the JAMB 2027 syllabus topics. A teacher hasn't checked them yet, so confirm anything you're unsure of in your textbook.";

  /* Saving a topic, with the student's own note on it, and the other tools that take it further. */
  function toolsFor(t) {
    const Study = window.GradePathStudy; if (!Study) return null;
    const ref = notes.slug + "/" + t.id, item = Study.find("topic", ref), line = Kit.status(), course = notes.course?.code || notes.subject;
    const own = h("textarea", { rows: 3, maxLength: 2000, value: item?.note || "", placeholder: "What you want to remember about this topic" });
    const pictures = window.GradePathIllustrations?.forTopic(notes.subject, t.title, t.illustrations) || [];
    const redo = () => host.querySelector(".note-tools")?.replaceWith(toolsFor(t));
    return h("section", { className: "note-block note-tools" }, h("h3", {}, "Take it further"),
      h("div", { className: "actions" },
        button(item ? "Remove from saved" : "Save this topic", event => { const now = Study.find("topic", ref); if (now?.note && !window.confirm("Remove this topic and your note from your saved items?")) return; Kit.act(line, async () => { if (now) Study.drop(now.id); else Study.keep({ kind: "topic", ref, title: t.title, course, topic: notes.subject }); setTimeout(redo, 700); }, now ? "Removed." : "Saved. Find it under Saved items.", event.currentTarget); }),
        ...pictures.map(p => button("Explore: " + p.title, () => window.GP.open("illustrations", { item: p.id }))),
        button("See it as a mind map", () => window.GP.open("diagrams", { note: t, course })), button("Solve a problem", () => window.GP.go("solver"), "quiet"),
        button("Download as text", () => window.GP.download(Study.file(t.title) + ".txt", new Blob([asText(t)], { type: "text/plain" })), "quiet")),
      h("label", { className: "field" }, "Your own note", own), h("div", { className: "actions" }, button("Save note", event => Kit.act(line, async () => { Study.keep({ kind: "topic", ref, title: t.title, course, topic: notes.subject, note: own.value }); setTimeout(redo, 700); }, "Note saved.", event.currentTarget))), line.el);
  }

  function drawTopic() {
    const all = topicsOf(notes), at = all.findIndex(t => t.id === state.topic), t = all[at], read = Boolean(state.read[t.id]);
    state.recent = [{ slug: notes.slug || state.subject, id: t.id, title: t.title }, ...state.recent.filter(r => r.id !== t.id)].slice(0, 8); keep();
    const body = h("div", { className: "note-parts", onclick: uncover, onkeydown: uncover }, parts(t));
    const test = h("button", { type: "button", "aria-pressed": String(testing), onclick: event => { testing = !testing; cover(body, testing); event.currentTarget.setAttribute("aria-pressed", String(testing)); event.currentTarget.textContent = testing ? "Show all answers" : "Cover answers and test me"; } }, testing ? "Show all answers" : "Cover answers and test me");
    host.querySelector(".note").replaceChildren(
      h("header", {}, h("p", { className: "eyebrow" }, notes.subject + " · Topic " + (at + 1) + " of " + all.length), h("h2", { tabIndex: -1 }, t.title), h("p", { className: "note-summary" }, t.summary)),
      body.querySelector("dd") ? h("div", { className: "actions" }, test) : null, body, toolsFor(t),
      h("div", { className: "actions" },
        button(read ? "Mark as not read" : "Mark as read", () => { if (read) delete state.read[t.id]; else state.read[t.id] = new Date().toISOString().slice(0, 10); keep(); draw(); }, read ? "" : "primary"),
        !notes.course && window.GradePathPractice ? button("Practise this topic", () => window.GradePathPractice.topic(notes.subject, t.title)) : null),
      h("div", { className: "note-turn" }, at ? button("← " + all[at - 1].title, () => show(all[at - 1].id), "quiet") : h("span"), at < all.length - 1 ? button(all[at + 1].title + " →", () => show(all[at + 1].id), "quiet") : null),
      h("p", { className: "help" }, sourceText(), notes.course?.takers ? " Taken by: " + notes.course.takers + "." : ""));
    if (testing) cover(body, true);
  }

  /* Everything to memorise in one subject, on one page that prints. */
  function cramSheet() { const box = h("div", { className: "cram", onclick: uncover, onkeydown: uncover }); drawCram(box); return box; }
  function drawCram(box) {
    const sections = notes.sections.map(s => [s.title, s.topics.filter(matches)]).filter(([, list]) => list.length);
    box.replaceChildren(h("div", { className: "actions" }, button("Print this sheet", () => window.print())),
      ...(sections.length ? sections.map(([title, list]) => h("section", {}, h("h2", {}, title), h("div", { className: "cram-grid" }, list.map(t => h("article", { className: "card" }, h("h3", {}, t.title),
        t.laws.length ? h("dl", {}, t.laws.map(([a, b]) => h("div", {}, h("dt", {}, a), h("dd", {}, b)))) : null,
        t.formulas.length ? h("dl", { className: "cram-formulas" }, t.formulas.map(([a, b]) => h("div", {}, h("dt", {}, a), h("dd", {}, b)))) : null,
        t.dates.length ? h("dl", {}, t.dates.map(([a, b]) => h("div", {}, h("dt", {}, a), h("dd", {}, b)))) : null,
        h("ul", {}, t.points.map(text => h("li", {}, text)))))))) : [h("p", { className: "empty" }, "Nothing in " + notes.subject + " matches that.")]));
  }

  /* The illustrations arrive with the long reading; add their buttons if a note is already open. */
  window.addEventListener("gradepath-reading", () => { const old = host.querySelector(".note-tools"), t = notes && topicsOf(notes).find(x => x.id === state.topic); if (old && t && !old.contains(document.activeElement)) old.replaceWith(toolsFor(t)); });
  let started = false;
  const visible = () => { if (page.hidden || started) return; started = true; start(); };
  new MutationObserver(visible).observe(page, { attributes: true, attributeFilter: ["hidden"] });
  visible();

  /* Other pages open the notes at a subject (and topic). */
  function openFrom(slug, topicId = "") {
    if (!started) { started = true; restore(); }
    state.view = "notes";
    window.GP.go("topics");
    load("index").then(result => { take(result); return openSubject(slug, topicId); }).catch(error => host.replaceChildren(problem(error, () => openFrom(slug, topicId))));
  }
  window.GradePathNotes = { open: openFrom };
  for (const link of document.querySelectorAll("[data-notes-subject]")) link.addEventListener("click", () => openFrom(link.dataset.notesSubject));

  /* ---------- Formula library: formulas and laws under their topics ---------- */
  const formulas = document.getElementById("formulas"), sheet = document.getElementById("formula-sheet"), calculators = document.getElementById("formula-calculators"), tabs = document.getElementById("formula-views");
  let list = null, chosen = GP.chosen("subject") || "physics", mode = ["laws", "calculators"].includes(GP.chosen("view")) ? GP.chosen("view") : "formulas", topic = GP.chosen("topic"), wanted = "";
  const remember = () => GP.choose("formulas", { view: mode === "formulas" ? "" : mode, ...(mode === "calculators" ? {} : { subject: chosen, topic }) });
  function setMode(next) {
    mode = next;
    for (const b of tabs.children) b.setAttribute("aria-pressed", String(b.dataset.view === mode));
    calculators.hidden = mode !== "calculators"; sheet.hidden = !calculators.hidden;
    if (sheet.hidden) remember(); else drawSheet();
  }
  async function drawSheet() {
    const want = mode;
    try {
      list ||= (await load("index")).subjects;
      const options = list.filter(s => s[want]).sort((a, b) => b[want] - a[want]);
      if (!options.some(s => s.slug === chosen)) chosen = options[0].slug;
      const slug = chosen, data = await load(slug);
      if (mode !== want || chosen !== slug) return;
      const holds = t => !wanted || [t.title, ...t[want].flat()].join(" ").toLowerCase().includes(wanted);
      const all = topicsOf(data).filter(t => t[want].length);
      const listed = h("nav", { className: "notes-list", "aria-label": data.subject + " topics" }), page = h("article", { className: "card note" });
      /* One topic at a time, with the list beside it, as in the study notes. */
      const drawTopics = () => {
        const sections = data.sections.map(s => [s.title, s.topics.filter(t => t[want].length && holds(t))]).filter(([, topics]) => topics.length);
        listed.replaceChildren(...(sections.length ? sections.map(([title, topics]) => h("section", {}, h("h2", {}, title), h("ul", {}, topics.map(t => h("li", {}, h("button", { type: "button", "aria-current": t.id === topic ? "true" : null, onclick: () => turn(t.id) }, h("span", {}, t.title))))))) : [h("p", { className: "empty" }, "Nothing in " + data.subject + " matches that.")]));
      };
      const drawPage = () => {
        const at = all.findIndex(t => t.id === topic), t = all[at];
        page.replaceChildren(h("header", {}, h("p", { className: "eyebrow" }, data.subject + " · Topic " + (at + 1) + " of " + all.length), h("h2", { tabIndex: -1 }, t.title)),
          h("dl", { className: want === "formulas" ? "note-formulas" : "note-laws" }, t[want].map(([a, b]) => h("div", {}, h("dt", {}, a), h("dd", {}, b)))),
          h("div", { className: "actions" }, button("Read the notes", () => openFrom(slug, t.id))),
          h("div", { className: "note-turn" }, at ? button("← " + all[at - 1].title, () => turn(all[at - 1].id), "quiet") : h("span"), at < all.length - 1 ? button(all[at + 1].title + " →", () => turn(all[at + 1].id), "quiet") : null),
          h("p", { className: "help" }, "Drafts written by GradePath. A teacher hasn't checked them yet."));
      };
      const turn = id => { topic = id; remember(); drawTopics(); drawPage(); page.scrollIntoView({ block: "start", behavior: reduceMotion.matches ? "auto" : "smooth" }); page.querySelector("h2").focus({ preventScroll: true }); };
      if (!all.some(t => t.id === topic)) topic = all[0].id;
      sheet.replaceChildren(h("div", { className: "notes-bar" },
        h("label", { className: "field" }, "Subject", h("select", { onchange: event => { chosen = event.target.value; topic = ""; wanted = ""; drawSheet(); } }, options.map(s => h("option", { value: s.slug, selected: s.slug === chosen }, s.name)))),
        h("label", { className: "field" }, "Find in " + data.subject, h("input", { type: "search", placeholder: "Formula, law or topic", value: wanted, oninput: event => { wanted = event.target.value.trim().toLowerCase(); drawTopics(); } }))),
      h("div", { className: "notes-layout" }, listed, page));
      remember(); drawTopics(); drawPage();
    } catch (error) { sheet.replaceChildren(problem(error, drawSheet)); }
  }
  if (formulas && sheet) {
    for (const [id, label] of [["formulas", "Formulas"], ["laws", "Laws and principles"], ["calculators", "Calculators"]]) tabs.append(h("button", { type: "button", "data-view": id, onclick: () => setMode(id) }, label));
    let shown = false;
    const open = () => { if (formulas.hidden || shown) return; shown = true; setMode(mode); };
    new MutationObserver(open).observe(formulas, { attributes: true, attributeFilter: ["hidden"] });
    open();
  }
})();
