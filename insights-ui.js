/* Phase 7 in School Box online: weak topics, students who need attention and the class trend. Read only; the server
   decides who may see a class. school-admin-ui.js announces the open school with a "gradepath-school" event. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  if (!$("in-section")) return;
  const node = (tag, text, props = {}) => Object.assign(document.createElement(tag), text === undefined ? {} : { textContent: text }, props);
  const signed = n => n === null ? "–" : (n > 0 ? "+" : "") + n;
  let school = null, latest = 0;

  async function api(suffix) {
    const response = await fetch("/api/schools/" + school.id + suffix, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(30_000) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "That didn't work. Try again.");
    return data;
  }
  function fail(error) { $("in-area").hidden = true; $("in-help").textContent = error.message; }

  function fill(id, rows, empty) {
    const table = $(id);
    const lines = rows.map(cells => { const tr = node("tr"); tr.append(...cells.map(text => node("td", String(text)))); return tr; });
    if (!lines.length) { const tr = node("tr"); tr.append(node("td", empty, { colSpan: table.tHead.rows[0].cells.length })); lines.push(tr); }
    table.tBodies[0].replaceChildren(...lines);
  }

  async function load() {
    const classId = $("in-class").value, ticket = ++latest;
    $("in-area").hidden = true;
    if (!classId) return;
    $("in-help").textContent = ""; const K = window.GradePathKit, wait = $("in-wait"), calm = K.waiting(wait, "head", "table"), stop = () => { calm(); wait.replaceChildren(); };
    const termId = $("ac-term").value;
    let data; try { data = await api("/insights?" + new URLSearchParams({ classId, ...(termId ? { termId } : {}) })); } finally { stop(); }
    if (ticket !== latest) return; // the person has picked something else since
    const { rules } = data;
    $("in-help").textContent = "";
    $("in-state").textContent = data.class.name + " · " + data.term.label + " · " + data.assessed + " of " + data.classSize + " students have complete marks.";
    $("in-risk-help").textContent = "Average below " + rules.riskAverageBelow + ", or down " + rules.riskDrop + " points or more since their last term. A subject counts once all its assessments are entered.";
    const why = { "low-average": "Low average", dropping: "Falling" };
    fill("in-risk", data.atRisk.map(s => [s.fullName, s.average, signed(s.change), s.reasons.map(r => why[r]).join(", ")]),
      data.assessed ? "No student with complete marks is flagged." : "No complete marks yet this term.");
    $("in-topic-help").textContent = "Topics where the class answered under " + rules.weakTopicBelow + "% correctly in School Box exams ("
      + (data.topicsFrom === "term" ? "this term" : "all uploads, because this term has no start and end dates") + "), with at least " + rules.minAnswers + " answers.";
    fill("in-topics", data.topics.filter(t => t.weak).map(t => [t.subject, t.topic, t.percent + "%", t.students]),
      data.topics.length ? "No weak topics." : "Not enough School Box answers yet.");
    fill("in-trend", data.trend.map(t => [t.label, t.average, signed(t.change), t.students]), "No complete marks yet.");
    $("in-area").hidden = false;
  }

  async function open(next) {
    school = next;
    latest++;
    $("in-area").hidden = true;
    const sheets = (await api("/my-sheets")).sheets;
    const classes = new Map(sheets.filter(s => s.formTeacher).map(s => [s.classId, s.className]));
    $("in-class").replaceChildren(node("option", classes.size ? "Choose a class" : "No classes to show", { value: "" }),
      ...[...classes].map(([id, name]) => node("option", name, { value: id })));
    $("in-help").textContent = classes.size ? "" : "Form teachers and admins see insights once the class has subjects.";
  }

  $("in-class").addEventListener("change", () => load().catch(fail));
  $("ac-term").addEventListener("change", () => load().catch(fail));
  // Reload on opening the section, so marks saved a moment ago are counted.
  $("in-section").addEventListener("toggle", () => { if ($("in-section").open) load().catch(fail); });
  document.addEventListener("gradepath-school", event => { if (event.detail) open(event.detail).catch(fail); });
})();
