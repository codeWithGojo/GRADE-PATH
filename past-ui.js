/* University past questions (/past-questions): the student adds papers they hold, and the page shows what repeats in them. */
(function () {
  "use strict";
  const host = document.getElementById("past-host"), S = window.GradePathStudy, P = window.GradePathPast, GP = window.GP, Kit = window.GradePathKit;
  if (!host || !S || !P) return;
  const { h, button, form, table, stats, heading, more, tag, status } = Kit;
  let chosen = { course: "", year: "", exam: "", topic: "", university: "", lecturer: "" }, shown = 25, flash = "", asking = "";
  const all = () => S.saved("past").map(item => ({ ...item.data, id: item.id, topic: item.topic, course: item.course })), unique = (list, get) => [...new Set(list.map(get).filter(Boolean))].sort();
  const level = c => tag({ low: "Weak evidence", medium: "Some evidence", high: "Strong evidence" }[c], { low: "warn", medium: "info", high: "good" }[c]);

  function addForm() {
    const uni = GP.state.university || {}, last = all()[0] || {}, codes = (uni.terms || []).flatMap(t => t.courses.map(c => c.code));
    return form({ submit: "Add these questions", done: r => r, fields: [
      { name: "course", label: "Course code", required: true, max: 24, value: chosen.course || asking || last.course || codes[0] || "", placeholder: "CSC 301" }, { name: "year", label: "Year of the paper", type: "number", required: true, min: 1960, max: new Date().getFullYear() + 1 }, { name: "exam", label: "Kind of paper", type: "select", options: P.EXAMS.map(x => [x, x]) },
      { name: "university", label: "University", max: 100, value: last.university || uni.profile?.institution || "" }, { name: "lecturer", label: "Lecturer (optional)", max: 80, hint: "Only if you know who set it" }, { name: "evidence", label: "How do you know?", type: "select", options: [["", "No lecturer given"], ...Object.entries(P.EVIDENCE)] },
      { name: "text", label: "Questions", type: "textarea", rows: 8, required: true, max: 20000, wide: true, placeholder: "1. [Linked lists] Explain how a node is deleted from a singly linked list.\n2. [Sorting] Compare quicksort and merge sort.", hint: "Type or paste them. Start each with its number. Put the topic in square brackets if you know it." }],
      onsubmit: async v => {
        const paper = P.check(v), found = P.split(v.text); if (!found.length) throw new Error("No question was found. Start each one with its number.");
        const have = new Set(all().map(q => [q.course, q.year, q.exam, q.text].join("|"))), fresh = found.filter(q => !have.has([paper.course, paper.year, paper.exam, q.text].join("|")));
        if (!fresh.length) throw new Error("You already added these questions.");
        if (S.saved().length + fresh.length > 400) throw new Error("Your saved library holds 400 items. Remove some first.");
        for (const q of fresh) S.keep({ kind: "past", title: q.text.replace(/\n/g, " ").slice(0, 150), course: paper.course, topic: q.topic, data: { ...paper, text: q.text, format: q.format } });
        chosen = { course: paper.course, year: "", exam: "", topic: "", university: "", lecturer: "" }; flash = fresh.length + (fresh.length === 1 ? " question added." : " questions added.") + (found.length > fresh.length ? " " + (found.length - fresh.length) + " were already here." : ""); setTimeout(draw); return flash;
      } });
  }
  function results(list) {
    const a = P.analyse(list, window.GradePathFrequency), out = [stats([["Questions", a.questions], ["Papers", a.papers], ["Years", a.years.length ? (a.years.length > 1 ? a.years[0] + " to " + a.years.at(-1) : a.years[0]) : "–"]])];
    out.push(h("p", { className: "notice" }, "This counts only the papers you added. It can't predict your next paper, so cover the whole course outline." + (a.papers < 3 ? " Add at least three papers before you read much into it." : "")));
    if (a.advice.length) out.push(...heading("Revise these first"), h("ol", {}, a.advice.map(t => h("li", {}, h("strong", {}, t.topic), " ", level(t.confidence), h("span", { className: "help" }, " " + t.why)))));
    if (a.repeats.length) out.push(...heading("Asked more than once", "The same question, or nearly the same words."), h("ul", { className: "st-list" }, a.repeats.slice(0, 10).map(r => h("li", {}, h("div", {}, h("span", {}, r.text), h("span", { className: "help" }, r.times + " times: " + r.years.join(", ")))))));
    if (a.topics.length) out.push(...heading("Topics"), table([["Topic", t => t.name], ["Papers", t => t.papers + " of " + a.papers, { num: true }], ["Questions", t => t.questions, { num: true }], ["Years", t => t.years.join(", ")], ["Evidence", t => level(t.confidence)]], a.topics.slice(0, 20), { caption: "Topics in your papers" }));
    if (a.untagged) out.push(h("p", { className: "st-note" }, a.untagged + (a.untagged === 1 ? " question has" : " questions have") + " no topic, so they aren't counted under any. Add topics in the list below."));
    if (a.formats.length) out.push(...heading("How questions are asked"), h("p", {}, a.formats.map(f => f.name + ": " + f.questions).join(" · ")));
    if (a.changes.length) out.push(...heading("What has changed", "Share of papers before " + a.changes[0].since + " and from " + a.changes[0].since + " on."), h("ul", {}, a.changes.map(c => h("li", {}, c.name + ": " + c.before + "% to " + c.after + "%"))));
    if (a.lecturers.length) out.push(...heading("By lecturer", "Only papers where you gave evidence of who set them. Lecturers change their questions, so treat this as a hint."), h("ul", { className: "st-list" }, a.lecturers.map(l => h("li", {}, h("div", {}, h("strong", {}, l.name), h("span", { className: "help" }, l.papers + (l.papers === 1 ? " paper" : " papers") + " (" + l.years.join(", ") + "). Evidence: " + l.evidence.join("; ").toLowerCase() + "."),
      l.enough ? (l.topics.length ? h("span", {}, "Topics that came back: ", l.topics.map((t, i) => [i ? ", " : "", t.name + " (" + t.papers + " of " + l.papers + ")"]).flat()) : h("span", {}, "No topic has come back yet.")) : h("span", {}, "One paper isn't enough to show a pattern."))))));
    if (a.heard) out.push(h("p", { className: "st-note" }, "Lecturer names you only heard from someone are kept with the question but not used here."));
    return out;
  }
  function row(q) {
    const item = S.saved("past").find(x => x.id === q.id), topic = h("input", { value: q.topic, maxLength: 80, placeholder: "Topic", "aria-label": "Topic of: " + item.title, onchange: event => { try { S.keep({ ...item, topic: event.target.value.trim() }); draw(); } catch (error) { GP.notify(error.message, "error"); } } });
    return h("li", {}, h("div", {}, h("span", { className: "st-math" }, q.text), h("span", { className: "help" }, ["Past question you added", q.course, q.exam + " " + q.year, q.university, P.FORMATS[q.format], q.lecturer && q.lecturer + " (" + P.EVIDENCE[q.evidence].toLowerCase() + ")"].filter(Boolean).join(" · "))),
      h("div", { className: "st-tools" }, topic, button("Solve", () => GP.open("solver", { question: q.text, course: q.course })), button("Remove", () => { if (window.confirm("Remove this past question?")) { S.drop(q.id); draw(); } })));
  }
  function draw() {
    const every = all(); if (chosen.course && !every.some(q => q.course === chosen.course)) chosen.course = "";
    const course = every.filter(q => !chosen.course || q.course === chosen.course), list = P.filter(every, chosen).sort((a, b) => b.year - a.year), line = status(); if (flash) { line.say(flash, "success"); flash = ""; }
    const pick = (name, label, options) => h("label", { className: "field" }, label, h("select", { onchange: event => { chosen[name] = event.target.value; if (name === "course") chosen = { ...chosen, year: "", topic: "", exam: "", lecturer: "" }; shown = 25; draw(); } }, h("option", { value: "" }, "All"), options.map(v => h("option", { value: v, selected: String(v) === String(chosen[name]) }, v))));
    if (!every.length) { host.replaceChildren(h("p", {}, "GradePath doesn't hold any university's past papers. Add the ones you have, and this page finds the topics and questions that come back."), ...heading("Add a paper"), addForm()); return; }
    S.put(host, line.el, h("div", { className: "fields st-pick" }, pick("course", "Course", unique(every, q => q.course)), pick("year", "Year", unique(course, q => q.year)), pick("exam", "Kind of paper", unique(course, q => q.exam)), pick("topic", "Topic", unique(course, q => q.topic)), unique(every, q => q.university).length > 1 ? pick("university", "University", unique(every, q => q.university)) : null, course.some(q => q.lecturer) ? pick("lecturer", "Lecturer", unique(course, q => q.lecturer)) : null),
      more("Add another paper", addForm()), ...(new Set(list.map(q => q.course)).size > 1 ? [h("p", { className: "notice" }, "Choose one course to see its topics and repeats.")] : list.length ? results(list) : [h("p", { className: "empty" }, "No question matches those choices.")]),
      ...(list.length ? [...heading("Questions"), h("ul", { className: "st-list" }, list.slice(0, shown).map(row))] : []), list.length > shown ? h("div", { className: "actions" }, button("Show more", () => { shown += 25; draw(); })) : "");
  }
  S.page("past", asked => { if (asked?.course) { const code = asked.course.replace(/^([A-Za-z-]+)\s*(\d.*)$/, "$1 $2").toUpperCase(); asking = code; chosen = { course: code, year: "", exam: "", topic: "", university: "", lecturer: "" }; } draw(); });
  window.dispatchEvent(new Event("gradepath-reading")); // the last of the long reading: pages already open can use it
})();
