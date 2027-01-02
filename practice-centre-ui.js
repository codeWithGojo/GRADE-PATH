/* Self-Practice Centre screens on the Practice page. The rules live in practice-centre-core.js; this file draws,
   keeps the work on this device, and saves it to the student's account when they are signed in.
   Everything works with no connection and no account (School Box uses the same file). */
(function () {
  "use strict";
  const Core = window.GradePathPracticeCore, Bank = window.GradePathBank, Kit = window.GradePathKit, Shared = window.GradePathBankStore;
  const host = document.getElementById("practice-centre"), quizzes = document.getElementById("practice-quizzes"), page = document.getElementById("practice");
  if (!host || !Core || !Kit) return;
  const { h, button, stats, table, when, date, percent } = Kit;
  /* A problem is brought into view: on a phone the button pressed can be a long way from the message. */
  const status = () => { const line = Kit.status(); return { el: line.el, say(text, tone) { line.say(text, tone); if (tone === "error") line.el.scrollIntoView({ block: "nearest" }); } }; };
  const OWNER_KEY = "gradepath-practice-owner", DAYS_KEY = "gradepath-practice-days";
  const COUNTS = [5, 10, 20, 30, 40], REVIEW_LIMIT = 20;
  const memory = new Map();
  const store = (() => { try { localStorage.setItem("gp-probe", "1"); localStorage.removeItem("gp-probe"); return localStorage; } catch { return null; } })()
    || { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) };

  /* ---------- questions ---------- */

  const shipped = Core.bankQuestions(window.GradePathBankContent, Bank), onServer = new Set(shipped.map(q => q.id));
  let known = new Map();
  function questions() {
    const all = new Map(shipped.map(q => [q.id, q]));
    for (const q of Shared?.questions || []) if (!all.has(q.id) && q.type === "objective" && q.review?.status !== "retired") all.set(q.id, q); // published packs
    known = all;
    return [...all.values()];
  }
  questions();
  const lookup = id => known.get(id) || state.bookmarks.find(q => q.id === id && q.stem && q.options?.length) || null;
  const snapshot = q => q.sourceLabel ? q : Core.questionSnapshot(q, Bank);

  /* ---------- state ---------- */

  let owner = "", signedIn = false, state, saved = true, notice = null, resultId = "", playing = false, tabs = null, openTab = "practise";
  const setup = { subject: "", topic: "", difficulty: "mixed", count: 10, seconds: 0, reasoningType: "all" };

  function keep(next, { send = true } = {}) {
    state = next;
    saved = Core.save(store, state, owner);
    rememberDays();
    if (send) syncSoon();
  }
  /* The dashboard's study streak counts days with a finished set. */
  function rememberDays() {
    try { store.setItem(DAYS_KEY, JSON.stringify([...new Set(state.attempts.map(a => Core.localDay(a.at)))].slice(-120))); } catch { /* the streak is optional */ }
  }
  function open(nextOwner) {
    owner = nextOwner;
    state = Core.load(store, owner);
    notice = null; resultId = ""; playing = false;
    rememberDays();
    closeStale();
  }
  /* A set whose time has gone never comes back as active: saved answers are marked, an empty or idle one is closed. */
  function closeStale() {
    const session = state.session, now = Core.sessionStatus(session);
    if (now === "timeup" && Object.keys(session.answers).length) {
      const done = finish();
      notice = { text: "Time ran out on “" + session.label + "” while you were away. We marked the answers you had saved.", attempt: done?.id };
    } else if (now === "timeup" || now === "expired") {
      if (session.server && signedIn) Kit.api("/practice/sessions/" + session.id, "DELETE").catch(() => {});
      keep({ ...state, session: null }, { send: false });
      notice = { text: now === "expired" ? "“" + session.label + "” was closed because it had been left for more than a week." : "Time ran out on “" + session.label + "” before any question was answered, so it was closed." };
    }
  }

  /* ---------- saving to the account ---------- */

  let syncing = false, again = false, soon = 0, link = "device"; // device | saving | account | waiting
  const syncSoon = () => { clearTimeout(soon); if (signedIn) soon = setTimeout(sync, 700); };
  async function sync() {
    clearTimeout(soon);
    if (!signedIn) { link = "device"; drawLink(); return; }
    if (syncing) { again = true; return; }
    syncing = true; link = "saving"; drawLink();
    const mine = owner;
    try {
      /* Sets the server started are handed in through their own session, so its clock can confirm them. */
      for (const a of state.attempts.filter(x => x.server && !x.synced)) {
        try { await Kit.api("/practice/sessions/" + a.id + "/submit", "POST", { answers: Object.fromEntries(a.responses.filter(r => r.given !== null).map(r => [r.questionId, r.given])) }); mark(a.id, { synced: true }); }
        catch (error) { if (error.status !== 404) throw error; mark(a.id, { server: false }); }
        if (mine !== owner) return;
      }
      const box = Core.outbox(state), some = Core.outboxSize(box) > 0;
      const remote = await Kit.api(some ? "/practice/sync" : "/practice", some ? "POST" : "GET", some ? box : undefined);
      if (mine !== owner) return;
      const before = JSON.stringify(state);
      let next = Core.mergeServer(state, remote, { sent: some ? box : null, resolve: id => known.has(id) ? Core.questionSnapshot(known.get(id), Bank) : null });
      next = adopt(next, remote);
      state = next; saved = Core.save(store, state, owner); rememberDays();
      link = "account";
      if (Core.outboxSize(Core.outbox(state)) > 0) again = true;
      if (JSON.stringify(state) !== before) refresh();
    } catch (error) {
      link = error.status === 503 || error.status === 404 ? "device" : "waiting";
    } finally {
      syncing = false; drawLink();
      if (again) { again = false; if (link !== "waiting") syncSoon(); }
    }
  }
  function mark(id, change) { state = { ...state, attempts: state.attempts.map(a => a.id === id ? { ...a, ...change } : a) }; Core.save(store, state, owner); }

  /* Picks up a set started on another device. Times are moved onto this device's clock. */
  function adopt(next, remote) {
    const offset = Date.now() - remote.now, theirs = remote.session, here = next.session;
    if (here && next.attempts.some(a => a.id === here.id)) next = { ...next, session: null }; // finished elsewhere
    if (!theirs || !theirs.questionIds.every(id => known.has(id)) || next.attempts.some(a => a.id === theirs.id)) return next;
    const moved = { ...theirs, server: true, startedAt: theirs.startedAt + offset, updatedAt: theirs.updatedAt + offset, endsAt: theirs.endsAt === null ? null : theirs.endsAt + offset };
    if (!next.session || (!playing && next.session.id === moved.id && moved.updatedAt > next.session.updatedAt + 3000)) return { ...next, session: Core.normalizeSession(moved) };
    return next;
  }

  /* Answers go to the server a moment after they change, one request at a time. */
  let saveTimer = 0, saving = false, unsent = false;
  function saveSession(delay = 1200) {
    if (!state.session?.server || !signedIn) return;
    unsent = true; clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const session = state.session;
      if (saving || !unsent || !session?.server) return;
      saving = true; unsent = false;
      try { await Kit.api("/practice/sessions/" + session.id, "PUT", { answers: session.answers, current: session.current }); }
      catch { /* kept on this device; the next change or the final submission sends it */ }
      finally { saving = false; if (unsent) saveSession(); }
    }, delay);
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden && unsent) saveSession(0); });
  window.addEventListener("online", () => sync());
  /* Another tab of this browser changed the same work. */
  window.addEventListener("storage", event => {
    if (event.key !== Core.keyFor(owner)) return;
    const was = state.session?.id;
    state = Core.load(store, owner);
    if (playing && state.session?.id !== was) { playing = false; stopClock(); if (state.attempts.some(a => a.id === was)) resultId = was; }
    draw();
  });

  window.addEventListener("gradepath-session", event => {
    const session = event.detail || {};
    signedIn = Boolean(session.account);
    let next = owner;
    if (signedIn) { next = session.account.id; try { store.setItem(OWNER_KEY, next); } catch { /* not essential */ } }
    else if (session.online) {
      const last = store.getItem(OWNER_KEY); next = "";
      store.removeItem(OWNER_KEY);
      /* After signing out, this device keeps an account's practice only if some of it was never sent. */
      if (last) { const left = Core.load(store, last); if (!left.session && !Core.outboxSize(Core.outbox(left)) && !left.attempts.some(a => !a.synced)) store.removeItem(Core.keyFor(last)); }
    }
    if (next !== owner) { stopClock(); open(next); draw(); }
    sync();
  });

  /* ---------- starting and finishing ---------- */

  const newId = () => crypto.randomUUID ? crypto.randomUUID() : "p-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);

  /* Asks the server to start the set. If it can't answer quickly, the set starts on this device instead. */
  async function startOnServer(body) {
    let late = false;
    const request = Kit.api("/practice/sessions", "POST", body);
    request.then(result => { if (late) Kit.api("/practice/sessions/" + result.session.id, "DELETE").catch(() => {}); }, () => {});
    const result = await Promise.race([request, new Promise(resolve => setTimeout(resolve, 6000, null))]);
    if (!result) { late = true; return null; }
    if (!result.session.questionIds.every(id => known.has(id))) return null;
    const offset = Date.now() - result.now, s = result.session;
    return Core.normalizeSession({ ...s, server: true, startedAt: s.startedAt + offset, updatedAt: s.updatedAt + offset, endsAt: s.endsAt === null ? null : s.endsAt + offset });
  }

  let starting = false;
  async function begin({ mode = "set", ids = null, label = "", subject = "", topic = "", difficulty = "mixed", count = 10, seconds = 0, reasoningType = "all" }, say = () => {}) {
    if (starting) return;
    starting = true;
    try {
      closeStale();
      if (state.session) {
        const choice = await ask("You have a set in progress", "“" + state.session.label + "” isn't finished. Starting another ends it without marking it.", [["Continue that set", "resume", "primary"], ["End it and start new", "new"], ["Cancel", ""]]);
        if (choice === "resume") { play(); return; }
        if (choice !== "new") return;
      }
      const seed = crypto.getRandomValues(new Uint32Array(1))[0];
      const pool = ids ? ids.filter(id => known.has(id)) : Core.buildSet(questions(), { subject, topic, difficulty, count, reasoningType, seed }).questions.map(q => q.id);
      if (!pool.length) { say("No questions match those choices yet. Try another topic or level.", "error"); return; }
      /* Going back over what was missed or bookmarked is free; a new set uses the daily allowance. */
      if (mode === "set" || mode === "weak") {
        const quota = GP.useQuota("set");
        if (!quota.allowed) { say(quota.message, "error"); return; }
      }
      label ||= topic || subject || "Mixed practice";
      const whole = ids ? pool.every(id => onServer.has(id)) : questions().filter(q => (!subject || q.subject === subject)).every(q => onServer.has(q.id));
      let session = null;
      if (signedIn && whole) {
        say("Getting your questions…");
        session = await startOnServer(ids ? { mode, label, seconds, questionIds: pool } : { mode, label, subject, topic, difficulty, count, seconds, reasoningType }).catch(() => null);
      }
      session ||= Core.createSession({ id: newId(), mode, label, subject, topic, questionIds: pool, seconds });
      notice = null;
      keep({ ...state, session }, { send: false });
      play();
    } finally { starting = false; }
  }

  function finish() {
    const session = state.session;
    if (!session) return null;
    const { state: next, attempt } = Core.finishSession(state, session, session.questionIds.map(lookup).filter(Boolean));
    clearTimeout(saveTimer); unsent = false;
    keep({ ...next, attempts: next.attempts.map(a => a.id === attempt?.id && !a.synced ? { ...a, server: session.server } : a) });
    return attempt;
  }

  /* ---------- dialog ---------- */

  function ask(title, text, choices) {
    return new Promise(resolve => {
      const id = "pc-ask-title";
      const dialog = h("dialog", { className: "pc-dialog", "aria-labelledby": id }, h("h2", { id }, title), h("p", {}, text),
        h("div", { className: "actions" }, choices.map(([label, value, className]) => button(label, () => dialog.close(value), className || ""))));
      dialog.addEventListener("close", () => { const value = dialog.returnValue; dialog.remove(); resolve(value); });
      dialog.addEventListener("cancel", () => { dialog.returnValue = ""; });
      document.body.append(dialog);
      dialog.showModal();
    });
  }

  /* ---------- the question player ---------- */

  let clock = 0;
  const stopClock = () => { clearInterval(clock); clock = 0; };
  const timeText = ms => { const s = Math.max(0, Math.ceil(ms / 1000)), hours = Math.floor(s / 3600), two = n => String(n).padStart(2, "0"); return (hours ? hours + ":" + two(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ":" + two(s % 60); };

  function play() {
    if (!state.session) return;
    playing = true; resultId = "";
    draw();
    host.querySelector(".pc-count")?.focus();
  }

  function submit(auto) {
    if (!playing || !state.session) return; // a second press or the timer arriving together does nothing
    playing = false; stopClock();
    document.querySelector("dialog.pc-dialog[open]")?.close("");
    const attempt = finish();
    resultId = attempt?.id || "";
    notice = auto ? { text: "Time is up. Your answers were submitted automatically." } : null;
    draw();
    host.querySelector(".pc-title")?.focus();
  }

  async function askSubmit() {
    const left = state.session.questionIds.length - Object.keys(state.session.answers).length;
    const choice = await ask("Submit your answers?", left ? left + (left === 1 ? " question has" : " questions have") + " no answer yet and will count as not answered." : "You've answered every question. You can't change answers after submitting.",
      [["Submit answers", "yes", "primary"], ["Keep working", ""]]);
    if (choice === "yes") submit(false);
  }
  async function askLeave() {
    const timed = state.session.endsAt !== null;
    const choice = await ask("Leave this set?", timed ? "Your answers are saved, but the clock keeps running. When time runs out, what you've saved is marked." : "Your answers are saved. You can carry on from here for the next seven days.",
      [["Leave and finish later", "leave", "primary"], ["Submit now", "submit"], ["End without marking", "end"], ["Keep working", ""]]);
    if (!playing || !state.session) return;
    if (choice === "submit") submit(false);
    else if (choice === "leave") { playing = false; stopClock(); saveSession(0); draw(); page.querySelector("h1")?.focus(); }
    else if (choice === "end") {
      const { id, server } = state.session;
      if (server && signedIn) Kit.api("/practice/sessions/" + id, "DELETE").catch(() => {});
      playing = false; stopClock(); clearTimeout(saveTimer); unsent = false;
      keep({ ...state, session: null }, { send: false });
      draw(); page.querySelector("h1")?.focus();
    }
  }

  const rich = (tag, className, text) => h(tag, { className, innerHTML: Bank.richHtml(text || "") });
  const labels = q => h("span", { className: "pc-labels" }, h("span", { className: "source-label" }, q.sourceLabel || Bank.sourceLabel(q.source)), h("span", { className: "review-label" }, q.reviewLabel || Bank.reviewLabel(q.review)));
  const passageOf = q => { const p = q.passageId && window.GradePathBankContent.passages[q.passageId]; return p ? h("details", { className: "cbt-passage", open: true }, h("summary", {}, p.title), rich("p", "", p.text)) : null; };
  const figureOf = q => q.image ? h("img", { className: "cbt-figure", src: q.image.src, alt: q.image.alt, loading: "lazy" }) : null;

  function bookmarkButton(q, after) {
    const isOn = () => state.bookmarks.some(b => b.id === q.id);
    const el = button("", () => { keep(Core.setBookmark(state, snapshot(q), !isOn())); paint(); after?.(); }, "quiet pc-mark");
    const paint = () => { el.textContent = isOn() ? "★ Bookmarked" : "☆ Bookmark"; el.setAttribute("aria-pressed", String(isOn())); };
    paint();
    return el;
  }

  function drawPlayer() {
    const time = h("span", { className: "cbt-timer", role: "timer", "aria-label": "Time left" }), spoken = h("p", { className: "sr-only", role: "status" });
    const count = h("strong", { className: "pc-count", tabIndex: -1 }), bar = h("progress", { max: state.session.questionIds.length, "aria-label": "Questions answered" });
    const store_ = h("span", { className: "cbt-save" }), body = h("div", { className: "cbt-question" }), grid = h("div", { className: "cbt-grid", role: "group", "aria-label": "Questions" });
    const total = state.session.questionIds.length;
    const move = step => { keep({ ...state, session: Core.moveSession(state.session, state.session.current + step) }, { send: false }); saveSession(); paint(); count.focus(); };
    const back = button("Previous", () => move(-1)), next = button("Next", () => move(1)), done = button("Submit", askSubmit);
    done.id = "pc-submit";

    function paint(fresh = true) {
      const session = state.session, at = session.current, q = lookup(session.questionIds[at]), answered = Object.keys(session.answers).length;
      count.textContent = "Question " + (at + 1) + " of " + total;
      bar.value = answered;
      bar.title = answered + " of " + total + " answered";
      store_.textContent = saved ? "Saved" : "Not saved: this device's storage is full"; store_.dataset.state = saved ? "ok" : "error";
      const last = at === total - 1; back.disabled = at === 0; next.disabled = last; next.classList.toggle("primary", !last); done.classList.toggle("primary", last); // the main button is the next step
      grid.replaceChildren(...session.questionIds.map((id, i) => {
        const has = Object.hasOwn(session.answers, id);
        const cell = button(String(i + 1), () => move(i - state.session.current), (has ? "answered " : "") + (i === at ? "current" : ""));
        cell.setAttribute("aria-label", "Question " + (i + 1) + (has ? ", answered" : ", not answered"));
        if (i === at) cell.setAttribute("aria-current", "true");
        return cell;
      }));
      if (!fresh) return;
      body.replaceChildren(h("div", { className: "cbt-meta" }, h("span", {}, q.subject + " · " + q.topic), labels(q)), ...[passageOf(q)].filter(Boolean),
        h("fieldset", { className: "pc-options" }, h("legend", { className: "cbt-stem", innerHTML: Bank.richHtml(q.stem) }), figureOf(q),
          q.options.map((option, i) => h("label", { className: "cbt-option pc-option" },
            h("input", { type: "radio", name: "pc-answer", value: String(i), checked: session.answers[q.id] === i, onchange: () => choose(q.id, i) }), h("span", { className: "cbt-letter", "aria-hidden": "true" }, "ABCDE"[i]), rich("span", "", option)))),
        h("div", { className: "actions pc-under" }, bookmarkButton(q), session.answers[q.id] === undefined ? null : button("Clear answer", () => choose(q.id, null, true), "quiet")));
    }
    function choose(id, option, redraw = false) {
      keep({ ...state, session: Core.answerSession(state.session, id, option) }, { send: false });
      saveSession();
      const first = !body.querySelector(".pc-under button:nth-child(2)");
      paint(redraw);
      if (!redraw && first) body.querySelector(".pc-under").append(button("Clear answer", () => choose(id, null, true), "quiet"));
      if (redraw) body.querySelector("input")?.focus();
    }
    let warned = false;
    function tick() {
      if (!state.session || !playing) { stopClock(); return; }
      const left = state.session.endsAt - Date.now();
      time.textContent = timeText(left); time.dataset.low = String(left < 60_000);
      if (left < 60_000 && left > 0 && !warned) { warned = true; spoken.textContent = "One minute left."; }
      if (left <= 0) submit(true);
    }
    stopClock();
    paint();
    if (state.session.endsAt !== null) { tick(); clock = setInterval(tick, 500); } else time.hidden = true;
    return h("div", { className: "cbt-screen pc-player" },
      h("div", { className: "cbt-bar" }, h("div", { className: "pc-progress" }, count, bar), h("div", { className: "cbt-bar-end" }, store_, time, button("Leave", askLeave, "quiet"))), spoken,
      h("div", { className: "cbt-main" }, body, h("div", { className: "cbt-side" }, grid)),
      h("div", { className: "cbt-foot" }, back, next, done));
  }

  /* ---------- one question with its answer ---------- */

  function answered(q, { given, extra = [], tags = [], open: isOpen = false } = {}) {
    if (!q) return h("div", { className: "lib-question" }, h("p", { className: "help" }, "This question is no longer in the question bank."), ...extra);
    const wrong = Number.isInteger(given) && given !== q.answer;
    return h("details", { className: "lib-question", open: isOpen },
      h("summary", {}, rich("span", "lib-stem", q.stem), h("span", { className: "lib-tags" }, ...tags, h("span", { className: "tag" }, q.topic))),
      passageOf(q), figureOf(q),
      h("ol", { type: "A" }, q.options.map((option, i) => h("li", { className: i === q.answer ? "is-answer" : "" }, rich("span", "", option), i === q.answer ? " (correct answer)" : wrong && i === given ? " (your answer)" : ""))),
      h("p", {}, h("strong", {}, "Why: "), rich("span", "", q.explanation)), labels(q), h("div", { className: "actions" }, ...extra));
  }
  const outcome = r => r.correct ? h("span", { className: "tag pc-right" }, "✓ Correct") : r.given === null ? h("span", { className: "tag" }, "– Not answered") : h("span", { className: "tag pc-wrong" }, "✗ Wrong");

  /* ---------- results ---------- */

  function drawResult() {
    const attempt = state.attempts.find(a => a.id === resultId), line = status();
    const wrong = attempt.responses.filter(r => !r.correct && r.given !== null), blank = attempt.responses.filter(r => r.given === null), missed = [...wrong, ...blank].map(r => r.questionId).filter(id => known.has(id));
    const topics = new Set(attempt.responses.map(r => r.topic)), subjects = new Set(attempt.responses.map(r => r.subject));
    const same = { subject: subjects.size === 1 ? [...subjects][0] : "", topic: topics.size === 1 ? [...topics][0] : "", count: Math.max(5, attempt.total) };
    const score = Math.round(attempt.correct / attempt.total * 100);
    return h("div", { className: "ws-stack" },
      h("section", { className: "card" },
        h("p", { className: "eyebrow" }, attempt.label), h("h2", { className: "pc-title", tabIndex: -1 }, "You scored " + attempt.correct + " out of " + attempt.total),
        notice ? h("p", { className: "help" }, notice.text) : null,
        h("meter", { className: "pc-score", min: 0, max: 100, value: score, "aria-label": "Score, " + score + "%" }),
        stats([["Score", score + "%"], ["Correct", attempt.correct], ["Wrong", wrong.length], ["Not answered", blank.length], attempt.durationMs ? ["Time taken", timeText(attempt.durationMs)] : null]),
        h("div", { className: "actions" },
          missed.length ? button("Retry " + missed.length + " missed", () => begin({ mode: "retry", ids: missed, label: "Retry: " + attempt.label.replace(/^Retry: /, "") }, line.say), "primary") : null,
          button(same.topic ? "Practise this topic again" : same.subject ? "Practise " + same.subject + " again" : "Another mixed set", () => begin(same, line.say), missed.length ? "" : "primary"),
          button("Back to Practice", home)), line.el),
      h("section", { className: "card" }, h("h2", {}, "Your answers"), h("p", { className: "help" }, wrong.length ? "Wrong answers are now in your mistake notebook." : "Open a question to see why the answer is right."),
        h("div", { className: "lib-questions" }, attempt.responses.map(r => { const q = lookup(r.questionId); return answered(q, { given: r.given, tags: [outcome(r)], extra: q ? [bookmarkButton(q)] : [] }); }))));
  }
  function home() { resultId = ""; notice = null; draw(); page.querySelector("h1")?.focus(); }
  function showAttempt(id) { resultId = id; notice = null; draw(); host.querySelector(".pc-title")?.focus(); }

  /* ---------- tab: practise ---------- */

  const field = (label, control, className = "") => h("label", { className: "field " + className }, label, control);
  const select = (options, value, onchange) => h("select", { onchange: event => onchange(event.target.value) }, options.map(([v, text]) => h("option", { value: v, selected: String(v) === String(value) }, text)));
  const sorted = values => [...new Set(values)].sort((a, b) => a.localeCompare(b));

  function noticeCard() {
    if (!notice) return null;
    return h("div", { className: "notice", role: "status" }, h("p", {}, notice.text), notice.attempt ? h("div", { className: "actions" }, button("See the result", () => showAttempt(notice.attempt))) : null);
  }
  function resumeCard() {
    const s = state.session;
    if (!s) return null;
    const done = Object.keys(s.answers).length;
    return h("section", { className: "card pc-resume" }, h("div", {}, h("h2", {}, "Carry on: " + s.label), h("p", { className: "help" }, done + " of " + s.questionIds.length + " answered" + (s.endsAt === null ? " · No time limit" : " · " + timeText(s.endsAt - Date.now()) + " left, and the clock is running"))),
      button("Continue", () => { closeStale(); if (state.session) play(); else draw(); }, "primary"));
  }
  /* Practice done on this device before signing in is only added to the account when the student says so. */
  function guestCard() {
    if (!signedIn || !owner) return null;
    const guest = Core.load(store, "");
    if (!guest.attempts.length && !guest.bookmarks.length) return null;
    const n = guest.attempts.length, b = guest.bookmarks.length;
    return h("div", { className: "notice" }, h("p", {}, "This device has practice from before you signed in: " + n + (n === 1 ? " set" : " sets") + " and " + b + (b === 1 ? " bookmark" : " bookmarks") + ". Is it yours?"),
      h("div", { className: "actions" }, button("Add it to my account", () => { keep(Core.combine(state, guest)); Core.save(store, { ...guest, attempts: [], bookmarks: [], mistakes: [], pending: undefined }, ""); refresh(true); }, "primary"),
        button("It's someone else's", event => event.target.closest(".notice").remove(), "quiet")));
  }

  function practise(panel) {
    const line = status(), size = h("p", { className: "help", role: "status" }), topicHost = h("div", {});
    const pool = questions(), names = sorted(pool.map(q => q.subject)), perf = Core.performance(state.attempts), weak = Core.weakAreas(state.attempts), review = state.mistakes.filter(m => !m.understood);
    if (!names.includes(setup.subject)) setup.subject = "";
    const count = select(COUNTS.map(n => [n, n + " questions"]), setup.count, v => { setup.count = Number(v); measure(); });
    function measure() {
      const n = Core.buildSet(questions(), setup).available;
      size.textContent = !n ? "No questions match yet. Try another topic or level." : n < setup.count ? "Only " + n + (n === 1 ? " question matches" : " questions match") + ", so this set will have " + n + "." : n + " questions match your choices.";
      go.disabled = !n;
    }
    function fillTopics() {
      const topics = sorted(questions().filter(q => !setup.subject || q.subject === setup.subject).map(q => q.topic));
      if (!topics.includes(setup.topic)) setup.topic = "";
      topicHost.replaceChildren(field("Topic", select([["", "All topics"], ...topics.map(t => [t, t])], setup.topic, v => { setup.topic = v; measure(); })));
      measure();
    }
    const go = h("button", { type: "submit", className: "primary" }, "Start practice");
    const subject = select([["", "All subjects"], ...names.map(n => [n, n])], setup.subject, async v => {
      setup.subject = v; fillTopics();
      if (v && Shared?.loadSubjects) { try { await Shared.loadSubjects([v]); if (setup.subject === v) fillTopics(); } catch { /* the questions already here still work */ } }
    });
    const seconds = () => setup.seconds === "each" ? Math.min(setup.count, Core.buildSet(questions(), setup).available) * 60 : Number(setup.seconds);
    const form = h("form", { onsubmit: event => { event.preventDefault(); begin({ ...setup, seconds: seconds() }, line.say); } },
      h("div", { className: "fields two" }, field("Subject", subject), topicHost,
        field("Difficulty", select([["mixed", "Mixed"], ["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]], setup.difficulty, v => { setup.difficulty = v; measure(); })), field("Length", count),
        field("Time limit", select([[0, "No time limit"], ["each", "1 minute a question"], [300, "5 minutes"], [600, "10 minutes"], [1200, "20 minutes"], [1800, "30 minutes"]], setup.seconds, v => { setup.seconds = v === "each" ? v : Number(v); })),
        field("Question style", select([["all", "All questions"], ["applied", "Applied reasoning (real-life problems)"]], setup.reasoningType, v => { setup.reasoningType = v; measure(); }))),
      size, h("div", { className: "actions" }, go, button("Surprise me", () => begin({ count: 10, label: "Random mix" }, line.say))), line.el);
    fillTopics();
    const recent = perf.recent.slice(0, 5);
    panel.append(noticeCard(), guestCard(), resumeCard(),
      perf.attempts ? stats([["Sets finished", perf.attempts], ["Questions answered", perf.answered], ["Accuracy", percent(perf.accuracy)], ["Mistakes to review", review.length]]) : null,
      h("div", { className: "split wide-left" },
        h("div", { className: "stack" }, h("section", { className: "card" }, h("h2", {}, "Start a practice set"), form)),
        h("div", { className: "stack" },
          h("section", { className: "card" }, h("h2", {}, "Needs work"), weak.length
            ? h("div", { className: "list" }, weak.slice(0, 4).map(w => row(w.topic, w.subject + " · " + w.correct + " of " + w.total + " right", button("Practise", () => begin({ mode: "set", subject: w.subject, topic: w.topic, label: "Weak topic: " + w.topic }, line.say), "quiet"))),
              weak.length > 1 ? button("Mix my weak topics", () => weakMix(weak, line.say)) : null)
            : h("p", { className: "empty" }, "Topics appear here once you've answered at least three questions on them and got fewer than 65% right.")),
          review.length ? h("section", { className: "card" }, h("h2", {}, "Mistakes to review"), h("p", { className: "help" }, review.length + (review.length === 1 ? " question is" : " questions are") + " waiting in your notebook."), h("div", { className: "actions" }, button("Practise my mistakes", () => reviewMistakes(review, line.say)), button("Open notebook", () => tabs.show("mistakes"), "quiet"))) : null,
          h("section", { className: "card" }, h("h2", {}, "Recent sets"), recent.length ? h("div", { className: "list" }, recent.map(a => row(a.label, date(a.at) + " · " + a.correct + " of " + a.total, button("Review", () => showAttempt(a.id), "quiet")))) : h("p", { className: "empty" }, "Your finished sets will be listed here.")))));
  }
  const row = (title, detail, action) => h("div", { className: "list-row pc-row" }, h("div", {}, h("strong", {}, title), h("span", { className: "help" }, detail)), action);
  function weakMix(weak, say) {
    const wanted = new Set(weak.slice(0, 6).map(w => w.subject + "|||" + w.topic)), pool = questions().filter(q => wanted.has(q.subject + "|||" + q.topic));
    begin({ mode: "weak", ids: Bank.shuffle(pool.map(q => q.id), Date.now() % 2147483647).slice(0, 10), label: "Weak topics" }, say);
  }
  const reviewMistakes = (list, say) => begin({ mode: "mistakes", ids: list.map(m => m.id).filter(id => known.has(id)).slice(0, REVIEW_LIMIT), label: "Mistake review" }, say);

  /* ---------- tabs: mistakes and bookmarks ---------- */

  /* Subject and topic filters over a list of { id }. draw(list) shows what is left. */
  function filters(items, chosen, extra, draw) {
    const bar = h("div", { className: "ws-row pc-filters" });
    const about = item => lookup(item.id) || { subject: "Other", topic: "Other" };
    function paint() {
      const subjects = sorted(items().map(i => about(i).subject));
      if (!subjects.includes(chosen.subject)) chosen.subject = "";
      const topics = sorted(items().map(about).filter(q => !chosen.subject || q.subject === chosen.subject).map(q => q.topic));
      if (!topics.includes(chosen.topic)) chosen.topic = "";
      bar.replaceChildren(...extra(paint), field("Subject", select([["", "All subjects"], ...subjects.map(s => [s, s])], chosen.subject, v => { chosen.subject = v; paint(); })),
        field("Topic", select([["", "All topics"], ...topics.map(t => [t, t])], chosen.topic, v => { chosen.topic = v; paint(); })));
      draw(items().filter(i => (!chosen.subject || about(i).subject === chosen.subject) && (!chosen.topic || about(i).topic === chosen.topic)));
    }
    paint();
    return { bar, paint };
  }

  const mistakeFilter = { subject: "", topic: "", show: "review" }, bookmarkFilter = { subject: "", topic: "" };
  function mistakes(panel) {
    const line = status(), list = h("div", { className: "lib-questions" }), actions = h("div", { className: "actions" }), old = GP.state.mistakes.length;
    panel.append(h("p", { className: "help" }, "Every question you get wrong is kept here once, with your answer, the right answer and the reason. Mark it understood when it makes sense."),
      old ? h("p", { className: "help" }, "Questions missed in exam quizzes and your own questions have their own review dates. ", button("Open quizzes", () => tabs.show("quizzes"), "quiet")) : null);
    if (!state.mistakes.length) { panel.append(h("p", { className: "empty" }, state.attempts.length ? "No mistakes yet. Keep going." : "Finish a practice set and any wrong answers will be saved here.")); return; }
    const box = filters(() => state.mistakes.filter(m => mistakeFilter.show === "all" || m.understood === (mistakeFilter.show === "understood")), mistakeFilter,
      paint => [field("Show", select([["review", "To review"], ["understood", "Understood"], ["all", "All"]], mistakeFilter.show, v => { mistakeFilter.show = v; paint(); }))],
      shown => {
        const usable = shown.filter(m => known.has(m.id));
        actions.replaceChildren(...(usable.length ? [button("Practise " + (usable.length > REVIEW_LIMIT ? "the first " + REVIEW_LIMIT : usable.length === 1 ? "this question" : "these " + usable.length), () => reviewMistakes(usable, line.say), "primary")] : []));
        list.replaceChildren(...(shown.length ? shown.map(m => {
          const q = lookup(m.id);
          return answered(q, { given: m.given, tags: [h("span", { className: "tag" + (m.understood ? " pc-right" : "") }, m.understood ? "✓ Understood" : "To review"), h("span", { className: "help" }, "Missed " + (m.times === 1 ? "once" : m.times + " times") + " · last on " + date(m.at))],
            extra: [button(m.understood ? "Move back to review" : "Mark understood", () => { keep(Core.setUnderstood(state, m.id, !m.understood)); box.paint(); line.say(m.understood ? "Moved back to review." : "Marked understood.", "success"); }), q ? bookmarkButton(q) : null].filter(Boolean) });
        }) : [h("p", { className: "empty" }, mistakeFilter.show === "review" ? "Nothing left to review here." : "Nothing here yet.")]));
      });
    panel.append(box.bar, actions, line.el, list);
  }

  function bookmarks(panel) {
    const line = status(), list = h("div", { className: "lib-questions" }), actions = h("div", { className: "actions" });
    if (!state.bookmarks.length) { panel.append(h("p", { className: "empty" }, "Bookmark a question while you practise, or from your results, and it will be kept here.")); return; }
    const box = filters(() => state.bookmarks, bookmarkFilter, () => [], shown => {
      const usable = shown.filter(q => known.has(q.id));
      actions.replaceChildren(...(usable.length ? [button("Practise " + (usable.length > 40 ? "the first 40" : usable.length === 1 ? "this question" : "these " + usable.length), () => begin({ mode: "bookmarks", ids: usable.slice(0, 40).map(q => q.id), label: "Bookmarked questions" }, line.say), "primary")] : []));
      list.replaceChildren(...shown.map(b => { const q = lookup(b.id); return answered(q, { tags: [h("span", { className: "help" }, b.at ? "Saved " + date(b.at) : "")], extra: [button("Remove bookmark", () => { keep(Core.setBookmark(state, b, false)); if (state.bookmarks.length) { box.paint(); line.say("Bookmark removed.", "success"); } else tabs.show("bookmarks"); }, "quiet")] }); }));
    });
    panel.append(box.bar, actions, line.el, list);
  }

  /* ---------- tab: performance ---------- */

  const accuracyBar = value => h("span", { className: "pc-meter" }, h("meter", { min: 0, max: 100, value, "aria-hidden": "true" }), " " + value + "%");
  function performance(panel) {
    const p = Core.performance(state.attempts), line = status();
    if (!p.attempts) { panel.append(h("p", { className: "empty" }, "Your scores, subjects and progress will appear here after your first practice set."), h("div", { className: "actions" }, button("Start a practice set", () => tabs.show("practise"), "primary"))); return; }
    const top = Math.max(...p.activity.map(d => d.questions)), read = h("p", { className: "help pc-readout", role: "status" }), days = p.activity.filter(d => d.questions).length;
    const say = d => date(d.day) + ": " + d.questions + (d.questions === 1 ? " question" : " questions") + " in " + d.sets + (d.sets === 1 ? " set" : " sets");
    const rest = () => { read.textContent = top ? "You practised on " + days + (days === 1 ? " day" : " days") + " in the last two weeks. The busiest had " + top + (top === 1 ? " question." : " questions.") : "No practice in the last two weeks."; };
    rest();
    const chart = h("div", { className: "pc-chart", role: "group", "aria-label": "Questions answered each day, last 14 days", onmouseleave: rest }, p.activity.map((d, i) => {
      const fill = h("span", { className: "pc-fill" }); fill.style.height = (top ? Math.round(d.questions / top * 100) : 0) + "%";
      return h("button", { type: "button", className: "pc-day", "aria-label": say(d), onmouseenter: () => { read.textContent = say(d); }, onfocus: () => { read.textContent = say(d); }, onblur: rest, onclick: () => { read.textContent = say(d); } },
        h("span", { className: "pc-bar" }, fill), h("span", { className: "pc-tick" }, i % 2 ? "" : String(Number(d.day.slice(8)))));
    }));
    const trend = p.improvement, change = trend ? trend.recent - trend.before : 0;
    panel.append(stats([["Sets finished", p.attempts], ["Questions answered", p.answered], ["Accuracy", percent(p.accuracy), "All questions, counting blanks as missed"], ["Average score", percent(p.average), "Across finished sets"]]),
      h("section", { className: "card" }, h("h2", {}, "Last 14 days"), chart, read, Kit.more("Show as a table", table([["Day", d => date(d.day)], ["Sets", d => d.sets, { num: true }], ["Questions", d => d.questions, { num: true }]], p.activity.filter(d => d.sets), { caption: "Practice by day", empty: "No practice in the last two weeks." }))),
      h("section", { className: "card" }, h("h2", {}, "How you're doing"), h("ul", { className: "ws-list" },
        h("li", {}, trend ? (change > 0 ? "Improving: your last " + trend.sets + " sets average " + trend.recent + "%, up from " + trend.before + "% in the " + trend.sets + " before." : change < 0 ? "Your last " + trend.sets + " sets average " + trend.recent + "%, down from " + trend.before + "% in the " + trend.sets + " before." : "Steady: your last " + trend.sets + " sets average " + trend.recent + "%, the same as the " + trend.sets + " before.") : "Finish at least four sets to see whether your scores are rising."),
        h("li", {}, p.strongest ? "Strongest subject: " + p.strongest.subject + " (" + p.strongest.accuracy + "%). Weakest: " + p.weakest.subject + " (" + p.weakest.accuracy + "%)." : "Answer at least five questions in two subjects to compare them."))),
      h("section", { className: "card" }, h("h2", {}, "By subject"), table([["Subject", s => s.subject], ["Questions", s => s.total, { num: true }], ["Accuracy", s => accuracyBar(s.accuracy)]], p.subjectList, { caption: "Accuracy by subject" })),
      h("section", { className: "card" }, h("h2", {}, "By topic"), table([["Topic", t => t.topic], ["Subject", t => t.subject], ["Questions", t => t.total, { num: true }], ["Accuracy", t => accuracyBar(t.accuracy)], ["", t => button("Practise", () => begin({ subject: t.subject, topic: t.topic }, line.say), "quiet")]], p.topicList.slice(0, 15), { caption: "Accuracy by topic" }), line.el),
      h("section", { className: "card" }, h("h2", {}, "Recent sets"), table([["Set", a => a.label], ["Finished", a => when(a.at)], ["Score", a => a.correct + " / " + a.total, { num: true }], ["", a => button("Review", () => showAttempt(a.id), "quiet")]], p.recent, { caption: "Recent practice sets" })));
  }

  /* ---------- tab: leaderboard ---------- */

  let boardScope = "school", boardStudent = "";
  async function leaderboard(panel, reload) {
    const intro = h("p", { className: "help" }, "Joining is your choice. Other students see a made-up nickname, never your name, email or answers.");
    if (!signedIn) { panel.append(intro, h("p", { className: "notice" }, "Leaderboards are for students whose school uses GradePath. Sign in to see yours."), window.GradePathBox ? null : h("a", { className: "button primary", href: "#account" }, "Sign in")); return; }
    let data;
    try { data = await Kit.api("/practice/leaderboard?scope=" + boardScope + "&student=" + encodeURIComponent(boardStudent)); }
    catch (error) { if (error.status !== 503) throw error; data = { available: false, schools: [] }; }
    if (!data.available) { panel.append(h("p", { className: "notice" }, "School leaderboards aren't available on this site yet. Your own progress is under Performance.")); return; }
    if (!data.schools.length) { panel.append(intro, h("p", { className: "notice" }, "Your account isn't linked to a school. If your school uses GradePath, ask for a student code and enter it on the My school page.")); return; }
    const me = data.schools.find(s => s.studentId === data.studentId), line = status();
    const change = (body, done) => event => Kit.act(line, async () => { await Kit.api("/practice/leaderboard", "PUT", { studentId: data.studentId, scope: boardScope, ...body }); await reload(); }, done, event.currentTarget);
    const controls = h("div", { className: "ws-row" },
      data.schools.length > 1 ? field("School", select(data.schools.map(s => [s.studentId, s.school]), data.studentId, v => { boardStudent = v; reload(); })) : null,
      me.className ? field("Show", select([["school", "Whole school"], ["class", "My class (" + me.className + ")"]], data.scope, v => { boardScope = v; reload(); })) : null);
    const left = Math.max(0, data.minimum - data.answered);
    panel.append(intro, h("h3", {}, me.school + ": this week"), controls.children.length ? controls : null,
      me.joined ? h("p", {}, "You are ", h("strong", {}, me.nickname), ". " + (left ? "Answer " + left + " more different " + (left === 1 ? "question" : "questions") + " this week to be ranked." : "You've answered enough to be ranked."))
        : h("p", {}, "You haven't joined, so you aren't shown. Only practice you do after joining counts."),
      data.board.length ? table([["Place", r => r.rank, { num: true }], ["Student", r => r.me ? h("strong", {}, r.nickname + " (you)") : r.nickname], ["Correct", r => r.correct, { num: true }], ["Questions", r => r.answered, { num: true }]], data.board, { caption: "Leaderboard for the week starting " + date(data.week) })
        : h("p", { className: "empty" }, data.members ? "Nobody has answered " + data.minimum + " questions this week yet." : "Nobody at this school has joined yet."),
      h("div", { className: "actions" }, me.joined ? [button("Get a different nickname", change({ join: true, newName: true }, "")), button("Leave the leaderboard", async event => {
        const el = event.currentTarget;
        if (await ask("Leave the leaderboard?", "Your nickname and this board's record of your answers are removed. Your own practice history stays.", [["Leave", "yes", "primary"], ["Stay", ""]]) === "yes") change({ join: false }, "")({ currentTarget: el });
      }, "quiet")] : button("Join with a nickname", change({ join: true }, ""), "primary")), line.el,
      Kit.more("How it works", h("ul", {}, h("li", {}, "GradePath's server marks each set. Scores sent by a browser are never used."), h("li", {}, "Only sets you start online while signed in count. Retries, bookmarks, mistake reviews, late sets and rushed guesses don't."), h("li", {}, "A question counts once a week, using your first answer. A skipped question counts as missed."), h("li", {}, "The list restarts every Monday. It's for encouragement, not for grades."))));
  }

  /* ---------- drawing ---------- */

  const linkLine = h("p", { className: "help pc-link" });
  function drawLink() {
    linkLine.replaceChildren(...(!saved ? ["This device's storage is full, so new practice may not be kept."] : window.GradePathBox ? ["Saved with your other work on your school's exam server."] : window.GradePathApp ? ["Saved on this computer."] : link === "account" ? ["Saved to your account."] : link === "saving" ? ["Saving to your account…"]
      : link === "waiting" ? ["Saved on this device. We'll save it to your account when you're back online."] : signedIn || owner ? ["Saved on this device."] : ["Saved on this device. ", h("a", { href: "#account" }, "Sign in"), " to keep it on all your devices."]));
  }
  const ITEMS = [["practise", "Practise", practise], ["mistakes", "Mistakes", mistakes], ["bookmarks", "Bookmarks", bookmarks], ["performance", "Performance", performance], ["leaderboard", "Leaderboard", leaderboard], ["quizzes", "Exam quizzes & my questions", () => {}]]
    .filter(([id]) => id !== "leaderboard" || !(window.GradePathBox || window.GradePathApp)); // the leaderboard needs GradePath online

  function draw() {
    /* These questions and records are JAMB, WAEC and NECO work. University practice is the section below, on the student's own courses. */
    const university = window.GP.state.mode === "university";
    host.hidden = university;
    if (university) {
      if (playing) { playing = false; stopClock(); saveSession(0); }
      document.body.classList.remove("cbt-active"); page.classList.remove("pc-focus"); quizzes.hidden = false; return;
    }
    document.body.classList.toggle("cbt-active", playing && !page.hidden);
    page.classList.toggle("pc-focus", playing || Boolean(resultId));
    if (playing && !state.session) playing = false;
    if (playing) { quizzes.hidden = true; host.replaceChildren(drawPlayer()); return; }
    if (resultId && state.attempts.some(a => a.id === resultId)) { quizzes.hidden = true; host.replaceChildren(drawResult()); return; }
    resultId = "";
    const box = h("div", {}), want = openTab;
    host.replaceChildren(box, linkLine);
    drawLink();
    const items = ITEMS.map(([id, label, render]) => ({ id, label, render: (panel, reload) => { openTab = id; quizzes.hidden = id !== "quizzes"; return render(panel, reload); } }));
    tabs = null;
    const made = Kit.tabs(box, items, "Practice Centre");
    tabs = made;
    if (want !== "practise") made.show(want);
  }
  /* After the account answers: redraw what is on screen, but never under someone's fingers. */
  function refresh(force = false) {
    if (playing || resultId || !tabs || openTab === "leaderboard" || openTab === "quizzes") return;
    if (!force && host.contains(document.activeElement) && document.activeElement.matches("select, input, details, summary, button")) return;
    tabs.reload();
  }

  window.addEventListener("gradepath-mode", () => { openTab = "practise"; draw(); });
  /* Exam pages start their quizzes in the section below, so bring it forward when one opens. */
  const quizPlayer = document.getElementById("quiz-player");
  new MutationObserver(() => {
    if (quizPlayer.hidden || !quizzes.hidden) return;
    if (playing) { playing = false; stopClock(); saveSession(0); }
    resultId = ""; openTab = "quizzes"; draw();
  }).observe(quizPlayer, { attributes: true, attributeFilter: ["hidden"] });
  /* The page was left or opened: the phone menu comes back, and the numbers are up to date. */
  new MutationObserver(() => {
    document.body.classList.toggle("cbt-active", playing && !page.hidden);
    if (page.hidden) { if (playing) saveSession(0); return; }
    if (playing) return;
    closeStale(); refresh(true);
    if (signedIn) syncSoon();
  }).observe(page, { attributes: true, attributeFilter: ["hidden"] });
  Shared?.packIndex?.().catch(() => {});

  /* Study notes send students here with their topic already chosen. */
  /* Every answer as { id, subject, topic, difficulty, correct, at }, for the advice on the JAMB page. */
  const attempts = () => state.attempts.flatMap(a => a.responses.map(r => ({ id: r.questionId, subject: r.subject, topic: r.topic, difficulty: r.difficulty, correct: r.correct, at: a.at })));
  window.GradePathPractice = { attempts, async topic(subject, topic) {
    window.GP.go("practice");
    if (!playing) { resultId = ""; openTab = "practise"; }
    try { await Shared?.loadSubjects?.([subject]); } catch { /* the questions already here still work */ }
    Object.assign(setup, { subject, topic });
    if (!playing) draw();
  } };

  open(store.getItem(OWNER_KEY) || "");
  draw();
})();
