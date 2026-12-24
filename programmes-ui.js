/* Programmes and courses, for universities, polytechnics, colleges of education and any school that teaches by course.
   Staff: the Programmes and Courses tabs in School Box online, and the academic names and rules under School setup.
   Students and parents: the Courses tab with registration, results and CGPA. The server checks every action again. */
(function () {
  "use strict";
  const K = window.GradePathKit;
  if (!K) return;
  const { h, api: call, date, tag, button, status, act, form, table, stats, more, heading } = K;
  const plural = (n, one, many = one + "s") => n + " " + (n === 1 ? one : many), units = n => plural(n, "unit");
  const gpa = value => value === null || value === undefined ? "–" : value.toFixed(2);
  const splitList = value => String(value || "").split(",").map(x => x.trim()).filter(Boolean);
  const chosen = {};

  function tabs(ctx) {
    const { school, info } = ctx, can = (...keys) => keys.some(k => info.permissions.includes(k));
    if (info.modulesOff.includes("programmes")) return [];
    if (chosen.school !== school.id) { for (const key of Object.keys(chosen)) delete chosen[key]; chosen.school = school.id; }
    const api = (path, method, data) => call("/schools/" + school.id + "/" + path, method, data);
    return [
      can("programmes.manage", "courses.register", "results.view") && { id: "programmes", label: "Programmes", render: (panel, reload) => renderProgrammes(panel, reload, api, info) },
      { id: "courses", label: "Courses", render: (panel, reload) => renderCourses(panel, reload, api, info) }
    ];
  }

  /* ---------- programmes ---------- */
  const departments = info => [["", "None"], ...info.departments.map(d => [d.id, d.name])];
  const departmentName = (info, id) => info.departments.find(d => d.id === id)?.name || "";

  function programmeForm(info, p, onsubmit) {
    return form({ submit: p ? "Save programme" : "Add programme", keep: Boolean(p), fields: [
      { name: "name", label: "Name", required: true, max: 100, value: p?.name, placeholder: "Computer Science" }, { name: "code", label: "Short code", required: true, max: 12, value: p?.code, placeholder: "CSC" },
      { name: "award", label: "Award", max: 40, value: p?.award, placeholder: "B.Sc." }, { name: "departmentId", label: "Department", type: "select", value: p?.departmentId || "", options: departments(info) },
      { name: "levels", label: "Levels, in order", required: true, max: 220, value: (p?.levels || K.levels(info.kind).map(([v]) => v).filter(v => v !== "OTHER").slice(0, 4)).join(", "), hint: "Separate with commas" },
      { name: "minUnits", label: "Least units a term", type: "number", min: 0, max: 100, value: p?.minUnits ?? "" }, { name: "maxUnits", label: "Most units a term", type: "number", min: 1, max: 100, value: p?.maxUnits ?? "" }],
      onsubmit: v => onsubmit({ ...v, levels: splitList(v.levels) }) });
  }
  function courseForm(info, c, onsubmit) {
    return form({ submit: c ? "Save course" : "Add course", keep: Boolean(c), fields: [{ name: "code", label: "Code", required: true, max: 12, value: c?.code, placeholder: "CSC 101" }, { name: "title", label: "Title", required: true, max: 120, value: c?.title, placeholder: "Introduction to Computing" },
      { name: "units", label: "Credit units", type: "number", required: true, min: 0, max: 30, value: c?.units ?? "" }, { name: "departmentId", label: "Department", type: "select", value: c?.departmentId || "", options: departments(info) }], onsubmit });
  }

  async function renderProgrammes(panel, reload, api, info) {
    const sought = window.GradePathShell.wanted("programmes"); if (sought) chosen.programme = sought.id;
    const data = await api("programmes"), detail = h("div", {}), line = status(), live = data.programmes.filter(p => p.status === "active"), courses = data.courses.filter(c => c.status === "active");
    const show = async id => { chosen.programme = id; detail.replaceChildren(...await programme(await api("programmes/" + id), () => show(id), reload, api, info, courses)); };
    const open = p => button("Open", e => act(line, () => show(p.id), "", e.currentTarget).then(() => detail.scrollIntoView({ block: "nearest" })), "quiet");
    panel.append(h("p", { className: "help" }, "A programme is what a student is admitted to study. Add its courses, then put students on it."), line.el,
      table([["Programme", p => [h("strong", {}, p.name), p.award ? " " + p.award : "", h("span", { className: "help ws-block" }, [p.code, departmentName(info, p.departmentId), p.levels.join(", ")].filter(Boolean).join(" · "))]], ["Students", p => p.students, { num: 1 }], ["", p => [open(p)]]], live, { sort: true, caption: "Programmes", empty: "No programmes yet." }), detail);
    if (data.can.manage) panel.append(more("Add a programme", programmeForm(info, null, v => api("programmes", "POST", v).then(p => { chosen.programme = p.id; return reload(); }))));
    panel.append(...heading("Courses", "Every course your institution teaches. Changing a course's units doesn't change results already published."),
      table([["Code", c => h("strong", {}, c.code)], ["Title", c => c.title], ["Units", c => c.units, { num: 1 }], ["Department", c => departmentName(info, c.departmentId) || "–"]], courses, { record: c => c.id, sort: true, caption: "Courses", empty: "No courses yet." }));
    if (data.can.manage) {
      panel.append(more("Add a course", courseForm(info, null, v => api("courses", "POST", v).then(reload))));
      const mine = data.courses.filter(c => c.canManage), box = h("div", {});
      if (mine.length) {
        const pick = h("select", { onchange: () => { const c = mine.find(x => x.id === pick.value); box.replaceChildren(...(c ? [courseForm(info, c, v => api("courses/" + c.id, "POST", { ...v, status: c.status }).then(reload)),
          button(c.status === "archived" ? "Bring back" : "Archive course", e => act(line, () => api("courses/" + c.id, "POST", { ...c, status: c.status === "archived" ? "active" : "archived" }), "Saved.", e.currentTarget).then(ok => ok && reload()))] : [])); } }, [["", "Choose a course"], ...mine.map(c => [c.id, c.code + " " + c.title + (c.status === "archived" ? " (archived)" : "")])].map(([v, t]) => h("option", { value: v }, t)));
        panel.append(more("Change a course", h("label", { className: "field ws-narrow" }, "Course", pick), box));
      }
      const old = data.programmes.filter(p => p.status === "archived" && p.canManage);
      if (old.length) panel.append(more("Archived programmes", table([["Programme", p => p.name], ["", p => [button("Bring back", e => act(line, () => api("programmes/" + p.id, "POST", { ...p, status: "active" }), "Saved.", e.currentTarget).then(ok => ok && reload()), "quiet")]]], old)));
    }
    if (live.some(p => p.id === chosen.programme)) await show(chosen.programme);
  }

  async function programme(p, again, reload, api, info, courses) {
    const line = status(), record = h("div", {}), base = "programmes/" + p.id, saved = (work, done = "Saved.") => e => act(line, work, done, e.currentTarget).then(ok => ok && again()), levels = p.levels.map(l => [l, l]), terms = info.termNames.map((n, i) => [i + 1, n]);
    const box = h("section", { className: "ws-box", "aria-label": p.name }, h("h3", {}, p.name + (p.award ? ", " + p.award : "")), h("p", { className: "help" }, [p.minUnits !== null ? "At least " + units(p.minUnits) + " a term" : "", p.maxUnits !== null ? "at most " + units(p.maxUnits) : ""].filter(Boolean).join(", ") || "No limit on units a term."), line.el);
    for (const level of p.levels) {
      const list = p.courses.filter(c => c.level === level).sort((a, b) => a.termNumber - b.termNumber || a.code.localeCompare(b.code));
      if (list.length) box.append(h("h4", {}, level), table([["Course", c => [h("strong", {}, c.code), " " + c.title]], ["When", c => info.termNames[c.termNumber - 1]], ["Units", c => c.units, { num: 1 }], ["", c => c.compulsory ? "Compulsory" : "Elective"], p.canManage && ["", c => [button("Take off", saved(() => api(base + "/courses", "POST", { courseId: c.courseId, remove: true })), "quiet")]]].filter(Boolean), list, { caption: level + " courses" }));
    }
    if (!p.courses.length) box.append(h("p", { className: "empty" }, "No courses on this programme yet."));
    if (p.canManage && courses.length) box.append(more("Add or change a course on this programme", form({ submit: "Save", fields: [{ name: "courseId", label: "Course", type: "select", options: courses.map(c => [c.id, c.code + " " + c.title]) }, { name: "level", label: "Level", type: "select", options: levels },
      { name: "termNumber", label: "When", type: "select", options: terms }, { name: "kind", label: "Kind", type: "select", options: [["1", "Compulsory"], ["", "Elective"]] }], onsubmit: v => api(base + "/courses", "POST", { courseId: v.courseId, level: v.level, termNumber: Number(v.termNumber), compulsory: Boolean(v.kind) }).then(again) })));

    const results = info.permissions.includes("results.view");
    box.append(...heading("Students on this programme"), table([["Name", s => s.fullName], ["Number", s => s.admissionNo], ["Level", s => s.level], results && ["", s => [button("Academic record", e => act(line, async () => { record.replaceChildren(recordCard(await api("transcripts/" + s.studentId))); }, "", e.currentTarget).then(() => record.scrollIntoView({ block: "nearest" })), "quiet")]]].filter(Boolean), p.members, { sort: true, caption: "Students on this programme", empty: "Nobody yet." }), record);
    if (p.canPlace) {
      const { students } = await api("students"), left = students.filter(s => !p.members.some(m => m.studentId === s.id)), names = list => list.map(s => [s.studentId || s.id, s.fullName + " · " + s.admissionNo + (s.level ? " · " + s.level : "")]);
      if (left.length) box.append(more("Put students on this programme", h("p", { className: "help" }, "A student already on another programme moves to this one. Their published results stay on their record."), form({ submit: "Put on programme", done: r => plural(r.placed, "student") + " added.", fields: [{ name: "studentIds", label: "Students", type: "select", multiple: true, required: true, options: names(left) }, { name: "level", label: "Level", type: "select", options: levels }], onsubmit: async v => { const r = await api(base + "/students", "POST", v); await reload(); return r; } })));
      if (p.members.length) box.append(more("Move students to another level, or finish", form({ submit: "Move students", fields: [{ name: "studentIds", label: "Students", type: "select", multiple: true, required: true, options: names(p.members) },
        { name: "to", label: "Move to", type: "select", options: [...levels, ["completed", "Completed the programme"], ["withdrawn", "Left the programme"]] }], onsubmit: v => api(base + "/advance", "POST", { studentIds: v.studentIds, ...(p.levels.includes(v.to) ? { level: v.to } : { outcome: v.to }) }).then(reload) })),
        info.currentTerm ? more("Register a whole level for its compulsory courses", h("p", { className: "help" }, "For " + info.currentTerm.name + ", " + info.currentTerm.sessionName + ". The courses must already be running this term, under Courses."), form({ submit: "Register them", keep: true, done: r => plural(r.registered, "registration") + " added for " + plural(r.students, "student") + ".", fields: [{ name: "level", label: "Level", type: "select", options: levels }], onsubmit: v => api(base + "/register", "POST", v) })) : null);
    }
    if (p.canManage) box.append(more("Programme details", programmeForm(info, p, v => api(base, "POST", { ...v, status: p.status }).then(reload)), p.members.length ? null : button("Archive programme", e => act(line, () => api(base, "POST", { ...p, status: "archived" }), "Archived.", e.currentTarget).then(ok => ok && reload()))));
    return [box];
  }

  /* ---------- courses this term ---------- */
  async function renderCourses(panel, reload, api, info) {
    const all = info.sessions.flatMap(s => s.terms.map(t => ({ id: t.id, name: t.name + ", " + s.name, current: t.isCurrent })));
    if (!all.length) { panel.append(h("p", { className: "empty" }, "Add the academic year and its terms under Year and terms first.")); return; }
    if (!all.some(t => t.id === chosen.term)) chosen.term = (all.find(t => t.current) || all.at(-1)).id;
    const data = await api("offerings?termId=" + chosen.term), line = status(), sheet = h("div", {}), manage = info.permissions.includes("programmes.manage"), many = info.campuses.filter(c => c.status === "active");
    const pick = h("select", { onchange: () => { chosen.term = pick.value; chosen.course = ""; reload(); } }, all.map(t => h("option", { value: t.id, selected: t.id === chosen.term }, t.name + (t.current ? " (current)" : ""))));
    const show = async id => { chosen.course = id; sheet.replaceChildren(await courseSheet(await api("offerings/" + id), () => show(id), reload, api, info)); };
    const mine = data.offerings.filter(o => o.can.mine), staff = [["", "No one yet"], ...info.staff.map(s => [s.userId, s.name || s.email || "Staff member"])];
    const opens = o => o.can.view || o.can.register || o.can.manage, columns = [["Course", o => [h("strong", {}, o.code), " " + o.title, many.length > 1 ? h("span", { className: "help ws-block" }, o.campus) : ""]], ["Units", o => o.units, { num: 1 }], ["Lecturer", o => o.lecturer || "–"], ["Students", o => o.students ?? "–", { num: 1 }], ["Results", o => tag(o.status === "open" ? "not published" : o.status, o.status === "published" ? "accent" : undefined)],
      ["", o => opens(o) ? [button("Open", e => act(line, () => show(o.id), "", e.currentTarget).then(() => sheet.scrollIntoView({ block: "nearest" })), "quiet")] : ""]];
    panel.append(h("label", { className: "field ws-narrow" }, "Term", pick), h("p", { className: "help" }, data.window ? "Students can choose their courses from " + date(data.window.opensOn) + " to " + date(data.window.closesOn) + "." : "Students can't choose their own courses this term yet."), line.el,
      mine.length ? [...heading("Courses you teach"), table(columns, mine, { caption: "Courses you teach" }), ...heading("All courses this term")] : null, table(columns, data.offerings, { record: o => o.id, sort: true, caption: "Courses this term", empty: "No courses are running this term yet." }), sheet);
    if (info.wide.includes("courses.register")) panel.append(more("When students can register", form({ submit: "Save dates", keep: true, fields: [{ name: "opensOn", label: "Opens", type: "date", required: true, value: data.window?.opensOn }, { name: "closesOn", label: "Closes", type: "date", required: true, value: data.window?.closesOn }], onsubmit: v => api("registration", "POST", { ...v, termId: chosen.term }).then(reload) })));
    if (manage) {
      const campus = many.length > 1 ? [{ name: "campusId", label: "Campus", type: "select", options: many.map(c => [c.id, c.name]) }] : [], { courses } = await api("programmes");
      panel.append(more("Start courses this term", h("p", { className: "help" }, "Starts every course your programmes take in this part of the year and that isn't running yet."), form({ submit: "Start all planned courses", keep: true, done: r => r.opened ? plural(r.opened, "course") + " started." : "Every planned course is already running.", fields: campus, onsubmit: async v => { const r = await api("offerings", "POST", { ...v, planned: true, termId: chosen.term }); if (r.opened) setTimeout(reload, 900); return r; } }),
        form({ submit: "Start one course", fields: [{ name: "courseId", label: "Course", type: "select", options: courses.filter(c => c.status === "active" && c.canManage).map(c => [c.id, c.code + " " + c.title]) }, { name: "lecturerId", label: "Lecturer", type: "select", options: staff }, ...campus], onsubmit: v => api("offerings", "POST", { ...v, termId: chosen.term }).then(o => { chosen.course = o.id; return reload(); }) })));
    }
    const sought = window.GradePathShell.wanted("courses");
    if (sought) { const o = data.offerings.find(x => x.courseId === sought.id); if (!o) line.say(sought.title + " isn't running this term."); else if (opens(o)) chosen.course = o.id; }
    if (data.offerings.some(o => o.id === chosen.course && opens(o))) await show(chosen.course);
  }

  async function courseSheet(o, again, reload, api, info) {
    const line = status(), base = "offerings/" + o.id, box = h("section", { className: "ws-box", "aria-label": o.code }, h("h3", {}, o.code + " " + o.title), h("p", { className: "help" }, [o.term, units(o.units), o.lecturer || "No lecturer yet", info.campuses.length > 1 ? o.campus : ""].filter(Boolean).join(" · ")), line.el);
    const inputs = [], total = s => { const mine = inputs.filter(i => i.dataset.student === s.studentId && i.value !== ""); return mine.length ? Math.round(mine.reduce((sum, i) => sum + Number(i.value), 0) * 100) / 100 : "–"; };
    const mark = (s, c) => {
      if (!o.canEdit || !o.ready) return s.scores[c.id] ?? "–";
      const input = h("input", { type: "number", min: 0, max: c.maxScore, step: 0.01, inputMode: "decimal", value: s.scores[c.id] ?? "", "aria-label": c.name + " for " + s.fullName, oninput: () => { box.querySelector('[data-total="' + s.studentId + '"]').textContent = total(s); } });
      Object.assign(input.dataset, { student: s.studentId, component: c.id, saved: s.scores[c.id] ?? "" }); inputs.push(input);
      return input;
    };
    const sum = s => { const list = Object.values(s.scores); return list.length ? Math.round(list.reduce((a, b) => a + b, 0) * 100) / 100 : "–"; };
    const published = o.status === "published";
    if (o.can.view && !o.ready) box.append(h("p", { className: "notice" }, "Set how courses are marked under Assessment and grades (adding up to 100) before entering marks."));
    box.append(table([["Student", s => [s.fullName, h("span", { className: "help ws-block" }, s.admissionNo)]], ...(o.can.view ? o.components.map(c => [c.name + " (" + c.maxScore + ")", s => mark(s, c), { num: 1 }]) : []), o.can.view && ["Total", s => published ? s.result?.total ?? "–" : h("span", { "data-total": s.studentId }, String(sum(s))), { num: 1 }], published && o.can.view && ["Grade", s => s.result?.grade || "–"], published && o.can.view && ["Points", s => s.result?.points ?? "–", { num: 1 }],
      o.can.register && o.status === "open" && !o.approval && ["", s => [button("Take off", e => window.confirm("Take " + s.fullName + " off " + o.code + "? Any marks stop counting.") && act(line, () => api(base + "/students", "POST", { studentIds: [s.studentId], remove: true }), "Taken off.", e.currentTarget).then(ok => ok && again()), "quiet")]]].filter(Boolean), o.students, { caption: "Students taking " + o.code, empty: "Nobody is registered yet." }));
    if (o.approval) box.append(h("p", { className: "notice" }, window.GradePathApprovals.stateText(o.approval) + ". " + (published ? "" : "Marks and registrations can't change unless they are sent back, under Approvals.")));
    if (inputs.length) box.append(h("div", { className: "actions" }, button("Save marks", e => act(line, async () => {
      const changed = inputs.filter(i => i.value !== i.dataset.saved), bad = inputs.find(i => !i.checkValidity());
      if (bad) { bad.focus(); throw new Error("Check the highlighted mark: it must be from 0 to " + bad.max + "."); }
      if (!changed.length) return "No changes to save.";
      const r = await api(base + "/scores", "POST", { entries: changed.map(i => ({ studentId: i.dataset.student, componentId: i.dataset.component, score: i.value === "" ? null : Number(i.value) })) });
      for (const i of changed) i.dataset.saved = i.value;
      return plural(r.saved, "mark") + " saved" + (r.cleared ? ", " + r.cleared + " cleared" : "") + ".";
    }, text => text, e.currentTarget), "primary"),
      o.needsApproval ? button("Submit for approval", e => act(line, () => {
        if (inputs.some(i => i.value !== i.dataset.saved)) throw new Error("Save the marks you typed first.");
        return window.GradePathApprovals.submit(b => api("approvals", "POST", b), { offeringId: o.id }, o.code);
      }, x => x === true ? "" : "Submitted.", e.currentTarget).then(x => x && x !== true && reload())) : null));

    const move = (state, done, ask) => async e => {
      if (inputs.some(i => i.value !== i.dataset.saved)) { line.say("Save the marks you typed first.", "error"); return; }
      if (ask && !window.confirm(ask)) return;
      const trigger = e.currentTarget, blank = o.students.filter(s => !Object.keys(s.scores).length).length; let missing;
      if (state === "published" && blank) { if (!window.confirm(plural(blank, "student has", "students have") + " no marks. Publish anyway and give them 0?")) return; missing = "fail"; }
      if (await act(line, () => api(base + "/status", "POST", { status: state, missing }), done, trigger)) reload();
    };
    if (o.can.publish) box.append(h("div", { className: "actions" }, o.status !== "published" && (!o.needsApproval || o.approval?.status === "approved") ? button("Publish results", move("published", "Published.", "Publish " + o.code + "? Students see their results straight away."), o.canEdit ? "" : "primary") : null, o.status === "open" ? button("Lock marks", move("locked", "Locked.")) : null,
      o.status !== "open" ? button("Reopen", move("open", "Reopened.", published ? "Reopen " + o.code + "? Students stop seeing these results until you publish again." : "")) : null));
    if (o.can.manage) box.append(more("Change the lecturer", form({ submit: "Save lecturer", keep: true, fields: [{ name: "lecturerId", label: "Lecturer", type: "select", value: o.lecturerId || "", options: [["", "No one yet"], ...info.staff.map(s => [s.userId, s.name || s.email || "Staff member"])] }], onsubmit: v => api(base, "POST", v).then(reload) })));
    if (o.can.register && o.status === "open" && !o.approval) {
      const { students } = await api("students"), left = students.filter(s => !o.students.some(x => x.studentId === s.id));
      if (left.length) box.append(more("Register students", form({ submit: "Register", fields: [{ name: "studentIds", label: "Students", type: "select", multiple: true, required: true, options: left.map(s => [s.id, s.fullName + " · " + s.admissionNo]) }], onsubmit: v => api(base + "/students", "POST", v).then(again) })));
    }
    return box;
  }

  /* ---------- an academic record: the same for staff, the student and a parent ---------- */
  function recordParts(r) {
    const p = r.programme;
    return [stats([["CGPA", gpa(r.cgpa), r.cgpa === null ? "No published results yet" : "out of " + gpa(r.scale)], r.award && ["Class", r.award, p?.completed ? "" : "if results stay like this"], ["Units passed", r.passedUnits], p && ["Level", p.completed ? "Completed" : p.level, [p.name, p.award].filter(Boolean).join(", ")]]),
      ...r.terms.flatMap(t => [h("h4", {}, t.name), table([["Course", c => [h("strong", {}, c.code), " " + c.title]], ["Units", c => c.units, { num: 1 }], ["Mark", c => c.total, { num: 1 }], ["Grade", c => c.grade], ["Points", c => c.points, { num: 1 }]], t.results, { caption: t.name }), h("p", { className: "help" }, "GPA " + gpa(t.gpa) + " · CGPA so far " + gpa(t.cgpa) + " · " + units(t.units))]),
      r.outstanding.length ? h("p", { className: "notice" }, "Compulsory courses still to pass: " + r.outstanding.map(c => c.code + " (" + c.level + ")").join(", ") + ".") : null,
      r.repeatRule !== "all" && r.terms.length ? h("p", { className: "help" }, r.repeatRule === "latest" ? "When a course is repeated, only the latest result counts towards the CGPA." : "When a course is repeated, only the best result counts towards the CGPA.") : null].filter(Boolean);
  }
  function recordCard(r) {
    const box = h("section", { className: "ac-card", "aria-label": "Academic record of " + r.student.fullName }, h("h3", {}, r.school), h("p", {}, r.student.fullName + " · " + r.student.admissionNo), ...recordParts(r));
    box.append(h("div", { className: "actions ac-no-print" }, button("Print", () => { box.classList.add("ac-print-target"); document.body.classList.add("ac-printing"); window.addEventListener("afterprint", () => { document.body.classList.remove("ac-printing"); box.classList.remove("ac-print-target"); }, { once: true }); window.print(); })));
    return box;
  }

  /* The Courses tab in My school, and on a child's page. choose(offeringIds) is given only to the student. */
  function studentPart(panel, r, choose, reload) {
    const g = r.registration;
    if (!r.programme && !r.terms.length && !g?.courses.length) { panel.append(h("p", { className: "empty" }, "The school hasn't put this student on a programme yet.")); return; }
    if (g) {
      const taking = g.courses.filter(c => c.registered), line = status(), total = h("strong", {}), boxes = [], most = r.programme?.maxUnits, least = r.programme?.minUnits;
      panel.append(...heading("Courses for " + g.term, g.open ? "Choose your courses by " + date(g.window.closesOn) + "." : g.window ? "Registration " + (g.window.opensOn > K.today() ? "opens on " + date(g.window.opensOn) : "closed on " + date(g.window.closesOn)) + "." : "The school registers you, or opens registration here."));
      const about = c => [c.compulsory ? "Compulsory" : c.fixed ? "Added by the school" : "Elective", c.carryOver ? "from an earlier level" : ""].filter(Boolean).join(", ");
      if (g.open && choose && g.courses.length) {
        const count = () => { const n = g.courses.reduce((sum, c, i) => sum + (boxes[i].checked ? c.units : 0), 0); total.textContent = units(n) + (most !== null && n > most ? ", over your limit of " + most : least !== null && n < least ? ", under your minimum of " + least : ""); };
        panel.append(h("fieldset", { className: "ws-ticks" }, h("legend", {}, "Courses you can take"), g.courses.map((c, i) => { boxes[i] = h("input", { type: "checkbox", checked: c.registered, disabled: c.fixed, onchange: count }); return h("label", { className: "ws-check" }, boxes[i], h("span", {}, h("strong", {}, c.code), " " + c.title, h("span", { className: "help ws-block" }, units(c.units) + " · " + about(c)))); })),
          h("p", { "aria-live": "polite" }, "Your total: ", total), h("div", { className: "actions" }, button("Save my courses", e => act(line, () => choose(g.courses.filter((c, i) => boxes[i].checked).map(c => c.offeringId)), x => "Saved: " + units(x.units) + "." + (x.belowMinimum !== null ? " Your programme needs at least " + x.belowMinimum + "." : ""), e.currentTarget).then(ok => ok && setTimeout(reload, 1500)), "primary")), line.el);
        count();
      } else panel.append(table([["Course", c => [h("strong", {}, c.code), " " + c.title]], ["Units", c => c.units, { num: 1 }], ["", about]], taking, { caption: "Registered courses", empty: "No courses registered yet." }));
    }
    panel.append(...heading("Results", "Only results the school has published appear here."), ...recordParts(r));
  }

  /* ---------- academic names and rules (School setup) ---------- */
  async function settingsPart(api, refresh) {
    const s = await api("academic-settings"), awards = s.awards.map(a => a.name + " = " + a.min).join("\n");
    return [...heading("Academic names and rules", "Term names appear on report cards, bills and timetables. Leave a name empty to use the usual one."), form({ submit: "Save names and rules", keep: true, fields: [
      ...[0, 1, 2].map(i => ({ name: "term" + i, label: ["First", "Second", "Third"][i] + " part of the year", max: 30, value: s.customTermNames ? s.termNames[i] : "", placeholder: s.customTermNames ? "" : s.termNames[i] })),
      { name: "headTitle", label: "Title of the head", max: 40, value: s.headTitle, hint: "On report cards: Principal, Head teacher, Rector, Provost" },
      { name: "repeatRule", label: "When a course is repeated, the CGPA counts", type: "select", value: s.repeatRule, options: [["all", "Every attempt"], ["latest", "Only the latest attempt"], ["best", "Only the best attempt"]] },
      { name: "awards", label: "Award classes by lowest CGPA", type: "textarea", rows: 5, max: 600, wide: true, value: awards, hint: "One on each line, like First class = 4.5. Check these against your own handbook. Empty goes back to GradePath's usual ones." }],
      onsubmit: v => {
        const lines = v.awards.split("\n").map(x => x.trim()).filter(Boolean).map(x => { const at = x.lastIndexOf("="); if (at < 1 || !x.slice(at + 1).trim()) throw new Error("Write each award like First class = 4.5."); return { name: x.slice(0, at).trim(), min: Number(x.slice(at + 1)) }; });
        const names = [v.term0, v.term1, v.term2].map(n => n.trim());
        return api("academic-settings", "POST", { termNames: names.some(Boolean) ? names : [], headTitle: v.headTitle.trim(), repeatRule: v.repeatRule, awards: v.awards.trim() === awards && !s.customAwards ? [] : lines }).then(refresh);
      } })];
  }

  window.GradePathProgrammes = { tabs, studentPart, settingsPart };
})();
