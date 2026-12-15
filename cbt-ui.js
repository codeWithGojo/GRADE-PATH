/* JAMB CBT mock screen. Logic lives in cbt.js; this file only draws and wires events. */
(function () {
  "use strict";
  const { byId, onPage, notify } = GP;
  const B = window.GradePathBank, CBT = window.GradePathCBT, F = window.GradePathFrequency;
  const content = window.GradePathBankContent;
  const questions = content.questions.map(B.normalizeQuestion).filter(q => !B.validateQuestion(q).length);
  const byId_ = Object.fromEntries(questions.map(q => [q.id, q]));
  const HISTORY_KEY = "gradepath-cbt-history";
  const storage = (() => { try { localStorage.setItem("gp-probe", "1"); localStorage.removeItem("gp-probe"); return localStorage; } catch { return null; } })();
  const memory = new Map();
  const store = storage || { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) };

  let session = null;
  let timer = 0;
  let lastResult = null;

  const objective = questions.filter(q => q.type === "objective");
  const subjects = [...new Set(objective.map(q => q.subject))].sort();
  for (const [index, select] of ["cbt-s1", "cbt-s2", "cbt-s3"].map((id, i) => [i, byId(id)])) {
    select.replaceChildren(...subjects.filter(name => name !== "Use of English").map(name => new Option(name, name)));
    select.selectedIndex = Math.min(index, select.options.length - 1);
  }

  function history() {
    try { return JSON.parse(store.getItem(HISTORY_KEY) || "[]").slice(-20); } catch { return []; }
  }

  /* Seeded per attempt so a refresh rebuilds the same order from the saved ids. */
  function subjectQuestions(name, seed) {
    const pool = objective.filter(q => q.subject === name);
    const limit = name === "Use of English" ? 60 : 40;
    return B.shuffle(pool, seed).slice(0, limit).map(q => q.id);
  }

  function show(view) {
    byId("cbt-setup").hidden = view !== "setup";
    byId("cbt-screen").hidden = view !== "exam";
    byId("cbt-result").hidden = view !== "result";
    document.body.classList.toggle("cbt-active", view === "exam");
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
    const chosen = session.answers[id];
    byId("cbt-question").innerHTML =
      '<p class="cbt-meta">' + B.escapeHtml(subject.name) + " · Question " + (i + 1) + " of " + subject.questionIds.length +
      ' <span class="source-label">' + B.escapeHtml(B.sourceLabel(q.source)) + "</span></p>" +
      (passage ? '<details class="cbt-passage" open><summary>' + B.escapeHtml(passage.title) + "</summary><p>" + B.richHtml(passage.text) + "</p></details>" : "") +
      '<p class="cbt-stem">' + B.richHtml(q.stem) + "</p>" +
      (q.image ? '<img class="cbt-figure" alt="' + B.escapeHtml(q.image.alt) + '" src="' + B.escapeHtml(q.image.src) + '" loading="lazy">' : "") +
      '<div class="cbt-options" role="radiogroup" aria-label="Options">' + q.options.map((option, index) =>
        '<button type="button" role="radio" class="cbt-option" data-index="' + index + '" aria-checked="' + (chosen === index) + '"><span class="cbt-letter">' +
        "ABCDE"[index] + "</span><span>" + B.richHtml(option) + "</span></button>").join("") + "</div>";
    byId("cbt-question").querySelectorAll(".cbt-option").forEach(button =>
      button.addEventListener("click", () => update(CBT.answer(session, Number(button.dataset.index)))));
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
    const attempts = session.subjects.flatMap(subject => subject.questionIds.map(id => ({ topic: byId_[id]?.topic, subject: subject.name, correct: session.answers[id] === byId_[id]?.answer })));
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
    const weakness = F.weaknessFromAttempts(attempts);
    const ranked = F.priorityList(questions, weakness, { limit: 5 }).filter(item => item.weakness > 0.4);
    GP.renderList("cbt-weak", ranked.map(item => GP.row(item.topic, item.subject + (item.hot ? " · Hot topic" : "") + " · " + Math.round((1 - item.weakness) * 100) + "% estimated mastery")), "No weak topics stood out in this mock.");
    planRevision(weakness);
    byId("cbt-result-title").focus();
    session = null;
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
    ctx.fillStyle = "#0b0b0c"; ctx.fillRect(0, 0, 1080, 1920);
    ctx.fillStyle = "#c8102e"; ctx.fillRect(0, 0, 1080, 18);
    ctx.fillStyle = "#ff6b7c"; ctx.font = "700 44px " + body; ctx.fillText(card.kicker, 90, 170);
    ctx.fillStyle = "#f5f2ec"; ctx.font = "500 78px " + display; ctx.fillText(card.title, 90, 330, 900);
    ctx.fillStyle = "#ffffff"; ctx.font = "500 190px " + display; ctx.fillText(card.headline, 90, 560, 900);
    let y = 720;
    for (const bar of card.bars) {
      ctx.fillStyle = "#b1aca4"; ctx.font = "500 40px " + body; ctx.fillText(bar.name, 90, y, 640);
      ctx.fillStyle = "#f5f2ec"; ctx.textAlign = "right"; ctx.fillText(bar.text, 990, y); ctx.textAlign = "left";
      ctx.fillStyle = "#262529"; ctx.fillRect(90, y + 28, 900, 26);
      ctx.fillStyle = "#c8102e"; ctx.fillRect(90, y + 28, Math.round(900 * Math.max(0, Math.min(100, bar.value)) / 100), 26);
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

  function offerResume() {
    const saved = CBT.load(store);
    byId("cbt-resume").hidden = !saved;
    byId("cbt-form").hidden = Boolean(saved);
    if (saved) {
      const answered = Object.keys(saved.answers).length;
      byId("cbt-resume-detail").textContent = answered + " answered · " + CBT.formatTime(saved.remainingMs) + " left" + (saved.label ? " · " + saved.label : "");
      if (saved.submitted) { session = saved; finish(); }
    }
    return saved;
  }

  byId("cbt-form").addEventListener("submit", event => {
    event.preventDefault();
    const names = ["Use of English", byId("cbt-s1").value, byId("cbt-s2").value, byId("cbt-s3").value];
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
  byId("cbt-resume-go").addEventListener("click", () => { const saved = CBT.load(store); if (saved) begin(saved); });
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
  byId("cbt-again").addEventListener("click", () => { show("setup"); offerResume(); });

  document.addEventListener("keydown", event => {
    if (!session || byId("cbt-screen").hidden || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest("input, textarea, select")) return;
    const action = CBT.keyAction(event.key);
    if (!action) return;
    event.preventDefault();
    if (action.type === "answer") {
      if (action.index < byId_[CBT.currentId(session)].options.length) update(CBT.answer(session, action.index));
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

  onPage(current => {
    if (current !== "cbt") { document.body.classList.remove("cbt-active"); return; }
    if (session && !session.submitted) { show("exam"); draw(); loop(); return; }
    if (byId("cbt-result").hidden) { show("setup"); if (offerResume()) notify?.("Your mock in progress is saved. Resume when ready."); }
  });
})();
