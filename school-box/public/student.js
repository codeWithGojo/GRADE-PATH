/* School Box student client. Every answer is sent to the exam computer at once; if the Wi-Fi drops,
   answers wait in a queue on this phone and are re-sent automatically. Refreshing resumes the exam. */
(function () {
  "use strict";
  const B = window.GradePathBank, CBT = window.GradePathCBT;
  const $ = id => document.getElementById(id), Motion = window.GradePathMotion;
  const store = {
    get: key => { try { return JSON.parse(localStorage.getItem("box-" + key)); } catch { return null; } },
    set: (key, value) => { try { localStorage.setItem("box-" + key, JSON.stringify(value)); } catch { /* full */ } },
    drop: key => { try { localStorage.removeItem("box-" + key); } catch { /* ignore */ } }
  };
  let device = store.get("device");
  if (!device) { device = "dev-" + Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, "0")).join(""); store.set("device", device); }

  let token = store.get("token"), student = store.get("student");
  let exam = null;        // view from the server
  let pos = { s: 0, i: 0 };
  let deadline = 0, timer = 0;
  let queue = store.get("queue") || [];
  let sending = null, retry = 0; // one send at a time; one retry waiting
  let pinger = 0, leftScreen = false, isPaused = false;

  async function api(path, body) {
    const response = await fetch("/api" + path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 && token) { signOut("Please sign in again."); throw new Error("signed out"); }
    if (!response.ok) throw Object.assign(new Error(data.error || "Something went wrong."), { status: response.status });
    return data;
  }

  let opened = false; // the first screen is simply there
  function show(id) {
    const moved = $(id).hidden;
    for (const section of ["login", "exams", "choose", "exam", "done", "review"]) $(section).hidden = section !== id;
    document.body.dataset.at = id;
    if (moved && id !== "exam" && opened) Motion?.page($(id)); opened = true; // a paper is there at once: its clock is running
    $("timer").hidden = id !== "exam";
    document.body.classList.toggle("writing", id === "exam");
    if ($("submit-dialog").open) $("submit-dialog").close();
    $("who").replaceChildren(...(student ? [student.name, ...(student.className ? [Object.assign(document.createElement("span"), { className: "who-class", textContent: " · " + student.className })] : [])] : []));
  }
  const status = (id, text, error = false) => { $(id).textContent = text; $(id).classList.toggle("error", error); };

  function signOut(message = "") {
    token = null; student = null; exam = null;
    store.drop("token"); store.drop("student");
    clearInterval(timer); clearInterval(pinger); clearTimeout(retry);
    show("login");
    status("login-status", message, Boolean(message));
  }

  $("login-form").addEventListener("submit", async event => {
    event.preventDefault();
    status("login-status", "Signing in…");
    try {
      const result = await api("/login", { loginId: $("login-id").value.trim(), pin: $("login-pin").value, device });
      token = result.token; student = result.student;
      store.set("token", token); store.set("student", student);
      $("login-pin").value = "";
      status("login-status", "");
      await listExams();
    } catch (error) { status("login-status", error.message, true); }
  });

  async function listExams() {
    show("exams");
    status("exams-status", "Loading…");
    try {
      const exams = await api("/exams");
      const active = exams.find(item => item.session === "active");
      if (active) return startExam(active.id);
      settleLate();
      showStudy();
      $("exam-list").replaceChildren(...exams.map(item => {
        const row = document.createElement("div");
        row.className = "exam-item";
        const label = document.createElement("div");
        const subjects = item.choice && !item.session ? item.choice.required + " + " + item.choice.pick + " subjects you choose" : item.subjects.join(" · ");
        label.innerHTML = "<strong>" + B.escapeHtml(item.title) + "</strong><small>" + B.escapeHtml(subjects) + " · " + item.minutes + " min</small>";
        const go = document.createElement("button");
        go.className = "primary";
        go.textContent = item.corrections ? "See corrections" : item.session === "submitted" ? "Submitted" : "Start";
        go.disabled = item.session === "submitted" && !item.corrections;
        go.addEventListener("click", () => item.corrections ? openReview(item.id) : item.choice && !item.session ? chooseSubjects(item) : startExam(item.id));
        row.append(label, go);
        return row;
      }));
      Motion?.rows($("exam-list").children);
      status("exams-status", exams.length ? "" : "No exam is open yet. Wait for your teacher, then press Refresh.");
    } catch (error) { if (error.message !== "signed out") status("exams-status", error.message, true); }
  }
  $("refresh-exams").addEventListener("click", listExams);

  /* The Study room: GradePath's study tools on this exam server. Closed while any exam is open. */
  async function showStudy() {
    try {
      const room = await api("/study");
      $("study-room").hidden = ["off", "unavailable"].includes(room.state);
      $("open-study").disabled = room.state !== "open";
      $("study-text").textContent = room.state === "exam" ? "The Study room is closed while an exam is open."
        : "Practice, notes, formulas, history" + (room.assistant ? ", a study assistant" : "") + " and your grades. Your work is saved on the school's computer.";
    } catch { $("study-room").hidden = true; }
  }
  $("open-study").addEventListener("click", async () => {
    status("study-status", "Opening…");
    try { const { port, ticket } = await api("/study/enter", {}); location.href = location.protocol + "//" + location.hostname + ":" + port + "/enter?t=" + ticket; }
    catch (error) { status("study-status", error.message, true); showStudy(); }
  });

  /* JAMB-style exam: the student picks their own combination before the clock starts. */
  let choosing = null;
  function chooseSubjects(item) {
    choosing = item;
    const { required, pick, options } = item.choice;
    $("choose-title").textContent = item.title;
    $("choose-help").textContent = required + " is compulsory. Choose " + pick + " more subjects, the ones in your JAMB combination. You can't change them after you start.";
    $("choose-legend").textContent = "Your subjects (" + required + " + " + pick + ")";
    const fixed = document.createElement("label");
    fixed.innerHTML = '<input type="checkbox" checked disabled> ' + B.escapeHtml(required);
    $("choose-list").replaceChildren(fixed, ...options.map(name => {
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox"; box.value = name; box.name = "pick";
      box.addEventListener("change", updateChoice);
      label.append(box, " " + name);
      return label;
    }));
    updateChoice();
    show("choose");
  }
  function updateChoice() {
    const boxes = [...$("choose-list").querySelectorAll("input[name=pick]")];
    const picked = boxes.filter(box => box.checked).length, pick = choosing.choice.pick;
    for (const box of boxes) box.disabled = !box.checked && picked >= pick;
    $("choose-start").disabled = picked !== pick;
    status("choose-status", picked === pick ? "Ready. The timer starts when you press Start exam." : "Chosen " + picked + " of " + pick + ".");
  }
  $("choose-form").addEventListener("submit", event => {
    event.preventDefault();
    const subjects = [...$("choose-list").querySelectorAll("input[name=pick]:checked")].map(box => box.value);
    if (subjects.length === choosing.choice.pick) startExam(choosing.id, subjects);
  });
  $("choose-back").addEventListener("click", listExams);

  async function startExam(examId, subjects) {
    try {
      exam = await api("/session/start", subjects ? { examId, subjects } : { examId });
      store.set("exam", examId);
      if (exam.status === "submitted") return finished();
      deadline = Date.now() + exam.remainingMs;
      pos = store.get("pos-" + exam.sessionId) || { s: 0, i: 0 };
      show("exam");
      draw();
      clearInterval(timer);
      timer = setInterval(tick, 1000);
      setPaused(Boolean(exam.paused));
      tick();
      flush();
      clearInterval(pinger);
      pinger = setInterval(ping, 10_000);
      ping();
    } catch (error) { if (error.message !== "signed out") status("exams-status", error.message, true); show("exams"); }
  }

  const byQuestion = () => Object.fromEntries(exam.questions.map(q => [q.id, q]));

  function draw() {
    const subject = exam.subjects[pos.s];
    const id = subject.questionIds[pos.i];
    const q = byQuestion()[id];
    store.set("pos-" + exam.sessionId, pos);
    $("tabs").replaceChildren(...exam.subjects.map((item, s) => {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.textContent = item.name;
      if (s === pos.s) tab.setAttribute("aria-current", "true");
      tab.addEventListener("click", () => { pos = { s, i: 0 }; draw(); });
      return tab;
    }));
    const chosen = exam.answers[id], every = exam.subjects.flatMap(item => item.questionIds), done = every.filter(qid => exam.answers[qid] !== undefined).length;
    $("progress-text").textContent = done + " of " + every.length + " answered";
    $("progress-bar").style.width = done / every.length * 100 + "%";
    $("question").innerHTML =
      '<p class="meta">' + B.escapeHtml(subject.name) + " · Question " + (pos.i + 1) + " of " + subject.questionIds.length + " · " + B.escapeHtml(q.source) + "</p>" +
      (q.passage ? '<div class="passage"><strong>' + B.escapeHtml(q.passage.title) + "</strong><p>" + B.richHtml(q.passage.text) + "</p></div>" : "") +
      '<p class="stem">' + B.richHtml(q.stem) + "</p>" +
      (q.image ? '<img class="figure" alt="' + B.escapeHtml(q.image.alt) + '" src="' + B.escapeHtml(q.image.src) + '">' : "") +
      '<div class="options" role="radiogroup">' + q.options.map((option, index) =>
        '<button type="button" role="radio" class="option" data-i="' + index + '" aria-checked="' + (chosen === index) + '"><span class="letter">' + "ABCDE"[index] + "</span><span>" + B.richHtml(option) + '</span><svg class="picked" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></button>').join("") + "</div>";
    $("question").querySelectorAll(".option").forEach(button => button.addEventListener("click", () => choose(Number(button.dataset.i))));
    $("grid").replaceChildren(...subject.questionIds.map((qid, i) => {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.textContent = i + 1;
      cell.className = [exam.answers[qid] !== undefined && "answered", i === pos.i && "current"].filter(Boolean).join(" ");
      cell.setAttribute("aria-label", "Question " + (i + 1) + (exam.answers[qid] !== undefined ? ", answered" : ""));
      cell.addEventListener("click", () => { pos = { s: pos.s, i }; draw(); });
      return cell;
    }));
  }

  /* Tells the invigilator where this student is and whether they left the exam screen; picks up pauses. */
  async function ping() {
    if (!exam || exam.status === "submitted") return clearInterval(pinger);
    const left = leftScreen;
    leftScreen = false;
    try {
      const result = await api("/session/ping", { sessionId: exam.sessionId, position: pos.s + ":" + (pos.i + 1), left });
      if (result.status === "submitted") return ended();
      if (Number.isFinite(result.remainingMs)) deadline = Date.now() + result.remainingMs;
      setPaused(Boolean(result.paused));
    } catch { leftScreen = leftScreen || left; /* offline: report it next time */ }
  }

  function setPaused(on) {
    isPaused = on;
    document.body.classList.toggle("paused", on);
    $("paused").hidden = !on;
  }

  document.addEventListener("visibilitychange", () => { if (document.hidden && exam && !$("exam").hidden) leftScreen = true; });
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && exam && !$("exam").hidden) leftScreen = true; });

  function choose(index) {
    if (isPaused || Date.now() >= deadline) return;
    const id = exam.subjects[pos.s].questionIds[pos.i];
    if (index >= byQuestion()[id].options.length) return;
    exam.answers[id] = index;
    queue = queue.filter(item => item.questionId !== id || item.sessionId !== exam.sessionId).concat({ sessionId: exam.sessionId, questionId: id, choice: index });
    store.set("queue", queue);
    draw();
    flush();
  }

  /* Answers wait here until the exam computer has them. Each belongs to one paper: this may be a shared computer. */
  const waiting = () => queue.filter(item => item.sessionId === exam?.sessionId);
  function forget(done) { queue = queue.filter(item => !done.includes(item)); store.set("queue", queue); }

  /* Sends this paper's waiting answers in order. True once the exam computer has them all. An answer leaves the queue only when it is
     saved, or when the exam computer says it can never be (400). No connection, a pause and signing in again all just wait. */
  function flush() {
    clearTimeout(retry);
    return sending ??= send().finally(() => { sending = null; });
  }
  async function send() {
    if (!exam || !token) return false;
    if (waiting().length) status("save-status", "Saving…");
    for (let item; (item = waiting()[0]);) {
      try {
        const result = await api("/session/answer", item);
        if (!exam) return false;
        if (result.status === "submitted") { exam = result; finished(); return false; } // time had run out: this one wasn't counted
        forget([item]);
        if (Number.isFinite(result.remainingMs)) deadline = Date.now() + result.remainingMs;
      } catch (error) {
        if (!token || !exam) return false; // signed out: they are sent after signing in again
        if (error.status === 400) { forget([item]); status("save-status", error.message, true); continue; }
        if (error.status === 409) { await ping(); if (!exam || exam.status === "submitted") return false; }
        status("save-status", isPaused ? "The exam is paused. Your last answers will be saved when it starts again." : "Not saved yet: reconnecting to the exam computer…", true);
        retry = setTimeout(flush, 3000);
        return false;
      }
    }
    status("save-status", "All answers saved.");
    return true;
  }

  let frozenAt = null, submitting = false, tryAgainAt = 0;
  function tick() {
    if (isPaused) { frozenAt = frozenAt ?? Math.max(0, deadline - Date.now()); deadline = Date.now() + frozenAt; }
    else frozenAt = null;
    const left = Math.max(0, deadline - Date.now());
    $("timer").textContent = CBT.formatTime(left);
    $("timer").classList.toggle("low", left < 5 * 60_000);
    if (left === 0 && !isPaused && Date.now() >= tryAgainAt) submit(true);
  }

  function step(direction) {
    const subject = exam.subjects[pos.s];
    let { s, i } = pos;
    i += direction;
    if (i >= subject.questionIds.length && s + 1 < exam.subjects.length) { s += 1; i = 0; }
    else if (i < 0 && s > 0) { s -= 1; i = exam.subjects[s].questionIds.length - 1; }
    if (i < 0 || i >= exam.subjects[s].questionIds.length) return;
    pos = { s, i };
    draw();
  }

  function askToSubmit(left) {
    const box = $("submit-dialog");
    $("submit-text").textContent = (left ? "You have " + left + (left === 1 ? " unanswered question. " : " unanswered questions. ") : "You have answered every question. ") + "You can't change your answers after you submit.";
    box.showModal();
    return new Promise(resolve => {
      const done = answer => { box.removeEventListener("close", no); $("submit-yes").onclick = $("submit-no").onclick = null; if (box.open) box.close(); resolve(answer); };
      const no = () => done(false);
      box.addEventListener("close", no);
      $("submit-yes").onclick = () => done(true);
      $("submit-no").onclick = no;
    });
  }

  async function submit(auto = false) {
    if (!exam || exam.status === "submitted") return;
    if (!auto) {
      const left = exam.subjects.flatMap(subject => subject.questionIds).filter(id => exam.answers[id] === undefined).length;
      if (!(await askToSubmit(left))) return;
      if (!exam || exam.status === "submitted") return; // time ran out while the question was open
    }
    if (submitting) return;
    submitting = true;
    try {
      const saved = await flush();
      if (!exam || exam.status === "submitted") return;
      if (!saved) { if (!auto) status("save-status", isPaused ? "The exam is paused. Submit when it starts again." : "Not submitted: your last answers haven't reached the exam computer. Try Submit again in a moment.", true); return; }
      exam = await api("/session/submit", { sessionId: exam.sessionId });
      finished();
    } catch {
      if (exam) status("save-status", "Couldn't reach the exam computer. Your answers are saved" + (auto ? "; trying again…" : "; try Submit again."), true);
    } finally { submitting = false; tryAgainAt = Date.now() + 3000; }
  }

  /* The exam computer says this paper is over (time ran out, or it was closed). */
  async function ended() {
    try { exam = await api("/session/submit", { sessionId: exam.sessionId }); finished(); } catch { /* the next ping asks again */ }
  }

  function finished() {
    clearInterval(timer);
    clearInterval(pinger);
    clearTimeout(retry);
    $("score").textContent = exam.score !== null && exam.score !== undefined ? exam.score + " / " + exam.maxScore : "";
    status("late-status", "");
    const fresh = $("done").hidden;
    show("done");
    if (fresh) { Motion?.pop([$("done-mark")]); Motion?.roll($("score")); } // the one moment worth marking
    settleLate();
  }

  /* Answers still here after their paper ended came too late to count. The exam computer keeps a record and the student is told. */
  async function settleLate() {
    clearTimeout(retry);
    for (const sessionId of new Set(queue.map(item => item.sessionId))) {
      const list = queue.filter(item => item.sessionId === sessionId);
      try {
        const { late, status: state } = await api("/session/late", { sessionId, answers: list.map(({ questionId, choice }) => ({ questionId, choice })) });
        if (state !== "submitted") continue; // still writing: sent when the paper opens
        forget(list);
        if (late) for (const id of ["late-status", "exams-status"]) status(id, (late === 1 ? "1 answer" : late + " answers") + " reached the exam computer after the exam ended, so " + (late === 1 ? "it wasn't" : "they weren't") + " counted. Tell your teacher: the exam computer has kept a record.", true);
      } catch (error) {
        if (error.status === 404) continue; // someone else's paper, on a shared computer: it waits for them
        if (token && !$("done").hidden) { status("late-status", "Some answers haven't reached the exam computer yet. Keep this page open…", true); retry = setTimeout(settleLate, 3000); }
        return;
      }
    }
  }

  /* Corrections: the marked paper, available once the teacher has closed the exam for everyone. */
  let review = null;
  async function openReview(examId) {
    try { review = await api("/exams/" + examId + "/corrections"); }
    catch (error) { if (error.message !== "signed out") status("exams-status", error.message, true); return; }
    $("review-title").textContent = "Corrections: " + review.exam.title;
    $("review-score").textContent = review.score + " / " + review.maxScore;
    $("review-subjects").innerHTML = review.subjects.map(s => "<li><span>" + B.escapeHtml(s.name) + "</span><strong>" + s.score + " / 100</strong><span class=\"progress-track\"><i></i></span><small>" + s.correct + " of " + s.total + " right</small></li>").join("");
    [...$("review-subjects").querySelectorAll("i")].forEach((bar, i) => { bar.style.width = Math.max(0, Math.min(100, review.subjects[i].score)) + "%"; });
    drawReview();
    show("review");
    Motion?.roll($("review-score")); Motion?.grow($("review-subjects").querySelectorAll("i"));
    window.scrollTo(0, 0);
  }
  function drawReview() {
    if (!review) return;
    const onlyWrong = $("review-wrong").checked;
    $("review-body").innerHTML = review.subjects.map(subject => {
      const shown = subject.questions.filter(q => !onlyWrong || !q.correct);
      return "<h2>" + B.escapeHtml(subject.name) + "</h2>" + (shown.length ? "" : "<p>All correct. Well done.</p>") + shown.map(q => {
        if (q.missing) return '<div class="marked skipped"><strong>Question ' + q.number + "</strong> is no longer in the question bank.</div>";
        const kind = q.correct ? "right" : q.given === null ? "skipped" : "wrong";
        const verdict = q.correct ? "Correct" : q.given === null ? "You didn't answer · the answer is " + "ABCDE"[q.answer] : "You chose " + "ABCDE"[q.given] + " · the answer is " + "ABCDE"[q.answer];
        return '<div class="marked ' + kind + '"><p class="meta">Question ' + q.number + " · " + verdict + "</p>" +
          (q.passage ? '<div class="passage"><strong>' + B.escapeHtml(q.passage.title) + "</strong><p>" + B.richHtml(q.passage.text) + "</p></div>" : "") +
          '<p class="stem">' + B.richHtml(q.stem) + "</p>" +
          (q.image ? '<img class="figure" alt="' + B.escapeHtml(q.image.alt) + '" src="' + B.escapeHtml(q.image.src) + '">' : "") +
          "<ol class=\"marked-options\">" + q.options.map((option, i) => "<li" + (i === q.answer ? ' class="key"' : i === q.given ? ' class="picked-wrong"' : "") + ">" + B.richHtml(option) + (i === q.answer ? " ✓" : i === q.given ? " ✗" : "") + "</li>").join("") + "</ol>" +
          (q.explanation ? '<p class="why">' + B.richHtml(q.explanation) + "</p>" : "") + "</div>";
      }).join("");
    }).join("");
  }
  $("review-wrong").addEventListener("change", drawReview);
  $("review-back").addEventListener("click", () => { review = null; listExams(); });

  $("prev").addEventListener("click", () => step(-1));
  $("next").addEventListener("click", () => step(1));
  $("submit").addEventListener("click", () => submit(false));
  $("back").addEventListener("click", listExams);
  document.addEventListener("keydown", event => {
    if ($("exam").hidden || $("submit-dialog").open || event.ctrlKey || event.metaKey || event.altKey || event.target.closest("input")) return;
    const action = CBT.keyAction(event.key);
    if (!action) return;
    event.preventDefault();
    if (action.type === "answer") choose(action.index);
    else if (action.type === "next") step(1);
    else if (action.type === "prev") step(-1);
    else if (action.type === "submit") submit(false);
  });

  if (token) listExams(); else show("login");
})();
