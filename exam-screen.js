/* The screen for sitting an exam: a CBT centre's exam and a school's JAMB mock both use it. The clock, the marking and the answers
   live on the server. If the connection drops, answers wait on this device and are sent again; a repeat counts once. */
(function () {
  "use strict";
  const K = window.GradePathKit;
  if (!K) return;
  const { h, button, status, act } = K;

  /* Question text with maths and underlining. richHtml escapes everything else, so a question can't carry code. */
  const rich = (tag, props, text) => { const el = h(tag, props); el.innerHTML = window.GradePathBank.richHtml(text); return el; };

  /* host is emptied and becomes the exam. who: shown at the top. key: where answers wait on this device. send(answers, submit) saves them
     and gives { finished, leftMs }; finished(result) runs once, when it's handed in or time is up. */
  function open(host, v, { who, key, send: deliver, finished, submitText = "Submit exam" }) {
    let timer = null, saver = null, over = false, soon = null;
    const list = v.subjects.flatMap(s => s.questions.map((q, i) => ({ ...q, subject: s.name, n: i + 1, of: s.questions.length }))), answers = { ...v.answers };
    let at = 0, waiting = {}, sending = false, submitting = false, ends = performance.now() + v.leftMs;
    try { waiting = JSON.parse(localStorage.getItem(key) || "{}"); } catch { waiting = {}; }
    for (const id of Object.keys(waiting)) { if (!list.some(q => q.id === id)) delete waiting[id]; else if (waiting[id] === null) delete answers[id]; else answers[id] = waiting[id]; }
    const clock = h("span", { className: "cbt-timer", role: "timer", "aria-label": "Time left" }), saved = h("span", { className: "cbt-save", role: "status" }), line = status(), question = h("section", { className: "cbt-question", tabIndex: -1, "aria-live": "off" }), grid = h("div", { className: "cbt-grid", role: "group", "aria-label": "Questions" });
    const keep = () => { try { Object.keys(waiting).length ? localStorage.setItem(key, JSON.stringify(waiting)) : localStorage.removeItem(key); } catch { /* storage full: still held in memory */ } };
    const note = () => { const n = Object.keys(waiting).length; saved.textContent = n ? n + (n === 1 ? " answer" : " answers") + " waiting to send" : "All answers saved"; saved.dataset.state = n ? "error" : ""; };
    async function send(submit = false) {
      if (over) return undefined;
      if (sending) return submit ? new Promise(resolve => setTimeout(resolve, 400)).then(() => send(true)) : undefined;
      const batch = { ...waiting };
      sending = true;
      try {
        const r = await deliver(batch, submit);
        for (const [id, choice] of Object.entries(batch)) if (waiting[id] === choice) delete waiting[id];
        keep(); note();
        if (r.finished) { stop(); try { localStorage.removeItem(key); } catch { /* ignore */ } finished(r); return r; }
        ends = performance.now() + r.leftMs; line.say("");
        return r;
      } catch (error) {
        note();
        if (submit) throw error;
        line.say(error.status === 0 ? "No connection. Keep going: your answers are kept on this computer and sent when it returns." : error.message, "error");
        return undefined;
      } finally { sending = false; }
    }
    function choose(q, index) { answers[q.id] = index; waiting[q.id] = index; keep(); note(); draw(); question.querySelector('[aria-checked="true"]').focus({ preventScroll: true }); clearTimeout(soon); soon = setTimeout(send, 900); }
    function draw(focus) {
      const q = list[at];
      question.replaceChildren(...[h("p", { className: "cbt-meta" }, q.subject + " · question " + q.n + " of " + q.of), q.passage ? h("details", { className: "cbt-passage", open: true }, h("summary", {}, "Passage"), rich("p", {}, typeof q.passage === "string" ? q.passage : q.passage.text || "")) : null, rich("p", { className: "cbt-stem" }, q.stem), q.image ? h("img", { className: "cbt-figure", src: q.image.src, alt: q.image.alt || "Diagram for this question" }) : null,
        h("div", { className: "cbt-options", role: "radiogroup", "aria-label": "Answers" }, q.options.map((o, i) => h("button", { type: "button", className: "cbt-option", role: "radio", "aria-checked": String(answers[q.id] === i), onclick: () => choose(q, i) }, h("span", { className: "cbt-letter", "aria-hidden": "true" }, String.fromCharCode(65 + i)), rich("span", {}, o))))].filter(Boolean));
      grid.replaceChildren(...list.flatMap((x, i) => [v.subjects.length > 1 && x.n === 1 ? h("p", { className: "cbt-grid-subject" }, x.subject) : null, h("button", { type: "button", className: (answers[x.id] !== undefined ? "answered " : "") + (i === at ? "current" : ""), "aria-label": x.subject + " question " + x.n + (answers[x.id] !== undefined ? ", answered" : ", not answered"), "aria-current": i === at ? "true" : undefined, onclick: () => { at = i; draw(true); } }, String(x.n))]).filter(Boolean));
      const last = at === list.length - 1; back.disabled = at === 0; next.disabled = last; next.classList.toggle("primary", !last); done.classList.toggle("primary", last); // the main button is the next step
      if (focus) question.focus({ preventScroll: true });
    }
    const move = step => { at = Math.max(0, Math.min(list.length - 1, at + step)); draw(true); };
    const submit = e => { const left = list.filter(q => answers[q.id] === undefined).length; if (submitting || !window.confirm((left ? left + (left === 1 ? " question has" : " questions have") + " no answer. " : "") + "Hand it in? You can't change it after.")) return; submitting = true; act(line, () => send(true), "", e.currentTarget).finally(() => { submitting = false; }); };
    const back = button("Previous", () => move(-1)), next = button("Next", () => move(1)), done = button(submitText, submit);
    host.replaceChildren(h("div", { className: "cbt-screen" }, h("div", { className: "cbt-bar" }, h("strong", {}, who), h("div", { className: "cbt-bar-end" }, saved, clock)), h("div", { className: "cbt-main" }, h("div", { className: "ws-stack" }, question, h("div", { className: "cbt-foot" }, back, next, done), line.el), h("div", { className: "cbt-side" }, grid))));
    const online = () => { if (host.contains(question)) send(); };
    const stop = () => { over = true; clearInterval(timer); clearInterval(saver); clearTimeout(soon); host.onkeydown = null; window.removeEventListener("online", online); };
    const show = () => { const left = Math.max(0, ends - performance.now()); clock.textContent = window.GradePathCBT.formatTime(left); clock.dataset.low = String(left < 300_000); if (left === 0 && !submitting) { submitting = true; send(true).catch(() => { line.say("Time is up. Your answers are kept here and will be sent when the connection returns.", "error"); }).finally(() => { setTimeout(() => { submitting = false; }, 5000); }); } };
    host.onkeydown = event => { if (event.ctrlKey || event.altKey || event.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || !host.contains(question)) return; const a = window.GradePathCBT.keyAction(event.key); if (a?.type === "answer" && a.index < list[at].options.length) { event.preventDefault(); choose(list[at], a.index); } else if (a?.type === "next" || a?.type === "prev") { event.preventDefault(); move(a.type === "next" ? 1 : -1); } };
    timer = setInterval(show, 1000); saver = setInterval(() => { if (!submitting) send(); }, 25_000);
    window.addEventListener("online", online);
    draw(true); show(); note();
    if (Object.keys(waiting).length) send();
    return { stop };
  }

  window.GradePathExamScreen = { open, rich };
})();
