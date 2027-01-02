/* WAEC practice screens. The rules live in waec-core.js, the question maker in waec-generate.js and the timed session in cbt.js;
   this file draws, keeps work on this device and saves results to the account when someone is signed in. docs/WAEC.md. */
(function () {
  "use strict";
  const Core = window.GradePathWaecCore, Generate = window.GradePathWaecGenerate, CBT = window.GradePathCBT, Bank = window.GradePathBank, Kit = window.GradePathKit;
  const page = document.getElementById("waec"), host = document.getElementById("waec-centre");
  if (!host || !Core || !Generate || !Kit || !window.GP) return;
  const { h, button, stats, table, tag, date } = Kit;
  const memory = new Map();
  const store = (() => { try { localStorage.setItem("gp-probe", "1"); localStorage.removeItem("gp-probe"); return localStorage; } catch { return { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) }; } })();
  const read = (key, other) => { try { return JSON.parse(store.getItem(key)) ?? other; } catch { return other; } }, write = (key, value) => { try { store.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
  const rich = (name, text, className = "") => { const el = h(name, { className }); el.innerHTML = Bank.richHtml(String(text ?? "")).replace(/\n/g, "<br>"); return el; };
  const choice = (list, value = "") => list.map(([v, t]) => h("option", { value: v, selected: String(v) === String(value) }, t));
  const minutesText = m => m >= 60 ? Math.floor(m / 60) + (m >= 120 ? " hours" : " hour") + (m % 60 ? " " + m % 60 + " minutes" : "") : m + " minutes";
  const mark = n => n + (n === 1 ? " mark" : " marks");

  /* ---------- subjects and questions ---------- */
  const PREFS = Core.KEY + "-subject", packs = new Map();
  let index = null, current = null, tabs = null, openTab = "mock", preset = null;
  async function get(path) {
    let r; try { r = await fetch(path); } catch { throw new Error("No connection, and this subject isn't saved on your device yet. Connect once to open it."); }
    if (!r.ok) throw Object.assign(new Error("Couldn't load this. Try again."), { status: r.status });
    return r.json();
  }
  /* A subject's syllabus, the published questions, and the study facts when those are switched on. */
  function loadSubject(slug) {
    if (!packs.has(slug)) packs.set(slug, (async () => {
      const pack = await get("/waec/" + slug + ".json"), out = { ...pack, published: [], ai: false };
      try {
        let after = ""; for (let turn = 0; turn < 10; turn++) { const part = await get("/api/waec/bank?subject=" + slug + (after ? "&after=" + encodeURIComponent(after) : "")); out.published.push(...part.questions); out.ai = part.ai; if (!(after = part.next)) break; }
      } catch { out.late = true; /* the syllabus still works; published questions come back with the connection */ }
      return out;
    })().catch(error => { packs.delete(slug); throw error; }));
    return packs.get(slug);
  }
  const topicName = code => current.subject.topics.find(t => t.code === code)?.title || code;

  /* ---------- results on this device and in the account ---------- */
  let owner = store.getItem(Core.KEY + "-owner") || "", signedIn = false, syncing = false;
  const listKey = () => Core.KEY + "-attempts" + (owner ? ":" + owner : ""), attempts = () => read(listKey(), []);
  const keep = list => write(listKey(), list.sort((a, b) => b.submittedAt - a.submittedAt).slice(0, 200));
  async function sync() {
    if (!signedIn || syncing) return;
    syncing = true; const mine = owner;
    try {
      const waiting = attempts().filter(a => !a.synced).slice(0, 50);
      if (waiting.length) { const { saved } = await Kit.api("/waec/attempts", "POST", { attempts: waiting }); if (mine === owner) keep(attempts().map(a => { const sent = waiting.find(w => w.id === a.id); return saved.includes(a.id) && sent && sent.got === a.got ? { ...a, synced: true } : a; })); }
      const { attempts: remote } = await Kit.api("/waec/attempts"); if (mine !== owner) return;
      const here = new Map(attempts().map(a => [a.id, a])); let fresh = false;
      for (const a of remote) if (!here.has(a.id)) { here.set(a.id, { ...a, synced: true }); fresh = true; }
      if (fresh) { keep([...here.values()]); if (!playing && !shown && tabs?.current() === "progress") tabs.reload(); }
    } catch { /* kept on this device; tried again next time */ } finally { syncing = false; }
  }
  window.addEventListener("gradepath-session", event => {
    const s = event.detail || {}, next = s.account?.id || (s.online ? "" : owner), was = owner; signedIn = Boolean(s.account); owner = next;
    if (next) store.setItem(Core.KEY + "-owner", next); else store.removeItem(Core.KEY + "-owner");
    if (was !== next && !playing && !shown && tabs) tabs.reload();
    sync();
  });

  /* ---------- the exam ---------- */
  let session = null, paper = null, timer = 0, saver = 0, playing = false, shown = null, main = null, side = null, clock = null, savedLine = null, tabBar = null;
  const questionNow = () => { const { s, i } = session.current; return paper.sections[s].questions[i]; };
  const persist = () => { let ok = true; try { Core.save(store, session, paper); } catch { ok = false; } if (savedLine) { savedLine.textContent = ok ? "Saved" : "Not saved: storage full"; savedLine.dataset.state = ok ? "ok" : "error"; } };
  function begin(made, { mode, label, minutes, untimed = false, explain = false }) {
    const quota = GP.useQuota(mode === "mock" ? "mock" : "set"); if (!quota.allowed) throw new Error(quota.message);
    paper = made; session = Object.assign(Core.start(made, { minutes: untimed ? 600 : minutes, mode, label }), { untimed, explain, told: {} });
    play();
  }
  function play() { playing = true; shown = null; document.body.classList.add("cbt-active"); persist(); frame(); drawQuestion(); clearInterval(timer); timer = setInterval(beat, 1000); }
  function beat() {
    if (!session) return clearInterval(timer);
    session = CBT.tick(session); if (session.submitted) return finish();
    if (Math.floor(session.remainingMs / 1000) % 5 === 0) persist(); drawClock();
  }
  const drawClock = () => { if (session.untimed) return; const left = CBT.remaining(session); clock.textContent = CBT.formatTime(left); clock.dataset.low = String(left < 300_000); };
  function move(next) { session = next; persist(); if (session.submitted) return finish(); drawQuestion(); main.focus({ preventScroll: true }); if (main.getBoundingClientRect().top < 0) main.scrollIntoView({ block: "start" }); }
  function frame() {
    clock = h("span", { className: "cbt-timer", role: "timer", "aria-label": "Time remaining", hidden: session.untimed }); savedLine = h("span", { className: "cbt-save", "aria-live": "polite" }, "Saved");
    tabBar = h("div", { className: "cbt-tabs", role: "group", "aria-label": "Sections" }); main = h("article", { className: "cbt-question", tabIndex: -1 }); side = h("div", { className: "cbt-grid", role: "group", "aria-label": "Question grid" });
    const sum = h("input", { inputMode: "decimal", autocomplete: "off", placeholder: "e.g. (12+8)/4", "aria-label": "Expression" }), out = h("output", { "aria-live": "polite" });
    const calc = h("details", { className: "cbt-calc" }, h("summary", {}, "Calculator"), h("form", { onsubmit: e => { e.preventDefault(); try { out.textContent = String(CBT.calculate(sum.value)); } catch (error) { out.textContent = error.message || "Check the sum."; } } }, sum, h("button", { type: "submit" }, "=")), out);
    host.replaceChildren(h("section", { className: "cbt-screen", "aria-label": session.label },
      h("header", { className: "cbt-bar" }, tabBar, h("div", { className: "cbt-bar-end" }, savedLine, clock)),
      h("div", { className: "cbt-main" }, main, h("aside", { className: "cbt-side" }, side, h("p", { className: "cbt-legend" }, h("span", { className: "dot answered" }), "Answered ", h("span", { className: "dot flagged" }), "Flagged"), calc)),
      h("footer", { className: "cbt-foot" }, button("Previous", () => move(CBT.step(session, -1))), button("Flag", () => move(CBT.toggleFlag(session))), button("Next", () => move(CBT.step(session, 1))), h("button", { type: "button", className: "primary", id: "cbt-submit", onclick: ask }, session.explain ? "Finish" : "Submit")),
      h("p", { className: "help" }, button("Leave and finish later", () => { persist(); stop(); draw(); }, "quiet"))));
  }
  function stop() { clearInterval(timer); clearTimeout(saver); playing = false; session = null; paper = null; document.body.classList.remove("cbt-active"); }
  const labels = q => h("span", { className: "source-label" }, Core.SOURCES[q.source] || Core.SOURCES.original), checked = q => h("span", { className: "review-label" }, q.year ? q.year + " · " : "", Core.REVIEW[q.review] || Core.REVIEW.unreviewed);
  const passage = q => q.passage ? h("details", { className: "cbt-passage", open: true }, h("summary", {}, "Read this first"), rich("p", q.passage)) : null;

  function drawQuestion() {
    const { s, i } = session.current, section = paper.sections[s], q = section.questions[i], given = session.answers[q.id], told = session.explain && session.told[q.id];
    tabBar.replaceChildren(...paper.sections.map((x, n) => h("button", { type: "button", "aria-pressed": String(n === s), onclick: () => move(CBT.goTo(session, n, 0)) }, x.name)));
    main.replaceChildren(...[h("p", { className: "cbt-meta" }, section.name + " · Question " + (i + 1) + " of " + section.questions.length, h("span", {}, mark(section.each)), h("span", {}, Core.LEVELS[q.level]), labels(q), checked(q)),
      i === 0 && section.answer < section.questions.length ? h("p", { className: "help" }, "Answer " + section.answer + " of the " + section.questions.length + " questions here. If you do more, your best " + section.answer + " count.") : null,
      passage(q), rich("p", q.stem, "cbt-stem"), q.type === "objective" ? options(q, given, told) : written(q, given, told), told && q.type === "objective" ? why(q, given) : null].filter(Boolean));
    side.replaceChildren(...section.questions.map((x, n) => { const done = Core.answered(session.answers[x.id]), flag = session.flags[x.id]; return h("button", { type: "button", className: [done && "answered", flag && "flagged", n === i && "current"].filter(Boolean).join(" "), "aria-label": "Question " + (n + 1) + (done ? ", answered" : "") + (flag ? ", flagged" : ""), "aria-current": n === i ? "true" : undefined, onclick: () => move(CBT.goTo(session, s, n)) }, String(n + 1)); }));
    drawClock();
  }
  function choose(letter) {
    const q = questionNow(); if (q.type !== "objective" || session.told[q.id]) return;
    session = CBT.answer(session, letter); if (session.submitted) return finish(); if (session.explain) session.told[q.id] = true; persist(); drawQuestion(); main.querySelector('[aria-checked="true"]')?.focus({ preventScroll: true });
  }
  const options = (q, given, told) => h("div", { className: "cbt-options", role: "radiogroup", "aria-label": "Options" }, Core.LETTERS.map(l => h("button", { type: "button", role: "radio", className: "cbt-option", "aria-checked": String(given === l), "aria-disabled": told ? "true" : undefined, "data-mark": told ? l === q.answer ? "right" : l === given ? "wrong" : undefined : undefined, onclick: () => choose(l) }, h("span", { className: "cbt-letter" }, l), rich("span", q.options[l]))));
  function written(q, given, told) {
    const answers = Array.isArray(given) ? given : [];
    return h("div", { className: "waec-parts" }, q.parts.map((p, n) => {
      const box = h("textarea", { rows: Math.min(12, 3 + Math.round(p.marks)), maxLength: 6000, value: answers[n] || "", placeholder: q.style === "essay" ? "Write your answer" : "Write your answer. Show your working.", readOnly: Boolean(told) });
      box.addEventListener("input", () => { const all = q.parts.map((_, k) => (Array.isArray(session.answers[q.id]) ? session.answers[q.id][k] : "") || ""); all[n] = box.value; session = CBT.answer(session, all); if (session.submitted) return finish(); savedLine.textContent = "Saving…"; clearTimeout(saver); saver = setTimeout(persist, 600); });
      return h("label", { className: "field" }, h("span", { className: "waec-prompt" }, p.label ? p.label + " " : "", rich("span", p.prompt), h("span", { className: "help" }, " " + mark(p.marks))), box);
    }), session.explain ? told ? marking(q, Core.markTheory(q, answers), { open: true }) : button("Check my answer", () => { session.told[q.id] = true; persist(); drawQuestion(); }) : null);
  }
  const why = (q, given) => h("div", { className: "cbt-why", role: "status" }, h("p", {}, h("strong", {}, given === q.answer ? "Correct." : given ? "Not quite. The answer is " + q.answer + "." : "The answer is " + q.answer + ".")), rich("p", q.explanation), extras(q));
  const extras = q => [q.mistakes?.length ? h("div", {}, h("strong", {}, "Common mistakes"), h("ul", {}, q.mistakes.map(m => rich("li", m)))) : null, q.alternative ? h("div", {}, h("strong", {}, "Another way"), rich("p", q.alternative)) : null, h("p", { className: "help" }, "Syllabus topic: " + topicName(q.topic)), report(q)];

  /* Asks before handing in, and says what is still empty. */
  function ask() {
    const left = paper.sections.map(s => ({ name: s.name, need: s.answer, done: s.questions.filter(q => Core.answered(session.answers[q.id])).length })), missing = left.filter(s => s.done < s.need), flags = Object.values(session.flags).filter(Boolean).length;
    const box = h("dialog", { className: "pc-dialog", "aria-label": "Submit this paper" }, h("h2", {}, session.explain ? "Finish this set?" : "Submit your paper?"),
      h("ul", {}, left.map(s => h("li", {}, s.name + ": " + s.done + " of " + s.need + " answered"))), flags ? h("p", {}, "You flagged " + flags + (flags === 1 ? " question." : " questions.")) : null, missing.length && !session.explain ? h("p", {}, "Unanswered questions score nothing. You still have time to go back.") : null,
      h("div", { className: "actions" }, h("button", { type: "button", className: "primary", onclick: () => { box.close(); if (session) { session = CBT.submit(session); finish(); } } }, session.explain ? "Finish" : "Submit now"), button("Keep working", () => box.close())));
    box.addEventListener("close", () => box.remove()); document.body.append(box); box.showModal();
  }
  function finish() {
    document.querySelectorAll("dialog.pc-dialog[open]").forEach(d => d.close());
    shown = { subject: current.subject.slug, paper, session, marks: {} }; const done = shown; stop(); Core.clear(store); shown = done; tally(); result();
  }
  /* Works out the score again after any change to the marks, and saves it once under the paper's own id. */
  function tally() {
    shown.result = Core.markPaper(shown.paper, shown.session, shown.marks);
    const a = Core.record(shown.paper, shown.session, shown.result, { subject: shown.subject, mode: shown.session.mode, label: shown.session.label });
    keep([{ ...a, synced: false }, ...attempts().filter(x => x.id !== a.id)]); write(Core.KEY + "-last", { ...shown, result: undefined, owner }); clearTimeout(saver); saver = setTimeout(sync, 1500);
  }

  /* ---------- the result ---------- */
  /* One theory answer against its marking points. A student can correct the estimate, and ask the AI marker when it is on. */
  function marking(q, m, { open = false, change } = {}) {
    const by = { keywords: "Estimated from the words and figures in your answer. Check each point yourself.", you: "You corrected these marks.", ai: "Marked by AI." }[m.by], line = Kit.status();
    const box = h("div", { className: "waec-marking" }, h("p", {}, h("strong", {}, m.got + " of " + mark(m.marks)), " · " + by), h("p", { className: "help" }, Core.ESTIMATE),
      m.parts.map((p, i) => h("section", {}, h("h4", {}, p.label ? p.label + " " : "", rich("span", p.prompt), h("span", { className: "help" }, " " + p.got + " of " + p.marks)),
        change ? h("p", { className: "waec-answer" }, p.answer?.trim() || "You left this empty.") : null,
        h("ul", { className: "waec-points" }, p.points.map((x, j) => { const text = [rich("span", x.text), h("span", { className: "help" }, " " + x.got + " of " + mark(x.marks) + (x.reason ? ". " + x.reason : ""))]; return h("li", { "data-got": x.got >= x.marks ? "all" : x.got ? "some" : "none" }, change ? h("label", { className: "check" }, h("input", { type: "checkbox", checked: x.got >= x.marks, onchange: e => change(i, j, e.target.checked) }), h("span", {}, text)) : text); })),
        p.notes.map(n => h("p", { className: "help" }, n)), h("details", { open }, h("summary", {}, "Model answer"), rich("p", p.model)))), m.overall ? h("p", {}, m.overall) : null, line.el);
    return box;
  }
  function theoryReview(q, given) {
    const slot = h("div"), line = Kit.status(), answers = q.parts.map((_, i) => (Array.isArray(given) ? given[i] : "") || "");
    const redraw = () => {
      const m = shown.marks[q.id] || Core.markTheory(q, answers);
      const change = (i, j, yes) => { const next = structuredClone(m), x = next.parts[i].points[j]; x.got = yes ? x.marks : 0; next.parts[i].got = next.parts[i].points.reduce((s, y) => s + y.got, 0); next.got = Core.half(next.parts.reduce((s, y) => s + y.got, 0)); next.by = "you"; shown.marks[q.id] = next; tally(); redraw(); score(); };
      const askBox = h("input", { type: "text", maxLength: 400, placeholder: "Ask about these marks", "aria-label": "Ask about these marks" }), said = h("p", { role: "status" });
      slot.replaceChildren(...[marking(q, m, { change }), current.ai && answers.some(a => a.trim()) ? h("div", { className: "actions" }, signedIn ? button(m.by === "ai" ? "Mark again with AI" : "Mark with AI", e => Kit.act(line, async () => { shown.marks[q.id] = (await Kit.api("/waec/mark", "POST", { question: q, answers })).result; tally(); redraw(); score(); }, "Marked.", e.currentTarget)) : h("a", { href: "/account" }, "Sign in to have AI mark this")) : null,
        m.by === "ai" ? h("form", { className: "waec-ask", onsubmit: e => { e.preventDefault(); if (askBox.value.trim()) Kit.act(line, async () => { said.textContent = (await Kit.api("/waec/mark", "POST", { question: q, answers, ask: askBox.value })).answer; }, "", e.submitter); } }, askBox, h("button", { type: "submit" }, "Ask")) : null, m.by === "ai" ? said : null, line.el].filter(Boolean));
    };
    redraw(); return slot;
  }
  let score = () => {};
  function result() {
    const { paper: p, session: s } = shown, top = h("div"), rows = new Map(p.sections.flatMap(x => x.questions).map(q => [q.id, q]));
    score = () => {
      const r = shown.result, weak = Object.entries(r.byTopic).map(([code, x]) => ({ code, ...x, percent: x.max ? Math.round(x.got / x.max * 100) : 0 })).sort((a, b) => a.percent - b.percent);
      const past = attempts().filter(a => a.subject === shown.subject && a.mode === "mock" && a.paper === (p.paper || 0) && a.id !== s.id && a.submittedAt < (s.submittedAt || Infinity))[0];
      top.replaceChildren(...[h("p", { className: "big-number" }, r.got + " / " + r.max), h("p", {}, (s.autoSubmitted ? "Time ran out, so your answers were handed in. " : "") + r.percent + "%." + (past && s.mode === "mock" ? r.percent === past.percent ? " The same as your last mock on this paper." : " " + Math.abs(r.percent - past.percent) + " points " + (r.percent > past.percent ? "above" : "below") + " your last mock on this paper." : "")),
        h("p", { className: "help" }, (r.estimated ? "The theory marks are an estimate. " : "") + Core.ESTIMATE),
        table([["Section", x => x.name], ["Answered", x => x.tried + " of " + x.answer, { num: 1 }], ["Marks", x => x.got + " of " + x.max, { num: 1 }]], r.sections, { caption: "Marks by section" }),
        h("h3", {}, "By topic"), meters(weak.map(x => ({ key: x.code, name: topicName(x.code), percent: x.percent, note: x.questions + (x.questions === 1 ? " question" : " questions") })))].filter(Boolean));
    };
    score(); let n = 0;
    const reviews = shown.result.details.map(d => { const q = rows.get(d.id); n++; const item = h("details", { className: "lib-question" }, h("summary", {}, h("span", { className: "lib-stem" }, n + ". ", rich("span", q.type === "theory" ? topicName(q.topic) + ": " + q.parts[0].prompt : q.stem)), h("span", { className: "lib-tags" }, tag(!d.tried ? "Not answered" : d.theory ? "Theory" : d.ratio === 1 ? "Correct" : "Wrong", !d.tried ? "" : d.theory ? "" : d.ratio === 1 ? "good" : "bad"), d.counted ? null : h("span", { className: "help" }, "Not counted"), labels(q), checked(q))));
      /* Drawn when opened: a full paper has a lot in it. */
      item.addEventListener("toggle", () => { if (!item.open || item.dataset.drawn) return; item.dataset.drawn = "1"; item.append(...[passage(q), q.type === "theory" ? rich("p", q.stem) : null, q.type === "objective" ? h("ol", { type: "A" }, Core.LETTERS.map(l => h("li", { className: l === q.answer ? "is-answer" : "" }, rich("span", q.options[l]), l === d.given && l !== q.answer ? " (your answer)" : ""))) : theoryReview(q, d.given), q.type === "objective" ? why(q, d.given) : h("div", { className: "cbt-why" }, extras(q))].filter(Boolean)); });
      return item; });
    host.replaceChildren(h("div", { className: "ws-stack" }, h("section", { className: "card" }, h("h2", { tabIndex: -1 }, s.label), top, h("div", { className: "actions" }, h("button", { type: "button", className: "primary", onclick: () => close("progress") }, "See what to study next"), button("Back to WAEC practice", () => close()))), h("section", { className: "card" }, h("h2", {}, "Every question"), reviews)));
    try { sessionStorage.setItem(Core.KEY + "-open", s.id); } catch { /* the result just won't come back after a refresh */ }
    host.querySelector("h2").focus({ preventScroll: true }); page.scrollIntoView({ block: "start" });
  }
  function close(tab) { shown = null; try { sessionStorage.removeItem(Core.KEY + "-open"); } catch { /* nothing kept */ } if (tab) openTab = tab; draw(); }
  const meters = list => list.length ? h("ul", { className: "waec-meters" }, list.map(x => h("li", {}, h("div", { className: "waec-meter-head" }, h("span", {}, x.name), h("span", {}, x.percent + "%", x.note ? h("span", { className: "help" }, " " + x.note) : null)), h("meter", { min: 0, max: 100, value: x.percent, "aria-label": x.name + ": " + x.percent + "%" })))) : h("p", { className: "help" }, "Nothing to show yet.");

  /* ---------- reporting a wrong question ---------- */
  function report(q) {
    if (!signedIn) return null;
    const f = Kit.form({ submit: "Send report", done: "Thank you. A reviewer will look at it.", fields: [{ name: "reason", label: "What is wrong?", type: "select", options: [["answer", "The answer"], ["wording", "The wording"], ["marking", "The marking guide"], ["syllabus", "Not in the syllabus"], ["other", "Something else"]] }, { name: "note", label: "Tell us more", type: "textarea", rows: 2, max: 500 }], onsubmit: v => Kit.api("/waec/flags", "POST", { question: q, ...v }) });
    return h("details", {}, h("summary", {}, "Report a problem with this question"), f);
  }

  /* ---------- setting up ---------- */
  const nothing = what => h("div", { className: "notice" }, h("p", {}, h("strong", {}, what || "No questions are ready for this yet.")), h("p", {}, window.GradePathBox || window.GradePathApp ? "WAEC questions are on the GradePath website. In this app you can read the " + current.subject.name + " syllabus." : current.late ? "We couldn't reach GradePath to look for questions. Check your connection and open this again." : "Teachers are still checking the questions for " + current.subject.name + ". You can read the syllabus now."));
  const facts = () => current.drafts ? current.facts : [], unchecked = () => current.drafts ? h("p", { className: "help" }, "Some of these questions have not been checked by a teacher yet. Each one says so.") : null;

  function mockTab(box) {
    const papers = current.subject.papers.map(p => ({ p, full: Generate.buildPaper(current.subject, facts(), { paper: p.paper, seed: 1, published: current.published }) }));
    if (!papers.some(x => x.full.sections.length)) return box.append(nothing("There is no mock for " + current.subject.name + " yet."), structure());
    const line = Kit.status(), level = h("select", {}, choice([[0, "Mixed, like the exam"], ...Object.entries(Core.LEVELS)])), size = h("select", {}, choice([[1, "Full length"], [0.5, "Half length"]]));
    box.append(h("div", { className: "fields two" }, h("label", { className: "field" }, "Difficulty", level), h("label", { className: "field" }, "Length", size)), line.el, h("div", { className: "waec-papers" }, papers.map(({ p, full }) => h("section", { className: "ws-box" }, h("h3", {}, "Paper " + p.paper + ": " + kind(p)), h("p", {}, p.minutes ? minutesText(p.minutes) + ", " + mark(p.sections.reduce((s, x) => s + x.marks, 0)) : mark(p.sections.reduce((s, x) => s + x.marks, 0))),
      h("ul", {}, p.sections.map(x => h("li", {}, (Generate.sectionName(x.name) || Core.STYLES[x.style]) + ", " + (x.answer < x.set ? "answer " + x.answer + " of " + x.set : x.set + (x.set === 1 ? " question" : " questions")) + ", " + mark(x.marks)))),
      p.verified === false ? h("p", { className: "help" }, "We could not confirm this paper's layout in the syllabus.") : null,
      full.sections.length ? [full.complete ? null : h("p", { className: "help" }, "This mock is shorter than the real paper, because we don't have enough questions for: " + full.gaps.map(g => g.section).join(", ") + ". It carries " + mark(full.marks) + " and lasts " + minutesText(full.minutes) + "."),
        h("button", { type: "button", className: "primary", onclick: e => Kit.act(line, async () => { const made = Generate.buildPaper(current.subject, facts(), { paper: p.paper, seed: Date.now() % 2147483647, level: Number(level.value), share: Number(size.value), published: current.published }); if (!made.sections.length) throw new Error("There aren't enough questions for this choice."); begin(made, { mode: "mock", label: current.subject.name + ", Paper " + p.paper, minutes: made.minutes }); }, "", e.currentTarget) }, "Start Paper " + p.paper)]
        : h("p", { className: "help" }, "We don't have questions for this paper yet."))) ), unchecked());
  }
  const kind = p => ({ objective: "objective", theory: "theory", practical: "practical", oral: "oral" })[p.kind] || p.kind;
  const structure = () => h("section", {}, h("h3", {}, "How the exam is set"), table([["Paper", p => "Paper " + p.paper + ", " + kind(p)], ["Time", p => p.minutes ? minutesText(p.minutes) : "Set by the school"], ["Marks", p => p.sections.reduce((s, x) => s + x.marks, 0), { num: 1 }]], current.subject.papers, { caption: "Papers" }));

  /* One maker for topic practice, timed practice, hard questions and revision. Published questions come first. */
  function makeSet({ topics = [], type, level = 0, levels = null, skill = "", count, marks = 10 }) {
    const seed = Date.now() % 2147483647, fits = q => q.type === type && (!topics.length || topics.includes(q.topic)) && (!skill || q.skill === skill) && (levels ? levels.includes(q.level) : !level || Math.abs(q.level - level) <= 1);
    const ready = Bank.shuffle(current.published.filter(fits), seed).slice(0, count), avoid = ready.map(q => q.id), need = count - ready.length; let more = [];
    if (need > 0 && facts().length) {
      if (type === "theory") more = Generate.theorySet(current.subject, facts(), { topics, style: "essay", count: need, marks, level: levels ? 6 : level, seed });
      else if (levels) { for (const [i, l] of levels.entries()) more.push(...Generate.objectiveSet(current.subject, facts(), { topics, skill, level: l, count: need, seed: seed + i, avoid: [...avoid, ...more.map(q => q.id)] }).filter(q => levels.includes(q.level))); more = Bank.shuffle(more, seed).slice(0, need); }
      else more = Generate.objectiveSet(current.subject, facts(), { topics, skill, level, count: need, seed, avoid });
    }
    const questions = [...ready, ...more]; if (!questions.length) throw new Error("There are no questions for this choice yet. Try another topic, level or skill.");
    return pack(questions);
  }
  const pack = questions => { const each = questions[0].type === "theory" ? questions[0].marks : 1; return { paper: 0, sections: [{ name: "Questions", style: questions[0].style, answer: questions.length, marks: each * questions.length, each, questions }], minutes: questions.length }; };

  function setForm(box, { hard = false } = {}) {
    if (!facts().length && !current.published.length && !(current.ai && signedIn)) return box.append(nothing());
    const wish = preset; preset = null; const topics = current.subject.topics.map(t => [t.code, t.title]), line = Kit.status();
    const pick = (label, list, value, hint) => { const el = h("select", {}, choice(list, value)); return { el, label: h("label", { className: "field" }, label, el, hint ? h("span", { className: "help" }, hint) : null) }; };
    const topic = pick("Topic", [["", "All topics"], ...topics], wish?.topic), sub = pick("Subtopic", [["", "All of it"]]), type = pick("Questions", [["objective", "Objective"], ["theory", "Theory"]]), level = pick("Level", hard ? [["", "Hard to WAEC challenge"], [5, Core.LEVELS[5]], [6, Core.LEVELS[6]], [7, Core.LEVELS[7]]] : [[0, "Mixed"], ...Object.entries(Core.LEVELS)], wish?.level || ""), skill = pick("Skill", [["", "Any skill"], ...Object.entries(Core.SKILLS)]), count = pick("How many", [[5, "5"], [10, "10"], [20, "20"], [40, "40"]], 10), time = pick("Time", [[0, "No time limit"], [0.75, "45 seconds a question"], [1, "1 minute a question"], [1.5, "90 seconds a question"]], 0), told = h("input", { type: "checkbox", checked: true });
    const fit = () => { const t = type.el.value === "theory"; count.el.replaceChildren(...choice(t ? [[1, "1"], [2, "2"], [4, "4"]] : [[5, "5"], [10, "10"], [20, "20"], [40, "40"]], t ? 1 : 10)); time.el.replaceChildren(...choice(t ? [[0, "No time limit"], [15, "15 minutes a question"], [25, "25 minutes a question"]] : [[0, "No time limit"], [0.75, "45 seconds a question"], [1, "1 minute a question"], [1.5, "90 seconds a question"]], 0)); };
    type.el.addEventListener("change", fit);
    const minutes = n => Math.max(2, Math.round(n * Number(time.el.value))), chosen = () => ({ topics: topic.el.value ? [topic.el.value] : [], type: type.el.value, skill: skill.el.value, count: Number(count.el.value), ...(hard ? { levels: level.el.value ? [Number(level.el.value)] : [5, 6, 7] } : { level: Number(level.el.value) }) });
    const run = (made, name) => begin(made, { mode: wish?.revise ? "revision" : hard ? "hard" : Number(time.el.value) ? "timed" : "topic", label: current.subject.name + ": " + name, minutes: minutes(made.sections[0].questions.length), untimed: !Number(time.el.value), explain: told.checked && !Number(time.el.value) });
    const name = () => (hard ? "hard questions" : "practice") + (topic.el.value ? ", " + topicName(topic.el.value) : "");
    const drawSub = () => { const list = current.subject.topics.find(t => t.code === topic.el.value)?.subtopics || []; sub.el.replaceChildren(...choice([["", "All of it"], ...list.map(x => [x, x.length > 80 ? x.slice(0, 78) + "…" : x])])); sub.label.hidden = !(current.ai && signedIn && list.length); };
    topic.el.addEventListener("change", drawSub); drawSub();
    box.append(...[h("p", {}, hard ? "Questions at the hardest levels of the WAEC syllabus. They need more steps and closer thinking, not trick wording." : "Choose what to practise. With no time limit, each answer is explained as you go."), h("form", { onsubmit: e => { e.preventDefault(); Kit.act(line, async () => { const want = chosen(), made = makeSet(want), got = made.sections[0].questions.length; run(made, name()); if (got < want.count) Kit.toast("Only " + got + (got === 1 ? " question fits" : " questions fit") + " this choice.", "info"); }, "", e.submitter); } },
      h("div", { className: "fields two" }, topic.label, sub.label, type.label, level.label, skill.label, count.label, time.label), h("label", { className: "check" }, told, " Explain each answer as I go (when there is no time limit)"),
      h("div", { className: "actions" }, h("button", { type: "submit", className: "primary" }, "Start"), current.ai && signedIn ? button("Write new questions with AI", e => Kit.act(line, async () => { if (!topic.el.value) throw new Error("Choose one topic first."); const l = Number(level.el.value) || (hard ? 6 : 3), out = await Kit.api("/waec/generate", "POST", { subject: current.subject.slug, topic: topic.el.value, subtopic: sub.el.value, type: type.el.value, level: l, count: 5 }); run(pack(out.questions), "new questions, " + topicName(topic.el.value)); }, "", e.currentTarget)) : null), line.el), unchecked()].filter(Boolean));
  }

  /* ---------- progress ---------- */
  let notes = null;
  const loadNotes = () => notes ||= get("/notes/topics.json").then(r => r.topics).catch(() => { notes = null; return []; });
  /* Study notes are written for JAMB topics, so one is offered only when the subject matches and the titles share most of their words. */
  function noteFor(list, title) {
    const plain = t => new Set(Core.words(t).split(" ").filter(w => w.length > 3)), want = plain(title), name = Core.words(current.subject.name).split(" ")[0]; let best = null, most = 0.49;
    for (const n of list) { const s = Core.words(n.subject); if (!s.startsWith(name) && !(current.subject.slug === "general-mathematics" && s.startsWith("mathematics"))) continue; const has = plain(n.title), both = [...want].filter(w => has.has(w)).length / (Math.min(want.size, has.size) || 1); if (both > most) { most = both; best = n; } }
    return best;
  }
  async function progressTab(box) {
    const all = attempts(), mine = all.filter(a => a.subject === current.subject.slug), d = Core.dashboard(all, current.subject.slug), advice = Core.recommend(current.subject, all), list = await loadNotes(), line = Kit.status(), can = facts().length || current.published.length;
    if (mine.length) box.append(stats([["Papers and sets", d.attempts], ["Average", d.average + "%"], ["Best mock", d.mocks.length ? Math.max(...d.mocks.map(m => m.best)) + "%" : "None yet"], ["Time spent", Math.round(d.ms / 60_000) + " min"]]));
    else box.append(h("p", { className: "empty" }, "You have not finished anything in " + current.subject.name + " yet. Your results will show here."));
    box.append(h("section", {}, h("h3", {}, "What to study next"), h("ul", { className: "waec-advice" }, advice.items.map(x => { const note = noteFor(list, x.title); return h("li", {}, h("div", {}, h("strong", {}, x.title), h("p", { className: "help" }, x.why + " Suggested level: " + Core.LEVELS[x.level] + ".")), h("div", { className: "actions" }, can ? button("Practise", () => { preset = { ...x, revise: x.kind !== "new" }; tabs.show("practise"); }) : null, note ? button("Read the notes", () => window.GradePathNotes?.open(note.slug, note.id), "quiet") : null)); })),
      advice.items.length ? button("Add these to my study plan", () => plan(advice.items, line)) : null, line.el));
    if (!mine.length) return;
    box.append(...d.mocks.map(m => m.runs.length > 1 ? Kit.bars("Paper " + m.paper + " mocks", m.runs.slice(-12).map(r => ({ label: date(r.at), short: date(r.at), value: r.percent, text: r.percent + "%" })), { max: 100, by: "mock", ends: "Best: " + m.best + "%" }) : h("p", {}, "Paper " + m.paper + ": one mock, " + m.best + "%. Take another to see how you change.")),
      h("section", {}, h("h3", {}, "Topics, weakest first"), meters(d.topics.map(t => ({ name: topicName(t.key), percent: t.percent, note: t.questions + (t.questions === 1 ? " question" : " questions") })))),
      h("div", { className: "waec-two" }, h("section", {}, h("h3", {}, "Skills"), meters(d.skills.map(t => ({ name: Core.SKILLS[t.key] || t.key, percent: t.percent })))), h("section", {}, h("h3", {}, "Levels"), meters(d.levels.map(t => ({ name: Core.LEVELS[t.key], percent: t.percent }))))),
      h("section", {}, h("h3", {}, "Finished papers"), table([["Paper", a => a.label], ["When", a => date(a.submittedAt)], ["Score", a => a.percent + "%" + (a.estimated ? " (estimate)" : ""), { num: 1 }]], mine.slice(0, 20), { caption: "Finished papers" })), h("p", { className: "help" }, (signedIn ? "Saved to your account. " : "Saved on this device. Sign in to see it on your other devices. ") + Core.ESTIMATE));
  }
  function plan(items, line) {
    const have = new Set(GP.state.tasks.map(t => t.title)), tasks = items.slice(0, 4).map((x, i) => ({ id: GP.C.id(), title: ("WAEC " + current.subject.name + ": " + x.title).slice(0, 120), course: "", date: GP.C.shiftDay(i + 1), minutes: 40, completed: "" })).filter(t => !have.has(t.title)).slice(0, Math.max(0, 400 - GP.state.tasks.length));
    if (!tasks.length) return line.say("These are already in your study plan.");
    GP.state.tasks.push(...tasks); GP.commit(); line.say(tasks.length + (tasks.length === 1 ? " task" : " tasks") + " added to your study plan, one a day from tomorrow.", "success");
  }

  function pastTab(box) {
    const now = Core.history(current.published, current.subject.slug);
    box.append(h("h3", {}, "Past WAEC questions"));
    if (!now.total) return box.append(h("div", { className: "notice" }, h("p", {}, h("strong", {}, "We have no official past questions for " + current.subject.name + ".")), h("p", {}, "WAEC owns its past papers, so we show them only with permission. We never write our own and call them past questions. When some are added, you will see how often each topic came up, and in which years.")), h("p", {}, "WAEC shares its own past questions and examiners' reports: ", h("a", { href: "https://waeconline.org.ng/e-learning/", target: "_blank", rel: "noopener noreferrer" }, "WAEC e-Learning"), "."), struggle());
    box.append(...[h("p", {}, now.total + " questions from " + now.years[0] + " to " + now.years.at(-1) + ". These counts describe only the questions we hold, not every WAEC paper."),
      table([["Topic", t => topicName(t.topic)], ["Questions", t => t.count, { num: 1 }], ["Years", t => t.years.join(", ")], ["Kinds", t => Object.entries(t.formats).map(([k, n]) => (Core.STYLES[k] || k) + " " + n).join(", ")]], now.topics, { caption: "How often each topic came up" }),
      now.likely ? h("section", {}, h("h3", {}, "Topics worth extra time"), h("p", { className: "help" }, "This is a study guide, not a prediction. WAEC can set any topic in the syllabus."), meters(now.likely.map(t => ({ name: topicName(t.topic), percent: t.share, note: "of the years we hold" })))) : h("p", { className: "help" }, "We need at least three years of questions before we point out a pattern."), struggle()].filter(Boolean));
  }
  const struggle = () => { const weak = Core.dashboard(attempts(), current.subject.slug).topics.filter(t => t.questions >= 4 && t.percent < 60); return weak.length ? h("section", {}, h("h3", {}, "Where you lose marks"), meters(weak.map(t => ({ name: topicName(t.key), percent: t.percent })))) : h("span"); };
  function syllabusTab(box) {
    const s = current.subject;
    box.append(h("p", {}, "From the " + (s.syllabus.publisher || "WAEC") + " syllabus for " + s.name + ". This is our short outline of it."), structure(), h("section", {}, h("h3", {}, "Topics"), s.topics.map(t => h("details", { className: "lib-question" }, h("summary", {}, h("span", { className: "lib-stem" }, t.title), h("span", { className: "lib-tags" }, t.country && t.country !== "all" ? tag(t.country) : null, t.verified === false ? h("span", { className: "help" }, "Not confirmed in the syllabus") : null)), h("ul", {}, t.subtopics.map(x => h("li", {}, x)))))));
  }

  /* ---------- the page ---------- */
  async function draw() {
    if (playing) return;
    host.replaceChildren(Kit.skeleton("form", "cards"));
    try { index ||= await get("/waec/index.json"); } catch (error) { return fail(error, draw); }
    const saved = store.getItem(PREFS), first = index.subjects.find(s => s.slug === saved) || index.subjects.find(s => s.slug === "general-mathematics") || index.subjects[0];
    const category = h("select", {}, choice([["", "All subjects"], ...Object.entries(Core.CATEGORIES)])), subject = h("select"), panel = h("div"), resume = h("div");
    const fill = () => { const keepIt = subject.value || first.slug, list = index.subjects.filter(s => !category.value || s.category === category.value); subject.replaceChildren(...choice(list.map(s => [s.slug, s.name]), keepIt)); };
    fill(); category.addEventListener("change", () => { fill(); open(); }); subject.addEventListener("change", open);
    const held = Core.load(store);
    if (held?.session.submitted) { /* time ran out while the page was closed */ const slug = held.paper.sections[0].questions[0].subject; try { current = await loadSubject(slug); } catch (error) { return fail(error, draw); } session = held.session; paper = held.paper; return finish(); }
    if (held) resume.replaceChildren(h("section", { className: "card pc-resume" }, h("div", {}, h("h2", {}, "Carry on with " + held.session.label), h("p", {}, held.session.untimed ? "No time limit." : CBT.formatTime(CBT.remaining(held.session)) + " left. The clock stops when you leave.")), h("div", { className: "actions" }, h("button", { type: "button", className: "primary", onclick: async () => { try { current = await loadSubject(held.paper.sections[0].questions[0].subject); } catch (error) { return Kit.toast(error.message, "error"); } session = Core.load(store)?.session; paper = held.paper; if (session) play(); } }, "Carry on"), button("Throw it away", () => { Core.clear(store); resume.replaceChildren(); }))));
    host.replaceChildren(h("div", { className: "ws-stack" }, resume, h("section", { className: "card" }, h("div", { className: "fields two" }, h("label", { className: "field" }, "Group", category), h("label", { className: "field" }, "Subject", subject))), panel));
    async function open() {
      const slug = subject.value; if (!slug) return; store.setItem(PREFS, slug); panel.replaceChildren(Kit.skeleton("cards"));
      let next; try { next = await loadSubject(slug); } catch (error) { if (subject.value === slug) panel.replaceChildren(h("p", { className: "status", role: "alert", "data-tone": "error" }, error.message), button("Try again", open)); return; }
      if (subject.value !== slug || playing || shown) return; current = next;
      const box = h("section", { className: "card" }); panel.replaceChildren(box);
      tabs = Kit.tabs(box, [{ id: "mock", label: "Mock exams", render: mockTab }, { id: "practise", label: "Practise", render: b => setForm(b) }, { id: "hard", label: "Hard WAEC questions", render: b => setForm(b, { hard: true }) }, { id: "progress", label: "My progress", render: progressTab }, { id: "past", label: "Past questions", render: pastTab }, { id: "syllabus", label: "Syllabus", render: syllabusTab }], "WAEC practice", openTab, id => { openTab = id; });
    }
    open();
  }
  const fail = (error, again) => host.replaceChildren(h("p", { className: "status", role: "alert", "data-tone": "error" }, error.message), button("Try again", again));

  document.addEventListener("keydown", event => {
    if (!playing || page.hidden || event.ctrlKey || event.metaKey || event.altKey || document.querySelector("dialog[open]") || event.target.closest?.("input, textarea, select, summary")) return;
    const key = event.key.toUpperCase();
    if (Core.LETTERS.includes(key)) choose(key); else if (key === "N") move(CBT.step(session, 1)); else if (key === "P") move(CBT.step(session, -1)); else if (key === "F") move(CBT.toggleFlag(session)); else if (key === "S") ask(); else return;
    event.preventDefault();
  });
  window.addEventListener("pagehide", () => { if (playing) persist(); });
  let begun = false;
  const look = () => { document.body.classList.toggle("cbt-active", playing && !page.hidden); if (page.hidden) { if (playing) persist(); return; } if (!begun) { begun = true; restore(); } };
  /* The last result stays through a refresh, so theory marks can still be checked. */
  async function restore() {
    const last = read(Core.KEY + "-last", null);
    if (last && last.owner === owner) { try { if (sessionStorage.getItem(Core.KEY + "-open") !== last.session?.id) throw new Error("closed"); current = await loadSubject(last.subject); shown = last; tally(); return result(); } catch { shown = null; } }
    draw();
  }
  new MutationObserver(look).observe(page, { attributes: true, attributeFilter: ["hidden"] }); look();
})();
