/* My school (a student's own record), Apply to a school (no account needed) and the extra parts of a child's page on
   Parents: fees, attendance, work, timetable, dates and messages to the school. */
(function () {
  "use strict";
  const K = window.GradePathKit;
  if (!K) return;
  const { h, api, money, when, date, percent, words, tag, button, status, act, form, table, stats, more, heading } = K, parts = () => window.GradePathSchoolParts;
  const $ = id => document.getElementById(id);

  /* One record, shown to the student or a linked guardian. base: where files are fetched from. */
  function attendancePart(panel, r) {
    const a = r.attendance;
    panel.append(stats([["Present", a.present + a.late, "of " + a.days + " days"], ["Absent", a.absent], ["Late", a.late], ["Rate", percent(a.rate)]]), table([["Day", x => date(x.date)], ["Mark", x => tag(x.status, x.status === "absent" ? "accent" : undefined)], ["Note", x => x.note || ""]], a.recent, { caption: "Recent days", empty: "No registers yet this term." }));
  }
  function feesPart(panel, r) {
    panel.append(h("p", { className: "help" }, "Pay the school directly. The school records your payment here and gives you a receipt number."), stats([["Balance", money(r.fees.balance)]]));
    for (const i of r.fees.invoices) panel.append(more(i.term + " · " + money(i.total) + " · " + words(i.status), i.dueOn ? h("p", {}, "Due by " + date(i.dueOn)) : null, table([["Item", l => l.name], ["Amount", l => money(l.amount), { num: 1 }]], [...i.lines, { name: "Balance", amount: i.balance }], { caption: "Invoice " + i.number }), table([["Receipt", p => p.receipt], ["Date", p => date(p.paidOn)], ["How", p => words(p.method)], ["Amount", p => money(p.amount), { num: 1 }]], i.payments, { caption: "Payments", empty: "No payments recorded." })));
    if (!r.fees.invoices.length) panel.append(h("p", { className: "empty" }, "No fees to show."));
  }
    function workPart(panel, r, file, submit) {
    const line = status(); panel.append(line.el);
    if (!r.assignments.length) panel.append(h("p", { className: "empty" }, "No assignments this term."));
    for (const a of r.assignments) {
      const s = a.submission;
      panel.append(more(a.subject + ": " + a.title + " · " + (s ? s.score !== null ? s.score + " / " + a.maxScore : "Handed in" + (s.late ? " late" : "") : a.open ? "Due " + when(a.dueAt) : "Missed"), h("p", { className: "ws-answer" }, a.instructions || "No instructions."), h("div", { className: "actions" }, K.fileButtons(a.files, file, line)),
        s ? h("div", { className: "ws-box" }, h("strong", {}, "Answer sent " + when(s.submittedAt)), s.answer ? h("p", { className: "ws-answer" }, s.answer) : null, h("div", { className: "actions" }, K.fileButtons(s.files, file, line)), s.score !== null ? h("p", {}, "Mark: " + s.score + " / " + a.maxScore + (s.feedback ? ". " + s.feedback : "")) : null) : null,
        submit && a.open ? form({ submit: s ? "Replace my work" : "Hand in", done: "Handed in.", keep: true, fields: [{ name: "answer", label: "Your answer", type: "textarea", max: 20000, rows: 6, wide: true, value: s?.answer || "" }, { name: "file", label: "File (PDF, JPEG or PNG, up to 2 MB)", type: "file", accept: ".pdf,.jpg,.jpeg,.png" }], onsubmit: v => submit(a.id, v) }) : null));
    }
    panel.append(...heading("Resources from teachers"), table([["Resource", x => [h("strong", {}, x.title), h("span", { className: "help ws-block" }, x.subject + (x.detail ? " · " + x.detail : ""))]], ["", x => [x.url ? h("a", { href: x.url, target: "_blank", rel: "noopener noreferrer" }, "Open link") : null, ...K.fileButtons(x.files, file, line)].filter(Boolean)]], r.resources, { caption: "Resources", empty: "Nothing shared yet." }));
  }
  const timetablePart = (panel, r) => panel.append(r.timetable.lessons.length ? parts().grid(r.timetable.periods, r.timetable.lessons, l => h("div", { className: "ws-lesson" }, h("strong", {}, l.subject), h("span", { className: "help ws-block" }, [l.teacher, l.room].filter(Boolean).join(" · ")))) : h("p", { className: "empty" }, "The school hasn't published a timetable yet."));

  /* ---------- JAMB: the school's mocks (a student's own practice lives on Exam prep and is never sent to the school) ---------- */
  function jambPart(panel, r, child) {
    const j = r.jamb, sat = j.mocks.filter(m => m.done), best = Math.max(0, ...sat.map(m => m.score)), line = status();
    const state = m => m.done ? m.score + " / " + m.max : m.phase === "coming" ? "Opens " + when(m.opensAt) : m.phase === "open" ? m.writing ? "Being written" : "Open until " + when(m.closesAt) : m.writing ? "Time is up" : "Missed";
    panel.append(h("p", { className: "help" }, "JAMB " + j.examYear + ": " + j.subjects.join(", ") + "." + (child ? "" : " Your school chose these with you; ask them to change a subject.")), stats([["Mocks taken", sat.length], ["Best score", sat.length ? best : "–", "of 400"], j.target ? ["Target", j.target] : null]), line.el,
      table([["Mock", m => [h("strong", {}, m.title), h("span", { className: "help ws-block" }, when(m.opensAt) + " · " + m.minutes + " min")]], ["Result", m => [state(m), m.subjects.length ? h("span", { className: "help ws-block" }, m.subjects.map(s => s.name + " " + s.score).join(", ")) : null].filter(Boolean)],
        ["", m => child ? "" : m.writing || (!m.done && m.phase === "open") ? button(m.writing ? m.phase === "open" ? "Go on writing" : "See result" : "Start", e => act(line, () => mock(m), "", e.currentTarget), "primary") : m.done ? button(m.answersOut ? "Answers" : "Details", e => act(line, () => mock(m), "", e.currentTarget), "quiet") : ""]], j.mocks, { caption: "JAMB mocks", empty: "Your school hasn't set a mock yet." }));
    if (!child) panel.append(h("p", {}, "Practise on your own any time: ", h("a", { href: "/exam-prep" }, "Exam prep"), " and the ", h("a", { href: "/jamb-cbt" }, "JAMB CBT practice"), ". Your school doesn't see that."));
  }
  let openStudent = "", screen = null;
  async function mock(m) {
    const path = "/student/" + openStudent + "/jamb/" + m.id;
    if (m.done) return result(m, await api(path));
    if (!m.writing && !window.confirm(m.title + "\n\nYou have " + m.minutes + " minutes once you start, and the clock keeps running if you leave. Start now?")) return undefined;
    const v = await api(path, "POST", { start: true });
    if (v.finished) return result(m, v);
    screen?.stop();
    screen = window.GradePathExamScreen.open(mine, v, { who: v.title, key: "gradepath-jamb-wait-" + m.id.slice(0, 12), submitText: "Hand in", send: (answers, submit) => api(path, "POST", { answers, submit }), finished: x => result(m, x) });
    return true;
  }
  function result(m, v) {
    const rich = window.GradePathExamScreen.rich, title = h("h2", { tabIndex: -1 }, m.title), weak = v.subjects.flatMap(s => Object.entries(s.topics).map(([name, t]) => ({ subject: s.name, name, ...t }))).filter(t => t.total > 1 && t.correct < t.total).sort((a, b) => a.correct / a.total - b.correct / b.total || b.total - a.total).slice(0, 5);
    mine.replaceChildren(h("section", { className: "ws-stack" }, title, stats([["Score", v.score + " / " + v.maxScore], ["Answered", v.answered + " of " + v.questions]]),
      h("p", { className: "help" }, "Each subject is marked out of 100, as in JAMB." + (v.questions < v.full ? " This mock had " + v.questions + " questions, not JAMB's " + v.full + ", so treat the score as a guide." : "")),
      table([["Subject", s => s.name], ["Score", s => s.score + " / 100", { num: 1 }], ["Right", s => s.correct + " of " + s.total, { num: 1 }]], v.subjects, { caption: "Score by subject" }),
      ...(weak.length ? [...heading("Work on these next"), h("ul", {}, weak.map(t => h("li", {}, t.name + " (" + t.subject + "): " + t.correct + " of " + t.total + " right")))] : []),
      ...(v.review ? [...heading("Answers"), ...v.review.map(s => more(s.name, h("ol", { className: "ws-review" }, s.questions.map(q => h("li", {}, q.passage ? more("Passage", rich("p", {}, q.passage)) : null, rich("p", {}, q.stem), q.image ? h("img", { className: "cbt-figure", src: q.image.src, alt: q.image.alt || "Diagram for this question" }) : null,
        h("p", {}, tag(q.given === q.answer ? "right" : q.given === null ? "not answered" : "wrong", q.given === q.answer ? undefined : "accent"), " ", rich("span", {}, "Answer: " + String.fromCharCode(65 + q.answer) + ". " + q.options[q.answer] + (q.given !== null && q.given !== q.answer ? " (you chose " + String.fromCharCode(65 + q.given) + ". " + q.options[q.given] + ")" : ""))), q.explanation ? rich("p", { className: "help" }, q.explanation) : null)))))] : [h("p", {}, "Answers open here " + when(v.answersFrom) + ", once everyone has finished.")]),
      h("div", { className: "actions" }, button("Back to My school", loadMine, "primary"))));
    window.scrollTo(0, 0); title.focus({ preventScroll: true });
    return true;
  }

  /* ---------- My school ---------- */
  const mine = $("myschool-body");
  async function loadMine() {
    let students; screen?.stop();
    try { ({ students } = await api("/student")); } catch (error) { mine.replaceChildren(...K.gate(error, "Sign in to see your classes, work and results from your school.")); return; }
    const body = h("div", {}), crest = h("div", { className: "ws-crest" }), link = more(students.length ? "Link another school record" : "Link your school record", h("p", { className: "help" }, "Ask your school for a login code. It works once."), form({ submit: "Link my record", done: r => "Linked to " + r.school + ".", fields: [{ name: "code", label: "Code from your school", required: true, max: 23, placeholder: "ABCDE-FGHJK-MNPQR-STUVW" }], onsubmit: v => api("/student/link", "POST", v).then(r => { setTimeout(loadMine, 800); return r; }) }));
    link.open = !students.length;
    const show = async s => {
      openStudent = s.studentId;
      const base = "/student/" + s.studentId, get = () => api(base), file = id => api(base + "/files/" + id);
      const first = await get(), on = module => !first.modulesOff.includes(module);
      crest.replaceChildren(...(first.look ? [window.GradePathBrand.badge(first.look), h("strong", {}, first.school)] : []));
      K.tabs(body, [{ id: "today", label: "Overview", render: async panel => { const r = await get(), due = r.assignments.filter(a => a.open && !a.submission); panel.append(stats([["Class", r.className || "–", r.term], ["Work to hand in", due.length], ["Attendance", percent(r.attendance.rate)]]), ...heading("Due next"), table([["Work", a => a.subject + ": " + a.title], ["Due", a => when(a.dueAt)]], due.sort((a, b) => a.dueAt - b.dueAt).slice(0, 5), { empty: "Nothing to hand in." }), ...heading("Coming up"), parts().eventList(r.calendar)); } },
        on("coursework") && { id: "work", label: "Assignments", render: async (panel, reload) => workPart(panel, await get(), file, (id, v) => api(base + "/assignments/" + id, "POST", v).then(r => { setTimeout(reload, 900); return r; })) }, on("timetable") && { id: "timetable", label: "Timetable", render: async panel => timetablePart(panel, await get()) },
        on("programmes") && { id: "courses", label: "Courses", render: async (panel, reload) => window.GradePathProgrammes.studentPart(panel, await api(base + "/courses"), ids => api(base + "/courses", "POST", { offeringIds: ids }), reload) },
        first.jamb && { id: "jamb", label: "JAMB", render: async panel => jambPart(panel, await get()) },
        { id: "results", label: "Results", render: async panel => { const r = await get(), card = h("div", {}), line = status(); panel.append(h("p", { className: "help" }, "Only results your school has published appear here."), line.el, table([["Term", t => t.name], ["Class", t => t.className], ["Average", t => Math.round(t.average * 10) / 10, { num: 1 }], ["Position", t => t.positionText ? t.positionText + " of " + t.classSize : "–"], ["", t => button("Report card", e => act(line, async () => card.replaceChildren(reportCard(await api(base + "/report-cards/" + t.termId))), "", e.currentTarget), "quiet")]], r.terms, { caption: "Results", empty: "No published results yet." }), card); } },
        { id: "documents", label: "Documents", render: panel => window.GradePathDocuments.ownPart(panel, id => api(base + "/documents" + id), "The school hasn't shared any documents yet.") },
        on("attendance") && { id: "attendance", label: "Attendance", render: async panel => attendancePart(panel, await get()) }, on("finance") && { id: "fees", label: "Fees", render: async panel => feesPart(panel, await get()) }].filter(Boolean), "My school");
    };
    const pick = students.length > 1 ? h("select", { onchange: () => show(students.find(s => s.studentId === pick.value)) }, students.map(s => h("option", { value: s.studentId }, s.school + " · " + s.fullName))) : null;
    mine.replaceChildren(...(students.length ? [crest, pick ? h("label", { className: "field ws-narrow" }, "School", pick) : h("p", {}, h("strong", {}, students[0].fullName), " · " + students[0].school)] : [h("p", { className: "help" }, "When your school uses GradePath, your timetable, assignments, attendance and published results appear here.")]), body, link);
    if (students.length) show(students[0]);
  }
  function reportCard(c) {
    const box = h("section", { className: "ac-card", "aria-label": "Report card" }, h("h3", {}, c.school.name), h("p", {}, c.student.fullName + " · " + c.class.name + " · " + c.term.name), table([["Subject", s => s.name], ...c.components.map(x => [x.name, s => s.components[x.id] ?? "–", { num: 1 }]), ["Total", s => Math.round((s.total ?? 0) * 10) / 10, { num: 1 }], ["Grade", s => s.grade], ["Remark", s => s.remark]], c.subjects, { caption: "Report card" }), h("p", {}, "Form teacher: " + (c.comments.formComment || "–")), h("p", {}, c.headTitle + ": " + (c.comments.principalComment || "–")));
    box.append(h("div", { className: "actions ac-no-print" }, button("Print", () => { box.classList.add("ac-print-target"); document.body.classList.add("ac-printing"); window.addEventListener("afterprint", () => { document.body.classList.remove("ac-printing"); box.classList.remove("ac-print-target"); }, { once: true }); window.print(); })));
    return box;
  }
  if (mine) K.onPage("myschool", loadMine);

  /* ---------- a guardian's view of one child (parents-ui.js says which child is open) ---------- */
  let latestChild = null;
  document.addEventListener("gradepath-child", async event => {
    const host = $("pp-more"), base = "/guardian/children/" + event.detail;
    if (!host || !event.detail) return;
    let record = null;
    const get = () => record ||= api(base + "/record").catch(error => { record = null; throw error; }), file = id => api(base + "/files/" + id);
    latestChild = event.detail;
    let off = [], jamb = null; try { ({ modulesOff: off, jamb } = await get()); } catch { /* the first tab shows the reason */ }
    if (latestChild !== event.detail) return; // another child was opened meanwhile
    const on = module => !off.includes(module);
    K.tabs(host, [{ id: "documents", label: "Documents", render: p => window.GradePathDocuments.ownPart(p, id => api(base + "/documents" + id), "The school hasn't shared any documents yet.") },
      on("programmes") && { id: "courses", label: "Courses and CGPA", render: async p => window.GradePathProgrammes.studentPart(p, await api(base + "/courses")) }, jamb && { id: "jamb", label: "JAMB", render: async p => jambPart(p, await get(), true) }, on("attendance") && { id: "attendance", label: "Attendance", render: async p => attendancePart(p, await get()) }, on("coursework") && { id: "work", label: "Assignments", render: async p => workPart(p, await get(), file) }, on("finance") && { id: "fees", label: "School fees", render: async p => feesPart(p, await get()) }, on("timetable") && { id: "timetable", label: "Timetable", render: async p => timetablePart(p, await get()) }, on("calendar") && { id: "dates", label: "Dates", render: async p => p.append(parts().eventList((await get()).calendar)) },
      { id: "messages", label: "Messages", render: async (p, reload) => { const { messages } = await api(base + "/messages"); p.append(h("p", { className: "help" }, "Your messages go to the form teacher and school admins. Don't use this for emergencies; call the school."), parts().conversation(messages), form({ submit: "Send", done: "Sent.", fields: [{ name: "body", label: "Message", type: "textarea", required: true, max: 2000, rows: 3, wide: true }], onsubmit: v => api(base + "/messages", "POST", v).then(reload) })); } }].filter(Boolean), "Child record");
  });

  /* ---------- applying to a school ---------- */
  const apply = $("apply-body");
  async function loadApply() {
    const slug = (new URLSearchParams(location.search).get("school") || "").toLowerCase();
    const follow = more("Check an application or send documents", form({ submit: "Check", keep: true, done: "", fields: [{ name: "code", label: "Your application code", required: true, max: 23 }], onsubmit: async v => showApplication(v.code) })), result = h("div", {});
    async function showApplication(code) {
      const a = await api("/applications/status", "POST", { code });
      result.replaceChildren(h("section", { className: "ws-box", "aria-label": "Your application" }, h("h3", {}, a.fullName + " · " + a.school), h("p", {}, tag(a.status, a.status === "rejected" ? "accent" : undefined), " Reference " + a.reference + ", sent " + when(a.submittedAt)), a.decisionNote ? h("p", { className: "notice" }, a.decisionNote) : null,
        table([["Document", d => d.label || d.name], ["Check", d => tag(d.verified)]], a.documents, { caption: "Documents", empty: "No documents sent." }), a.canUpload ? form({ submit: "Send document", done: "Sent.", fields: [{ name: "label", label: "What is it?", required: true, max: 60, placeholder: "Birth certificate" }, { name: "file", label: "PDF, JPEG or PNG, up to 2 MB", type: "file", required: true, accept: ".pdf,.jpg,.jpeg,.png" }], onsubmit: async v => { await api("/applications/documents", "POST", { code, label: v.label, ...v.file }); await showApplication(code); } }) : null));
    }
    const nodes = [];
    if (!/^[a-z0-9-]{3,40}$/.test(slug)) nodes.push(h("p", { className: "help" }, "Use the link your school gave you, or type the school's short address."), form({ submit: "Find school", done: "", fields: [{ name: "slug", label: "School's short address", required: true, max: 40 }], onsubmit: async v => { history.replaceState(null, "", "/apply?school=" + encodeURIComponent(v.slug.trim().toLowerCase())); await loadApply(); } }));
    else {
      let f;
      try { f = await api("/admissions/" + slug); } catch (error) { apply.replaceChildren(...K.gate(error, ""), button("Look for another school", () => { history.replaceState(null, "", "/apply"); loadApply(); })); return; }
      nodes.push(h("h2", {}, f.school));
      if (!f.isOpen) nodes.push(h("p", { className: "notice" }, "This school isn't taking applications on GradePath right now."));
      else nodes.push(f.intro ? h("p", { className: "ws-answer" }, f.intro) : null, form({ submit: "Send application", done: "", fields: [{ name: "fullName", label: "Child's full name", required: true, max: 80, autocomplete: "off" }, { name: "dateOfBirth", label: "Date of birth", type: "date", required: true, max: K.today() }, { name: "gender", label: "Gender", type: "select", options: [["", "Prefer not to say"], ["F", "Female"], ["M", "Male"]] }, { name: "level", label: "Applying for", type: "select", options: f.levels.map(l => [l, l]) }, { name: "previousSchool", label: "Previous school", max: 120 },
        { name: "guardianName", label: "Your full name", required: true, max: 80, autocomplete: "name" }, { name: "relationship", label: "You are the child's", type: "select", options: [["mother", "Mother"], ["father", "Father"], ["guardian", "Guardian"], ["other", "Other"]] }, { name: "guardianEmail", label: "Your email", type: "email", required: true, autocomplete: "email" }, { name: "guardianPhone", label: "Your phone", type: "tel", required: true, max: 20, autocomplete: "tel" }, { name: "consent", label: "I'm this child's parent or guardian, and " + f.school + " may use these details to consider the application.", type: "checkbox", required: true }],
        onsubmit: async v => { const r = await api("/admissions/" + slug, "POST", v); result.replaceChildren(K.secret("Application sent. Your code", r.code, "Reference " + r.reference + ". Write this code down: you need it to check the decision or send documents. We can't show it again.")); result.scrollIntoView({ block: "center" }); } }));
    }
    apply.replaceChildren(...nodes.filter(Boolean), result, follow);
  }
  if (apply) K.onPage("apply", loadApply, { session: false });
})();
