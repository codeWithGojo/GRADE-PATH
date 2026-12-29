/* GradePath Super Admin screens. The server decides what each person may open (server/admin-app.mjs); this file only draws it. */
(function () {
  "use strict";
  const K = window.GradePathKit, { h, money, when, date, words, tag, button, status, table, stats, more, heading, secret } = K;
  const $ = id => document.getElementById(id), view = $("view");
  const LEVEL = { super: "Super Admin", support: "Support", billing: "Billing" }, TONE = { active: "good", approved: "good", pending: "warn", rejected: "bad", suspended: "bad", open: "warn", answered: "good", showing: "good", grace: "warn", ok: "good", problem: "bad" };
  const EVERY = { free: "", weekly: "a week", monthly: "a month", annual: "a year" };
  const chip = value => tag(value, TONE[value]), place = value => tag({ pending: "Waiting", reviewing: "Under review", active: "Open", approved: "Open", rejected: "Refused" }[value] || value, TONE[value]);
  let me = null, turn = 0;
  const can = part => Boolean(me?.parts.includes(part));

  /* ---------- requests: ask for the password and code again when the server wants them ---------- */
  function askAgain() {
    return new Promise((resolve, reject) => {
      const box = $("confirm"); let done = false;
      const f = K.form({ submit: "Confirm", done: "", fields: [{ name: "password", label: "Password", type: "password", required: true }, me?.phone === false ? null : { name: "code", label: "Code from your app", required: true, max: 40 }].filter(Boolean), onsubmit: async v => { await K.api("/confirm", "POST", v); done = true; box.close(); resolve(); } });
      f.inputs.password.autocomplete = "current-password"; if (f.inputs.code) { f.inputs.code.autocomplete = "one-time-code"; f.inputs.code.inputMode = "numeric"; }
      f.querySelector(".actions").append(button("Cancel", () => box.close(), "quiet"));
      box.onclose = () => { if (!done) reject(new Error("Nothing was changed.")); };
      $("confirm-body").replaceChildren(f); box.showModal(); f.inputs.password.focus();
    });
  }
  async function api(path, method, data) {
    try { return await K.api(path, method, data); }
    catch (error) {
      if (error.status === 401) { me = null; gate("Your session ended. Sign in again."); throw error; }
      if (!error.confirm) throw error;
      await askAgain();
      return K.api(path, method, data);
    }
  }
  const post = (path, data = {}) => api(path, "POST", data);
  const act = (line, work, done, event) => K.act(line, work, done, event?.currentTarget);
  const form = (fields, submit, onsubmit, extra = {}) => K.form({ fields, submit, onsubmit, ...extra });
  const facts = list => h("dl", { className: "facts" }, list.filter(Boolean).map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v instanceof Node ? v : String(v || "–")))));
  const go = (path, text) => h("a", { href: "#" + path }, text);
  const back = (path, text) => h("p", {}, go(path, "← " + text));

  /* ---------- signing in ---------- */
  function gate(note = "") {
    $("boot").hidden = true; $("office").hidden = true; $("gate").hidden = false; $("gate-title").textContent = "Sign in";
    let first = false;
    const draw = () => {
      const f = form([{ name: "email", label: "Email", type: "email", required: true }, { name: "password", label: "Password", type: "password", required: true },
        first ? { name: "setup", label: "Setup code", required: true, max: 80, hint: "The one-time code you were given." } : { name: "code", label: "Code from your authenticator app", max: 40, hint: "No phone set up yet? Leave this empty. Lost your phone? Type a recovery code." }], first ? "Set up my sign-in" : "Sign in",
        async v => { const r = await K.api("/login", "POST", v); if (r.stage === "setup") enrol(r); else await start(); }, { keep: true, done: "" });
      f.inputs.email.autocomplete = "username"; f.inputs.password.autocomplete = "current-password"; if (f.inputs.code) { f.inputs.code.autocomplete = "one-time-code"; f.inputs.code.inputMode = "text"; }
      if (note) { f.line.say(note); note = ""; }
      $("gate-body").replaceChildren(f, button(first ? "I already have an authenticator" : "First time here? Use a setup code", () => { first = !first; draw(); }, "quiet"));
    };
    draw();
  }
  function enrol(r) {
    $("gate-title").textContent = "Add your authenticator";
    const f = form([{ name: "code", label: "The 6-digit code it shows now", required: true, max: 10 }], "Finish", async v => recovery((await K.api("/setup", "POST", v)).recoveryCodes), { keep: true, done: "" });
    f.inputs.code.autocomplete = "one-time-code"; f.inputs.code.inputMode = "numeric";
    $("gate-body").replaceChildren(h("ol", {}, h("li", {}, "Open an authenticator app on your phone, such as Google Authenticator or Microsoft Authenticator."), h("li", {}, "Add an account by typing a setup key. Use this key, time based:", h("code", { className: "key" }, r.secret.match(/.{1,4}/g).join(" "))), h("li", {}, "Type the code the app shows.")),
      h("p", {}, h("a", { href: r.uri }, "On this phone? Open your authenticator")), f);
    $("gate-title").focus();
  }
  function recovery(codes) {
    $("gate-title").textContent = "Keep these recovery codes";
    const line = status();
    $("gate-body").replaceChildren(h("p", {}, "Each one signs you in once if you lose your phone. They won't be shown again. Keep them somewhere private, away from your password."), h("ul", { className: "codes" }, codes.map(c => h("li", {}, c))),
      h("div", { className: "actions" }, button("Copy", e => act(line, () => navigator.clipboard.writeText(codes.join("\n")), "Copied.", e)), button("I've saved them", () => start(), "primary")), line.el);
    $("gate-title").focus();
  }

  /* ---------- pages ---------- */
  /* address, name, what a person needs to open it, what draws it, picture, group, and the shape shown while it loads */
  const PAGES = [["overview", "Overview", "overview", overview, "home", "", ["list", "stats", "table"]],
    ["schools", "Schools", "schools", schools, "school", "Customers", ["form", "table"]], ["centres", "CBT centres", "centres", centres, "screens", "Customers", ["form", "table"]], ["users", "Accounts", "users", users, "people", "Customers", ["form", "table"]], ["support", "Support", "support", tickets, "talk", "Customers", ["form", "table"]],
    ["questions", "WAEC questions", "questions", questions, "papers", "Content", ["stats", "form", "table"]],
    ["growth", "Growth", "growth", growth, "growth", "Business", ["stats", "chart", "table"]], ["billing", "Plans and income", "billing", billing, "money", "Business", ["stats", "table"]], ["announcements", "Announcements", "announcements", announcements, "megaphone", "Business", ["form", "table"]],
    ["health", "Health", "health", health, "pulse", "System", ["head", "table"]], ["activity", "Activity", "activity", activity, "clock", "System", ["form", "table"]], ["staff", "Staff", "staff", staff, "staff", "System", ["head", "table"]], ["settings", "Settings", "settings", settings, "settings", "System", ["list", "form"]]];
  let shown = "";
  let settle = () => {};
  async function route() {
    if (!me) return;
    const [name, id = ""] = decodeURIComponent(location.hash.slice(1)).split("/"), page = PAGES.find(p => p[0] === name && can(p[2])) || PAGES[0], mine = ++turn;
    for (const a of $("nav").querySelectorAll("a")) { if (a.dataset.page === page[0]) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }
    document.querySelector(".rail").classList.remove("open"); $("menu").setAttribute("aria-expanded", "false");
    title(page[1]); view.setAttribute("aria-busy", "true");
    /* Another page: its shape after a moment. The same page again: what is there stays until the new copy is ready. */
    const at = page[0] + "/" + id, fresh = at !== shown, calm = !fresh ? () => {} : K.waiting(view, ...(id ? ["head", "stats", "table"] : page[6])); shown = at; settle(); settle = calm;
    const next = h("div", { className: "ws-stack" });
    next.append = (...parts) => Element.prototype.append.apply(next, parts.flat().filter(Boolean));
    try { await page[3](next, id, route); }
    catch (error) { if (!me) return; next.replaceChildren(h("p", { className: "status", role: "alert", "data-tone": "error" }, error.message), button("Try again", route)); }
    calm(); if (mine !== turn) return;
    view.replaceChildren(next); view.removeAttribute("aria-busy");
    if (fresh) window.GradePathMotion?.page(next);
  }
  const title = text => { $("title").textContent = text; document.title = text + " | GradePath Super Admin"; };

  async function overview(box) {
    const o = await api("/overview"), waiting = [
      can("decide") && o.waiting && [o.waiting + (o.waiting === 1 ? " school is" : " schools are") + " waiting to be checked", "schools/pending", "Check"],
      can("decide") && o.reviewing && [o.reviewing + (o.reviewing === 1 ? " school is" : " schools are") + " under review" + (o.mine ? ", " + (o.mine === o.reviewing ? "" : o.mine + " ") + "by you" : ""), "schools/reviewing", "Open"],
      can("centres") && o.centres && [o.centres + (o.centres === 1 ? " CBT centre is" : " CBT centres are") + " waiting to be checked", "centres", "Check"],
      can("support") && o.tickets && [o.tickets + (o.tickets === 1 ? " person is" : " people are") + " waiting for a reply" + (o.urgent ? ", " + o.urgent + " urgent" : ""), "support", "Answer"]].filter(Boolean);
    const top = Math.max(1, ...o.months.map(m => m.n));
    if (me.phone === false) box.append(h("p", { className: "notice" }, "Phone codes are off for your account, so your password alone opens Super Admin. Set up an authenticator before launch: sign out, then choose \"First time here?\"."));
    box.append(h("h2", {}, "Needs someone"), waiting.length ? h("ul", { className: "queue" }, waiting.map(([text, path, go_]) => h("li", {}, h("div", {}, text), go(path, go_)))) : h("p", { className: "empty" }, "Nothing is waiting."),
      ...heading("GradePath today"), stats([["Schools open", o.schools, o.suspended ? o.suspended + " suspended" : ""], ["Students in schools", o.students.toLocaleString("en-NG")], ["Accounts", o.users.toLocaleString("en-NG"), o.joined + " new in 30 days"], ["School Boxes linked", o.boxes]]),
      ...heading("New accounts by month"), table([["Month", m => m.month], ["New accounts", m => m.n, { num: 1 }], ["", m => h("meter", { min: 0, max: top, value: m.n, "aria-label": m.month + ": " + m.n })]], o.months, { empty: "No new accounts in six months." }));
  }

  /* ---------- WAEC questions ---------- */
  const QUESTION = { draft: "Draft", pending_review: "Waiting for review", approved: "Approved", published: "Published", rejected: "Rejected", archived: "Archived" }, QTONE = { pending_review: "warn", approved: "good", published: "good", rejected: "bad" };
  const MOVE = { approved: "Approve", published: "Publish", rejected: "Reject", archived: "Archive", pending_review: "Send back for review" }, WHO = { templates: "GradePath maker", ai: "AI", person: "Written by hand" }, REASON = { answer: "The answer", wording: "The wording", syllabus: "Not in the syllabus", marking: "The marking guide", other: "Something else" };
  const SKILL = ["recall", "understanding", "application", "analysis", "interpretation", "calculation", "reasoning", "practical"].map(s => [s, words(s)]), state = q => tag(QUESTION[q.status], QTONE[q.status]);
  async function questions(box, id, reload) {
    const o = await api("/waec");
    if (id && id !== "reports") return question(box, id, o, reload);
    const sum = s => o.subjects.reduce((n, x) => n + (x.counts[s] || 0), 0), name = slug => o.subjects.find(s => s.slug === slug)?.name || slug;
    box.append(h("p", { className: "help" }, "Students see a question only after a named person approves it and it is published. The automatic checks find mistakes in form. They can't tell whether an answer is true."),
      stats([["Waiting for review", sum("pending_review")], ["Approved", sum("approved"), "Not yet published"], ["Published", sum("published")], ["Reports from students", o.flags]]));
    const area = h("div"); box.append(area);
    K.tabs(area, [{ id: "review", label: "Review", render: b => reviewTab(b, o, name) }, { id: "make", label: "Make questions", render: b => makeTab(b, o, reload) }, { id: "add", label: "Write one", render: b => { b.append(questionForm(o, null, async v => { const r = await post("/questions", v); location.hash = "#questions/" + r.id; }, "Save for review")); } },
      { id: "reports", label: "Reports" + (o.flags ? " (" + o.flags + ")" : ""), render: (b, again) => reportsTab(b, name, again) }, { id: "quality", label: "Quality", render: b => { b.append(table([["Made by", q => WHO[q.who]], ["Passed", q => q.passed, { num: 1 }], ["Rejected", q => q.rejected, { num: 1 }], ["Waiting", q => q.waiting, { num: 1 }], ["Share that passed", q => q.passed + q.rejected ? Math.round(q.passed / (q.passed + q.rejected) * 100) + "%" : "None reviewed yet", { num: 1 }]], o.quality, { caption: "Quality" }),
        table([["Subject", s => s.name], ["Waiting", s => s.counts.pending_review || 0, { num: 1 }], ["Approved", s => s.counts.approved || 0, { num: 1 }], ["Published", s => s.counts.published || 0, { num: 1 }]], o.subjects, { caption: "Questions by subject" })); } }], "Questions", id === "reports" ? "reports" : "review");
  }
  async function reviewTab(box, o, name) {
    const chosen = new Set(), line = status(), subject = h("select", {}, h("option", { value: "" }, "All subjects"), o.subjects.map(s => h("option", { value: s.slug }, s.name))), bulk = h("div", { className: "actions" }), said = h("span", { className: "help" }), listBox = h("div");
    const count = () => { said.textContent = chosen.size ? chosen.size + " chosen" : "Tick the questions you have read."; for (const b of bulk.querySelectorAll("button")) b.disabled = !chosen.size; };
    const run = async (to, e) => act(line, async () => { const r = await post("/decisions", { ids: [...chosen], status: to }); draw(); return r; }, r => r.changed + " " + r.said + "." + (r.left.length ? " " + r.left.length + " left as they were: " + r.left[0].why : ""), e);
    const draw = () => { chosen.clear(); count(); listBox.replaceChildren(); return browse(listBox, { label: "Questions", first: shownState, states: [...Object.entries(QUESTION), ["", "Every state"]], empty: "No questions here. Make some, or choose another state.", load: async p => { shownState = p.get("status"); chosen.clear(); count(); p.set("subject", subject.value); const r = await api("/questions?" + p); return { total: r.total, list: r.questions }; },
      columns: [["Choose", q => h("input", { type: "checkbox", "aria-label": "Choose: " + q.stem.slice(0, 80), onchange: e => { if (e.target.checked) chosen.add(q.id); else chosen.delete(q.id); count(); } })], ["Question", q => [go("questions/" + q.id, q.stem.length > 160 ? q.stem.slice(0, 158) + "…" : q.stem), h("p", { className: "help" }, q.type === "objective" ? "Answer: " + q.answer + ". " + q.options[q.answer] : q.parts.length + (q.parts.length === 1 ? " part, " : " parts, ") + q.marks + " marks")]], ["Subject", q => name(q.subject)], ["Level", q => o.levels[q.level]], ["Made by", q => WHO[q.madeBy]], ["State", state]] }); };
    bulk.append(...["approved", "published", "rejected", "archived"].map(to => button(MOVE[to], e => run(to, e), to === "approved" ? "primary" : "")), said);
    subject.addEventListener("change", draw); box.append(h("label", { className: "field" }, "Subject", subject), bulk, line.el, listBox); await draw();
  }
  let shownState = "pending_review";
  function makeTab(box, o, reload) {
    const ready = o.subjects.filter(s => s.facts), topic = [["", "All topics"]];
    const f = form([{ name: "subject", label: "Subject", type: "select", options: ready.map(s => [s.slug, s.name]), value: "general-mathematics" }, { name: "topic", label: "Topic", type: "select", options: topic }, { name: "style", label: "Kind", type: "select", options: [["objective", "Objective"], ["essay", "Essay"], ["structured", "Structured"], ["short", "Short answer"], ["calculation", "Calculation"], ["passage", "Passage"]] }, { name: "level", label: "Level", type: "select", options: [["0", "Mixed"], ...Object.entries(o.levels)] },
      { name: "count", label: "How many", type: "number", min: 1, max: 50, value: 20, required: true }, { name: "marks", label: "Marks for each theory question", type: "number", min: 2, max: 60, value: 10 }], "Make questions", async v => { const r = await post("/generate", v); setTimeout(reload, 2500); return r; }, { keep: true, done: r => r.saved + " saved for review." + (r.copies ? " " + r.copies + " were copies of ones you have, so they were left out." : "") + (r.failed ? " " + r.failed + " failed the checks." : "") + (r.saved + r.copies + r.failed < r.asked ? " There wasn't enough study material for all " + r.asked + "." : "") });
    const fill = () => f.inputs.topic.replaceChildren(h("option", { value: "" }, "All topics"), ...o.subjects.find(s => s.slug === f.inputs.subject.value).topics.map(t => h("option", { value: t.code }, t.title)));
    f.inputs.subject.addEventListener("change", fill); fill();
    box.append(h("p", {}, "Questions are made from GradePath's own study facts and calculation templates. Every one waits for review."), f);
  }
  /* Used to write a question and to edit one. Theory parts are typed one on each line. */
  function questionForm(o, q, save, submit) {
    const past = ["past", "historical"], theory = q?.type === "theory", host = h("div");
    const draw = (type, slug) => {
      const s = o.subjects.find(x => x.slug === slug), parts = theory ? q.parts.map(p => [p.prompt, p.points.map(x => x.text.replace(/[;|]/g, ",") + ": " + x.marks).join("; "), p.model.replace(/\s*\n\s*/g, " ").replace(/\|/g, "/")].join(" | ")).join("\n") : "";
      const f = form([q ? null : { name: "subject", label: "Subject", type: "select", options: o.subjects.map(x => [x.slug, x.name]), value: slug }, q ? null : { name: "type", label: "Kind", type: "select", options: [["objective", "Objective"], ["theory", "Theory"]], value: type }, { name: "topic", label: "Syllabus topic", type: "select", options: s.topics.map(t => [t.code, t.title]), value: q?.topic }, { name: "level", label: "Level", type: "select", options: Object.entries(o.levels), value: q?.level || 3 }, { name: "skill", label: "Skill", type: "select", options: SKILL, value: q?.skill || "understanding" },
        { name: "source", label: "Where it comes from", type: "select", options: Object.entries(o.sources).filter(([k]) => !q || q.madeBy === "person" || !past.includes(k)), value: q?.source || "original" }, { name: "year", label: "Exam year (past questions only)", type: "number", min: 1950, max: 2100, value: q?.year }, { name: "licence", label: "Permission to use it (past questions only)", max: 300, value: q?.licence },
        { name: "stem", label: "Question", type: "textarea", rows: 3, required: true, max: 4000, wide: true, value: q?.stem }, { name: "passage", label: "Passage to read first (optional)", type: "textarea", rows: 2, max: 8000, wide: true, value: q?.passage },
        ...(type === "objective" ? [..."ABCD"].map(l => ({ name: l, label: "Option " + l, required: true, max: 500, value: q?.options?.[l] })).concat([{ name: "answer", label: "Right answer", type: "select", options: [..."ABCD"].map(l => [l, l]), value: q?.answer }, { name: "explanation", label: "Why it is right", type: "textarea", rows: 3, required: true, max: 3000, wide: true, value: q?.explanation }])
          : [{ name: "style", label: "Style", type: "select", options: [["essay", "Essay"], ["structured", "Structured"], ["short", "Short answer"], ["calculation", "Calculation"], ["practical", "Practical"], ["passage", "Passage"]], value: q?.style }, { name: "parts", label: "Parts and marking points", type: "textarea", rows: 8, required: true, max: 15000, wide: true, value: parts, hint: "One part on each line: question | point: marks; point: marks | model answer" }]),
        { name: "mistakes", label: "Common mistakes, one on each line", type: "textarea", rows: 2, max: 1500, wide: true, value: q?.mistakes?.join("\n") }, { name: "alternative", label: "Another way to answer (optional)", type: "textarea", rows: 2, max: 1500, wide: true, value: q?.alternative }, q ? { name: "note", label: "What did you change?", max: 300, wide: true } : null].filter(Boolean), submit, save, { keep: true });
      if (!q) for (const k of ["subject", "type"]) f.inputs[k].addEventListener("change", () => draw(f.inputs.type.value, f.inputs.subject.value));
      host.replaceChildren(f);
    };
    draw(q?.type || "objective", q?.subject || "general-mathematics"); return host;
  }
  async function question(box, id, o, reload) {
    const { question: q, problems, moves, versions, flags } = await api("/questions/" + id), s = o.subjects.find(x => x.slug === q.subject), line = status(), rich = text => { const p = h("span"); if (window.GradePathBank) p.innerHTML = window.GradePathBank.richHtml(text); else p.textContent = text; return p; };
    box.append(back("questions", "WAEC questions"), h("h2", {}, s.name + ": " + (s.topics.find(t => t.code === q.topic)?.title || q.topic)), h("p", {}, state(q), " ", o.sources[q.source]), problems.length ? h("div", { className: "notice" }, h("strong", {}, "The checks found a problem"), h("ul", {}, problems.map(p => h("li", {}, p)))) : null,
      h("div", { className: "ws-box" }, q.passage ? h("p", {}, rich(q.passage)) : null, h("p", {}, rich(q.stem)), q.type === "objective" ? h("ol", { type: "A" }, [..."ABCD"].map(l => h("li", {}, rich(q.options[l]), l === q.answer ? h("strong", {}, " (right answer)") : ""))) : q.parts.map(p => h("section", {}, h("h3", {}, (p.label ? p.label + " " : ""), rich(p.prompt)), h("ul", {}, p.points.map(x => h("li", {}, rich(x.text), " (" + x.marks + ")"))), h("p", {}, h("strong", {}, "Model answer: "), rich(p.model)))), q.explanation ? h("p", {}, h("strong", {}, "Why: "), rich(q.explanation)) : null, q.mistakes?.length ? h("p", {}, h("strong", {}, "Common mistakes: "), rich(q.mistakes.join(" "))) : null, q.alternative ? h("p", {}, h("strong", {}, "Another way: "), rich(q.alternative)) : null),
      h("div", { className: "actions" }, moves.map((to, i) => button(MOVE[to], e => act(line, async () => { const r = await post("/decisions", { ids: [q.id], status: to }); if (!r.changed) throw new Error(r.left[0]?.why || "Nothing was changed."); reload(); return r; }, r => "Question " + r.said + ".", e), i ? "" : "primary"))), line.el,
      facts([["Level", o.levels[q.level]], ["Skill", words(q.skill)], ["Made by", WHO[q.madeBy]], ["Reviewed by", q.reviewer ? q.reviewer + ", " + date(q.reviewedAt) : "Nobody yet"], ["Version", q.version], ["Syllabus", q.syllabus]]),
      flags.length ? h("section", {}, h("h3", {}, "Reports about it"), h("ul", {}, flags.map(f => h("li", {}, REASON[f.reason] + (f.note ? ": " + f.note : "") + " (" + words(f.status) + ")")))) : null, more("Edit this question", questionForm(o, q, async v => { await post("/questions/" + q.id, { ...v, version: q.version }); reload(); }, "Save and send for review")),
      ...heading("History"), table([["Version", v => v.version], ["By", v => v.by], ["Note", v => v.note || "–"], ["When", v => when(v.at)]], versions, { caption: "History", empty: "Not changed since it was made." }));
  }
  const reportsTab = (box, name, again) => browse(box, { label: "Reports", first: "open", states: [["open", "Open"], ["fixed", "Fixed"], ["dismissed", "No change needed"]], empty: "No reports.", load: async p => { const r = await api("/flags?" + p); return { total: r.total, list: r.flags }; },
    columns: [["Question", f => f.saved ? go("questions/" + f.questionId, f.stem) : f.stem], ["Subject", f => name(f.subject)], ["Problem", f => [REASON[f.reason], f.note ? h("p", { className: "help" }, f.note) : ""]], ["Sent", f => date(f.at)], ["", f => f.status === "open" ? [button("Fixed", async () => { await post("/flags/" + f.id, { status: "fixed" }); again(); }), button("No change needed", async () => { await post("/flags/" + f.id, { status: "dismissed" }); again(); }, "quiet")] : ""]] });

  /* ---------- growth over time ---------- */
  const count = n => n.toLocaleString("en-NG"), monthName = (key, how = "long") => new Date(key + "-15T12:00:00Z").toLocaleDateString("en-GB", { month: how, year: how === "long" ? "numeric" : undefined, timeZone: "UTC" });
  const byMonth = (name, list, key, thisMonth) => K.bars(name, list.map(m => ({ label: monthName(m.month), short: monthName(m.month, "short"), value: m[key], text: count(m[key]), now: m.month === thisMonth })), { by: "month", ends: "Most: " + count(Math.max(0, ...list.map(m => m[key]))) });
  async function growth(box) {
    const g = await api("/growth"), now = g.months.at(-1), share = (n, of) => n + " of " + of + (of >= 10 ? " (" + Math.round(n / of * 100) + "%)" : "");
    const change = g.recent.people - g.recent.before;
    box.append(h("p", { className: "help" }, "\"Used GradePath\" means a practice test, a Study Pal question, or work done in a school, centre or group. Reading notes, and work kept only on someone's phone, leave no record here, so the real number is higher. Deleted accounts aren't counted."),
      stats([["People, last 30 days", count(g.recent.people), change === 0 ? "Same as the 30 days before" : count(Math.abs(change)) + (change > 0 ? " more" : " fewer") + " than the 30 days before"], ["New accounts this month", count(now.joined)], ["Schools used this month", count(now.activeSchools)], ["Schools gone quiet", count(g.quiet.total)]]),
      h("div", { className: "charts" }, [["New accounts", "joined"], ["People who used GradePath", "active"], ["Schools that used GradePath", "activeSchools"]].map(([name, key]) => byMonth(name, g.months, key, g.thisMonth))),
      more("See every number", table([["Month", m => monthName(m.month) + (m.month === g.thisMonth ? ", so far" : "")], ["New accounts", m => count(m.joined), { num: 1 }], ["People", m => count(m.active), { num: 1 }], ["New schools", m => count(m.schools), { num: 1 }], ["Schools used", m => count(m.activeSchools), { num: 1 }], ["New students in schools", m => count(m.students), { num: 1 }]], [...g.months].reverse(), { caption: "Growth by month" })),
      ...heading("Who came back", "People who joined in a month, and how many of them used GradePath in each of the next three. The current month is still counting."),
      table([["Joined in", c => monthName(c.month)], ["People", c => count(c.joined), { num: 1 }], ...[1, 2, 3].map(n => [n === 1 ? "1 month later" : n + " months later", c => c.back[n - 1] === null ? "Not yet" : share(c.back[n - 1], c.joined), { num: 1 }])], [...g.cohorts].reverse(), { caption: "Who came back", empty: "Nobody joined in the last 12 months." }),
      ...heading("Schools gone quiet", "Open schools where nobody has done anything for " + g.quiet.days + " days." + (g.quiet.total > g.quiet.schools.length ? " The " + g.quiet.schools.length + " quietest are listed." : "")),
      table([["School", s => can("schools") ? go("schools/" + s.id, s.name) : s.name], ["Last used", s => s.lastAt ? date(s.lastAt) : "Never"], ["Joined", s => date(s.createdAt)]], g.quiet.schools, { caption: "Schools gone quiet", empty: "No open school has gone quiet." }));
  }

  /* A searchable, paged list. `load` gets { q, status, offset }. */
  function browse(box, { label, states, first = "", load, columns, empty, size = 25 }) {
    const q = h("input", { type: "search", maxLength: 60 }), pick = h("select", {}, states.map(([v, t]) => h("option", { value: v, selected: v === first }, t))), list = h("div"), line = status(); let offset = 0, n = 0, timer;
    const run = async () => { const mine = ++n, calm = K.waiting(list, "table"); try { const r = await load(new URLSearchParams({ q: q.value.trim(), status: pick.value, limit: size, offset })); calm(); if (mine !== n) return; line.say("");
      list.replaceChildren(table(columns, r.list, { empty, caption: label }), h("div", { className: "actions" }, h("span", { className: "help" }, r.total ? offset + 1 + " to " + (offset + r.list.length) + " of " + r.total : ""), offset ? button("Earlier", () => { offset -= size; run(); }) : "", offset + size < r.total ? button("Next", () => { offset += size; run(); }) : "")); } catch (e) { calm(); list.replaceChildren(); line.say(e.message, "error"); } };
    q.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { offset = 0; run(); }, 250); }); pick.addEventListener("change", () => { offset = 0; run(); });
    box.append(h("div", { className: "filters" }, h("label", { className: "field" }, "Search", q), h("label", { className: "field" }, "Show", pick)), line.el, list);
    return run();
  }

  async function schools(box, id, reload) {
    if (id && !["pending", "reviewing"].includes(id)) return school(box, id, reload);
    await browse(box, { label: "Schools", first: id, states: [["", "All schools"], ["pending", "Waiting to be checked"], ["reviewing", "Under review"], ["active", "Open"], ["rejected", "Refused"], ["suspended", "Suspended"], ["closed", "Closed"]], empty: "No school matches.", load: async p => { const r = await api("/schools?" + p); return { total: r.total, list: r.schools }; },
      columns: [["School", s => go("schools/" + s.id, s.name)], ["Status", s => s.checker ? [place(s.status), " by " + s.checker] : place(s.status)], ["Kind", s => words(s.kind)], ["Place", s => s.place || "–"], ["Owner", s => s.owner || "–"], ["Students", s => s.students, { num: 1 }], ["Joined", s => date(s.createdAt)]] });
  }
  async function school(box, id, reload) {
    const { school: s, people, modules } = await api("/schools/" + id), line = status(); title(s.name);
    box.append(back("schools", "Schools"), h("p", {}, place(s.status)));
    const said = status(), step = (name, label, tone) => button(label, e => act(said, async () => { await post("/schools/" + id + "/review", { step: name }); reload(); }, { start: "You're checking this school now.", take_over: "You've taken over this check.", put_back: "Put back. Anyone can check it now." }[name], e), tone), r = s.review, other = r && r.by && !r.mine, again = ["pending", "reviewing"].includes(s.status);
    if (other) box.append(h("div", { className: "ws-box" }, h("h3", {}, "Under review"), h("p", {}, r.by + " has been checking this school since " + when(r.since) + "."),
      can("decide") && h("p", { className: "help" }, "Only they can approve or refuse it. Take over if they can't finish."), can("decide") && h("div", { className: "actions" }, step("take_over", "Take over")), said.el));
    else if (again && can("decide")) box.append(h("div", { className: "ws-box" }, h("h3", {}, r?.mine ? "You're checking this school" : "Check this school"), h("p", { className: "help" }, "Call the number, or look the school up, before you approve it. Its owner sees your reason if you refuse."),
      r?.mine ? h("div", { className: "actions" }, h("span", { className: "help" }, "Started " + when(r.since) + ". Nobody else can decide while you do."), step("put_back", "Put back"))
        : h("div", { className: "actions" }, h("span", { className: "help" }, r ? "The person checking it has left." : "Need time to check? Put your name on it first."), step("start", "Start review")), said.el,
      form([{ name: "note", label: "Note or reason", type: "textarea", rows: 2, max: 400, wide: true }], "Approve", async v => { await post("/schools/" + id + "/decision", { decision: "approve", note: v.note }); reload(); }, { done: "School approved." })));
    const f = box.querySelector("form"); if (f) f.querySelector(".actions").append(button("Refuse", e => act(f.line, async () => { await post("/schools/" + id + "/decision", { decision: "reject", note: f.inputs.note.value }); reload(); }, "School refused.", e), "danger"));
    box.append(h("div", { className: "ws-box" }, facts([["Kind", words(s.kind)], ["Address on GradePath", s.slug], ["Phone", K.phone(s.phone)], ["Place", s.place], ["About", s.about], ["Sent in", when(s.submittedAt || s.createdAt)], s.reviewedAt && [again ? "Last decided" : "Decided", when(s.reviewedAt) + " by " + (s.reviewer || "someone who has left")], s.reviewNote && [again ? "Last note" : "Note", s.reviewNote], ["Plan", s.plan]])),
      stats([["Students", s.students], ["Staff", s.staff], ["Campuses", s.campuses], ["Classes", s.classes], ["School Boxes", s.boxes, s.lastSyncAt ? "Last upload " + date(s.lastSyncAt) : ""], ["Last used", s.lastUsedAt ? date(s.lastUsedAt) : "Not yet"]]),
      ...heading("Who runs it"), table([["Email", p => can("users") ? go("users/" + p.id, p.email) : K.email(p.email)], ["Name", p => p.name || "–"], ["Role", p => words(p.role)]], people));
    if (can("billing")) box.append(...heading("Modules", "What the plan includes, unless you choose otherwise for this school. JAMB practice is never part of this."), table([["Module", m => m.name], ["Now", m => tag(m.on ? "On" : m.included ? "Off, the school's choice" : "Not in plan", m.on ? "good" : "")], ["For this school", m => { const pick = h("select", { "aria-label": m.name + " for this school" }, [["", "Follow the plan"], ["true", "Always include"], ["false", "Leave out"]].map(([v, t]) => h("option", { value: v, selected: String(m.own ?? "") === v }, t)));
      pick.addEventListener("change", () => act(line, async () => { await post("/schools/" + id + "/modules", { module: m.key, allowed: pick.value === "" ? null : pick.value === "true" }); reload(); }, "Saved.")); return pick; }]], modules), line.el);
    if (can("decide") && ["active", "suspended"].includes(s.status)) { const off = s.status === "suspended";
      box.append(...heading(off ? "Reopen this school" : "Suspend this school", off ? "Its staff, parents and School Boxes get back in." : "Its staff, parents and School Boxes lose access until someone here reopens it. Nothing is deleted."),
        form(off ? [] : [{ name: "reason", label: "Reason", required: true, max: 200 }], off ? "Reopen" : "Suspend", async v => { await post("/schools/" + id + "/status", { status: off ? "active" : "suspended", reason: v.reason || "" }); reload(); }, { done: off ? "School reopened." : "School suspended." })); }
  }

  async function centres(box, id, reload) {
    await browse(box, { label: "CBT centres", states: [["", "All centres"], ["pending", "Waiting to be checked"], ["approved", "Open"], ["suspended", "Suspended"], ["rejected", "Refused"]], empty: "No centre matches.", load: async p => { const r = await api("/centres?" + p), at = Number(p.get("offset")), q = p.get("q").toLowerCase(), list = r.centres.filter(c => (c.name + " " + c.ownerEmail).toLowerCase().includes(q)); return { total: at + list.length + (r.centres.length === 25 ? 1 : 0), list }; },
      columns: [["Centre", c => c.name], ["Status", c => place(c.status)], ["Owner", c => K.email(c.ownerEmail)], ["Labs", c => c.labs, { num: 1 }], ["Bookings", c => c.bookings, { num: 1 }], ["", c => more("Decide", decide(c, reload))]] });
  }
  function decide(c, reload) {
    const options = { pending: [["approved", "Approve"], ["rejected", "Refuse"]], approved: [["suspended", "Suspend"]], suspended: [["approved", "Reopen"]] }[c.status];
    return options ? form([{ name: "status", label: "Decision", type: "select", options }, { name: "note", label: "Reason, which the centre sees", max: 500 }], "Save", async v => { await post("/centres/" + c.id, v); reload(); }, { done: "Decision saved." }) : h("p", { className: "help" }, "Nothing to decide.");
  }

  async function tickets(box, id, reload) {
    if (id) return ticket(box, id, reload);
    await browse(box, { label: "Support messages", first: "open", states: [["open", "Waiting for us"], ["answered", "Answered"], ["closed", "Closed"], ["", "All"]], empty: "Nobody is waiting.", load: async p => { const r = await api("/tickets?" + p); return { total: r.total, list: r.tickets }; },
      columns: [["Number", t => go("support/" + t.id, t.number)], ["Subject", t => t.subject], ["Status", t => [chip(t.status), " ", t.priority === "urgent" ? tag("Urgent", "bad") : ""]], ["From", t => t.email], ["School", t => t.school || "–"], ["With", t => t.assigned || "Nobody yet"], ["Updated", t => when(t.updatedAt)]] });
  }
  async function ticket(box, id, reload) {
    const { ticket: t, messages, staff: team } = await api("/tickets/" + id); title(t.subject);
    box.append(back("support", "Support"), h("p", {}, t.number, " ", chip(t.status), " ", t.priority === "urgent" ? tag("Urgent", "bad") : ""),
      h("div", { className: "ws-box" }, facts([["From", can("users") ? go("users/" + t.userId, t.email) : K.email(t.email)], ["About", t.topicName], ["School", t.schoolId ? go("schools/" + t.schoolId, t.school) : "–"], ["Sent", when(t.createdAt)]])),
      h("ul", { className: "ws-chat" }, messages.map(m => h("li", { className: m.internal ? "staff internal" : m.staff ? "staff" : "" }, h("strong", {}, m.staff ? m.by || "GradePath" : t.name || t.email), " ", h("span", { className: "help" }, when(m.at) + (m.internal ? " · Staff note, not shown to them" : "")), h("p", {}, m.body)))),
      form([{ name: "message", label: "Reply", type: "textarea", max: 4000, wide: true }, { name: "assignedTo", label: "With", type: "select", value: t.assignedTo, options: [["", "Nobody yet"], ...team.map(s => [s.id, s.email])] }, { name: "priority", label: "Priority", type: "select", value: t.priority, options: [["normal", "Normal"], ["urgent", "Urgent"]] }, { name: "status", label: "Afterwards", type: "select", options: [["", "Mark answered if I reply"], ["open", "Keep open"], ["closed", "Close it"]] }, { name: "internal", label: "Staff note only: don't show it to them", type: "checkbox" }], "Save", async v => { await post("/tickets/" + id, v); reload(); }, { done: "Saved." }));
  }

  async function users(box, id, reload) {
    if (id) return person(box, id, reload);
    await browse(box, { label: "Accounts", states: [["", "All accounts"], ["suspended", "Suspended"], ["active", "Not suspended"]], empty: "No account matches.", load: async p => { const r = await api("/users?" + p); return { total: r.total, list: r.users }; },
      columns: [["Email", u => go("users/" + u.id, u.email)], ["Name", u => u.name || "–"], ["", u => [u.suspended ? tag("Suspended", "bad") : "", u.staff ? tag("GradePath staff", "good") : ""]], ["Email checked", u => u.verified ? "Yes" : "No"], ["Schools", u => u.schools, { num: 1 }], ["Joined", u => date(u.createdAt)]] });
  }
  async function person(box, id, reload) {
    const { user: u, schools: list, tickets: asked } = await api("/users/" + id), line = status(); title(u.name || u.email);
    box.append(back("users", "Accounts"), h("div", { className: "ws-box" }, facts([["Email", h("span", {}, K.email(u.email), u.verified ? "" : " (not checked)")], ["Joined", date(u.createdAt)], ["Signed in on", u.sessions + (u.sessions === 1 ? " device" : " devices")], u.suspendedAt && ["Suspended", when(u.suspendedAt) + ". " + u.suspendReason]])),
      h("p", { className: "help" }, "Study records, results and messages aren't shown here. Opening this page is recorded."),
      h("div", { className: "actions" }, button("Sign out everywhere", e => act(line, () => post("/users/" + id + "/sign-out"), r => "Signed out on " + r.signedOut + (r.signedOut === 1 ? " device." : " devices."), e)), u.canEmail ? button("Email a password reset link", e => act(line, () => post("/users/" + id + "/reset"), "Sent.", e)) : h("span", { className: "help" }, "Reset links need email to be set up.")), line.el,
      ...heading("Schools"), table([["School", s => go("schools/" + s.id, s.name)], ["Role", s => words(s.role)], ["Status", s => words(s.status)]], list, { empty: "Not in a school." }),
      ...(can("support") ? [...heading("Support messages"), table([["Number", t => go("support/" + t.id, t.number)], ["Subject", t => t.subject], ["Status", t => chip(t.status)]], asked, { empty: "None." })] : []));
    if (!u.staff) box.append(...heading(u.suspendedAt ? "Give this account back" : "Suspend this account", u.suspendedAt ? "They can sign in again." : "They're signed out and can't sign in. Nothing is deleted. They see your reason."), form(u.suspendedAt ? [] : [{ name: "reason", label: "Reason", required: true, max: 200 }], u.suspendedAt ? "Give back" : "Suspend", async v => { await post("/users/" + id + "/suspend", { suspended: !u.suspendedAt, reason: v.reason }); reload(); }, { done: u.suspendedAt ? "Account given back." : "Account suspended." }));
  }

  async function billing(box) {
    const host = h("div"); box.append(host);
    K.tabs(host, [{ id: "revenue", label: "Income", render: revenue }, { id: "customers", label: "Customers", render: customers }, { id: "plans", label: "Plans", render: plans }], "Plans and income");
  }
  async function revenue(panel) {
    const r = await api("/revenue"), line = status(), top = Math.max(1, ...r.trend.map(t => t.amount));
    panel.append(r.test ? h("p", { className: "notice" }, "Test mode: these are test payments, not real income.") : "", h("p", { className: "help" }, "Payments checked with Paystack, less refunds. Schools, organisations and centres only; student Plus plans aren't counted here."), stats([["Net income", money(r.net), r.refunded ? money(r.refunded) + " refunded" : ""], ...Object.entries(r.subscriptions).filter(([, v]) => typeof v === "number").map(([k, v]) => [words(k), v])]),
      ...heading("By month"), table([["Month", t => t.month], ["Income", t => money(t.amount), { num: 1 }], ["", t => h("meter", { min: 0, max: top, value: Math.max(0, t.amount), "aria-label": t.month + ": " + money(t.amount) })]], r.trend, { empty: "No payments yet." }),
      h("div", { className: "actions" }, button("Send renewal reminders now", e => act(line, () => post("/reminders"), x => x.sent + " sent.", e))), line.el);
  }
  async function customers(panel, reload) {
    const { customers: list } = await api("/customers?limit=100"), line = status();
    panel.append(line.el, table([["Customer", c => c.name], ["Type", c => words(c.category)], ["Plan", c => c.plan], ["State", c => chip(c.state)], ["Until", c => date(c.periodEnd) || "–"], ["", c => c.state === "suspended" ? button("Give plan back", e => act(line, async () => { await post("/customers/" + c.id, { suspended: false }); reload(); }, "Plan given back.", e))
      : more("Suspend plan", form([{ name: "reason", label: "Reason, which they see", required: true, max: 200 }], "Suspend", async v => { await post("/customers/" + c.id, { suspended: true, reason: v.reason }); reload(); }, { done: "Plan suspended." }))]], list, { empty: "No customers yet." }));
  }
  async function plans(panel, reload) {
    const { plans: list, quotas, modules } = await api("/plans");
    const fields = (p, category, interval) => [{ name: "name", label: "Name", value: p.name, required: true, max: 60 }, ...(interval === "free" ? [] : [{ name: "amount", label: "Price in naira" + (EVERY[interval] ? ", " + EVERY[interval] : ""), type: "number", min: 0, step: "0.01", value: p.amount ? p.amount / 100 : "" }, { name: "trialDays", label: "Free trial, days", type: "number", min: 0, max: 90, value: p.trialDays || 0 }]),
      ...Object.entries(quotas[category]).map(([key, label]) => ({ name: "limit-" + key, label: label + " limit", type: "number", min: 0, value: p.limits?.[key] ?? "", hint: "Blank means no limit" })), { name: "description", label: "Description", type: "textarea", rows: 2, max: 300, value: p.description, wide: true }, ...(interval === "free" ? [] : [{ name: "onSale", label: "On sale: customers can choose it", type: "checkbox", value: p.onSale }])];
    const pack = (v, category, extra = {}) => ({ ...extra, name: v.name, amount: v.amount, trialDays: v.trialDays, description: v.description, onSale: v.onSale, limits: Object.fromEntries(Object.keys(quotas[category]).map(k => [k, v["limit-" + k]])) });
    panel.append(h("p", { className: "help" }, "Limits apply as soon as you save. Nothing is deleted when a customer is over a limit; they just can't add more."));
    for (const p of list) panel.append(more(words(p.category) + ": " + p.name + (p.interval === "free" ? "" : ", ") + (p.interval === "free" ? "" : p.amount ? money(p.amount) + " " + EVERY[p.interval] : "no price set") + (p.onSale ? ", on sale" : ""), form(fields(p, p.category, p.interval), "Save plan", async v => { await post("/plans/" + p.code, pack(v, p.category)); reload(); }, { done: "Plan saved." }),
      ...(p.modulesOff ? [...heading("Modules this plan includes", "Untick a module to leave it out for every customer on this plan."), form(Object.entries(modules).map(([key, label]) => ({ name: key, label, type: "checkbox", value: !p.modulesOff.includes(key) })), "Save modules", async v => { await post("/plans/" + p.code + "/modules", { modulesOff: Object.keys(modules).filter(m => !v[m]) }); reload(); }, { done: "Modules saved." })] : [])));
    panel.append(more("Add a plan", form([{ name: "code", label: "Short code", required: true, max: 40, hint: "Letters, numbers and hyphens, such as school-term" }, { name: "category", label: "For", type: "select", options: Object.keys(quotas).map(c => [c, words(c)]) }, { name: "interval", label: "Paid", type: "select", options: [["monthly", "Every month"], ["annual", "Every year"], ["weekly", "Every week"]] }, { name: "name", label: "Name", required: true, max: 60 }], "Add plan", async v => { await post("/plans/" + v.code.trim().toLowerCase(), { name: v.name, category: v.category, interval: v.interval }); reload(); }, { done: "Plan added." }), h("p", { className: "help" }, "It starts without a price and off sale. Set those next.")));
  }

  async function announcements(box, id, reload) {
    const { announcements: list } = await api("/announcements"), line = status(), local = ms => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16), now = Date.now();
    box.append(h("div", { className: "ws-box" }, h("h3", {}, "New announcement"), form([{ name: "title", label: "Title", required: true, max: 100, wide: true }, { name: "body", label: "Message", type: "textarea", rows: 3, required: true, max: 600, wide: true }, { name: "audience", label: "Who sees it", type: "select", options: [["everyone", "Everyone on GradePath"], ["schools", "School staff only"]] }, { name: "tone", label: "Kind", type: "select", options: [["info", "Information"], ["warning", "Warning"]] }, { name: "startsAt", label: "Starts", type: "datetime-local", value: local(now), required: true }, { name: "endsAt", label: "Ends", type: "datetime-local", value: local(now + 86_400_000), required: true }], "Publish", async v => { await post("/announcements", v); reload(); }, { done: "Announcement published." })),
      ...heading("Earlier"), line.el, table([["Title", a => a.title], ["State", a => chip(a.state)], ["For", a => a.audience === "schools" ? "School staff" : "Everyone"], ["Shows", a => when(a.startsAt) + " to " + when(a.endsAt)], ["By", a => a.by || "–"], ["", a => ["showing", "scheduled"].includes(a.state) ? button("Take down", e => act(line, async () => { await post("/announcements/" + a.id + "/withdraw"); reload(); }, "Announcement taken down.", e)) : ""]], list, { empty: "No announcements yet." }));
  }
  async function health(box, id, reload) {
    const { checks, at } = await api("/health"), bad = checks.filter(c => c.state === "problem").length;
    box.append(h("p", {}, bad ? bad + (bad === 1 ? " thing needs" : " things need") + " attention." : "Nothing needs attention."), table([["Check", c => c.name], ["State", c => tag({ ok: "Working", problem: "Look at this", off: "Not set up" }[c.state], TONE[c.state])], ["Detail", c => c.text]], checks), h("div", { className: "actions" }, button("Check again", reload), h("span", { className: "help" }, "Checked " + when(at))));
  }
  const ACTIONS = { "school.approve": "Approved a school", "school.refuse": "Refused a school", "school.reapply": "Sent a school again", "school.review_start": "Started checking a school", "school.review_taken": "Took over checking a school", "school.review_end": "Stopped checking a school", "platform.login": "Signed in to Super Admin", "platform.login_failed": "Failed to sign in to Super Admin", "platform.enrol": "Set up an authenticator", "platform.recovery_code": "Used a recovery code", "platform.staff_add": "Added a staff member", "platform.staff_remove": "Removed a staff member", "platform.staff_level": "Changed a staff level", "platform.staff_reset": "Reset someone's sign-in", "platform.setting": "Changed a setting", "platform.allowance": "Changed a Study Pal allowance", "account.view": "Opened an account", "account.suspend": "Suspended an account", "account.unsuspend": "Gave an account back", "account.sign_out": "Signed someone out", "account.reset_link": "Sent a reset link", "support.reply": "Replied to a ticket", "support.note": "Added a staff note", "support.update": "Updated a ticket", "billing.plan": "Changed a plan", "billing.plan_modules": "Changed a plan's modules", "school.entitlement": "Changed a school's modules", "announcement.publish": "Published an announcement", "announcement.withdraw": "Took down an announcement" };
  /* An entry's facts, then each change. For a school's own entries the server sends only the name of what changed. */
  const said = (name, v) => v === true ? "on" : v === false ? "off" : v === "" || v === null ? "nothing" : /^amount$/i.test(name) && typeof v === "number" ? money(v) : String(v);
  const label = name => words(name.replace(/teacherId$/, "teacher").replace(/Id$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase());
  function detail(e) {
    const facts = Object.entries(e.detail).filter(([, v]) => v !== "" && v !== null && v !== undefined).map(([k, v]) => label(k) + ": " + (typeof v === "object" ? JSON.stringify(v) : said(k, v))).join(", ").slice(0, 160);
    const known = e.changed.filter(c => "from" in c), hidden = e.changed.filter(c => !("from" in c) && c.name).map(c => label(c.name).toLowerCase());
    return [facts, ...known.map(c => h("span", { className: "was" }, (c.name ? label(c.name) + ": was " : "Was ") + said(c.name, c.from) + ", now " + said(c.name, c.to))), hidden.length ? h("span", { className: "was" }, "Changed: " + hidden.join(", ")) : ""].filter(Boolean);
  }

  async function activity(box) {
    const q = h("input", { type: "search", maxLength: 60 }), area = h("select", {}, [["", "Everything"], ["platform", "Super Admin"], ["school", "Schools"], ["account", "Accounts"], ["support", "Support"], ["billing", "Plans and payments"], ["finance", "School money"], ["announcement", "Announcements"]].map(([v, t]) => h("option", { value: v }, t))), list = h("div"), line = status(); let entries = [], next = null, timer, n = 0;
    const run = async fresh => { const mine = ++n; try { const r = await api("/activity?" + new URLSearchParams({ q: q.value.trim(), area: area.value, ...(fresh ? {} : { before: next }) })); if (mine !== n) return; entries = fresh ? r.entries : [...entries, ...r.entries]; next = r.next; line.say("");
      list.replaceChildren(table([["When", e => when(e.at)], ["What", e => ACTIONS[e.action] || words(e.action.replace(/\./g, " "))], ["Who", e => e.by || "GradePath"], ["School", e => e.school || "–"], ["Detail", detail]], entries, { empty: "Nothing matches.", caption: "Activity" }), next ? h("div", { className: "actions" }, button("Show older", () => run(false))) : ""); } catch (e) { line.say(e.message, "error"); } };
    q.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => run(true), 250); }); area.addEventListener("change", () => run(true));
    box.append(h("p", { className: "help" }, "Every change here and in schools is kept. Nobody can edit or delete this list. For a school's own changes you see what was changed, but not the values: only the school sees those."), h("div", { className: "filters" }, h("label", { className: "field" }, "Email or school", q), h("label", { className: "field" }, "About", area)), line.el, list);
    await run(true);
  }
  async function staff(box, id, reload) {
    const { staff: list } = await api("/staff"), line = status(), shown = h("div"), levels = Object.entries(LEVEL);
    const code = r => shown.replaceChildren(secret("Setup code", r.setupCode, "Give this to them privately. It works once, with their own password, until " + when(r.expiresAt) + ". It won't be shown again."));
    box.append(h("p", { className: "help" }, "Super Admins can do everything. Support looks after schools, centres, accounts, messages and announcements. Billing looks after plans, customers and modules."), line.el, shown, table([["Email", s => K.email(s.email)], ["Can do", s => s.me ? LEVEL[s.level] + " (you)" : h("select", { "aria-label": "Level for " + s.email, onchange: e => act(line, async () => { await post("/staff/" + s.id, { level: e.target.value }); }, "Saved.").then(ok => ok === undefined && reload()) }, levels.map(([v, t]) => h("option", { value: v, selected: v === s.level }, t)))], ["Sign-in", s => s.ready ? tag("Ready", "good") : tag("Not set up yet", "warn")], ["Last here", s => when(s.seenAt) || "–"],
      ["", s => s.me ? "" : [button("New setup code", e => act(line, async () => { code(await post("/staff/" + s.id, { action: "reset" })); }, "Their old codes and sessions have ended.", e)), " ", button("Remove", e => act(line, async () => { await post("/staff/" + s.id, { action: "remove" }); reload(); }, "Removed.", e), "danger")]]], list),
      h("div", { className: "ws-box" }, h("h3", {}, "Add someone"), form([{ name: "email", label: "Their GradePath email", type: "email", required: true, hint: "They need a GradePath account first." }, { name: "level", label: "Can do", type: "select", options: levels.slice(1).concat([levels[0]]) }], "Add", async v => { const r = await post("/staff", v); await reload(); $("view").querySelector(".ws-stack > div").replaceChildren(secret("Setup code for " + v.email, r.setupCode, "Give this to them privately. It works once, with their own password, until " + when(r.expiresAt) + ". It won't be shown again.")); }, { done: "" })));
  }
  async function settings(box) {
    const [{ settings: list }, { allowances }] = await Promise.all([api("/settings"), api("/allowances")]), line = status();
    box.append(line.el, h("ul", { className: "queue" }, list.map(s => { const tick = h("input", { type: "checkbox", checked: s.on, onchange: async () => { const ok = await act(line, () => post("/settings", { key: s.key, on: tick.checked }), s.name + (tick.checked ? " is on." : " is off.")); if (ok === undefined) tick.checked = !tick.checked; } }); return h("li", {}, h("div", {}, h("strong", {}, s.name), h("p", { className: "help" }, s.about)), h("label", { className: "ws-check" }, tick, " On")); })),
      ...heading("Study Pal questions", "How many answered questions each kind of account gets."), ...allowances.map(a => form([{ name: "allowance", label: a.name, type: "number", min: 0, max: 10000, value: a.allowance, required: true }], "Save", v => post("/allowances", { tier: a.tier, allowance: Number(v.allowance) }), { keep: true })));
  }

  /* ---------- start ---------- */
  async function start() {
    try { me = (await K.api("/me")).me; } catch (error) { gate(error.message); return; }
    if (!me) { gate(); return; }
    $("boot").hidden = true; $("gate").hidden = true; $("gate-body").replaceChildren(); $("office").hidden = false;
    $("who").textContent = me.email + " · " + LEVEL[me.level];
    const mine = PAGES.filter(p => can(p[2])), groups = [...new Set(mine.map(p => p[5]))];
    $("nav").replaceChildren(...groups.map((group, n) => h("div", { className: "nav-group", role: group ? "group" : null, "aria-labelledby": group ? "nav-g" + n : null }, group ? h("p", { id: "nav-g" + n }, group) : null, mine.filter(p => p[5] === group).map(([id, name, , , picture]) => h("a", { href: "#" + id, "data-page": id }, K.icon(picture), h("span", {}, name))))));
    await route();
  }
  window.addEventListener("hashchange", () => { if (me) route().then(() => { $("title").focus(); window.scrollTo(0, 0); }); });
  $("menu").addEventListener("click", () => { const open = document.querySelector(".rail").classList.toggle("open"); $("menu").setAttribute("aria-expanded", String(open)); if (open) { window.GradePathMotion?.open($("nav")); window.GradePathMotion?.open(document.querySelector(".rail-foot")); } });
  $("sign-out").addEventListener("click", async () => { try { await K.api("/logout", "POST", {}); } catch { /* the session had already ended */ } me = null; location.hash = ""; view.replaceChildren(); gate("You're signed out."); });
  start();
})();
