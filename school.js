/* Secondary-school results are independent of university semesters. */
(function () {
  "use strict";
  const { C, byId, el, state, commit, onChange, clickButton, row, renderList, status } = GP;
  const subjects = byId("school-subjects");
  let editing = null;
  function addSubject(subject = {}, focus = false) {
    const item = el("div", undefined, "school-subject-row");
    const nameLabel = el("label", undefined, "field");
    const name = el("input"); name.required = true; name.maxLength = 55; name.value = subject.name || ""; name.placeholder = "e.g. Mathematics"; name.className = "school-name";
    const scoreLabel = el("label", undefined, "field");
    const score = el("input"); score.type = "number"; score.inputMode = "decimal"; score.min = "0"; score.max = "100"; score.step = "0.1"; score.required = true; score.value = subject.score ?? ""; score.className = "school-score";
    nameLabel.append(el("span", "Subject", "col"), name); scoreLabel.append(el("span", "Mark /100", "col"), score);
    /* CA and exam are optional parts of the mark. Together they make it up. */
    const part = (label, value, className) => { const box = el("label", label, "field school-part"), input = el("input"); input.type = "number"; input.inputMode = "decimal"; input.min = "0"; input.max = "100"; input.step = "0.1"; input.value = value ?? ""; input.className = className; box.append(input); input.addEventListener("input", () => { const a = ca.input.valueAsNumber, b = exam.input.valueAsNumber; score.value = Number.isFinite(a) && Number.isFinite(b) ? Math.round((a + b) * 10) / 10 : ""; }); return { box, input }; };
    const ca = part("CA", subject.ca, "school-ca"), exam = part("Exam", subject.exam, "school-exam");
    const remove = clickButton("Remove", () => {
      if (subjects.children.length === 1) { status("school-status", "Keep at least one subject.", "error"); return; }
      const next = item.nextElementSibling || item.previousElementSibling;
      item.remove(); next?.querySelector("input").focus(); updateButtons();
    }, "quiet");
    item.append(nameLabel, ca.box, exam.box, scoreLabel, remove); subjects.append(item); updateButtons(); drawSplit();
    if (focus) name.focus();
  }
  function drawSplit() {
    const split = byId("school-split").checked; subjects.toggleAttribute("data-split", split);
    for (const item of subjects.children) {
      for (const box of item.querySelectorAll(".school-part")) { box.hidden = !split; box.querySelector("input").required = split; }
      item.querySelector(".school-score").readOnly = split;
    }
  }
  byId("school-split").addEventListener("change", drawSplit);
  function updateButtons() {
    byId("add-school-subject").disabled = subjects.children.length >= 20;
    [...subjects.children].forEach((item, index) => {
      const button = item.querySelector("button"); button.disabled = subjects.children.length === 1;
      button.setAttribute("aria-label", "Remove subject " + (index + 1));
    });
  }
  function reset() {
    editing = null; byId("school-term").value = "";
    byId("school-class").value = state.schoolClass; byId("school-target").value = state.schoolTarget;
    byId("save-school-term").textContent = "Save term"; byId("cancel-school-edit").hidden = true;
    subjects.replaceChildren(); addSubject({ name: "English Language" }); addSubject({ name: "Mathematics" });
  }
  function edit(term) {
    editing = term.id; byId("school-term").value = term.name;
    byId("school-split").checked = term.subjects.every(subject => subject.ca !== undefined);
    subjects.replaceChildren(); term.subjects.forEach(subject => addSubject(subject));
    byId("save-school-term").textContent = "Update term"; byId("cancel-school-edit").hidden = false;
    window.dispatchEvent(new CustomEvent("gradepath-edit-results", { detail: "school-form" }));
    byId("school-term").focus(); status("school-status", "Editing " + term.name + ".");
  }
  byId("add-school-subject").addEventListener("click", () => addSubject({}, true));
  byId("cancel-school-edit").addEventListener("click", () => { reset(); status("school-status", "Edit cancelled."); });
  byId("school-form").addEventListener("submit", event => {
    event.preventDefault();
    const entries = [...subjects.children].map(item => ({name: item.querySelector(".school-name").value, score: item.querySelector(".school-score").valueAsNumber, ...(byId("school-split").checked ? {ca: item.querySelector(".school-ca").valueAsNumber, exam: item.querySelector(".school-exam").valueAsNumber} : {})}));
    const cleaned = C.schoolSubjects(entries);
    const name = byId("school-term").value.trim();
    if (!name || !cleaned.length || cleaned.length !== entries.length) { status("school-status", "Use a different name for each subject and marks between 0 and 100.", "error"); return; }
    if (!editing && state.schoolTerms.length >= 30) { status("school-status", "You can keep up to 30 terms. Export a backup before removing an old term.", "error"); return; }
    const term = { id: editing || C.id(), name, subjects: cleaned };
    if (editing) state.schoolTerms = state.schoolTerms.map(item => item.id === editing ? term : item);
    else state.schoolTerms.push(term);
    state.schoolClass = byId("school-class").value; state.schoolTarget = byId("school-target").valueAsNumber;
    const saved = commit(); reset(); status("school-status", saved ? "Term saved." : "Term kept for this session. Export a backup before leaving.", saved ? "success" : "error");
  });
  function render() {
    const summary = C.schoolSummary(state.schoolTerms);
    byId("school-average").textContent = summary.average === null ? "" : summary.average.toFixed(1) + "%";
    byId("school-average").hidden = byId("school-change").hidden = summary.average === null;
    byId("school-change").textContent = summary.average === null ? "" :
      state.schoolTerms.at(-1).name + (summary.change === null ? " · Latest term average" : " · " + (summary.change > 0 ? "+" : "") + summary.change.toFixed(1) + " percentage points from the previous term");
    renderList("school-history", state.schoolTerms.map((term, index) => {
      const item = row(term.name + " · " + summary.history[index].average.toFixed(1) + "%", term.subjects.length + " subjects",
        clickButton("Edit", () => edit(term), "quiet"), clickButton("Delete", () => {
          if (!confirm("Delete " + term.name + "? This removes its subject results from this device.")) return;
          state.schoolTerms = state.schoolTerms.filter(item => item.id !== term.id); if (editing === term.id) reset(); commit();
        }, "quiet"));
      const meter = el("meter"); meter.max = 100; meter.value = summary.history[index].average; meter.setAttribute("aria-label", term.name + " average"); meter.className = "term-meter"; item.firstElementChild.append(meter); return item;
    }), "Save a term to see your average here.");
  }
  window.addEventListener("gradepath-import", reset);
  reset(); onChange(render);
})();
