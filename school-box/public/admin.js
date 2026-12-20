/* School Box staff page: create exams from templates, run the room (live view, pause, extend, reset), see results.
   Teachers and admins see "New exam" and results; invigilators see the live room. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  let token = sessionStorage.getItem("box-staff-token");
  let me = JSON.parse(sessionStorage.getItem("box-staff") || "null");
  let liveExam = null, liveTimer = 0, bank = null;

  async function api(path, body) {
    const response = await fetch("/api/staff" + path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 && token) { signOut(); throw new Error("Please sign in again."); }
    if (!response.ok) throw new Error(data.error || "Something went wrong.");
    return data;
  }
  const status = (id, text, error = false) => { $(id).textContent = text; $(id).classList.toggle("error", error); };
  const can = role => me && (me.role === "admin" || (role === "teach" && me.role === "teacher") || (role === "invigilate"));
  const time = ms => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

  function signOut() {
    token = null; me = null;
    sessionStorage.removeItem("box-staff-token"); sessionStorage.removeItem("box-staff");
    clearInterval(liveTimer);
    render();
  }

  function render() {
    $("login").hidden = Boolean(token);
    $("app").hidden = !token;
    $("sign-out").hidden = !token;
    $("who").textContent = me ? me.name + " · " + me.role : "";
    if (!token) return;
    $("create-card").hidden = !can("teach");
    $("students-card").hidden = !can("teach");
    $("questions-card").hidden = !can("teach");
    if (can("teach")) { loadBank(); loadStudents(); }
    loadExams();
  }

  $("login-form").addEventListener("submit", async event => {
    event.preventDefault();
    try {
      const result = await api("/login", { loginId: $("login-id").value.trim(), pin: $("login-pin").value });
      token = result.token; me = result.staff;
      sessionStorage.setItem("box-staff-token", token); sessionStorage.setItem("box-staff", JSON.stringify(me));
      $("login-pin").value = "";
      status("login-status", "");
      render();
    } catch (error) { status("login-status", error.message, true); }
  });
  $("sign-out").addEventListener("click", signOut);

  /* ---- New exam from a template ---- */
  async function loadBank() {
    if (bank) return;
    bank = await api("/bank");
    $("c-template").replaceChildren(...Object.entries(bank.templates).map(([key, t]) => new Option(t.label, key)));
    $("c-subjects").replaceChildren(...bank.subjects.map(({ subject, count }) => {
      const label = document.createElement("label");
      label.innerHTML = '<input type="checkbox" value="' + esc(subject) + '"> ' + esc(subject) + " <small>(" + count + ")</small>";
      return label;
    }));
    if (!bank.subjects.length) {
      const hint = document.createElement("p");
      hint.className = "hint";
      hint.textContent = "No questions on this box yet. Import a question sheet under Question bank below.";
      $("c-subjects").append(hint);
    }
    templateChanged();
  }
  /* JAMB mock: students pick their own combination, so every subject starts ticked (untick any the school
     doesn't offer) and Use of English is always included. Other templates: the teacher picks. */
  function templateChanged() {
    const t = bank.templates[$("c-template").value];
    $("c-minutes").value = t.minutes;
    $("c-subjects-legend").textContent = t.studentChoice
      ? "Subjects students can choose from (each student picks " + (t.subjects - 1) + " to write with " + t.firstSubject + ")"
      : t.subjects ? "Subjects (choose " + t.subjects + (t.firstSubject ? ", including " + t.firstSubject : "") + ")" : "Subjects";
    for (const input of $("c-subjects").querySelectorAll("input")) {
      const required = Boolean(t.firstSubject) && input.value === t.firstSubject;
      input.checked = Boolean(t.studentChoice) || required;
      input.disabled = Boolean(t.studentChoice) && required;
    }
  }
  $("c-template").addEventListener("change", templateChanged);
  $("create-form").addEventListener("submit", async event => {
    event.preventDefault();
    const subjectNames = [...$("c-subjects").querySelectorAll("input:checked")].map(input => input.value);
    try {
      await api("/exams", { title: $("c-title").value, template: $("c-template").value, minutes: Number($("c-minutes").value), subjectNames });
      status("create-status", "Exam created as a draft. Open it when students are seated.");
      $("c-title").value = "";
      loadExams();
    } catch (error) { status("create-status", error.message, true); }
  });

  /* ---- Exam list ---- */
  async function loadExams() {
    const exams = await api("/exams");
    $("exam-rows").replaceChildren(...exams.map(exam => {
      const row = document.createElement("tr");
      const subjects = exam.subjects.map(s => s.name + " (" + s.count + ")").join(" · ");
      const detail = exam.choice ? "Students pick " + exam.choice.pick + " with " + exam.choice.required + " from: " + subjects : subjects;
      row.innerHTML = "<td><strong>" + esc(exam.title) + "</strong><br><small>" + esc(detail) + " · " + exam.minutes + " min</small></td>" +
        "<td>" + esc(exam.templateLabel || exam.template) + "</td><td><span class=\"pill " + (exam.status === "open" && !exam.paused ? "on" : exam.paused ? "warn" : "") + "\">" + (exam.paused ? "paused" : esc(exam.status)) + "</span></td><td></td>";
      const cell = row.lastElementChild;
      const add = (label, fn) => { const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.addEventListener("click", fn); cell.append(b); };
      if (exam.status !== "closed") add("Live room", () => openLive(exam));
      if (can("teach") && exam.status !== "draft") add("Results", () => showResults(exam));
      return row;
    }));
  }

  /* ---- Live room ---- */
  async function openLive(exam) {
    liveExam = exam;
    $("live-card").hidden = false;
    $("live-title").textContent = "Live: " + exam.title;
    clearInterval(liveTimer);
    await refreshLive();
    liveTimer = setInterval(refreshLive, 5000);
    $("live-card").scrollIntoView({ behavior: "smooth" });
  }

  async function act(path, body = {}) {
    try { drawLive(await api("/exams/" + liveExam.id + path, body)); loadExams(); }
    catch (error) { status("live-summary", error.message, true); }
  }

  async function refreshLive() {
    if (!liveExam) return;
    try { drawLive(await api("/exams/" + liveExam.id + "/live")); } catch (error) { status("live-summary", error.message, true); }
  }

  function drawLive(live) {
    const s = live.students;
    const online = s.filter(x => x.online).length, done = s.filter(x => x.status === "submitted").length;
    const closed = live.exam.status === "closed";
    $("live-title").textContent = (closed ? "Ended: " : "Live: ") + live.exam.title;
    $("live-where").textContent = closed ? "Stopped at" : "Now on";
    $("live-time").textContent = closed ? "Score" : "Time left / score";
    if (closed) clearInterval(liveTimer);
    status("live-summary", closed
      ? "This exam is closed. Every paper is submitted and marked. " + done + " of " + s.length + " submitted. Open Results for the marks."
      : s.length + " started · " + online + " online · " + done + " submitted" + (live.exam.paused ? " · EXAM PAUSED" : ""));
    const actions = $("live-actions");
    actions.replaceChildren();
    const add = (label, fn, primary = false) => { const b = document.createElement("button"); b.type = "button"; b.textContent = label; if (primary) b.className = "primary"; b.addEventListener("click", fn); actions.append(b); };
    if (live.exam.status === "draft") add("Open exam", () => act("/open"), true);
    if (live.exam.status === "open" && !live.exam.paused) add("Pause everyone", () => act("/pause"));
    if (live.exam.paused) add("Resume everyone", () => act("/resume"), true);
    if (live.exam.status === "open") add("+10 min for everyone", () => act("/extend", { minutes: 10 }));
    if (live.exam.status !== "closed") add("Close exam and submit all", () => { if (confirm("Close the exam? Every paper still open is submitted now.")) act("/close"); });
    $("live-rows").replaceChildren(...s.map(student => {
      const row = document.createElement("tr");
      const state = student.status === "submitted" ? "submitted" : student.paused ? "paused" : student.online ? "online" : "offline";
      row.innerHTML = "<td>" + esc(student.name) + "<br><small>" + esc(student.loginId) + "</small></td>" +
        "<td><span class=\"pill " + ({ online: "on", offline: "off", paused: "warn" }[state] || "") + "\">" + state + "</span></td>" +
        "<td>" + student.answered + " / " + student.total + "</td><td>" + esc(student.positionLabel || "–") + "</td>" +
        "<td>" + (student.status === "submitted" ? "Score " + (student.score ?? "–") + " / " + (student.maxScore ?? "–") : time(student.remainingMs)) + (student.extraMinutes ? " <small>(+" + student.extraMinutes + ")</small>" : "") + "</td>" +
        "<td>" + (student.warnings ? "<span class=\"pill warn\">" + student.warnings + " left screen</span>" : "") + "</td><td></td>";
      const cell = row.lastElementChild;
      const btn = (label, path, body) => { const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.addEventListener("click", () => act("/students/" + student.studentId + path, body)); cell.append(b); };
      if (student.status !== "submitted") {
        btn(student.paused ? "Resume" : "Pause", student.paused ? "/resume" : "/pause");
        const extra = document.createElement("button");
        extra.type = "button"; extra.textContent = "+10 min";
        extra.addEventListener("click", () => act("/extend", { studentId: student.studentId, minutes: 10 }));
        cell.append(extra);
        btn("Reset login", "/reset");
      }
      return row;
    }));
  }

  /* ---- Question bank import ---- */
  const TEMPLATE = "Subject,Topic,Question,A,B,C,D,Answer,Explanation,Difficulty,Exam\r\nPhysics,Motion,What is the SI unit of force?,Joule,Newton,Watt,Pascal,B,Force is measured in newtons.,easy,JAMB\r\n";
  $("question-template").href = "data:text/csv;charset=utf-8," + encodeURIComponent(TEMPLATE);
  const fileBody = async file => /\.xlsx$/i.test(file.name)
    ? { format: "xlsx", base64: btoa(Array.from(new Uint8Array(await file.arrayBuffer()), b => String.fromCharCode(b)).join("")) }
    : { format: "csv", text: await file.text() };
  $("qimport-form").addEventListener("submit", async event => {
    event.preventDefault();
    const file = $("qimport-file").files[0];
    if (!file) return;
    status("qimport-status", "Importing…");
    try {
      const result = await api("/questions/import", await fileBody(file));
      status("qimport-status", "Imported " + result.count + (result.count === 1 ? " question" : " questions") + ". They are ready to use in new exams.");
      $("qimport-file").value = "";
      bank = null;
      loadBank();
    } catch (error) { status("qimport-status", error.message, true); }
  });

  /* ---- Students: import and login cards ---- */
  async function loadStudents() {
    try {
      const list = await api("/students");
      const classes = [...new Set(list.map(s => s.className).filter(Boolean))];
      status("student-count", list.length + " students" + (classes.length ? " in " + classes.join(", ") : "") + ".");
    } catch (error) { status("student-count", error.message, true); }
  }

  $("import-form").addEventListener("submit", async event => {
    event.preventDefault();
    const file = $("import-file").files[0];
    if (!file) return;
    status("import-status", "Importing…");
    try {
      const xlsx = /\.xlsx$/i.test(file.name);
      const body = xlsx
        ? { format: "xlsx", base64: btoa(Array.from(new Uint8Array(await file.arrayBuffer()), b => String.fromCharCode(b)).join("")) }
        : { format: "csv", text: await file.text() };
      const { cards } = await api("/students/import", body);
      status("import-status", "Imported " + cards.length + " students. Print the login cards below now.");
      showCards(cards);
      loadStudents();
      $("import-file").value = "";
    } catch (error) { status("import-status", error.message, true); }
  });

  function showCards(cards) {
    $("cards-card").hidden = false;
    $("login-cards").replaceChildren(...cards.map(card => {
      const el = document.createElement("div");
      el.className = "login-card";
      el.innerHTML = "<strong>" + esc(card.name) + "</strong><span>" + esc(card.className || "") + "</span>" +
        "<dl><dt>Login ID</dt><dd>" + esc(card.loginId) + "</dd><dt>PIN</dt><dd>" + esc(card.pin) + "</dd></dl>" +
        "<small>Open the exam address your teacher gives you, then sign in. Keep your PIN private.</small>";
      return el;
    }));
    $("cards-card").scrollIntoView({ behavior: "smooth" });
  }
  $("print-cards").addEventListener("click", () => {
    document.body.classList.add("printing-cards");
    window.print();
    document.body.classList.remove("printing-cards");
  });

  /* ---- Results ---- */
  async function showResults(exam) {
    const rows = await api("/exams/" + exam.id + "/results");
    $("results-card").hidden = false;
    $("results-title").textContent = "Results: " + exam.title;
    /* JAMB students choose their own subjects, so the columns are every subject anyone took, Use of English first. */
    const names = [...new Set(rows.flatMap(row => row.subjects.map(subject => subject.name)))]
      .sort((a, b) => (b === "Use of English") - (a === "Use of English") || a.localeCompare(b));
    $("result-head").innerHTML = "<th>Position</th><th>Student</th><th>Login ID</th>" + names.map(name => '<th class="num">' + esc(name) + "</th>").join("") + '<th class="num">Total</th><th></th>';
    $("result-rows").replaceChildren(...rows.map(row => {
      const tr = document.createElement("tr");
      const by = new Map(row.subjects.map(subject => [subject.name, subject]));
      tr.innerHTML = "<td>" + row.position + "</td><td>" + esc(row.name) + "</td><td>" + esc(row.loginId) + "</td>" +
        names.map(name => { const x = by.get(name); return '<td class="num"' + (x ? ' title="' + x.correct + " of " + x.total + ' correct"' : "") + ">" + (x ? x.score : "–") + "</td>"; }).join("") +
        '<td class="num"><strong>' + row.score + " / " + row.maxScore + "</strong></td><td></td>";
      const open = document.createElement("button");
      open.type = "button"; open.textContent = "Corrections";
      open.addEventListener("click", () => showCorrections(exam, row).catch(error => alert(error.message)));
      tr.lastElementChild.append(open);
      return tr;
    }));
    if (!rows.length) $("result-rows").innerHTML = '<tr><td colspan="' + (names.length + 5) + '">No papers submitted yet.</td></tr>';
    $("results-card").scrollIntoView({ behavior: "smooth" });
  }
  $("print-results").addEventListener("click", () => window.print());

  /* ---- Corrections: one student's marked paper ---- */
  const B = window.GradePathBank;
  const rich = value => B ? B.richHtml(value) : esc(value);
  const LETTERS = "ABCDE";
  let marked = null;
  async function showCorrections(exam, row) {
    marked = await api("/exams/" + exam.id + "/students/" + row.studentId + "/corrections");
    $("corrections-card").hidden = false;
    $("corrections-title").textContent = "Corrections: " + marked.student.name + " · " + marked.exam.title;
    const parts = marked.subjects.map(subject => subject.name + " " + subject.score + " (" + subject.correct + "/" + subject.total + ")");
    status("corrections-summary", marked.student.loginId + " · Total " + marked.score + " / " + marked.maxScore + " · " + parts.join(" · "));
    drawCorrections();
    $("corrections-card").scrollIntoView({ behavior: "smooth" });
  }
  function drawCorrections() {
    if (!marked) return;
    const onlyWrong = $("corrections-wrong").checked;
    $("corrections-body").replaceChildren(...marked.subjects.map(subject => {
      const block = document.createElement("section");
      block.className = "subject-block";
      const shown = subject.questions.filter(q => !onlyWrong || !q.correct);
      block.innerHTML = "<h3>" + esc(subject.name) + " · " + subject.score + " / 100 · " + subject.correct + " of " + subject.total + " correct, " + (subject.total - subject.answered) + " skipped</h3>" +
        (shown.length ? "" : "<p class=\"hint\">All correct.</p>") +
        shown.map(q => {
          if (q.missing) return '<div class="marked skipped"><strong>Q' + q.number + "</strong> This question is no longer in the bank.</div>";
          const kind = q.correct ? "right" : q.given === null ? "skipped" : "wrong";
          const verdict = q.correct ? "Correct" : q.given === null ? "Not answered · answer " + LETTERS[q.answer] : "Chose " + LETTERS[q.given] + " · answer " + LETTERS[q.answer];
          return '<div class="marked ' + kind + '"><strong>Q' + q.number + " · " + verdict + "</strong>" + (q.topic ? ' <small class="hint">' + esc(q.topic) + "</small>" : "") +
            (q.passage ? '<p class="passage"><strong>' + esc(q.passage.title) + "</strong> " + rich(q.passage.text) + "</p>" : "") +
            '<div class="stem">' + rich(q.stem) + "</div>" +
            (q.image ? '<img alt="' + esc(q.image.alt) + '" src="' + esc(q.image.src) + '">' : "") +
            "<ol>" + q.options.map((option, i) => "<li" + (i === q.answer ? ' class="key"' : i === q.given ? ' class="picked-wrong"' : "") + ">" + rich(option) + (i === q.answer ? " ✓" : i === q.given ? " ✗ (their answer)" : "") + "</li>").join("") + "</ol>" +
            (q.explanation ? '<p class="why">' + rich(q.explanation) + "</p>" : "") + "</div>";
        }).join("");
      return block;
    }));
  }
  $("corrections-wrong").addEventListener("change", drawCorrections);
  $("close-corrections").addEventListener("click", () => { $("corrections-card").hidden = true; marked = null; });
  $("print-corrections").addEventListener("click", () => {
    document.body.classList.add("printing-corrections");
    window.print();
    document.body.classList.remove("printing-corrections");
  });

  render();
})();
