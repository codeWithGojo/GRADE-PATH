/* Question library: browse, frequency views and practice-set launcher. */
(function () {
  "use strict";
  const { byId, onPage, replaceOptions, renderList, row } = GP;
  const B = window.GradePathBank, F = window.GradePathFrequency;
  const content = window.GradePathBankContent;
  const store = window.GradePathBankStore; // shared with the mock screen, so a loaded subject appears in both
  const questions = store.questions;
  const query = { exam: GP.chosen("exam"), year: Number(GP.chosen("year")) || "", subject: GP.chosen("subject"), topic: GP.chosen("topic") };
  const selects = { exam: "lib-exam", year: "lib-year", subject: "lib-subject", topic: "lib-topic" };
  const plural = { exam: "All exams", year: "All years", subject: "All subjects", topic: "All topics" };

  function weakness() {
    const attempts = (window.GradePathMockHistory?.() || []).flatMap(entry => entry.attempts || []);
    return F.weaknessFromAttempts(attempts);
  }

  function questionRow(q) {
    const item = document.createElement("details");
    item.className = "lib-question"; item.dataset.id = q.id;
    const passage = q.passageId && content.passages[q.passageId];
    const body = q.type === "objective"
      ? "<ol type=\"A\">" + q.options.map((option, index) => "<li" + (index === q.answer ? ' class="is-answer"' : "") + ">" + B.richHtml(option) + "</li>").join("") + "</ol><p><strong>Why:</strong> " + B.richHtml(q.explanation) + "</p>"
      : "<p><strong>Model answer:</strong> " + B.richHtml(q.modelAnswer) + "</p><p><strong>Marking points (" + B.totalMarks(q) + " marks)</strong></p><ul>" +
        q.markingPoints.map(point => "<li>" + B.escapeHtml(point.point) + " — " + point.marks + "</li>").join("") + "</ul>";
    item.innerHTML = "<summary><span class=\"lib-stem\">" + B.richHtml(q.stem) + "</span><span class=\"help\">" + [q.topic, q.type === "objective" ? "Objective" : q.type === "theory" ? "Theory" : "Practical", B.sourceLabel(q.source), B.reviewLabel(q.review)].filter(Boolean).map(B.escapeHtml).join(" · ") + "</span></summary>" +
      (passage ? "<p class=\"help\">" + B.escapeHtml(passage.title) + ": " + B.escapeHtml(passage.text) + "</p>" : "") +
      (q.image ? "<img class=\"cbt-figure\" loading=\"lazy\" alt=\"" + B.escapeHtml(q.image.alt) + "\" src=\"" + B.escapeHtml(q.image.src) + "\">" : "") + body;
    item.addEventListener("toggle", () => { if (item.open && window.GradePathStudy && !item.querySelector(".st-save")) item.append(window.GradePathStudy.questionButton(q)); });
    return item;
  }

  function render() {
    const facets = B.browse(questions, query);
    const options = { exam: facets.exams, year: facets.years, subject: query.year ? facets.subjects : [...new Set([...facets.subjects, ...store.packNames()])].sort(), topic: facets.topics };
    for (const [name, id] of Object.entries(selects)) {
      replaceOptions(byId(id), options[name].map(value => [String(value), String(value)]), plural[name]);
      byId(id).value = String(query[name]);
    }
    byId("lib-count").textContent = facets.count + (facets.count === 1 ? " question" : " questions");
    GP.showSome(byId("lib-questions"), facets.questions, questionRow, "No questions match these filters.");
    GP.choose("library", query);
    document.querySelector('[data-lib-mode="year"]').hidden = !query.year;
    document.querySelector('[data-lib-mode="topic"]').hidden = !query.topic;

    const subject = query.subject || facets.subjects[0];
    const stats = F.topicStats(questions, { subject: query.subject || undefined, exam: query.exam || undefined });
    renderList("lib-hot", stats.slice(0, 6).map(stat => row(stat.topic,
      stat.subject + " · in " + stat.paperCount + " of " + stat.totalPapers + " sample papers · last " + stat.lastYear)), "No dated questions for this selection.");

    const strip = F.heatStrip(questions, { subject, exam: query.exam || undefined });
    const heat = byId("lib-heat");
    if (!strip.rows.length) heat.textContent = "Choose a subject with dated questions.";
    else {
      heat.innerHTML = "<p class=\"help\">" + B.escapeHtml(subject) + (query.exam ? " · " + B.escapeHtml(query.exam) : "") + "</p><table><thead><tr><th scope=\"col\">Topic</th>" +
        strip.years.map(y => "<th scope=\"col\">" + y + "</th>").join("") + "</tr></thead><tbody>" +
        strip.rows.map(r => "<tr><th scope=\"row\">" + B.escapeHtml(r.topic) + (r.hot ? " <span class=\"hot-dot\" title=\"Hot topic\"></span>" : "") + "</th>" +
          r.cells.map(n => "<td data-heat=\"" + Math.ceil(n / strip.peak * 4) + "\" aria-label=\"" + n + " questions\">" + (n || "") + "</td>").join("") + "</tr>").join("") + "</tbody></table>";
    }

    const repeats = F.repeatGroups(questions.filter(q => !query.subject || q.subject === query.subject), { threshold: 0.5 });
    renderList("lib-repeats", repeats.slice(0, 5).map(group => row(group.topic, group.subject + " · " + group.label + " · " + group.exams.join(" + "))), "No repeated questions in these sample papers yet. Repeats will show once licensed past papers are added.");
    renderList("lib-cross", F.crossExam(questions, { subject: query.subject || undefined }).slice(0, 6).map(stat => row(stat.topic, stat.subject + " · " + stat.exams.join(" + "))), "No shared topics for this selection.");

    const priorities = F.priorityList(questions, weakness(), { subject: query.subject || undefined, exam: query.exam || undefined, limit: 10 });
    byId("lib-priority").replaceChildren(...priorities.map(item => {
      const li = document.createElement("li");
      li.innerHTML = "<strong>" + B.escapeHtml(item.topic) + "</strong> <span class=\"help\">" + B.escapeHtml(item.subject) + (item.hot ? " · hot" : "") +
        " · " + (item.weakness === 0.5 ? "not tested yet" : Math.round((1 - item.weakness) * 100) + "% mastery") + "</span>";
      return li;
    }));
  }

  for (const [name, id] of Object.entries(selects)) {
    byId(id).addEventListener("change", () => {
      query[name] = name === "year" && byId(id).value ? Number(byId(id).value) : byId(id).value;
      if (name === "subject") query.topic = "";
      render();
      if (name === "subject" && query.subject) store.loadSubjects([query.subject]).then(render, error => GP.status("lib-status", error.message, "error"));
    });
  }

  document.querySelectorAll("[data-lib-mode]").forEach(button => button.addEventListener("click", () => {
    const mode = button.dataset.libMode;
    const set = B.buildSet(questions, { mode, exam: query.exam || undefined, year: query.year || undefined, subject: query.subject || undefined, topic: query.topic || undefined, count: 10, minutes: mode === "timed" ? 10 : undefined, seed: Date.now() % 2147483647 });
    if (!set.questions.length) return GP.status("lib-status", "No objective questions match. Widen your filters.", "error");
    GP.status("lib-status", "");
    const label = { year: "Sample paper " + query.year, topic: query.topic, mixed: "Mixed practice", timed: "Timed practice" }[mode];
    window.GradePathStartPractice({ ids: set.questions, minutes: set.minutes || 60, label });
  }));

  onPage(current => { if (current === "library") { render(); store.packIndex().then(() => query.subject ? store.loadSubjects([query.subject]) : null).then(render); } });
  /* Search opens the library at one question. */
  window.GradePathLibrary = { show(id) {
    const q = questions.find(x => x.id === id); if (!q) return;
    Object.assign(query, { exam: "", year: "", subject: q.subject, topic: q.topic }); GP.go("library"); render();
    const item = byId("lib-questions").querySelector('[data-id="' + CSS.escape(id) + '"]'); if (item) { item.open = true; item.scrollIntoView({ block: "center" }); item.querySelector("summary").focus({ preventScroll: true }); }
  } };
})();
