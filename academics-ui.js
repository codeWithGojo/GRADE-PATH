/* Phase 4 in School Box online: assessment scheme and grades, score entry (including marks from School Box exams),
   class results with positions, locking/publishing, and printable report cards. The server decides who may see or
   change what (subject teacher, form teacher, admin); this page only shows what it returns. school-admin-ui.js
   announces the open school with a "gradepath-school" event. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  if (!$("ac-scheme-section")) return;
  const node = (tag, text, props = {}) => Object.assign(document.createElement(tag), text === undefined ? {} : { textContent: text }, props);
  const option = (value, text) => node("option", text, { value });
  const button = (text, onClick, className = "secondary") => { const b = node("button", text, { type: "button", className }); b.addEventListener("click", onClick); return b; };
  const cell = (tag, text, props) => node(tag, text === null || text === undefined ? "–" : String(text), props);
  const fmt = n => n === null || n === undefined ? "–" : String(Math.round(n * 100) / 100);
  let school = null, scheme = null, sheets = [], terms = [], sheet = null, board = null, approvalSteps = 0;

  function say(message, tone = "") { $("sa-status").textContent = message; $("sa-status").dataset.tone = tone; }
  const setsScheme = () => Boolean(school?.wide?.includes("assessment.manage")), publishes = () => Boolean(school?.permissions?.includes("results.publish"));
  const path = suffix => "/schools/" + school.id + suffix;
  const termId = () => $("ac-term").value;
  const withTerm = (base, params) => base + "?" + new URLSearchParams({ ...params, ...(termId() ? { termId: termId() } : {}) });

  async function api(apiPath, method = "GET", data) {
    const response = await fetch("/api" + apiPath, {
      method, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(30_000),
      headers: data ? { "Content-Type": "application/json" } : undefined, body: data ? JSON.stringify(data) : undefined
    });
    let result = {};
    try { result = await response.json(); } catch { /* not JSON */ }
    if (!response.ok) throw Object.assign(new Error(result.error || "GradePath couldn't complete that."), { status: response.status });
    return result;
  }
  const attempt = async (work, done) => { try { await work(); if (done) say(done, "success"); } catch (error) { say(error.message, "error"); } };

  /* ---------- loading ---------- */

  function drawTerms(overview) {
    approvalSteps = overview.approvalSteps;
    terms = overview.sessions.flatMap(s => s.terms.map(t => ({ id: t.id, name: t.name + ", " + s.name, isCurrent: t.isCurrent })));
    const keep = $("ac-term").value;
    $("ac-term").replaceChildren(...terms.map(t => option(t.id, t.name + (t.isCurrent ? " (current)" : ""))));
    $("ac-term").value = terms.some(t => t.id === keep) ? keep : terms.find(t => t.isCurrent)?.id || terms[0]?.id || "";
    $("ac-term-field").hidden = !terms.length;
  }

  async function open(next) {
    school = next;
    sheet = null; board = null;
    document.querySelectorAll("#school-admin .ac-admin").forEach(el => { el.hidden = !setsScheme(); });
    $("ac-card").hidden = true;
    const [schemeData, sheetData, overview] = await Promise.all([api(path("/assessment")), api(path("/my-sheets")), api(path("/overview"))]);
    scheme = schemeData; sheets = sheetData.sheets;
    drawTerms(overview);
    drawScheme();
    drawSheetPicker();
    drawClassPicker();
  }

  /* ---------- assessment and grading ---------- */

  function drawScheme() {
    const ready = scheme.totalMax === 100;
    $("ac-scheme-summary").textContent = scheme.components.length
      ? "Each subject is marked out of " + scheme.totalMax + ": " + scheme.components.map(c => c.name + " " + c.maxScore).join(", ") + "." + (ready ? "" : " This must add up to 100 before scores can be entered.")
      : setsScheme() ? "Set how each subject is marked, for example 1st CA 20, 2nd CA 20 and Exam 60." : "Your school hasn't set up how subjects are marked yet.";
    $("ac-grade-summary").textContent = (scheme.customBands ? "Your school's grades: " : "Grades (GradePath's usual ones): ")
      + scheme.bands.map(b => b.grade + " from " + b.minScore + (b.points === null || b.points === undefined ? "" : " (" + b.points + ")")).join(", ") + ".";
    if (!setsScheme()) return;
    $("ac-components").replaceChildren(...scheme.components.map(componentRow));
    if (!scheme.components.length) for (const c of scheme.defaultComponents) $("ac-components").append(componentRow(c));
    updateComponentTotal();
    $("ac-bands").tBodies[0].replaceChildren(...scheme.bands.map(bandRow));
  }

  function componentRow(c = {}) {
    const row = node("div", undefined, { className: "inline-form ac-row" });
    row.dataset.id = c.id || "";
    const name = node("input", undefined, { value: c.name || "", maxLength: 30, required: true, className: "ac-c-name" });
    const max = node("input", undefined, { type: "number", min: 1, max: 100, step: 1, value: c.maxScore ?? "", required: true, className: "ac-c-max" });
    max.addEventListener("input", updateComponentTotal);
    const label = (text, input) => { const l = node("label", text + " ", { className: "field" }); l.append(input); return l; };
    row.append(label("Assessment", name), label("Marked out of", max), button("Remove", () => { row.remove(); updateComponentTotal(); }));
    return row;
  }
  function updateComponentTotal() {
    const total = [...document.querySelectorAll("#ac-components .ac-c-max")].reduce((sum, input) => sum + (Number(input.value) || 0), 0);
    $("ac-component-total").textContent = "Total: " + total + (total === 100 ? "" : " (must be 100)");
    $("ac-component-total").dataset.tone = total === 100 ? "success" : "error";
  }
  function bandRow(b = {}) {
    const tr = node("tr");
    const input = (props, value) => { const td = node("td"); td.append(node("input", undefined, { ...props, value: value ?? "" })); return td; };
    tr.append(input({ maxLength: 4, className: "ac-b-grade", ariaLabel: "Grade" }, b.grade), input({ type: "number", min: 0, max: 100, step: 0.01, className: "ac-b-min", ariaLabel: "From score" }, b.minScore),
      input({ type: "number", min: 0, max: 10, step: 0.01, className: "ac-b-points", ariaLabel: "Grade points" }, b.points), input({ maxLength: 30, className: "ac-b-remark", ariaLabel: "Remark" }, b.remark));
    const td = node("td"); td.append(button("Remove", () => tr.remove())); tr.append(td);
    return tr;
  }

  $("ac-add-component").addEventListener("click", () => { $("ac-components").append(componentRow()); updateComponentTotal(); });
  $("ac-default-components").addEventListener("click", () => {
    $("ac-components").replaceChildren(...scheme.defaultComponents.map(c => componentRow(c)));
    updateComponentTotal();
  });
  $("ac-save-components").addEventListener("click", () => attempt(async () => {
    const components = [...document.querySelectorAll("#ac-components .ac-row")].map(row => ({
      id: row.dataset.id || undefined, name: row.querySelector(".ac-c-name").value.trim(), maxScore: Number(row.querySelector(".ac-c-max").value)
    }));
    await api(path("/assessment"), "POST", { components });
    await open(school);
  }, "Assessments saved."));
  $("ac-add-band").addEventListener("click", () => $("ac-bands").tBodies[0].append(bandRow()));
  $("ac-save-bands").addEventListener("click", () => attempt(async () => {
    const bands = [...$("ac-bands").tBodies[0].rows].map(tr => ({ grade: tr.querySelector(".ac-b-grade").value.trim(), minScore: Number(tr.querySelector(".ac-b-min").value), points: tr.querySelector(".ac-b-points").value === "" ? null : Number(tr.querySelector(".ac-b-points").value), remark: tr.querySelector(".ac-b-remark").value.trim() }));
    await api(path("/grading"), "POST", { bands });
    await open(school);
  }, "Grades saved."));
  $("ac-default-bands").addEventListener("click", () => attempt(async () => {
    if (!window.confirm("Go back to GradePath's usual grades for your kind of institution?")) return;
    await api(path("/grading"), "POST", { bands: [] });
    await open(school);
  }, "Using GradePath's default grades."));

  /* ---------- score entry ---------- */

  function drawSheetPicker() {
    const keep = $("ac-sheet").value;
    $("ac-sheet").replaceChildren(option("", sheets.length ? "Choose class and subject" : "No subjects to show"),
      ...sheets.map(s => option(s.classId + "|" + s.subjectId, s.className + " · " + s.subjectName + (s.canEdit ? "" : " (view only)"))));
    $("ac-sheet").value = [...$("ac-sheet").options].some(o => o.value === keep) ? keep : "";
    $("ac-sheet-help").textContent = sheets.length ? "" : school.permissions?.includes("academics.manage") ? "Give each class its subjects under Classes and subjects first." : "You'll see your subjects here once your school admin assigns them to you.";
    loadSheet().catch(error => say(error.message, "error"));
  }

  async function loadSheet() {
    const [classId, subjectId] = $("ac-sheet").value.split("|");
    picked = [$("ac-sheet").value, $("ac-term").value];
    $("ac-sheet-area").hidden = !classId;
    if (!classId) { sheet = null; return; }
    sheet = await api(withTerm(path("/scores"), { classId, subjectId }));
    const editable = sheet.canEdit;
    $("ac-sheet-state").textContent = sheet.term.name + " · " + sheet.class.name + " · " + sheet.subject.name + ". "
      + (sheet.lock.status !== "open" ? "Results are " + sheet.lock.status + "; scores can't change until an admin unlocks them."
        : sheet.approval ? window.GradePathApprovals.stateText(sheet.approval) + ". These scores can't change unless they are sent back."
        : !sheet.components.length || sheet.components.reduce((s, c) => s + c.maxScore, 0) !== 100 ? "Set up the assessments first."
        : editable ? "Type scores and press Save scores. Leave a box empty for no score yet." : "View only.");
    const head = node("tr");
    head.append(node("th", "Adm. no."), node("th", "Name"), ...sheet.components.map(c => node("th", c.name + " (" + c.maxScore + ")")), node("th", "Total"));
    $("ac-score-table").tHead.replaceChildren(head);
    const rows = sheet.students.map(student => {
      const tr = node("tr");
      tr.dataset.student = student.id;
      tr.append(node("td", student.admissionNo), node("td", student.fullName));
      for (const c of sheet.components) {
        const td = node("td");
        const value = student.scores[c.id];
        if (editable) {
          const input = node("input", undefined, { type: "number", inputMode: "decimal", min: 0, max: c.maxScore, step: 0.01, value: value ?? "", className: "ac-score" });
          input.dataset.component = c.id;
          input.dataset.original = value ?? "";
          input.setAttribute("aria-label", c.name + " for " + student.fullName);
          input.addEventListener("input", () => { rowTotal(tr); input.dataset.dirty = input.value !== input.dataset.original ? "1" : ""; });
          td.append(input);
        } else td.textContent = value ?? "–";
        if (student.fromBox.includes(c.id)) td.append(node("span", " box", { className: "tag", title: "From a School Box exam" }));
        tr.append(td);
      }
      tr.append(node("td", "", { className: "ac-total" }));
      rowTotal(tr, student.scores);
      return tr;
    });
    $("ac-score-table").tBodies[0].replaceChildren(...(rows.length ? rows : [(() => { const tr = node("tr"); tr.append(node("td", "No students in this class this session.", { colSpan: sheet.components.length + 3 })); return tr; })()]));
    $("ac-save-scores").hidden = !editable;
    $("ac-submit-scores").hidden = !editable || !approvalSteps || !sheet.students.some(s => Object.keys(s.scores).length);
    $("ac-box").hidden = !editable;
    if (editable) {
      $("ac-box-component").replaceChildren(...sheet.components.map(c => option(c.id, c.name + " (" + c.maxScore + ")")));
      const exams = (await api(withTerm(path("/box-exams"), { classId }))).exams;
      $("ac-box-exam").replaceChildren(option("", exams.length ? "Choose an exam" : "No School Box results from this class yet"),
        ...exams.map(e => option(e.examId, e.title + " · " + e.results + " student" + (e.results === 1 ? "" : "s") + " · " + new Date(e.latest).toLocaleDateString("en-NG", { dateStyle: "medium" }))));
      $("ac-box-exam").dataset.exams = JSON.stringify(exams);
      pickBoxExam();
    }
  }

  function rowTotal(tr, saved) {
    const inputs = [...tr.querySelectorAll(".ac-score")];
    const values = inputs.length ? inputs.map(i => i.value === "" ? null : Number(i.value)) : Object.values(saved || {});
    const entered = values.filter(v => v !== null && Number.isFinite(v));
    tr.querySelector(".ac-total").textContent = entered.length ? fmt(entered.reduce((s, v) => s + v, 0)) : "–";
  }

  function pickBoxExam() {
    const exams = JSON.parse($("ac-box-exam").dataset.exams || "[]");
    const exam = exams.find(e => e.examId === $("ac-box-exam").value);
    const subjects = exam?.subjects || [];
    $("ac-box-subject").replaceChildren(option("", "The whole paper"), ...subjects.map(name => option(name, name + " section only")));
    const match = subjects.find(name => name.toLowerCase() === sheet?.subject.name.toLowerCase());
    $("ac-box-subject").value = match || "";
    $("ac-box-import").disabled = !exam;
  }

  /* Scores typed and not saved: choosing another class or term asks first, and No keeps them on the page. */
  let picked = ["", ""];
  const mayLeave = () => {
    if (!window.GradePathKit.unsaved() || window.confirm("The scores you typed aren't saved. Leave without saving them?")) return true;
    [$("ac-sheet").value, $("ac-term").value] = picked; return false;
  };
  $("ac-sheet").addEventListener("change", () => mayLeave() && loadSheet().catch(error => say(error.message, "error")));
  $("ac-term").addEventListener("change", () => { if (!mayLeave()) return; loadSheet().catch(error => say(error.message, "error")); loadBoard().catch(error => say(error.message, "error")); });
  $("ac-box-exam").addEventListener("change", pickBoxExam);
  $("ac-save-scores").addEventListener("click", () => attempt(async () => {
    const entries = [...document.querySelectorAll("#ac-score-table .ac-score")].filter(i => i.dataset.dirty).map(i => ({
      studentId: i.closest("tr").dataset.student, componentId: i.dataset.component, score: i.value === "" ? null : Number(i.value)
    }));
    if (!entries.length) { say("No changes to save."); return; }
    const bad = document.querySelector("#ac-score-table .ac-score:invalid");
    if (bad) { bad.focus(); throw new Error("Check the highlighted score: it must be between 0 and " + bad.max + "."); }
    const saved = await api(path("/scores"), "POST", { classId: sheet.class.id, subjectId: sheet.subject.id, termId: sheet.term.id, entries });
    await loadSheet();
    say("Saved " + saved.saved + " score" + (saved.saved === 1 ? "" : "s") + (saved.cleared ? " and cleared " + saved.cleared : "") + ".", "success");
  }));
  $("ac-submit-scores").addEventListener("click", () => attempt(async () => {
    if (document.querySelector("#ac-score-table .ac-score[data-dirty='1']")) throw new Error("Save the scores you typed first.");
    const sent = await window.GradePathApprovals.submit(body => api(path("/approvals"), "POST", body), { classId: sheet.class.id, subjectId: sheet.subject.id, termId: sheet.term.id }, sheet.subject.name + ", " + sheet.class.name);
    if (!sent) return;
    await loadSheet();
    say("Submitted for approval.", "success");
  }));
  $("ac-box-import").addEventListener("click", () => attempt(async () => {
    const component = sheet.components.find(c => c.id === $("ac-box-component").value);
    const result = await api(path("/box-exams"), "POST", { classId: sheet.class.id, subjectId: sheet.subject.id, termId: sheet.term.id,
      examId: $("ac-box-exam").value, examSubject: $("ac-box-subject").value, componentId: component.id, overwrite: $("ac-box-overwrite").checked });
    await loadSheet();
    say(result.imported + " mark" + (result.imported === 1 ? "" : "s") + " brought into " + component.name + "."
      + (result.kept ? " Kept " + result.kept + " typed-in mark" + (result.kept === 1 ? "" : "s") + "." : "")
      + (result.missing ? " " + result.missing + " result(s) had no " + $("ac-box-subject").value + " section." : ""), "success");
  }));

  /* ---------- results and report cards ---------- */

  function drawClassPicker() {
    const classes = new Map(sheets.filter(s => s.formTeacher).map(s => [s.classId, s.className]));
    const keep = $("ac-result-class").value;
    $("ac-result-class").replaceChildren(option("", classes.size ? "Choose a class" : "No classes to show"), ...[...classes].map(([id, name]) => option(id, name)));
    $("ac-result-class").value = classes.has(keep) ? keep : "";
    $("ac-results-help").textContent = classes.size ? "" : "Form teachers and admins see their class's results here once the class has subjects.";
    loadBoard().catch(error => say(error.message, "error"));
  }

  async function loadBoard() {
    const classId = $("ac-result-class").value;
    $("ac-board-area").hidden = !classId;
    $("ac-card").hidden = true;
    if (!classId) { board = null; return; }
    board = await api(withTerm(path("/broadsheet"), { classId }));
    const status = board.lock.status;
    $("ac-lock-state").textContent = board.term.name + " · " + board.class.name + " · " + board.classSize + " students. "
      + (status === "open" ? "Open: teachers can still change scores." : status === "locked" ? "Locked: no score can change." : "Published: locked, and report cards are final.")
      + (board.unapproved.length ? " Not approved yet: " + board.unapproved.join(", ") + "." : "");
    $("ac-lock").hidden = !publishes() || status !== "open";
    $("ac-publish").hidden = !publishes() || status === "published" || board.unapproved.length > 0;
    $("ac-unlock").hidden = !publishes() || status === "open";
    const head = node("tr");
    head.append(node("th", "Pos."), node("th", "Name"), ...board.subjects.map(s => node("th", s.name)), node("th", "Subjects"), node("th", "Total"), node("th", "Average"), node("th", ""));
    $("ac-broadsheet").tHead.replaceChildren(head);
    const ordered = [...board.students].sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9) || a.fullName.localeCompare(b.fullName));
    const rows = ordered.map(p => {
      const tr = node("tr");
      tr.append(cell("td", p.positionText || null), node("td", p.fullName), ...board.subjects.map(s => cell("td", p.subjects[s.id] ? fmt(p.subjects[s.id].total) + " " + p.subjects[s.id].grade : null)),
        cell("td", p.offered), cell("td", fmt(p.total)), cell("td", fmt(p.average)));
      const td = node("td"); td.append(button("Report card", () => showCard(p.id).catch(error => say(error.message, "error")))); tr.append(td);
      return tr;
    });
    const foot = node("tr");
    foot.append(node("th", ""), node("th", "Class average"), ...board.subjects.map(s => cell("th", fmt(s.average))), node("th", ""), node("th", ""), node("th", ""), node("th", ""));
    $("ac-broadsheet").tBodies[0].replaceChildren(...(rows.length ? rows : [(() => { const tr = node("tr"); tr.append(node("td", "No students in this class this session.", { colSpan: board.subjects.length + 6 })); return tr; })()]));
    $("ac-broadsheet").tFoot.replaceChildren(foot);
  }

  const setLock = status => attempt(async () => {
    const messages = { locked: "Lock " + board.class.name + "'s results? No score can change until you unlock them.",
      published: "Publish " + board.class.name + "'s results? They are locked and report cards become final.",
      open: "Unlock " + board.class.name + "'s results so teachers can change scores again?" };
    if (!window.confirm(messages[status])) return;
    await api(path("/result-locks"), "POST", { classId: board.class.id, termId: board.term.id, status });
    await loadBoard();
    if (sheet?.class.id === board.class.id) await loadSheet();
    say(board.class.name + " is now " + board.lock.status + ".", "success");
  });
  $("ac-result-class").addEventListener("change", () => loadBoard().catch(error => say(error.message, "error")));
  $("ac-lock").addEventListener("click", () => setLock("locked"));
  $("ac-publish").addEventListener("click", () => setLock("published"));
  $("ac-unlock").addEventListener("click", () => setLock("open"));

  let card = null;
  async function showCard(studentId) {
    card = await api(withTerm(path("/report-cards/" + studentId), {}));
    const c = card;
    const article = $("ac-card-body");
    const header = node("header", undefined, { className: "ac-card-head" });
    const badge = window.GradePathShell.badge(); if (badge) header.append(badge);
    header.append(node("h3", c.school.name), node("p", "Report card · " + c.term.name));
    if (c.lock.status !== "published") header.append(node("p", "Draft: these results aren't published yet.", { className: "notice" }));
    const facts = node("dl", undefined, { className: "ac-card-facts" });
    for (const [label, value] of [["Name", c.student.fullName], ["Admission no.", c.student.admissionNo], ["Class", c.class.name], ["Students in class", c.classSize],
      ["Position", c.overall.positionText ? c.overall.positionText + " of " + c.classSize : "–"], ["Average", fmt(c.overall.average)],
      ["Attendance", c.comments.daysOpen !== null ? (c.comments.daysPresent ?? "–") + " of " + c.comments.daysOpen + " days" : "–"]]) {
      const wrap = node("div"); wrap.append(node("dt", label), cell("dd", value)); facts.append(wrap);
    }
    const table = node("table", undefined, { className: "ac-card-table" });
    const head = node("tr");
    head.append(node("th", "Subject"), ...c.components.map(x => node("th", x.name + " (" + x.maxScore + ")")), node("th", "Total"), node("th", "Grade"), node("th", "Position"), node("th", "Class avg."), node("th", "Highest"), node("th", "Lowest"), node("th", "Remark"));
    table.createTHead().append(head);
    const body = table.createTBody();
    for (const s of c.subjects) {
      const tr = node("tr");
      tr.append(node("td", s.name), ...c.components.map(x => cell("td", s.components[x.id] ?? null)), cell("td", fmt(s.total)), node("td", s.grade), node("td", s.positionText),
        cell("td", fmt(s.classAverage)), cell("td", fmt(s.highest)), cell("td", fmt(s.lowest)), node("td", s.remark));
      body.append(tr);
    }
    if (!c.subjects.length) { const tr = node("tr"); tr.append(node("td", "No scores yet this term.", { colSpan: c.components.length + 8 })); body.append(tr); }
    const comments = node("div", undefined, { className: "ac-card-comments" });
    comments.append(node("p", "Form teacher" + (c.formTeacher ? " (" + c.formTeacher + ")" : "") + ": " + (c.comments.formComment || "—")),
      node("p", c.headTitle + ": " + (c.comments.principalComment || "—")));
    const key = node("p", "Grades: " + c.bands.map(b => b.grade + " " + b.minScore + "+" + (b.remark ? " " + b.remark : "")).join(" · "), { className: "help" });
    const wrap = node("div", undefined, { className: "table-wrap" }); wrap.append(table);
    article.replaceChildren(header, facts, wrap, comments, key);

    $("ac-form-comment").value = c.comments.formComment;
    $("ac-principal-comment").value = c.comments.principalComment;
    $("ac-principal-label").textContent = c.headTitle + "'s comment";
    $("ac-principal-field").hidden = !c.canEditPrincipal;
    $("ac-days-open").value = c.comments.daysOpen ?? "";
    $("ac-days-present").value = c.comments.daysPresent ?? "";
    $("ac-comments").hidden = !c.canEditForm;
    $("ac-card").hidden = false;
    $("ac-card").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  $("ac-comments").addEventListener("submit", event => {
    event.preventDefault();
    attempt(async () => {
      const data = { termId: card.term.id, formComment: $("ac-form-comment").value, daysOpen: $("ac-days-open").value, daysPresent: $("ac-days-present").value };
      if (card.canEditPrincipal) data.principalComment = $("ac-principal-comment").value;
      await api(path("/report-cards/" + card.student.id), "POST", data);
      await showCard(card.student.id);
    }, "Comments saved.");
  });
  $("ac-card-close").addEventListener("click", () => { $("ac-card").hidden = true; });
  $("ac-card-print").addEventListener("click", () => {
    $("ac-card").classList.add("ac-print-target");
    document.body.classList.add("ac-printing");
    window.addEventListener("afterprint", () => { document.body.classList.remove("ac-printing"); $("ac-card").classList.remove("ac-print-target"); }, { once: true });
    window.print();
  });

  // A change to the year, terms or their names: only the list of terms is drawn again, so scores being typed stay put.
  document.addEventListener("gradepath-school-changed", async () => { try { if (school) drawTerms(await api(path("/overview"))); } catch (error) { say(error.message, "error"); } });
  document.addEventListener("gradepath-school", event => { if (event.detail) open(event.detail).catch(error => say(error.message, "error")); });
})();
