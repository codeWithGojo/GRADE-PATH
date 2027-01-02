/* University mode's own pages: courses, timetable, assignments, carryovers and progress, kept by the student in their workspace.
   Nothing here needs an institution on School Box; what an institution shares is on My institution (student-ui.js). */
(function () {
  "use strict";
  const GP = window.GP, Kit = window.GradePathKit, host = document.getElementById("courses-body");
  if (!GP || !Kit || !host) return;
  const { C, state } = GP, { h, button, form, table, stats, more, heading, tag, status } = Kit;
  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], PARTS = [["1", "First semester"], ["2", "Second semester"], ["3", "Third semester"]];
  const LEVELS = [["", "Choose"], ...C.universityLevels.map(level => [level, /^\d/.test(level) ? level + " level" : level])], KINDS = [["core", "Core"], ["required", "Required"], ["elective", "Elective"]];
  const uni = () => state.university, term = () => uni().terms.find(t => t.id === uni().current), units = n => n + (n === 1 ? " unit" : " units");
  const gpa = value => value === null ? "–" : value.toFixed(2), small = text => h("span", { className: "help ws-block" }, text), today = () => C.localDay(), weekday = () => (new Date().getDay() + 6) % 7 + 1;
  let tabs = null, flash = "", drawn = false;

  /* Every change is saved the way the rest of the workspace is. */
  function save(message) {
    if (!GP.commit()) throw new Error("This browser couldn't save the change. Free some space, or download a backup in Settings.");
    flash = message || ""; tabs?.reload(); return true;
  }
  const said = panel => { if (!flash) return; const line = status(); line.say(flash, "success"); flash = ""; panel.append(line.el);
    setTimeout(() => { const at = line.el.getBoundingClientRect(); if (line.el.isConnected && (at.top < 80 || at.bottom > innerHeight - 80)) line.el.scrollIntoView({ block: "center" }); }); }; // the form they used may be far below
  const remove = (question, work, message) => () => { if (window.confirm(question)) { work(); try { save(message); } catch (error) { GP.notify(error.message); } } };
  const courseOptions = t => t.courses.map(c => [c.code, c.code + (c.title ? " · " + c.title : "")]);
  const noCourses = () => h("p", { className: "empty" }, "Add this semester's courses first, under This semester.");
  const schoolYear = () => { const d = new Date(), y = d.getFullYear() - (d.getMonth() < 8 ? 1 : 0); return y + "/" + (y + 1); };

  function semesterForm(label) {
    const last = uni().terms.at(-1);
    return form({ submit: label, done: "", fields: [{ name: "session", label: "Session", required: true, max: 9, value: last?.session || schoolYear(), placeholder: "2026/2027", hint: "Two years with a slash" },
      { name: "part", label: "Semester", type: "select", options: PARTS, value: last ? String(Math.min(3, last.part + 1)) : "1" }, { name: "level", label: "Level", type: "select", options: LEVELS, value: last?.level || uni().profile.level },
      { name: "limit", label: "Most units you may register", type: "number", min: 1, max: 60, value: last?.limit || 24, required: true, hint: "Your department sets this" }],
      onsubmit: async v => {
        const years = /^(\d{4})\/(\d{4})$/.exec(v.session.trim());
        if (!years || Number(years[2]) !== Number(years[1]) + 1) throw new Error("Write the session like 2026/2027.");
        if (uni().terms.length >= 30) throw new Error("You can keep up to 30 semesters. Remove an old one first.");
        const made = { id: C.id(), session: v.session.trim(), part: Number(v.part), level: v.level, limit: Number(v.limit), semester: "", courses: [] };
        if (uni().terms.some(t => t.session === made.session && t.part === made.part)) throw new Error("You already have that semester. Choose it at the top.");
        uni().terms.push(made); uni().current = made.id; save(C.termName(made) + " is open. Add your courses.");
      } });
  }
  function choose(panel) {
    if (uni().terms.length < 2) return;
    panel.append(h("label", { className: "field ws-narrow" }, "Semester", h("select", { onchange: event => { uni().current = event.target.value; GP.commit(); tabs.reload(); } }, uni().terms.map(t => h("option", { value: t.id, selected: t.id === uni().current }, C.termName(t) + (t.semester ? " (finished)" : ""))).reverse())));
  }
  const needTerm = panel => { if (term()) return false; panel.append(...heading("Start your first semester", "You can add earlier semesters' results in Grades and targets."), semesterForm("Start semester")); return true; };

  /* ---------- this semester ---------- */
  function semesterTab(panel) {
    said(panel); if (needTerm(panel)) return;
    choose(panel);
    const t = term(), total = C.termUnits(t), graded = state.semesters.find(s => s.id === t.semester);
    panel.append(...heading(C.termName(t)), stats([["Courses", t.courses.length], ["Units", total + " of " + t.limit], ["Carryovers", t.courses.filter(c => c.carryover).length], graded && ["GPA", gpa(C.summarize(graded.courses, state.points).gpa)]]));
    panel.append(h("div", { className: "actions" }, button("See the course roadmap", () => GP.go("roadmap"))));
    if (total > t.limit) panel.append(h("p", { className: "notice" }, "You've registered " + units(total - t.limit) + " more than your limit of " + t.limit + ". Check with your department before you submit your form."));
    panel.append(table([["Course", c => [h("strong", {}, c.code), small([c.title, KINDS.find(([k]) => k === c.kind)[1]].filter(Boolean).join(" · ")), c.carryover ? tag("Carryover", "warn") : null, window.GradePathStudy ? h("div", { className: "st-tools" }, window.GradePathStudy.notesButton(c.code), button("Past questions", () => GP.open("past", { course: c.code }), "quiet")) : null].filter(Boolean)], ["Units", c => c.units, { num: true }],
      ["", c => graded ? [] : [button("Edit", () => { add.open = true; Object.assign(add.fields.code, { value: c.code }); add.fields.title.value = c.title; add.fields.units.value = c.units; add.fields.kind.value = c.kind; add.fields.carryover.checked = c.carryover; add.scrollIntoView({ block: "center" }); add.fields.title.focus({ preventScroll: true }); }, "quiet"),
        button("Remove", remove("Remove " + c.code + " from this semester? Its classes on your timetable go too.", () => { t.courses = t.courses.filter(x => x !== c); uni().timetable = uni().timetable.filter(s => s.term !== t.id || s.code !== c.code); }, c.code + " removed."), "quiet")]]], t.courses, { caption: "Registered courses", empty: "No courses yet. Add the ones on your registration form." }));
    let add = null;
    if (!graded) {
      const f = form({ submit: "Save course", done: "", fields: [{ name: "code", label: "Course code", required: true, max: 24, placeholder: "CSC 301" }, { name: "title", label: "Course title (optional)", max: 80, placeholder: "Operating Systems" }, { name: "units", label: "Credit units", type: "number", min: 1, max: 60, step: 1, required: true, value: 3 }, { name: "kind", label: "Kind", type: "select", options: KINDS, value: "core" }, { name: "carryover", label: "This is a carryover", type: "checkbox" }],
        onsubmit: async v => {
          const course = C.universityCourse({ ...v, units: Number(v.units) }); if (!course) throw new Error("Enter a course code, and units as a whole number.");
          const at = t.courses.findIndex(c => c.code === course.code); if (at < 0 && t.courses.length >= 30) throw new Error("A semester holds up to 30 courses.");
          if (at < 0) t.courses.push(course); else t.courses[at] = course;
          save(course.code + (at < 0 ? " added." : " updated."));
        } });
      add = more("Add a course", h("p", { className: "help" }, "Use a code that's already in the list to change that course."), f); add.fields = f.inputs; if (!t.courses.length) add.open = true;
      panel.append(add);
    }
    if (t.courses.length) panel.append(more(graded ? "Correct this semester's grades" : "Enter grades and finish this semester", h("p", { className: "help" }, "The grades go to Grades and targets, and your CGPA is worked out again."),
      form({ submit: graded ? "Save grades" : "Finish semester", done: "", fields: t.courses.map(c => ({ name: "g-" + c.code, label: c.code + " (" + units(c.units) + ")", type: "select", required: true, options: [["", "Choose a grade"], ...C.letters.map(g => [g, g + " · " + state.points[g] + (state.points[g] === 1 ? " point" : " points")])], value: graded?.courses.find(x => x.code === c.code)?.grade || "" })),
        onsubmit: async v => { const made = C.gradeTerm(state, t.id, Object.fromEntries(t.courses.map(c => [c.code, v["g-" + c.code]]))); save("Saved. GPA " + gpa(C.summarize(made.courses, state.points).gpa) + ", CGPA " + gpa(C.overall(state).gpa) + "."); } })));
    panel.append(more("Start another semester", semesterForm("Start semester")), more("Remove this semester", h("p", { className: "help" }, "Its course list, timetable and assignments are deleted. Grades you've already saved stay in Grades and targets."),
      button("Remove " + C.termName(t), remove("Remove " + C.termName(t) + ", with its timetable and assignments?", () => { uni().terms = uni().terms.filter(x => x !== t); uni().timetable = uni().timetable.filter(s => s.term !== t.id); uni().assignments = uni().assignments.filter(a => a.term !== t.id); uni().current = uni().terms.at(-1)?.id || ""; }, "Semester removed."))));
  }

  /* ---------- timetable ---------- */
  const slots = (t, day) => uni().timetable.filter(s => s.term === t.id && s.day === day).sort((a, b) => a.start.localeCompare(b.start));
  function timetableTab(panel) {
    said(panel); if (needTerm(panel)) return; choose(panel);
    const t = term(); if (!t.courses.length) { panel.append(noCourses()); return; }
    const clash = s => slots(t, s.day).some(o => o.id !== s.id && o.start < s.end && s.start < o.end), list = DAYS.map((name, i) => [name, slots(t, i + 1)]).filter(([, l]) => l.length);
    if (list.some(([, l]) => l.some(clash))) panel.append(h("p", { className: "notice" }, "Some classes are at the same time. They're marked Clash below."));
    panel.append(...(list.length ? list.flatMap(([name, l]) => [h("h3", {}, name), table([["Time", s => s.start + " to " + s.end], ["Course", s => [h("strong", {}, s.code), s.place ? small(s.place) : null, clash(s) ? tag("Clash", "warn") : null].filter(Boolean)], ["", s => [button("Remove", remove("Remove this " + s.code + " class?", () => { uni().timetable = uni().timetable.filter(x => x !== s); }, "Class removed."), "quiet")]]], l, { caption: name })]) : [h("p", { className: "empty" }, "No classes yet. Add your first one below.")]));
    const f = more("Add a class", form({ submit: "Add class", done: "", fields: [{ name: "code", label: "Course", type: "select", options: courseOptions(t), required: true }, { name: "day", label: "Day", type: "select", options: DAYS.map((d, i) => [String(i + 1), d]), value: "1" }, { name: "start", label: "Starts", type: "time", required: true }, { name: "end", label: "Ends", type: "time", required: true }, { name: "place", label: "Place (optional)", max: 60, placeholder: "LT 2" }],
      onsubmit: async v => { if (v.end <= v.start) throw new Error("The class must end after it starts."); if (uni().timetable.length >= 120) throw new Error("Your timetable is full. Remove old classes first."); uni().timetable.push({ id: C.id(), term: t.id, code: v.code, day: Number(v.day), start: v.start, end: v.end, place: v.place.trim() }); save("Class added."); } }));
    if (!list.length) f.open = true; panel.append(f);
  }

  /* ---------- assignments ---------- */
  function assignmentsTab(panel) {
    said(panel); if (needTerm(panel)) return; choose(panel);
    const t = term(); if (!t.courses.length) { panel.append(noCourses()); return; }
    const mine = uni().assignments.filter(a => a.term === t.id), open = mine.filter(a => !a.done).sort((a, b) => (a.due || "9").localeCompare(b.due || "9")), done = mine.filter(a => a.done).sort((a, b) => b.done.localeCompare(a.done));
    const due = a => !a.due ? "No date" : [C.dateText(a.due), a.due < today() ? tag("Late", "bad") : a.due === today() ? tag("Today", "warn") : null].filter(Boolean), drop = a => button("Remove", remove("Remove “" + a.title + "”?", () => { uni().assignments = uni().assignments.filter(x => x !== a); }, "Assignment removed."), "quiet"), what = a => [h("strong", {}, a.title), small(a.code)];
    panel.append(table([["Assignment", what], ["Due", due], ["", a => [button("Mark as done", () => { a.done = today(); try { save("“" + a.title + "” is done."); } catch (error) { GP.notify(error.message); } }), drop(a)]]], open, { caption: "To do", empty: "Nothing to hand in." }));
    const f = more("Add an assignment", form({ submit: "Add assignment", done: "", fields: [{ name: "title", label: "Assignment", required: true, max: 120 }, { name: "code", label: "Course", type: "select", options: courseOptions(t), required: true }, { name: "due", label: "Due date (optional)", type: "date" }],
      onsubmit: async v => { if (uni().assignments.length >= 300) throw new Error("You can keep up to 300 assignments. Remove old ones first."); uni().assignments.push({ id: C.id(), term: t.id, code: v.code, title: v.title.trim(), due: v.due, done: "", score: null, outOf: null }); save("Added. It's on your study calendar too."); } }));
    if (!mine.length) f.open = true; panel.append(f);
    if (done.length) panel.append(more("Done (" + done.length + ")", table([["Assignment", what], ["Score", a => a.score === null ? "–" : a.score + " / " + a.outOf], ["", a => [button("Not done", () => { a.done = ""; try { save(""); } catch (error) { GP.notify(error.message); } }, "quiet"), drop(a)]]], done, { caption: "Done" }),
      form({ submit: "Save score", done: "", fields: [{ name: "id", label: "Add a score to", type: "select", options: done.map(a => [a.id, a.code + " · " + a.title]) }, { name: "score", label: "Score", type: "number", min: 0, max: 1000, step: "any", required: true }, { name: "outOf", label: "Out of", type: "number", min: 1, max: 1000, step: "any", required: true, value: 20 }],
        onsubmit: async v => { const a = uni().assignments.find(x => x.id === v.id); if (Number(v.score) > Number(v.outOf)) throw new Error("The score can't be more than " + v.outOf + "."); Object.assign(a, { score: Number(v.score), outOf: Number(v.outOf) }); save("Score saved."); } })));
  }

  /* ---------- carryovers ---------- */
  function carryoverTab(panel) {
    said(panel);
    const list = C.carryovers(state), t = term(), can = t && !t.semester;
    panel.append(h("p", { className: "help" }, "Courses you've saved with a grade worth no points and haven't passed since. Some institutions set a different pass mark, so check your handbook."),
      table([["Course", c => [h("strong", {}, c.code), c.title ? small(c.title) : null]], ["Units", c => c.units, { num: true }], ["Failed", c => c.failed === 1 ? "Once" : c.failed + " times"], ["Last taken", c => c.last],
        ["", c => c.registered ? [tag("Registered", "good")] : can ? [button("Register again", () => { const at = t.courses.findIndex(x => x.code === c.code); if (at < 0) t.courses.push({ code: c.code, title: c.title, units: c.units, kind: "core", carryover: true }); else t.courses[at].carryover = true; try { save(c.code + " added to " + C.termName(t) + "."); } catch (error) { GP.notify(error.message); } })] : []]], list, { caption: "Carryovers", empty: state.semesters.length ? "No carryovers. Every course with a saved grade has been passed." : "Save a semester's grades and any carryovers show here." }));
    if (list.length && !can) panel.append(h("p", { className: "help" }, "Start your next semester under This semester to register these again."));
  }

  /* ---------- progress ---------- */
  function progressTab(panel) {
    const all = C.overall(state), line = C.timeline(state), areas = C.courseAreas(state), passed = C.eligibleCourses(state.semesters, state.replace).filter(c => state.points[c.grade] > 0).reduce((n, c) => n + c.units, 0);
    const topics = new Map(); for (const a of state.attempts) { if (/^(Mistake review|Due for review|Bookmarks)$|Mixed practice$/.test(a.topic)) continue; const k = [a.course, a.topic].filter(Boolean).join(" · "); const x = topics.get(k) || { name: k, correct: 0, total: 0 }; x.correct += a.correct; x.total += a.total; topics.set(k, x); }
    const weak = [...topics.values()].filter(x => x.total >= 5 && x.correct / x.total < .65).sort((a, b) => a.correct / a.total - b.correct / b.total).slice(0, 8), marked = uni().assignments.filter(a => a.score !== null);
    const percent = (a, b) => Math.round(100 * a / b) + "%";
    panel.append(stats([["CGPA", all.units ? gpa(all.gpa) + " / " + state.scale : "–"], ["Units passed", passed], ["Carryovers", C.carryovers(state).length], marked.length && ["Assignments", percent(marked.reduce((n, a) => n + a.score / a.outOf, 0), marked.length), "average of " + marked.length]]),
      ...heading("Course areas, weakest first", "Courses that share a code, such as every MTH course."), table([["Area", a => h("strong", {}, a.area)], ["Average", a => gpa(a.gpa) + " / " + state.scale, { num: true }], ["Courses", a => a.courses, { num: true }], ["Units", a => a.units, { num: true }]], areas, { caption: "Course areas", empty: "Save grades with course codes to compare areas." }),
      ...heading("Topics to revise", "From your practice sets: at least 5 questions, under 65% right."), table([["Topic", x => x.name], ["Right", x => x.correct + " of " + x.total, { num: true }], ["Score", x => percent(x.correct, x.total), { num: true }]], weak, { caption: "Topics to revise", empty: state.attempts.length ? "No weak topics so far. Practise one topic at a time to compare them." : "Do a practice set and weak topics show here." }),
      ...heading("Semester by semester"), table([["Semester", x => x.name], ["GPA", x => gpa(x.semester.gpa), { num: true }], ["CGPA", x => gpa(x.cumulative.gpa), { num: true }], ["Units", x => x.semester.units, { num: true }]], line, { caption: "Semesters", empty: "No results saved yet." }),
      h("div", { className: "actions" }, h("a", { className: "button", href: "#grades" }, "Open grades and targets"), h("a", { className: "button", href: "#practice" }, "Practise")));
  }

  /* ---------- institution ---------- */
  function aboutTab(panel) {
    said(panel);
    const p = uni().profile;
    panel.append(h("p", { className: "help" }, "Only you see this. Your institution doesn't have to use GradePath."), form({ submit: "Save", keep: true, done: "", fields: [{ name: "institution", label: "University, polytechnic or college", max: 90, value: p.institution }, { name: "faculty", label: "Faculty or school", max: 80, value: p.faculty }, { name: "department", label: "Department", max: 80, value: p.department }, { name: "programme", label: "Programme", max: 90, value: p.programme, placeholder: "B.Sc. Computer Science" }, { name: "level", label: "Level", type: "select", options: LEVELS, value: p.level }],
      onsubmit: async v => { uni().profile = { institution: v.institution.trim(), faculty: v.faculty.trim(), department: v.department.trim(), programme: v.programme.trim(), level: v.level }; save("Saved."); } }));
    if (!window.GradePathBox && !window.GradePathApp) panel.append(...heading("If your institution uses GradePath", "Link your record and its course registration, timetable and results appear on My institution. What you keep here stays yours, and is never changed by it."), h("div", { className: "actions" }, h("a", { className: "button", href: "#myschool" }, "Open My institution")));
  }

  function draw(first) {
    drawn = true;
    tabs = Kit.tabs(host, [["semester", "This semester", semesterTab], ["timetable", "Timetable", timetableTab], ["assignments", "Assignments", assignmentsTab], ["carryovers", "Carryovers", carryoverTab], ["progress", "Progress", progressTab], ["about", "My institution", aboutTab]].map(([id, label, render]) => ({ id, label, render: async panel => render(panel) })), "My courses", first || GP.chosen("tab"), id => GP.choose("courses", { tab: id === "semester" ? "" : id }));
  }

  /* ---------- on the overview ---------- */
  const card = document.getElementById("home-semester");
  function home() {
    const t = term();
    if (!t) { card.replaceChildren(h("div", { className: "section-head" }, h("h2", {}, "Set up your semester")), h("p", { className: "secondary" }, "Keep your courses, timetable, assignments and carryovers here. Your institution doesn't need to be on GradePath."), h("div", { className: "actions" }, h("a", { className: "button", href: "#courses" }, "Add my courses"))); return; }
    const now = new Date().toTimeString().slice(0, 5), next = slots(t, weekday()).find(s => s.end > now), due = uni().assignments.filter(a => a.term === t.id && !a.done && a.due).sort((a, b) => a.due.localeCompare(b.due))[0], left = C.carryovers(state).filter(c => !c.registered).length;
    card.replaceChildren(h("div", { className: "section-head" }, h("h2", {}, C.termName(t) + " · " + units(C.termUnits(t))), h("a", { href: "#courses" }, "Open my courses")), h("div", { className: "ws" }, stats([["Next class today", next ? next.code + " at " + next.start : "None", next?.place], ["Next assignment", due ? due.title : "None", due ? due.code + ", " + C.dateText(due.due) : ""], ["Carryovers to register", left]])));
  }

  GP.onChange(home);
  GP.onPage(current => { if (current === "courses" && !drawn) draw(); else if (current === "courses" && !Kit.unsaved()) tabs.reload(); });
  /* Another copy of the workspace was opened, or the mode changed: nothing on screen may belong to the old one. */
  window.addEventListener("gradepath-import", () => { if (drawn) draw(); });
})();
