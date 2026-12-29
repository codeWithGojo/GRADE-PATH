/* JAMB CBT mock screen. Logic lives in cbt.js; this file only draws and wires events. */
(function () {
  "use strict";
  const { byId, onPage, notify } = GP;
  const B = window.GradePathBank, QB = window.GradePathQBank, CBT = window.GradePathCBT, F = window.GradePathFrequency, A = window.GradePathAdaptive;
  const content = window.GradePathBankContent;
  const questions = [...content.questions, ...(window.GradePathChallenge?.questions() || [])].map(B.normalizeQuestion).filter(q => !B.validateQuestion(q).length);
  const byId_ = Object.fromEntries(questions.map(q => [q.id, q]));
  const HISTORY_KEY = "gradepath-cbt-history";
  const storage = (() => { try { localStorage.setItem("gp-probe", "1"); localStorage.removeItem("gp-probe"); return localStorage; } catch { return null; } })();
  const memory = new Map();
  const store = storage || { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) };

  let session = null;
  let timer = 0;
  let lastResult = null;

  const pool = name => questions.filter(q => q.type === "objective" && q.subject === name);
  const selects = ["cbt-s1", "cbt-s2", "cbt-s3"].map(byId);
  const chosenNames = () => [QB.ENGLISH, ...selects.map(select => select.value)];

  /* Published syllabus questions: the index says how many each subject has; a subject's file loads only when it is needed. */
  let packs = [], loaded = new Set(), index = null;
  const packIndex = () => index ??= QB.loadPack("index").then(data => { packs = data.subjects.filter(s => s.count); }).catch(() => { index = null; });
  async function loadSubjects(names) {
    await packIndex();
    for (const pack of packs.filter(p => names.includes(p.name) && !loaded.has(p.slug))) {
      const data = await QB.loadPack(pack.slug);
      if (loaded.has(pack.slug)) continue;
      loaded.add(pack.slug);
      Object.assign(content.passages, data.passages);
      for (const q of data.questions.map(B.normalizeQuestion)) if (!byId_[q.id] && !B.validateQuestion(q).length) { questions.push(q); byId_[q.id] = q; }
    }
  }
  const subjectNames = () => [...new Set([...questions.filter(q => q.type === "objective").map(q => q.subject), ...packs.map(p => p.name)])].sort();
  const available = name => pool(name).length + (packs.find(p => p.name === name && !loaded.has(p.slug))?.count || 0);

  function fillSubjects() {
    const before = selects.map(select => select.value), names = subjectNames().filter(name => name !== QB.ENGLISH);
    selects.forEach((select, i) => {
      select.replaceChildren(...names.map(name => new Option(name, name)));
      if (names.includes(before[i])) select.value = before[i];
      else select.selectedIndex = Math.min(i, names.length - 1);
    });
    fillPractice();
    fillChallenge();
    describePool();
  }

  /* Says plainly when a subject does not have enough questions yet for a full-length mock. */
  function describePool() {
    const problem = QB.checkCombination(chosenNames(), subjectNames());
    const short = chosenNames().filter(name => available(name) < QB.questionsFor(name));
    const total = chosenNames().reduce((sum, name) => sum + Math.min(available(name), QB.questionsFor(name)), 0);
    byId("cbt-pool").textContent = problem || (short.length
      ? "This mock will have " + total + " questions instead of 180, because we are still writing questions for " + short.join(", ") + "."
      : "Full mock: 60 Use of English questions and 40 in each of your other subjects, 180 in all.");
  }
  selects.forEach(select => select.addEventListener("change", describePool));

  /* ---------- practice mock: any 1 to 4 subjects, a chosen length, and answers explained along the way ---------- */
  const kind = () => document.querySelector('[name="cbt-kind"]:checked').value;
  const practiceNames = () => [...document.querySelectorAll("#cbt-practice-subjects input:checked")].map(box => box.value);
  function fillPractice() {
    const kept = byId("cbt-practice-subjects").childElementCount ? practiceNames() : [QB.ENGLISH];
    byId("cbt-practice-subjects").replaceChildren(...subjectNames().map(name => {
      const label = document.createElement("label"), box = Object.assign(document.createElement("input"), { type: "checkbox", value: name, checked: kept.includes(name) });
      label.className = "check"; label.append(box, " " + name);
      return label;
    }));
  }
  function showForms() {
    const saved = !byId("cbt-resume").hidden;
    byId("cbt-kind").hidden = saved;
    byId("cbt-form").hidden = saved || kind() !== "full";
    byId("cbt-practice").hidden = saved || kind() !== "practice";
    byId("cbt-challenge").hidden = saved || kind() !== "challenge";
    if (!byId("cbt-challenge").hidden) describeSupply();
    drawAdvice();
  }

  /* ---------- Challenge Mode: chosen levels, recommended time, and results by level and topic ---------- */
  const ticked = id => [...document.querySelectorAll("#" + id + " input:checked")].map(box => box.value);
  function boxes(id, options, kept) {
    byId(id).replaceChildren(...options.map(([value, text, hint]) => {
      const label = document.createElement("label"), box = Object.assign(document.createElement("input"), { type: "checkbox", value, checked: kept.includes(String(value)) });
      label.className = "check"; label.append(box, " " + text);
      if (hint) label.append(Object.assign(document.createElement("span"), { className: "help", textContent: " " + hint }));
      return label;
    }));
  }
  function fillChallenge() {
    boxes("cbt-challenge-subjects", subjectNames().map(name => [name, name]), byId("cbt-challenge-subjects").childElementCount ? ticked("cbt-challenge-subjects") : ["Mathematics"]);
    if (!byId("cbt-challenge-levels").childElementCount) boxes("cbt-challenge-levels", A.LEVELS.map(l => [l.level, l.name, l.about]), ["4", "5", "6"]);
    describeSupply();
  }
  function describeSupply() {
    const names = ticked("cbt-challenge-subjects"), counts = A.supply(questions, names), levels = ticked("cbt-challenge-levels").map(Number);
    const ready = levels.reduce((sum, level) => sum + counts[level], 0), waiting = packs.filter(p => names.includes(p.name) && !loaded.has(p.slug)).reduce((sum, p) => sum + p.count, 0);
    byId("cbt-challenge-supply").textContent = !names.length ? "Choose a subject." : !levels.length ? "Choose a level."
      : ready + (ready === 1 ? " question" : " questions") + " ready: " + levels.map(level => A.levelInfo(level).name + " " + counts[level]).join(", ") + "." + (waiting ? " More load when you start." : "") + (ready + waiting < 10 ? " We are still writing questions at these levels." : "");
  }
  byId("cbt-challenge").addEventListener("change", describeSupply);

  /* Everything this student has answered: mocks and sets here, and the Practice page. */
  function attempts() {
    const here = history().flatMap(entry => (entry.attempts || []).map(a => ({ ...a, level: a.level || A.levelOf(byId_[a.id]).level, at: a.at || entry.at })));
    return [...here, ...(window.GradePathPractice?.attempts?.() || []).map(a => ({ ...a, level: A.levelOf(byId_[a.id] || a).level }))];
  }
  async function startChallenge({ names, levels, count, pace, focus }, say) {
    try { await loadSubjects(names); } catch (error) { return say(error.message, "error"); }
    const seed = Date.now() % 2147483647, chosen = A.pick(questions, A.profile(attempts()), { subjects: names, levels, count, focus, random: B.rng(seed) });
    if (!chosen.length) return say("There are no questions at these levels yet. Choose more levels or another subject.", "error");
    const subjects = names.map(name => ({ name, questionIds: chosen.filter(q => q.subject === name).map(q => q.id) })).filter(s => s.questionIds.length);
    const next = CBT.createSession({ mode: "challenge", label: "Challenge", subjects, minutes: Math.max(1, Math.ceil(chosen.reduce((sum, q) => sum + A.secondsFor(q), 0) * pace / 60)) });
    const quota = GP.useQuota("set");
    if (!quota.allowed) return say(quota.message, "error");
    say("");
    begin(next);
  }
  byId("cbt-challenge").addEventListener("submit", async event => {
    event.preventDefault();
    const say = (text, tone) => GP.status("cbt-challenge-status", text, tone), names = ticked("cbt-challenge-subjects"), levels = ticked("cbt-challenge-levels").map(Number);
    if (!names.length || names.length > 4) return say(names.length ? "Choose no more than 4 subjects." : "Choose at least one subject.", "error");
    if (!levels.length) return say("Choose at least one level.", "error");
    const button = event.target.querySelector('[type="submit"]');
    button.disabled = true;
    try { await startChallenge({ names, levels, count: Number(byId("cbt-challenge-count").value), pace: Number(byId("cbt-challenge-time").value), focus: byId("cbt-challenge-focus").value }, say); }
    finally { button.disabled = false; }
  });

  /* Advice drawn from the student's own answers. It stays hidden until there are enough of them. */
  function drawAdvice() {
    const p = A.profile(attempts()), card = byId("cbt-advice"), h = window.GradePathKit?.h, first = A.priorities(p, { limit: 5 });
    card.hidden = !h || p.total < A.MIN_EVIDENCE || !byId("cbt-resume").hidden;
    if (card.hidden) return;
    const share = row => Math.round(row.accuracy * 100) + "%", note = h("p", { className: "status", role: "status" });
    const change = row => row.change === null ? "" : row.change > 0.1 ? "Improving" : row.change < -0.1 ? "Slipping" : "Steady", secs = ms => ms ? Math.round(ms / 1000) + " s" : "";
    const start = (t, button) => { button.disabled = true; startChallenge({ names: [t.subject], levels: [t.next.level - 1, t.next.level, t.next.level + 1].filter(n => n >= 1 && n <= 6), count: 10, pace: 1.5, focus: "adaptive" }, (text, tone) => { note.textContent = text; note.dataset.tone = tone || ""; }).finally(() => { button.disabled = false; }); };
    byId("cbt-advice-body").replaceChildren(
      h("p", { className: "help" }, "From " + p.total + " answers on this device. " + p.correct + " were correct."),
      first.length ? h("ul", { className: "cbt-advice-list" }, first.map(t => h("li", {},
        h("div", {}, h("strong", {}, t.topic), h("span", { className: "help" }, " " + t.subject + " · " + t.correct + " of " + t.total + " correct"), h("p", { className: "help" }, t.next.reason)),
        h("div", { className: "actions" }, t.next.move === "notes" ? h("button", { type: "button", onclick: () => window.GP.go("topics") }, "Read the notes") : null, h("button", { type: "button", onclick: event => start(t, event.currentTarget) }, "Practise at " + A.levelInfo(t.next.level).name))))) : h("p", {}, "No weak topics stand out. Try a higher level in Challenge Mode."),
      p.repeated.length ? h("p", {}, p.repeated.length + (p.repeated.length === 1 ? " question has" : " questions have") + " caught you more than once: " + [...new Set(p.repeated.map(r => r.topic))].slice(0, 4).join(", ") + ".") : null,
      h("details", {}, h("summary", {}, "Accuracy by subject and level"), h("div", { className: "table-wrap" },
        h("table", {}, h("thead", {}, h("tr", {}, ["Subject", "Answered", "Correct", "Usual time", "Lately"].map(t => h("th", { scope: "col" }, t)))), h("tbody", {}, p.subjects.map(s => h("tr", {}, h("th", { scope: "row" }, s.subject), h("td", {}, s.total), h("td", {}, share(s)), h("td", {}, secs(s.medianMs)), h("td", {}, change(s)))))),
        h("table", {}, h("thead", {}, h("tr", {}, ["Level", "Answered", "Correct", "Usual time", "Lately"].map(t => h("th", { scope: "col" }, t)))), h("tbody", {}, p.levels.map(l => h("tr", {}, h("th", { scope: "row" }, l.name), h("td", {}, l.total), h("td", {}, share(l)), h("td", {}, secs(l.medianMs)), h("td", {}, change(l)))))))), note);
  }

  /* After any set: how each level went, how the time was spent, and what to look at first. */
  function drawAnalysis(done) {
    const h = window.GradePathKit?.h, box = byId("cbt-analysis");
    if (!h) { box.hidden = true; return; }
    const r = A.analyse(done.subjects.flatMap(s => s.questionIds.map(id => ({ q: byId_[id], given: done.answers[id], ms: done.times?.[id] })))), secs = ms => Math.round(ms / 1000) + " s";
    const rows = (head, list, name) => h("div", { className: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, [head, "Correct", "Average time"].map(t => h("th", { scope: "col" }, t)))), h("tbody", {}, list.map(x => h("tr", {}, h("th", { scope: "row" }, name(x)), h("td", {}, x.correct + " of " + x.total), h("td", {}, x.ms ? secs(x.ms / x.total) : "Not timed"))))));
    box.hidden = false;
    box.replaceChildren(h("h3", {}, "By level"), rows("Level", r.levels, x => x.name), h("h3", {}, "By topic"), rows("Topic", r.topics.slice(0, 12), x => x.topic + (done.subjects.length > 1 ? " (" + x.subject + ")" : "")),
      h("h3", {}, "Your time"), h("p", {}, r.averageMs ? "You spent " + secs(r.averageMs) + " on a question on average. " + (r.slow.length ? r.slow.length + (r.slow.length === 1 ? " question took" : " questions took") + " much longer than recommended. " : "None took much longer than recommended. ") + (r.rushed.length ? r.rushed.length + (r.rushed.length === 1 ? " wrong answer was" : " wrong answers were") + " given very quickly, so slow down on those." : "") : "This set was too short to time."));
  }

  /* A student who thinks a question is wrong can say so. It reaches GradePath's support desk; with no account it stays on this device. */
  const REPORTS = "gradepath-question-reports", REASONS = ["The answer is wrong", "Two options are correct", "The question is unclear", "The explanation is wrong", "It is not on the syllabus", "Something else"];
  function reportForm(q) {
    const h = window.GradePathKit?.h;
    if (!h) return document.createTextNode("");
    const reason = h("select", {}, REASONS.map(text => h("option", {}, text))), detail = h("textarea", { maxLength: 600, rows: 3 }), line = h("p", { className: "status", role: "status" });
    const form = h("form", { className: "cbt-report", hidden: true, onsubmit: async event => {
      event.preventDefault();
      const button = form.querySelector("button"), report = { id: q.id, reason: reason.value, detail: detail.value.trim(), at: new Date().toISOString() };
      button.disabled = true;
      try {
        await window.GradePathKit.api("/support", "POST", { topic: "practice", subject: "Question report: " + q.id, message: report.reason + ".\n\n" + (report.detail ? report.detail + "\n\n" : "") + "Question " + q.id + " (" + q.subject + ", " + q.topic + "): " + q.stem.slice(0, 500) });
        line.textContent = "Thank you. Your report was sent, and the reply will be under Account.";
      } catch {
        let kept = [];
        try { kept = JSON.parse(store.getItem(REPORTS) || "[]"); store.setItem(REPORTS, JSON.stringify([...kept, report].slice(-50))); } catch { /* the message below still stands */ }
        line.textContent = "It wasn't sent. We kept it on this device. Sign in and send it again to reach us.";
        button.disabled = false;
      }
    } }, h("label", { className: "field" }, "What is wrong?", reason), h("label", { className: "field" }, "Details (optional)", detail), h("button", { type: "submit" }, "Send report"), line);
    return h("div", {}, h("button", { type: "button", className: "quiet", onclick: event => { form.hidden = !form.hidden; event.currentTarget.setAttribute("aria-expanded", String(!form.hidden)); }, "aria-expanded": "false" }, "Report this question"), form);
  }
  window.GradePathReportQuestion = reportForm;
  byId("cbt-kind").addEventListener("change", showForms);
  byId("cbt-practice").addEventListener("submit", async event => {
    event.preventDefault();
    const say = (text, tone) => GP.status("cbt-practice-status", text, tone), names = practiceNames();
    if (!names.length || names.length > 4) return say(names.length ? "Choose no more than 4 subjects." : "Choose at least one subject.", "error");
    const button = event.target.querySelector('[type="submit"]');
    button.disabled = true;
    try { await loadSubjects(names); }
    catch (error) { return say(error.message, "error"); }
    finally { button.disabled = false; }
    const seed = Date.now() % 2147483647, count = Number(byId("cbt-practice-count").value);
    const subjects = names.map((name, i) => ({ name, questionIds: subjectQuestions(name, seed + i, count) }));
    const total = subjects.reduce((sum, subject) => sum + subject.questionIds.length, 0);
    let next;
    try { next = CBT.createSession({ mode: "practice", label: "Practice mock", subjects, minutes: Math.max(5, Math.round(total * Number(byId("cbt-practice-minutes").value))) }); }
    catch (error) { return say(error.message, "error"); }
    next.explain = byId("cbt-practice-explain").checked;
    const quota = GP.useQuota("set");
    if (!quota.allowed) return say(quota.message, "error");
    say("");
    begin(next);
  });
  fillSubjects();

  function history() {
    try { return JSON.parse(store.getItem(HISTORY_KEY) || "[]").slice(-20); } catch { return []; }
  }

  /* Seeded per attempt so a refresh rebuilds the same order from the saved ids. */
  function subjectQuestions(name, seed, count = QB.questionsFor(name)) {
    const picked = B.shuffle(pool(name), seed).slice(0, count);
    /* Questions on the same passage stay together, in the order they were written. */
    const order = new Map(questions.map((q, i) => [q.id, i])), done = new Set(), out = [];
    for (const q of picked) {
      if (done.has(q.id)) continue;
      const group = q.passageId ? picked.filter(p => p.passageId === q.passageId).sort((a, b) => order.get(a.id) - order.get(b.id)) : [q];
      for (const item of group) { done.add(item.id); out.push(item.id); }
    }
    return out;
  }

  function show(view) {
    byId("cbt-setup").hidden = view !== "setup";
    byId("cbt-screen").hidden = view !== "exam";
    byId("cbt-result").hidden = view !== "result";
    document.body.classList.toggle("cbt-active", view === "exam");
    if (view !== "setup") byId("cbt-advice").hidden = true;
  }

  function persist() {
    const ok = CBT.save(store, session);
    byId("cbt-save").textContent = ok ? "Saved" : "Not saved: storage full";
    byId("cbt-save").dataset.state = ok ? "ok" : "error";
  }

  function update(next) {
    session = next;
    persist();
    if (session.submitted) return finish();
    draw();
  }

  /* With explanations on, the first answer stands: the right one is on screen by then. */
  function choose(index) {
    if (session.explain && session.answers[CBT.currentId(session)] !== undefined) return;
    update(CBT.answer(session, index));
  }

  function draw() {
    const id = CBT.currentId(session);
    const q = byId_[id];
    const { s, i } = session.current;
    const subject = session.subjects[s];
    byId("cbt-tabs").replaceChildren(...session.subjects.map((item, index) => {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.role = "tab";
      tab.textContent = item.name;
      tab.setAttribute("aria-selected", String(index === s));
      tab.addEventListener("click", () => update(CBT.goTo(session, index, 0)));
      return tab;
    }));
    const passage = q.passageId && content.passages[q.passageId];
    const chosen = session.answers[id], told = Boolean(session.explain) && chosen !== undefined;
    byId("cbt-question").innerHTML =
      '<p class="cbt-meta">' + B.escapeHtml(subject.name) + " · Question " + (i + 1) + " of " + subject.questionIds.length +
      ' <span class="source-label">' + B.escapeHtml(B.sourceLabel(q.source)) + "</span>" + (session.mode === "challenge" ? ' <span class="source-label">' + A.levelInfo(A.levelOf(q).level).name + "</span>" : "") + "</p>" +
      (passage ? '<details class="cbt-passage" open><summary>' + B.escapeHtml(passage.title) + "</summary><p>" + B.richHtml(passage.text) + "</p></details>" : "") +
      '<p class="cbt-stem">' + B.richHtml(q.stem) + "</p>" +
      (q.image ? '<img class="cbt-figure" alt="' + B.escapeHtml(q.image.alt) + '" src="' + B.escapeHtml(q.image.src) + '" loading="lazy">' : "") +
      '<div class="cbt-options" role="radiogroup" aria-label="Options">' + q.options.map((option, index) =>
        '<button type="button" role="radio" class="cbt-option" data-index="' + index + '" aria-checked="' + (chosen === index) + '"' + (told ? ' aria-disabled="true"' + (index === q.answer ? ' data-mark="right"' : index === chosen ? ' data-mark="wrong"' : "") : "") + '><span class="cbt-letter">' +
        "ABCDE"[index] + "</span><span>" + B.richHtml(option) + "</span></button>").join("") + "</div>" +
      (told ? '<div class="cbt-why" role="status"><p><strong>' + (chosen === q.answer ? "Correct." : "Not quite. The answer is " + "ABCDE"[q.answer] + ".") + "</strong></p><p>" + B.richHtml(q.explanation) + '</p><p class="review-label">' + B.escapeHtml(B.reviewLabel(q.review)) + "</p></div>" : "");
    byId("cbt-question").querySelectorAll(".cbt-option").forEach(button =>
      button.addEventListener("click", () => choose(Number(button.dataset.index))));
    const grid = CBT.progress(session)[s];
    byId("cbt-grid").replaceChildren(...grid.items.map(item => {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.textContent = item.i + 1;
      cell.className = [item.answered && "answered", item.flagged && "flagged", item.current && "current"].filter(Boolean).join(" ");
      cell.setAttribute("aria-label", "Question " + (item.i + 1) + (item.answered ? ", answered" : "") + (item.flagged ? ", flagged" : ""));
      if (item.current) cell.setAttribute("aria-current", "true");
      cell.addEventListener("click", () => update(CBT.goTo(session, s, item.i)));
      return cell;
    }));
    byId("cbt-flag").setAttribute("aria-pressed", String(Boolean(session.flags[id])));
    drawTimer();
  }

  function drawTimer() {
    const left = CBT.remaining(session);
    byId("cbt-timer").textContent = CBT.formatTime(left);
    byId("cbt-timer").dataset.low = String(left < 5 * 60000);
  }

  function loop() {
    clearInterval(timer);
    timer = setInterval(() => {
      if (!session || session.submitted) return clearInterval(timer);
      session = CBT.tick(session);
      /* Persist the clock every 5 s so a crash costs at most a few seconds. */
      if (Math.floor(session.remainingMs / 1000) % 5 === 0) persist();
      if (session.submitted) { persist(); finish(); } else drawTimer();
    }, 1000);
  }

  function begin(next) {
    session = next;
    persist();
    show("exam");
    draw();
    loop();
    byId("cbt-question").focus?.();
  }

  function finish() {
    clearInterval(timer);
    const result = CBT.score(session, byId_);
    lastResult = { result, mode: session.mode, label: session.label };
    const attempts = session.subjects.flatMap(subject => subject.questionIds.map(id => ({ id, topic: byId_[id]?.topic, subject: subject.name, correct: session.answers[id] === byId_[id]?.answer, level: A.levelOf(byId_[id]).level, ms: session.times?.[id] || 0 })));
    const past = history();
    if (!past.some(entry => entry.id === session.id)) {
      past.push({ id: session.id, at: session.submittedAt, mode: session.mode, total: result.total, max: result.max, attempts });
      try { store.setItem(HISTORY_KEY, JSON.stringify(past.slice(-20))); } catch { /* history is optional */ }
    }
    CBT.clear(store);
    show("result");
    byId("cbt-total").textContent = result.total + " / " + result.max;
    byId("cbt-result-note").textContent = (session.autoSubmitted ? "Time ran out, so your answers were submitted automatically. " : "") +
      result.answered + " of " + result.questions + " questions answered. Each subject is scaled to 100. This is a practice estimate, not a JAMB result.";
    byId("cbt-breakdown").replaceChildren(...result.subjects.map(subject => GP.row(subject.name, subject.correct + " of " + subject.total + " correct", Object.assign(document.createElement("strong"), { textContent: subject.score + " / 100" }))));
    byId("cbt-result-title").textContent = session.mode === "challenge" ? "Your challenge score" : "Your mock score";
    drawAnalysis(session);
    drawReview(session);
    const weakness = F.weaknessFromAttempts(attempts);
    const ranked = F.priorityList(questions, weakness, { limit: 5 }).filter(item => item.weakness > 0.4);
    GP.renderList("cbt-weak", ranked.map(item => GP.row(item.topic, item.subject + (item.hot ? " · Hot topic" : "") + " · " + Math.round((1 - item.weakness) * 100) + "% estimated mastery")), "No weak topics stood out in this mock.");
    planRevision(weakness);
    byId("cbt-result-title").focus();
    session = null;
  }

  /* Every question with the student's answer, the right answer and the explanation. */
  function drawReview(done) {
    byId("cbt-review").replaceChildren(...done.subjects.flatMap(subject => subject.questionIds.map((id, i) => {
      const q = byId_[id], given = done.answers[id], right = given === q.answer, item = document.createElement("details");
      item.className = "lib-question";
      item.innerHTML = '<summary><span class="lib-stem">' + B.escapeHtml(subject.name) + " " + (i + 1) + ". " + B.richHtml(q.stem) + '</span><span class="lib-tags"><span class="tag">' +
        (right ? "Correct" : given === undefined ? "Not answered" : "Wrong") + '</span><span class="review-label">' + B.escapeHtml(B.reviewLabel(q.review)) + "</span></span></summary>" +
        '<ol type="A">' + q.options.map((option, n) => "<li" + (n === q.answer ? ' class="is-answer"' : "") + ">" + B.richHtml(option) + (n === given && !right ? " (your answer)" : "") + "</li>").join("") +
        "</ol><p><strong>Why:</strong> " + B.richHtml(q.explanation) + "</p>";
      const level = A.levelOf(q), spent = done.times?.[id];
      item.append(Object.assign(document.createElement("p"), { className: "help", textContent: level.estimated ? "Level: about " + A.levelInfo(level.level).name + " (estimated)" : "Level: " + A.levelInfo(level.level).name }), ...(window.GradePathStudy ? [window.GradePathStudy.questionButton(q)] : []), reportForm(q));
      if (spent) item.querySelector(".help:last-of-type").append(" · You spent " + Math.round(spent / 1000) + " s; recommended " + A.secondsFor(q) + " s");
      return item;
    })));
  }

  /* Weakness engine: weak topics from this set go into next week's Study Room plan, hot topics first. */
  function planRevision(weakness) {
    const nextWeek = GP.C.shiftDay(7, GP.C.weekStart());
    const room = Math.max(0, 400 - GP.state.tasks.length);
    const tasks = F.revisionTasks(questions, weakness, { weekStart: nextWeek, existing: GP.state.tasks, limit: Math.min(4, room) });
    if (!tasks.length) {
      GP.status("cbt-plan-status", room ? "Nothing new to add to next week's plan." : "Your study plan is full, so no revision tasks were added.");
      return;
    }
    GP.state.tasks.push(...tasks.map(task => ({ id: GP.C.id(), title: task.title, course: "", date: task.date, minutes: task.minutes, completed: "" })));
    const saved = GP.commit();
    GP.status("cbt-plan-status", saved
      ? "Added " + tasks.length + " revision task" + (tasks.length === 1 ? "" : "s") + " to next week's plan (week of " + GP.C.dateText(nextWeek) + "). Remove any you don't want in the Study Room."
      : "Couldn't save revision tasks on this device.", saved ? "success" : "error");
  }

  /* Share card: 1080x1920 (WhatsApp status). Drawn locally; nothing is uploaded. */
  function drawCard(card) {
    const canvas = document.createElement("canvas");
    canvas.width = 1080; canvas.height = 1920;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const display = "Fraunces, Georgia, serif", body = "Inter, system-ui, sans-serif";
    ctx.fillStyle = "#0f1b2d"; ctx.fillRect(0, 0, 1080, 1920);
    ctx.fillStyle = "#4d7df0"; ctx.fillRect(0, 0, 1080, 18);
    ctx.fillStyle = "#ff6b7c"; ctx.font = "700 44px " + body; ctx.fillText(card.kicker, 90, 170);
    ctx.fillStyle = "#f5f2ec"; ctx.font = "500 78px " + display; ctx.fillText(card.title, 90, 330, 900);
    ctx.fillStyle = "#ffffff"; ctx.font = "500 190px " + display; ctx.fillText(card.headline, 90, 560, 900);
    let y = 720;
    for (const bar of card.bars) {
      ctx.fillStyle = "#b1aca4"; ctx.font = "500 40px " + body; ctx.fillText(bar.name, 90, y, 640);
      ctx.fillStyle = "#f5f2ec"; ctx.textAlign = "right"; ctx.fillText(bar.text, 990, y); ctx.textAlign = "left";
      ctx.fillStyle = "#262529"; ctx.fillRect(90, y + 28, 900, 26);
      ctx.fillStyle = "#4d7df0"; ctx.fillRect(90, y + 28, Math.round(900 * Math.max(0, Math.min(100, bar.value)) / 100), 26);
      y += 150;
    }
    ctx.fillStyle = "#f5f2ec"; ctx.font = "500 52px " + display;
    if (card.name) ctx.fillText(card.name, 90, 1660, 900);
    ctx.fillStyle = "#b1aca4"; ctx.font = "400 34px " + body; ctx.fillText(card.footer, 90, 1780, 900);
    return canvas;
  }

  byId("cbt-share").addEventListener("submit", event => {
    event.preventDefault();
    if (!lastResult) return;
    const card = CBT.shareCard(lastResult.result, { mode: lastResult.mode, label: lastResult.label, name: byId("cbt-share-name").value });
    const canvas = drawCard(card);
    canvas?.toBlob(async blob => {
      if (!blob) return;
      const file = new File([blob], "gradepath-mock.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], text: card.title + ": " + card.headline }); return; }
        catch (error) { if (error.name === "AbortError") return; }
      }
      GP.download("gradepath-mock.png", blob);
    }, "image/png");
  });

  /* A saved mock may use subject packs, which must be loaded again before it can be drawn. */
  async function restore(saved) {
    try { await loadSubjects(saved.subjects.map(subject => subject.name)); }
    catch (error) { GP.status("cbt-setup-status", error.message, "error"); return false; }
    if (saved.subjects.every(subject => subject.questionIds.every(id => byId_[id]))) return true;
    byId("cbt-resume-detail").textContent = "Some of its questions could not be loaded. Connect to the internet and try again, or discard it.";
    return false;
  }

  function offerResume() {
    const saved = CBT.load(store);
    byId("cbt-resume").hidden = !saved;
    showForms();
    if (saved) {
      const answered = Object.keys(saved.answers).length;
      byId("cbt-resume-detail").textContent = answered + " answered · " + CBT.formatTime(saved.remainingMs) + " left" + (saved.label ? " · " + saved.label : "");
      if (saved.submitted) restore(saved).then(ok => { if (ok) { session = saved; finish(); } });
    }
    return saved;
  }

  byId("cbt-form").addEventListener("submit", async event => {
    event.preventDefault();
    const names = chosenNames();
    const problem = QB.checkCombination(names, subjectNames());
    if (problem) return GP.status("cbt-setup-status", problem, "error");
    const button = event.target.querySelector('[type="submit"]');
    button.disabled = true;
    try { await loadSubjects(names); }
    catch (error) { return GP.status("cbt-setup-status", error.message, "error"); }
    finally { button.disabled = false; }
    const seed = Date.now() % 2147483647;
    let next;
    try {
      next = CBT.createSession({ subjects: names.map((name, index) => ({ name, questionIds: subjectQuestions(name, seed + index) })), minutes: Number(byId("cbt-minutes").value), label: "JAMB mock" });
    } catch (error) {
      GP.status("cbt-setup-status", error.message, "error");
      return;
    }
    /* Only a valid mock uses up the free weekly allowance. */
    const quota = GP.useQuota("mock");
    if (!quota.allowed) { GP.status("cbt-setup-status", quota.message, "error"); return; }
    GP.status("cbt-setup-status", "");
    begin(next);
  });
  byId("cbt-resume-go").addEventListener("click", async () => { const saved = CBT.load(store); if (saved && await restore(saved)) begin(CBT.load(store) || saved); });
  byId("cbt-resume-discard").addEventListener("click", () => {
    if (!window.confirm("Discard the mock in progress? Your answers will be lost.")) return;
    CBT.clear(store);
    offerResume();
  });
  byId("cbt-prev").addEventListener("click", () => update(CBT.step(session, -1)));
  byId("cbt-next").addEventListener("click", () => update(CBT.step(session, 1)));
  byId("cbt-flag").addEventListener("click", () => update(CBT.toggleFlag(session)));
  byId("cbt-submit").addEventListener("click", () => {
    const left = CBT.progress(session).flatMap(subject => subject.items).filter(item => !item.answered).length;
    if (window.confirm(left ? "You have " + left + " unanswered questions. Submit anyway?" : "Submit your mock now?")) update(CBT.submit(session));
  });
  byId("cbt-again").addEventListener("click", () => { show("setup"); offerResume(); drawAdvice(); });

  document.addEventListener("keydown", event => {
    if (!session || byId("cbt-screen").hidden || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest("input, textarea, select")) return;
    const action = CBT.keyAction(event.key);
    if (!action) return;
    event.preventDefault();
    if (action.type === "answer") {
      if (action.index < byId_[CBT.currentId(session)].options.length) choose(action.index);
    } else if (action.type === "next") update(CBT.step(session, 1));
    else if (action.type === "prev") update(CBT.step(session, -1));
    else if (action.type === "flag") update(CBT.toggleFlag(session));
    else if (action.type === "submit") byId("cbt-submit").click();
  });

  /* Calculator */
  const keys = ["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "−", "0", ".", "(", ")", "√", "^", "%", "+", "C"];
  const input = byId("cbt-calc-input");
  byId("cbt-keys").replaceChildren(...keys.map(key => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = key;
    button.addEventListener("click", () => {
      if (key === "C") { input.value = ""; byId("cbt-calc-out").textContent = ""; }
      else input.value += key === "√" ? "√(" : key;
    });
    return button;
  }));
  byId("cbt-calc-form").addEventListener("submit", event => {
    event.preventDefault();
    try { byId("cbt-calc-out").textContent = "= " + CBT.calculate(input.value); }
    catch { byId("cbt-calc-out").textContent = "Check the expression"; }
  });

  /* Persist on hide (phones kill background tabs). */
  document.addEventListener("visibilitychange", () => { if (session && !session.submitted) { session = CBT.tick(session); persist(); } });

  /* Library practice sets start here: window.GradePathStartPractice({ ids, minutes, label }). */
  window.GradePathStartPractice = ({ ids, minutes, label }) => {
    if (CBT.load(store) && !window.confirm("You have a mock in progress. Replace it with this practice set?")) return false;
    const quota = GP.useQuota("set");
    if (!quota.allowed) { GP.status("lib-status", quota.message, "error"); return false; }
    const groups = new Map();
    for (const id of ids) groups.set(byId_[id].subject, [...(groups.get(byId_[id].subject) || []), id]);
    const next = CBT.createSession({ mode: "practice", minutes: minutes || 60, label, subjects: [...groups].map(([name, questionIds]) => ({ name, questionIds })) });
    GP.go("cbt");
    begin(next);
    return true;
  };
  window.GradePathMockHistory = history;
  document.addEventListener("DOMContentLoaded", drawAdvice); // the shared kit loads after this file
  window.GradePathBankStore = { questions, loadSubjects, packIndex, packNames: () => packs.map(p => p.name) };

  onPage(current => {
    if (current !== "cbt") { document.body.classList.remove("cbt-active"); return; }
    if (session && !session.submitted) { show("exam"); draw(); loop(); return; }
    packIndex().then(fillSubjects);
    if (byId("cbt-result").hidden) { show("setup"); if (offerResume()) notify?.("Your mock in progress is saved. Resume when ready."); }
  });
})();
