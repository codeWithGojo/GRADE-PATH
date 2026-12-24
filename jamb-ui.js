/* JAMB in School Box online: candidates and their subjects, mocks on a schedule, results and class comparison.
   Only the school's mocks are here. What students practise on their own is theirs, and the page says so. */
(function () {
  "use strict";
  const K = window.GradePathKit;
  if (!K) return;
  const { h, when, tag, button, status, act, form, table, stats, more, heading } = K;
  const ENGLISH = "Use of English", small = text => h("span", { className: "help ws-block" }, text), plural = (n, one, many = one + "s") => n + " " + (n === 1 ? one : many);
  const localInput = ms => { const d = new Date(ms); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };

  function tabs({ school, info }) {
    const upper = !["primary", "university", "polytechnic", "college_of_education"].includes(info.kind), mine = info.permissions.some(p => ["jamb.manage", "results.view"].includes(p)) || info.classes.length > 0;
    return upper && mine ? [{ id: "jamb", label: "JAMB", render: (panel, reload) => page(panel, reload, { api: (path, method, data) => K.api("/schools/" + school.id + "/" + path, method, data), info }) }] : [];
  }

  async function page(panel, reload, ctx) {
    const { api } = ctx, d = await api("jamb"), report = h("div", {}), line = status(), last = d.history[0], sat = d.candidates.filter(c => c.latest), below = sat.filter(c => c.target && c.latest.score < c.target).length;
    const show = id => async e => { const r = await act(line, () => api("jamb-mocks/" + id), "", e.currentTarget); if (r) { report.replaceChildren(results(r, () => report.replaceChildren())); report.querySelector("h3").focus(); report.scrollIntoView({ block: "start" }); } };
    const taken = [...new Set(d.candidates.flatMap(c => c.subjects))], short = [ENGLISH, ...taken].filter(n => d.counts[n] < d.needs[n]).sort((a, b) => a === ENGLISH ? -1 : b === ENGLISH ? 1 : a.localeCompare(b)), none = short.filter(n => !d.counts[n]);
    panel.append(h("p", { className: "help" }, "Mocks your school sets, and how classes compare. Students' own practice stays private to them."),
      stats([["Candidates", d.candidates.length], last ? ["Latest average", last.average === null ? "–" : last.average, "of 400, " + last.title] : null, sat.length ? ["Scored 200 or more", sat.filter(c => c.latest.score >= 200).length, "of " + sat.length + " who sat a mock"] : null, below ? ["Below their target", below] : null]), line.el);

    const coming = d.mocks.filter(m => m.status !== "cancelled"), again = ok => { if (ok) setTimeout(reload, 900); };
    const about = m => [h("strong", {}, m.title), small([m.className || m.campus || "Every candidate", m.minutes + " min", "JAMB " + m.examYear].join(" · "))];
    const change = m => more("Change the time", form({ submit: "Save", done: "Saved.", keep: true, fields: [m.phase === "coming" ? { name: "opensAt", label: "Opens", type: "datetime-local", required: true, value: localInput(m.opensAt) } : null, { name: "closesAt", label: "Last time to start", type: "datetime-local", required: true, value: localInput(m.closesAt) }].filter(Boolean), onsubmit: v => api("jamb-mocks/" + m.id, "POST", { opensAt: m.opensAt, ...v }).then(r => { again(true); return r; }) }));
    panel.append(...heading("Mocks"), table([["Mock", about], ["Open", m => [when(m.opensAt), small("to " + when(m.closesAt))]], ["", m => tag(m.phase, m.phase === "open" ? "accent" : undefined)], ["Sat", m => m.sat ?? "–", { num: 1 }], ["Average", m => m.average ?? "–", { num: 1 }],
      ["", m => [m.phase !== "coming" && button("Results", show(m.id)), d.canManage && m.phase !== "over" && change(m), d.canManage && !m.sat && m.phase !== "over" && button("Cancel", e => window.confirm("Cancel " + m.title + "?") && act(line, () => api("jamb-mocks/" + m.id, "POST", { cancel: true }), "Cancelled.", e.currentTarget).then(again), "quiet")].filter(Boolean)]], coming, { sort: true, caption: "Mocks", empty: d.canManage ? "No mocks yet. Enrol candidates first, then schedule one." : "No mocks yet." }));
    const boxes = d.history.filter(x => x.where !== "online");
    if (boxes.length) panel.append(...heading("Mocks on School Box computers"), table([["Mock", m => [h("strong", {}, m.title), small(when(m.at))]], ["Sat", m => m.sat, { num: 1 }], ["Average", m => m.average ?? "–", { num: 1 }], ["", m => button("Results", show(m.id))]], boxes, { caption: "School Box mocks" }));
    panel.append(report);
    if (d.canManage && d.candidates.length) panel.append(schedule(d, ctx, again));
    if (short.length && d.canManage) panel.append(h("div", { className: "notice" }, h("p", {}, h("strong", {}, "Online mocks are shorter than JAMB for now. "), "JAMB has 60 Use of English questions and 40 in each other subject. GradePath has " + short.filter(n => d.counts[n]).map(n => d.counts[n] + " for " + n).join(", ") + (none.length ? ", and none yet for " + none.join(", ") : "") + "."),
      h("p", {}, "They are GradePath practice questions, not official past papers. For a full, supervised mock with your own questions, use School Box computers; the results come here.")));

    const pick = h("select", { "aria-label": "Class" }, ["", ...new Set(d.candidates.map(c => c.className || "No class"))].map(n => h("option", { value: n }, n || "All classes"))), list = h("div", {});
    const draw = () => list.replaceChildren(table([["Candidate", c => [h("strong", {}, c.name), small([c.admissionNo, c.className || "No class", c.linked ? "" : "no login yet"].filter(Boolean).join(" · "))]], ["Subjects", c => [c.subjects.join(", "), small("and " + ENGLISH + " · " + c.examYear)]], ["Target", c => c.target ?? "–", { num: 1 }], ["Latest", c => c.latest ? [String(c.latest.score), small(c.latest.title)] : "–", { num: 1 }],
      ["", c => c.canEdit ? button("Withdraw", e => window.confirm("Withdraw " + c.name + " from JAMB preparation? Their mock results stay.") && act(line, () => api("jamb-candidates/" + c.studentId + "/withdraw", "POST", {}), "Withdrawn.", e.currentTarget).then(again), "quiet") : ""]], d.candidates.filter(c => !pick.value || (c.className || "No class") === pick.value), { sort: true, caption: "Candidates", empty: "Nobody is enrolled yet." }));
    pick.onchange = draw; draw();
    panel.append(...heading("Candidates"), d.candidates.some(c => !c.linked) ? h("p", { className: "help" }, "A student needs a login to sit a mock online. Make their code on Student profiles.") : null, d.candidates.length ? h("label", { className: "field ws-narrow" }, "Class", pick) : null, list, d.canManage ? enrol(d, ctx, again) : null);
  }

  function schedule(d, { api, info }, again) {
    const start = new Date(Date.now() + 86_400_000); start.setMinutes(0, 0, 0); start.setHours(9);
    const places = [...(d.wide ? [["", "Every candidate"]] : []), ...(info.campuses.length > 1 ? info.campuses.filter(c => c.status === "active").map(c => ["campus:" + c.id, c.name + " campus"]) : []), ...info.classes.filter(c => d.candidates.some(x => x.classId === c.id)).map(c => ["class:" + c.id, c.name])], years = [...new Set(d.candidates.map(c => c.examYear))].sort();
    return more("Schedule a mock", form({ submit: "Schedule mock", done: r => "Scheduled for " + plural(r.invited, "candidate") + ". " + plural(r.told, "student") + " told." + (r.missing.length ? " Candidates taking " + r.missing.join(" or ") + " can't sit it online: there are no questions yet." : ""),
      fields: [{ name: "title", label: "Name", required: true, max: 80, placeholder: "First term mock" }, { name: "who", label: "Who sits it", type: "select", options: places }, { name: "examYear", label: "JAMB year", type: "select", options: years.map(y => [y, String(y)]) }, { name: "opensAt", label: "Opens", type: "datetime-local", required: true, value: localInput(+start) }, { name: "closesAt", label: "Last time to start", type: "datetime-local", required: true, value: localInput(+start + 3 * 3_600_000), hint: "Everyone gets 120 minutes from when they start." }],
      onsubmit: v => { const [kind, id] = v.who.split(":"); return api("jamb-mocks", "POST", { ...v, campusId: kind === "campus" ? id : "", classId: kind === "class" ? id : "" }).then(r => { setTimeout(() => again(true), 2500); return r; }); } }));
  }

  function enrol(d, { api, info }, again) {
    const box = more("Enrol or change candidates"), subjects = Object.keys(d.needs).filter(n => n !== ENGLISH), classes = [...info.classes].sort((a, b) => b.level.localeCompare(a.level, "en", { numeric: true }) || a.name.localeCompare(b.name));
    const klass = h("select", {}, [["", "Choose a class"], ...classes.map(c => [c.id, c.name])].map(([v, t]) => h("option", { value: v }, t))), body = h("div", {});
    klass.onchange = async () => {
      if (!klass.value) return body.replaceChildren();
      const line = status(); body.replaceChildren(line.el);
      const got = await act(line, () => api("students?classId=" + klass.value), ""); if (!got) return undefined;
      const known = new Map(d.candidates.map(c => [c.studentId, c])), ticks = got.students.map(s => { const c = known.get(s.id); return h("label", { className: "ws-check" }, h("input", { type: "checkbox", value: s.id }), " ", s.fullName + (c ? " · now: " + c.subjects.join(", ") : "")); });
      if (!ticks.length) return body.replaceChildren(h("p", { className: "empty" }, "Nobody is in this class."));
      const all = button("Tick everyone", () => ticks.forEach(t => { t.querySelector("input").checked = true; }), "quiet"), select = n => ({ name: "s" + n, label: "Subject " + (n + 1), type: "select", required: true, options: [["", "Choose"], ...subjects.map(s => [s, s])] });
      return body.replaceChildren(h("fieldset", { className: "ws-stack ws-ticks" }, h("legend", {}, "Students who take the same subjects"), all, ...ticks), h("p", { className: "help" }, ENGLISH + " is included for everyone. Choose the three others, then repeat for students with different subjects."),
        form({ submit: "Enrol ticked students", done: r => plural(r.enrolled, "student") + " enrolled.", keep: true, fields: [select(1), select(2), select(3), { name: "examYear", label: "JAMB year", type: "select", value: d.year, options: [d.year - 1, d.year, d.year + 1, d.year + 2].map(y => [y, String(y)]) }, { name: "target", label: "Target score (optional)", type: "number", min: 100, max: 400 }],
          onsubmit: v => { const studentIds = ticks.map(t => t.querySelector("input")).filter(i => i.checked).map(i => i.value); if (!studentIds.length) throw new Error("Tick at least one student."); return api("jamb-candidates", "POST", { studentIds, subjects: [v.s1, v.s2, v.s3], examYear: Number(v.examYear), target: v.target }).then(r => { again(true); return r; }); } }));
    };
    box.append(h("label", { className: "field ws-narrow" }, "Class", klass), body); if (!d.candidates.length) box.open = true;
    return box;
  }

  function results(r, close) {
    const names = r.subjects.map(s => s.name);
    return h("section", { className: "ws-box ws-stack", "aria-label": "Results of " + r.mock.title }, h("h3", { tabIndex: -1 }, r.mock.title), small(when(r.mock.opensAt) + " · " + (r.mock.where === "online" ? "online" : "on School Box computers")),
      r.sat ? stats([["Sat", r.sat], ["Average", r.average, "of 400"], ["Highest", r.highest], ["200 or more", r.over200]]) : h("p", { className: "empty" }, "Nobody you can see has finished yet."),
      ...(r.classes.length ? [...heading("Classes compared"), table([["Class", c => c.className], ["Sat", c => c.sat, { num: 1 }], ["Average", c => c.average, { num: 1 }], ["Highest", c => c.highest, { num: 1 }], ...names.map(n => [n, c => c.subjects.find(s => s.name === n)?.average ?? "–", { num: 1 }])], r.classes, { caption: "Classes compared" }), h("p", { className: "help" }, "Averages are out of 400, and out of 100 for a subject. A class with only a few sittings can swing a lot.")] : []),
      ...(r.weakTopics.length ? [...heading("Topics to teach again"), table([["Topic", t => t.topic], ["Subject", t => t.subject], ["Right", t => t.percent + "%", { num: 1 }], ["Answers", t => t.answers, { num: 1 }]], r.weakTopics, { caption: "Weak topics" })] : []),
      r.students.length ? more("Students (" + r.students.length + ")", table([["Student", s => [h("strong", {}, s.name), small([s.admissionNo, s.className].filter(Boolean).join(" · "))]], ["Score", s => s.done ? s.score + " / " + s.max : "Still writing", { num: 1 }], ["Subjects", s => s.subjects.map(x => x.name + " " + x.score).join(", ")]], r.students, { sort: true, caption: "Students" })) : null,
      r.missed.length ? more((r.mock.phase === "over" ? "Didn't sit it (" : "Not started yet (") + r.missed.length + ")", table([["Student", s => s.name], ["Class", s => s.className || "No class"], ["", s => s.linked ? "" : "No login yet"]], r.missed, { caption: "Not started" })) : null, h("div", { className: "actions" }, button("Close", close)));
  }

  window.GradePathJamb = { tabs };
})();
