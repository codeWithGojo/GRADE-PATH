/* The school's daily work in School Box online: today, admissions, students, attendance, timetable, calendar, assignments,
   fees, staff, messages and the school's GradePath plan. Tabs follow what the person's roles allow and the modules the school uses; the server decides. */
(function () {
  "use strict";
  const K = window.GradePathKit, host = document.getElementById("school-ops-body");
  if (!K || !host) return;
  const { h, money, when, date, today, percent, words, tag, button, status, act, form, table, stats, more, heading } = K;
  const { DAYS, grid, eventList, conversation } = window.GradePathSchoolParts, MARKS = ["present", "absent", "late", "excused"];
  const TONES = { overdue: "accent", absent: "accent", rejected: "accent" };
  let school = null, info = null;
  const api = (path, method, data) => K.api("/schools/" + school.id + "/" + path, method, data);
  const classes = () => info.classes.filter(c => c.status === "active");
  const classOptions = first => [...(first ? [["", first]] : []), ...classes().map(c => [c.id, className(c)])];
  /* Two campuses can both have an SS1, so the campus is named once there is more than one. */
  const className = c => c.name + (info.campuses.length > 1 ? " · " + (info.campuses.find(x => x.id === c.campusId)?.name || "") : "");
  const subjectName = id => info.subjects.find(s => s.id === id)?.name || "Subject";
  const pickClass = (label, value, onchange, first) => { const el = h("select", { onchange: () => onchange(el.value) }, classOptions(first).map(([v, t]) => h("option", { value: v, selected: v === value }, t))); return h("label", { className: "field" }, label, el); };
  /* A record someone picked in the search opens once with its page. */
  const named = (id, el) => { el.dataset.record = id; return el; };
  const chosen = {}, wanted = (page, open) => { const w = window.GradePathShell.wanted(page); return w ? open(w) : undefined; };
  const can = (...keys) => keys.some(key => info.permissions.includes(key)), on = module => !info.modulesOff.includes(module);
  const openCampuses = () => info.campuses.filter(c => c.status === "active"), manyCampuses = () => openCampuses().length > 1;
  const campusOptions = first => [...(first ? [["", first]] : []), ...openCampuses().map(c => [c.id, c.name])];
  const departmentOptions = first => [["", first], ...info.departments.map(d => [d.id, d.name])];

  /* ---------- today ---------- */
  async function renderToday(panel, reload) {
    const d = await api("dashboard"), w = d.waiting, one = (n, single, many) => n === 1 ? single : many;
    const todo = [[d.registersDue?.length, "attendance", one(d.registersDue?.length, "register to take", "registers to take"), d.registersDue?.map(c => c.className).join(", ")], [d.toMark, "assignments", one(d.toMark, "piece of work to mark", "pieces of work to mark")], [w.results, "approvals", "results to approve"], [w.money, "approvals", one(w.money, "payment request to approve", "payment requests to approve")],
      [on("admissions") && d.admissions?.waiting, "admissions", one(d.admissions?.waiting, "application to decide", "applications to decide")], [w.leave, "approvals", one(w.leave, "leave request to decide", "leave requests to decide")], [w.payroll, "approvals", "payroll to approve"], [w.journals, "approvals", one(w.journals, "journal to approve", "journals to approve")], [w.messages, "messages", one(w.messages, "parent waiting for a reply", "parents waiting for a reply")]].filter(([n]) => n);
    window.GradePathShell.count("notices", d.unread);
    panel.append(h("p", { className: "help" }, date(d.today) + (d.term ? " · " + d.term : " · Set the current term under Year and terms to use attendance, timetables and fees."), d.unread ? [" · ", h("a", { href: "#notices" }, d.unread + one(d.unread, " new notification", " new notifications"))] : null));
    const numbers = () => stats([
      d.school && ["Students", d.school.students], d.school && ["Classes", d.school.classes], d.school?.staff !== undefined && ["Staff", d.school.staff],
      d.admissions && !document.body.classList.contains("sb-here") && ["Applications waiting", d.admissions.waiting, d.admissions.approved + " approved, not registered"],
      d.attendance && ["Registers today", d.attendance.registers, d.attendance.marked ? Math.round(d.attendance.present / d.attendance.marked * 100) + "% present" : "None marked yet"],
      d.fees && ["Fees paid this term", money(d.fees.paid), money(d.fees.outstanding) + " outstanding"], d.toMark !== undefined && ["Work to mark", d.toMark]]);
    const first = info.wide.includes("academics.manage") ? [[!info.sessions.length || !info.currentTerm, "terms", "Add the school year and set the current term"], [!info.classes.length, "classes", "Add classes and subjects"], [d.school && !d.school.students, "roll", "Add your students"], [d.school?.staff === 1 && can("staff.manage"), "invites", document.body.classList.contains("sb-here") ? "Add your staff" : "Invite your staff"]].filter(([due]) => due) : [];
    if (first.length) panel.append(...heading("Finish setting up"), h("ul", { className: "ws-list" }, first.map(([, page, text]) => h("li", {}, h("a", { href: "#" + page }, text)))));
    const waiting = () => [...heading("Waiting for you"), todo.length ? h("ul", { className: "sb-todo" }, todo.map(([n, page, text, note]) => h("li", {}, h("a", { href: "#" + page }, h("b", {}, String(n)), h("span", {}, h("strong", {}, text), note ? h("span", { className: "help ws-block" }, note) : null))))) : h("p", { className: "empty" }, "Nothing is waiting for you.")];
    const lessons = () => [...heading("Your lessons today"), table([["Time", l => l.starts + "–" + l.ends], ["Class", l => l.className], ["Subject", l => l.subject], ["Room", l => l.room || "–"]], d.lessons, { empty: "No lessons for you today." })];
    const parts = { numbers, waiting, ...(d.lessons && { lessons }), ...(on("calendar") && { events: () => [...heading("Coming up"), eventList(d.events)] }) };
    for (const part of d.layout.order) if (parts[part] && !d.layout.hidden.includes(part)) panel.append(parts[part]());
    panel.append(window.GradePathNotices.arrange({ api, layout: d.layout, there: Object.keys(parts), reload }));
  }

  /* ---------- admissions ---------- */
  async function renderAdmissions(panel, reload) {
    wanted("admissions", w => { chosen.applications = ""; chosen.applicant = w.find; });
    const filter = chosen.applications || "", who = chosen.applicant || "", [setup, list] = await Promise.all([api("admissions"), api("applications?limit=100" + (filter ? "&status=" + filter : "") + (who ? "&q=" + encodeURIComponent(who) : ""))]);
    const link = location.origin + "/apply?school=" + setup.slug, line = status();
    panel.append(h("p", { className: "help" }, setup.isOpen ? "Families can apply at " : "Applications are closed. When open, families apply at ", h("a", { href: link }, link)));
    panel.append(more("Admission form settings", form({ submit: "Save settings", keep: true, fields: [
      { name: "isOpen", label: "Accept applications", type: "checkbox", value: setup.isOpen },
      { name: "levels", label: "Levels you admit into", value: setup.levels.join(", "), hint: "Separate with commas: " + K.levels(info.kind).map(([v]) => v).join(", ") },
      { name: "numberPrefix", label: "Admission number starts with", value: setup.numberPrefix, max: 12, hint: "Example: UC/ gives UC/2027/001" },
      { name: "intro", label: "Message to families", type: "textarea", value: setup.intro, max: 1000, wide: true }],
      onsubmit: v => api("admissions", "POST", { ...v, levels: v.levels.split(",").map(x => x.trim()).filter(Boolean) }).then(reload) })));
    const choose = h("select", { onchange: () => { chosen.applications = choose.value; reload(); } }, [["", "All"], ...["submitted", "reviewing", "approved", "rejected", "registered"].map(s => [s, words(s) + " (" + (list.counts[s] || 0) + ")"])].map(([v, t]) => h("option", { value: v, selected: v === filter }, t)));
    panel.append(h("label", { className: "field ws-narrow" }, "Show", choose), who && h("p", { className: "help" }, "Showing only " + who + ". ", button("Show all applications", () => { chosen.applicant = ""; reload(); }, "quiet")), line.el);
    if (!list.applications.length) panel.append(h("p", { className: "empty" }, "No applications here."));
    for (const a of list.applications) {
      const decide = (body, done) => event => act(line, () => api("applications/" + a.id, "POST", body), done, event.currentTarget).then(ok => ok && reload());
      const note = h("input", { type: "text", maxLength: 500, "aria-label": "Note to " + a.guardianName, placeholder: "Note to the family (needed to reject)" });
      panel.append(named(a.id, more(a.fullName + " · " + a.level + " · " + words(a.status),
        table([["Detail", r => r[0]], ["", r => r[1]]], [["Reference", a.reference], ["Date of birth", date(a.dateOfBirth)], ["Previous school", a.previousSchool || "–"], ["Guardian", a.guardianName + " (" + a.relationship + ")"], ["Contact", a.guardianEmail + " · " + a.guardianPhone], ["Sent", when(a.createdAt)]], { caption: "Application details" }),
        a.documents.length ? table([["Document", d => d.label || d.name], ["Check", d => tag(d.verified)], ["", d => [button("Download", e => act(line, async () => K.openFile(await api("documents/" + d.id)), "Downloaded.", e.currentTarget), "quiet"),
          ...["accepted", "refused"].filter(v => v !== d.verified).map(v => button(v === "accepted" ? "Accept" : "Refuse", e => act(line, () => api("documents/" + d.id, "POST", { verified: v }), "Saved.", e.currentTarget).then(ok => ok && reload()), "quiet"))]]], a.documents, { caption: "Documents" }) : h("p", { className: "help" }, "No documents uploaded."),
        ["submitted", "reviewing"].includes(a.status) ? h("div", { className: "actions" }, note, a.status === "submitted" ? button("Start review", decide({ status: "reviewing" }, "Under review.")) : null, button("Approve", e => decide({ status: "approved", note: note.value }, "Approved.")(e), "primary"), button("Reject", e => decide({ status: "rejected", note: note.value }, "Rejected.")(e))) : null,
        a.status === "approved" ? form({ submit: "Register student", fields: [{ name: "classId", label: "Class", type: "select", options: classOptions("No class yet") }, { name: "admissionNo", label: "Admission number", max: 30, hint: "Leave blank to use the next number" }],
          done: r => r.student.fullName + " registered as " + r.student.admissionNo + ".", onsubmit: async v => { const r = await api("applications/" + a.id + "/register", "POST", v); if (r.guardian?.invite?.token) panel.prepend(K.secret("Guardian code for " + a.guardianName, r.guardian.invite.token, "Give this to the guardian. They enter it on the Parents page to see " + r.student.fullName + "'s records. It is shown once.")); return r; } }) : null)));
    }
  }

  /* ---------- students ---------- */
  async function renderStudents(panel, reload) {
    const classId = chosen.students ?? classes()[0]?.id ?? "", line = status();
    const { students } = await api("students" + (classId ? "?classId=" + classId : ""));
    panel.append(h("p", { className: "help" }, "Add or import students on the Student list page. Here you can open a profile, give a student their own login code, and record promotions and transfers."), pickClass("Class", classId, v => { chosen.students = v; reload(); }, "Every student"), line.el);
    const profile = h("div", {}); await wanted("students", async w => { profile.replaceChildren(...studentProfile(await api("profiles/" + w.id), reload, line)); profile.dataset.record = w.id; });
    panel.append(table([["Name", s => s.fullName], ["Number", s => s.admissionNo], ["", s => [button("Open", e => act(line, async () => { profile.replaceChildren(...studentProfile(await api("profiles/" + s.id), reload, line)); profile.scrollIntoView({ block: "nearest" }); }, "", e.currentTarget), "quiet"),
      button("Login code", e => act(line, async () => { const c = await api("students/" + s.id + "/code", "POST"); profile.replaceChildren(K.secret("Login code for " + c.fullName, c.code, "The student signs in to GradePath, opens My school and enters this code. It works once, until " + date(c.expiresAt) + ".")); }, "Code ready below.", e.currentTarget), "quiet")]]], students, { sort: true, caption: "Students", empty: "No students in this class." }), profile);
    const others = info.sessions.filter(s => s.id !== info.currentTerm?.sessionId), mine = classes().find(c => c.id === classId);
    if (mine && students.length && info.currentTerm) panel.append(more("Promote or repeat students of " + mine.name, others.length ? form({ submit: "Move students", done: r => r.moved + " students moved.", fields: [
      { name: "studentIds", label: "Students", type: "select", multiple: true, required: true, options: students.map(s => [s.id, s.fullName]), value: students.map(s => s.id) },
      { name: "outcome", label: "Outcome", type: "select", options: [["promoted", "Promoted"], ["repeated", "Repeating"], ["graduated", "Graduated"]] },
      { name: "toSessionId", label: "Next session", type: "select", options: others.map(s => [s.id, s.name]) }, { name: "toClassId", label: "Next class", type: "select", options: classOptions() }],
      onsubmit: v => api("promotions", "POST", { ...v, fromSessionId: info.currentTerm.sessionId, fromClassId: classId }) }) : h("p", { className: "help" }, "Add the next session under Year and terms first.")));
  }
  function studentProfile(p, reload, line) {
    const s = p.student;
    return [h("section", { className: "ws-box", "aria-label": s.fullName }, h("h3", {}, s.fullName, " ", tag(s.status)), stats([["Admission number", s.admissionNo], ["Date of birth", date(s.dateOfBirth) || "–"], ["Days present", p.attendance.days ? p.attendance.present + " of " + p.attendance.days : "–"], ["Own login", s.hasAccount ? "Linked" : "Not linked"]]),
      h("h4", {}, "Guardians"), table([["Name", g => g.fullName], ["Relationship", g => words(g.relationship)], ["Contact", g => [g.email, g.phone].filter(Boolean).join(" · ")], ["Status", g => tag(g.status)]], p.guardians, { empty: "No guardians linked." }),
      h("h4", {}, "Classes"), table([["Session", c => c.session], ["Class", c => c.className]], p.classes, { empty: "Not in a class yet." }),
      h("h4", {}, "History"), table([["What", m => words(m.kind)], ["From", m => m.from || "–"], ["To", m => m.to || "–"], ["Note", m => m.note || ""], ["When", m => date(m.at)]], p.history, { empty: "Nothing recorded yet." }),
      more("Change class, transfer out or bring back", form({ submit: "Record", fields: [{ name: "kind", label: "What happened", type: "select", options: [["class_change", "Changed class"], ["transfer_out", "Transferred to another school"], ["returned", "Returned to this school"]] }, { name: "classId", label: "New class (for a class change)", type: "select", options: classOptions("–") }, { name: "note", label: "Note", max: 300 }], onsubmit: v => api("students/" + s.id + "/move", "POST", v).then(r => { reload(); return r; }) })),
      manyCampuses() && can("students.move") && s.status === "active" ? more("Move to another campus", h("p", { className: "help" }, "Their results, attendance and bills stay in their history. Bills already sent stay with the campus that sent them."), form({ submit: "Move student", done: "Moved.", fields: [{ name: "campusId", label: "New campus", type: "select", options: campusOptions().filter(([id]) => id !== s.campusId) }, { name: "classId", label: "Class there", type: "select", options: classOptions("No class yet") }, { name: "note", label: "Note", max: 300 }], onsubmit: v => api("students/" + s.id + "/transfer", "POST", v).then(() => refresh()) })) : null,
      s.hasAccount ? button("Unlink the student's login", e => window.confirm("Unlink this login? The student will need a new code.") && act(line, () => api("students/" + s.id + "/unlink", "POST"), "Unlinked.", e.currentTarget)) : null)].filter(Boolean);
  }

  /* ---------- attendance ---------- */
  /* One tap a person: the choices are buttons, not a menu to open for each name. */
  function markTable(list, label) {
    const inputs = [], group = "marks-" + label.replace(/\W+/g, "-");
    const cells = list.map((r, n) => {
      const name = r.fullName || r.name, radios = MARKS.map(m => h("input", { type: "radio", name: group + "-" + n, value: m, checked: m === r.status }));
      const note = h("input", { type: "text", maxLength: 120, value: r.note || "", placeholder: "Note", "aria-label": "Note for " + name });
      inputs.push({ id: r.studentId || r.userId, radios, note, get mark() { return radios.find(x => x.checked)?.value || ""; } });
      return { name, choose: h("fieldset", { className: "ws-choose" }, h("legend", { className: "sr-only" }, "Mark for " + name), radios.map((x, i) => h("label", {}, x, h("span", {}, words(MARKS[i]))))), note };
    });
    const el = h("div", { className: "sb-cards", oninput: () => { el.dataset.unsaved = "true"; } }, table([["Name", c => h("strong", {}, c.name)], ["Mark", c => c.choose], ["Note", c => c.note]], cells, { caption: label, empty: "Nobody to mark." }));
    return { el, inputs, saved: () => delete el.dataset.unsaved, fill: () => inputs.forEach(i => { if (!i.mark) { i.radios[MARKS.indexOf("present")].checked = true; el.dataset.unsaved = "true"; } }), read: key => inputs.filter(i => i.mark).map(i => ({ [key]: i.id, status: i.mark, note: i.note.value })) };
  }
  async function renderAttendance(panel, reload) {
    const all = can("attendance.manage"), staffToo = can("staff_attendance.manage"), line = status();
    const on = chosen.day || today(), classId = chosen.register || info.registersDue?.[0]?.classId || classes()[0]?.id || "";
    const dayInput = h("input", { type: "date", value: on, max: today(), onchange: () => { chosen.day = dayInput.value; reload(); } });
    panel.append(h("div", { className: "ws-row" }, pickClass("Class", classId, v => { chosen.register = v; reload(); }), h("label", { className: "field" }, "Day", dayInput)), line.el);
    if (classId) {
      const sheet = await api("attendance?classId=" + classId + "&date=" + on).catch(error => { panel.append(h("p", { className: "notice" }, error.message)); return null; });
      if (sheet) {
        const marks = markTable(sheet.students, "Register for " + sheet.className), said = status(), state = h("p", { className: "help" }, sheet.taken ? "Saved " + when(sheet.savedAt) + ". Save again to correct it." : "Not taken yet. Guardians are told about an absence once.");
        panel.append(state, marks.el, h("div", { className: "actions ws-save" }, button("Mark the rest present", marks.fill),
          button("Save register", e => act(said, () => api("attendance", "POST", { classId, date: on, marks: marks.read("studentId") }).then(x => { marks.saved(); state.textContent = "Saved. Save again to correct it."; return x; }), r => r.saved + " saved, " + r.absent + " absent" + (r.notified ? ", " + r.notified + " guardians told." : "."), e.currentTarget), "primary"), said.el));
        const report = await api("attendance-report?classId=" + classId);
        panel.append(more("This term's record", table([["Name", s => s.fullName], ["Days", s => s.days, { num: 1 }], ["Present", s => s.present, { num: 1 }], ["Absent", s => s.absent, { num: 1 }], ["Late", s => s.late, { num: 1 }], ["Rate", s => percent(s.rate), { num: 1 }]], report.students)));
      }
    }
    if (all) {
      const summary = await api("attendance-day?date=" + on);
      panel.append(more("Every class on " + date(on), table([["Class", c => c.className], ["Register", c => c.taken ? "Taken" : "Not taken"], ["Present", c => c.taken ? c.present + " of " + c.marked : "–"], ["Rate", c => percent(c.rate)]], summary.classes)));
    }
    if (staffToo) {
      const staff = await api("staff-attendance?date=" + on), marks = markTable(staff.staff, "Staff register"), said = status();
      panel.append(more("Staff register", marks.el, h("div", { className: "actions" }, button("Mark the rest present", marks.fill), button("Save staff register", e => act(said, () => api("staff-attendance", "POST", { date: on, marks: marks.read("userId") }).then(x => { marks.saved(); return x; }), r => r.saved + " saved.", e.currentTarget), "primary"), said.el)));
    }
  }

  /* ---------- timetable and calendar ---------- */
  async function renderTimetable(panel, reload) {
    const staffOnly = !can("timetable.manage"), line = status();
    const classId = chosen.timetable ?? (staffOnly ? "" : classes()[0]?.id || "");
    const t = await api("timetable?" + (classId ? "classId=" + classId : "teacherId=me"));
    panel.append(pickClass("Show", classId, v => { chosen.timetable = v; reload(); }, "My own lessons"), h("p", { className: "help" }, t.status === "published" ? "Published: staff, students and parents can see it." : t.canEdit ? "Draft: only people who edit the timetable can see it." : "The timetable isn't published yet."), line.el,
      grid(t.periods, t.lessons, l => h("div", { className: "ws-lesson" }, h("strong", {}, l.subject), h("span", { className: "help ws-block" }, [classId ? l.teacher : l.className, l.room].filter(Boolean).join(" · ")), t.canEdit ? button("Remove", e => act(line, () => api("lessons/" + l.id + "/remove", "POST"), "Removed.", e.currentTarget).then(ok => ok && reload()), "quiet") : null)));
    if (!t.canEdit) return;
    const klass = classes().find(c => c.id === classId), teachable = klass?.subjects || [];
    if (klass) panel.append(more("Add a lesson for " + klass.name, t.periods.length && teachable.length ? form({ submit: "Add lesson", keep: true, done: "Added.", fields: [{ name: "weekday", label: "Day", type: "select", options: DAYS.map((d, i) => [i + 1, d]) }, { name: "periodId", label: "Period", type: "select", options: t.periods.filter(p => !p.isBreak).map(p => [p.id, p.label + " (" + p.starts + ")"]) }, { name: "subjectId", label: "Subject", type: "select", options: teachable.map(s => [s.subjectId, subjectName(s.subjectId)]), hint: "The subject's teacher is used" }, { name: "roomId", label: "Room", type: "select", options: [["", "None"], ...t.rooms.filter(r => r.status === "active").map(r => [r.id, r.name])] }],
      onsubmit: v => api("lessons", "POST", { ...v, weekday: Number(v.weekday), classId }).then(r => { reload(); return r; }) }) : h("p", { className: "help" }, "Set up the school day below, and choose this class's subjects under Classes and subjects.")));
    panel.append(more("School day", form({ submit: "Save school day", keep: true, fields: [{ name: "periods", label: "Periods, one per line", type: "textarea", rows: 8, wide: true, value: t.periods.map(p => [p.label, p.starts, p.ends, p.isBreak ? "break" : ""].filter(Boolean).join(", ")).join("\n"), placeholder: "Period 1, 08:00, 08:40\nBreak, 10:00, 10:20, break", hint: "Name, start, end. Add the word break for breaks." }],
      onsubmit: v => api("periods", "POST", { periods: v.periods.split("\n").map(x => x.trim()).filter(Boolean).map(x => { const [label, starts, ends, kind] = x.split(",").map(y => y.trim()); return { label, starts, ends, isBreak: /^break$/i.test(kind || "") }; }) }).then(r => { reload(); return r; }) })),
      more("Rooms (" + t.rooms.length + ")", h("p", { className: "help" }, t.rooms.map(r => r.name).join(", ") || "No rooms yet."), form({ submit: "Add room", fields: [{ name: "name", label: "Room name", required: true, max: 60 }, { name: "capacity", label: "Seats", type: "number", min: 1, max: 2000 }], onsubmit: v => api("rooms", "POST", v).then(r => { reload(); return r; }) })),
      !t.lessons.length && t.status !== "published" ? h("p", { className: "help" }, "Add lessons first. Then you can publish the timetable for staff, students and parents.") : h("div", { className: "actions" }, button(t.status === "published" ? "Unpublish" : "Publish timetable", e => act(line, () => api("timetable", "POST", { status: t.status === "published" ? "draft" : "published" }), "Saved.", e.currentTarget).then(ok => ok && reload()), t.status === "published" ? "" : "primary")));
  }
  async function renderCalendar(panel, reload) {
    const c = await api("calendar?from=" + (chosen.past ? "" : today())), line = status();
    panel.append(h("div", { className: "actions" }, button(chosen.past ? "Show upcoming only" : "Show past dates", () => { chosen.past = !chosen.past; reload(); }, "quiet")), line.el,
      table([["Date", e => date(e.startsOn) + (e.endsOn !== e.startsOn ? " to " + date(e.endsOn) : "")], ["What", e => [h("strong", {}, e.title), e.detail ? h("span", { className: "help ws-block" }, e.detail) : null].filter(Boolean)], ["Kind", e => tag(e.kind)], ["Who sees it", e => e.audience === "staff" ? "Staff" : e.className || "Everyone"], ...(c.canEdit ? [["", e => button("Remove", x => window.confirm("Remove " + e.title + "?") && act(line, () => api("calendar/" + e.id + "/remove", "POST"), "Removed.", x.currentTarget).then(ok => ok && reload()), "quiet")]] : [])], c.events, { caption: "Calendar", empty: "No dates yet." }));
    if (c.terms.length) panel.append(h("p", { className: "help" }, "Terms: " + c.terms.map(t => ["", "First", "Second", "Third"][t.number] + " term " + t.session + ", " + date(t.startsOn) + " to " + date(t.endsOn)).join(" · ")));
    if (c.canEdit) panel.append(more("Add a date", form({ submit: "Add to calendar", fields: [{ name: "title", label: "Title", required: true, max: 120 }, { name: "kind", label: "Kind", type: "select", options: ["event", "holiday", "exam", "deadline", "term"].map(k => [k, words(k)]) }, { name: "startsOn", label: "Starts", type: "date", required: true }, { name: "endsOn", label: "Ends (optional)", type: "date" }, { name: "audience", label: "Who sees it", type: "select", options: [["everyone", "Staff, students and parents"], ["staff", "Staff only"]] }, { name: "classId", label: "Class", type: "select", options: classOptions("Whole school") }, { name: "detail", label: "Details", type: "textarea", max: 1000, wide: true, rows: 3 }], onsubmit: v => api("calendar", "POST", v).then(r => { reload(); return r; }) })));
  }

  /* ---------- assignments and resources ---------- */
  async function renderAssignments(panel, reload) {
    const [{ assignments }, { resources }] = await Promise.all([api("assignments"), api("resources")]), line = status(), work = h("div", {});
    const pairs = classes().flatMap(c => c.subjects.map(s => [c.id + "|" + s.subjectId, c.name + " · " + subjectName(s.subjectId)]));
    const split = v => { const { pair, ...rest } = v, [classId, subjectId] = pair.split("|"); return { ...rest, classId, subjectId }; };
    panel.append(line.el, table([["Assignment", a => [h("strong", {}, a.title), h("span", { className: "help ws-block" }, a.className + " · " + a.subject)]], ["Due", a => when(a.dueAt)], ["Handed in", a => a.submitted + " of " + a.classSize], ["Marked", a => a.graded, { num: 1 }], ["Status", a => tag(a.status)], ["", a => [
      button("Open", e => act(line, async () => work.replaceChildren(marking(await api("submissions/" + a.id), reload)), "", e.currentTarget), "quiet"),
      a.status === "draft" ? button("Publish", e => act(line, () => api("assignments/" + a.id, "POST", { status: "published" }), "Published. Students can see it.", e.currentTarget).then(ok => ok && reload()), "quiet") : null, a.status === "published" ? button("Close", e => act(line, () => api("assignments/" + a.id, "POST", { status: "closed" }), "Closed.", e.currentTarget).then(ok => ok && reload()), "quiet") : null].filter(Boolean)]], assignments, { sort: true, caption: "Assignments", empty: "No assignments this term." }), work);
    if (!pairs.length) { panel.append(h("p", { className: "help" }, "You can set work once a class has subjects under Classes and subjects.")); return; }
    panel.append(more("Set an assignment", form({ submit: "Save as draft", done: "Saved as a draft. Publish it when it's ready.", fields: [{ name: "pair", label: "Class and subject", type: "select", options: pairs }, { name: "title", label: "Title", required: true, max: 120 }, { name: "dueAt", label: "Due", type: "datetime-local", required: true }, { name: "maxScore", label: "Marks", type: "number", min: 1, max: 1000, value: 10 }, { name: "allowLate", label: "Accept late work", type: "checkbox", value: true }, { name: "instructions", label: "Instructions", type: "textarea", wide: true }, { name: "file", label: "Attach a file (PDF, JPEG or PNG, up to 2 MB)", type: "file", accept: ".pdf,.jpg,.jpeg,.png" }],
      onsubmit: async v => { const { file, ...rest } = split(v), r = await api("assignments", "POST", { ...rest, maxScore: Number(rest.maxScore) }); if (file) await api("assignments/" + r.assignment.id + "/attach", "POST", file); reload(); return r; } })),
    ...heading("Learning resources"), table([["Resource", r => [h("strong", {}, r.title), h("span", { className: "help ws-block" }, r.className + " · " + r.subject + (r.detail ? " · " + r.detail : ""))]], ["", r => [r.url ? h("a", { href: r.url, target: "_blank", rel: "noopener noreferrer" }, "Open link") : null, ...K.fileButtons(r.files, id => api("files/" + id), line), button("Archive", e => act(line, () => api("resources/" + r.id + "/archive", "POST"), "Archived.", e.currentTarget).then(ok => ok && reload()), "quiet")].filter(Boolean)]], resources, { sort: true, caption: "Resources", empty: "No resources yet." }),
      more("Add a resource", form({ submit: "Add resource", fields: [{ name: "pair", label: "Class and subject", type: "select", options: pairs }, { name: "title", label: "Title", required: true, max: 120 }, { name: "url", label: "Link (https://)", type: "url", max: 500 }, { name: "file", label: "Or a file, up to 2 MB", type: "file", accept: ".pdf,.jpg,.jpeg,.png" }, { name: "detail", label: "Note", max: 500 }], onsubmit: v => api("resources", "POST", split(v)).then(r => { reload(); return r; }) })));
  }
  function marking({ assignment: a, students }) {
    const line = status();
    return h("section", { className: "ws-box", "aria-label": "Marking " + a.title }, h("h3", {}, "Marking: " + a.title), line.el, students.map(s => {
      const w = s.submission;
      return more(s.fullName + " · " + (w ? (w.score !== null ? w.score + " / " + a.maxScore : "Handed in" + (w.late ? " late" : "")) : "Not handed in"), w?.answer ? h("p", { className: "ws-answer" }, w.answer) : null, w ? h("div", { className: "actions" }, K.fileButtons(w.files, id => api("files/" + id), line)) : null,
        form({ submit: "Save mark", keep: true, fields: [{ name: "score", label: "Mark out of " + a.maxScore, type: "number", min: 0, max: a.maxScore, step: "0.5", required: true, value: w?.score ?? "" }, { name: "feedback", label: "Feedback", type: "textarea", rows: 2, max: 2000, value: w?.feedback || "" }], onsubmit: v => api("submissions/" + a.id, "POST", { studentId: s.studentId, score: Number(v.score), feedback: v.feedback }) }));
    }));
  }

  /* ---------- fees ---------- */
  async function renderFees(panel, reload) {
    const classId = chosen.fees || "", line = status(), detail = h("div", {}); await wanted("fees", async w => { detail.replaceChildren(invoiceView(await api("invoices/" + w.id), reload)); detail.dataset.record = w.id; });
    const [report, fees, invoices] = await Promise.all([can("finance.report") ? api("fee-report") : null, api("fees"), api("invoices?limit=100" + (classId ? "&classId=" + classId : ""))]);
    panel.append(h("p", { className: "help" }, "Your school's own fees for this term. GradePath doesn't collect this money; you record what families pay you."), report && stats([["Billed", money(report.billed)], ["Paid", money(report.paid)], ["Outstanding", money(report.outstanding)], ["Overdue", money(report.overdue)]]),
      pickClass("Invoices for", classId, v => { chosen.fees = v; reload(); }, "Every class"), line.el,
      table([["Student", i => [h("strong", {}, i.fullName), h("span", { className: "help ws-block" }, i.number + (i.className ? " · " + i.className : ""))]], ["Total", i => money(i.total), { num: 1 }], ["Balance", i => money(i.balance), { num: 1 }], ["Status", i => tag(i.status, TONES[i.status])], ["", i => button("Open", e => act(line, async () => { detail.replaceChildren(invoiceView(await api("invoices/" + i.id), reload)); detail.scrollIntoView({ block: "nearest" }); }, "", e.currentTarget), "quiet")]], invoices.invoices, { sort: true, caption: "Invoices", empty: "No invoices yet." }), detail,
      more("Fee structure", table([["Fee", f => f.name], ["For", f => f.className], ["Amount", f => money(f.amount), { num: 1 }], ["", f => can("finance.invoice") && button("Remove", e => act(line, () => api("fees/" + f.id + "/archive", "POST"), "Removed. Invoices already sent don't change.", e.currentTarget).then(ok => ok && reload()), "quiet")]], fees.items, { caption: "Fees this term", empty: "Add the fees you charge this term." }), can("finance.invoice") && form({ submit: "Add fee", fields: [{ name: "name", label: "Fee", required: true, max: 80 }, { name: "amount", label: "Amount (₦)", required: true, inputMode: "decimal" }, { name: "classId", label: "Class", type: "select", options: classOptions("Every class") }], onsubmit: v => api("fees", "POST", v).then(r => { reload(); return r; }) })),
      can("finance.invoice") && more("Send invoices to a class", form({ submit: "Send invoices", done: r => r.issued + (r.issued === 1 ? " invoice" : " invoices") + ", " + money(r.total) + " in all.", fields: [{ name: "classId", label: "Class", type: "select", options: classOptions() }, { name: "dueOn", label: "Due by", type: "date" }], onsubmit: v => api("invoices", "POST", v) }), h("p", { className: "help" }, "Students who already have this term's invoice are skipped.")),
      report && more(report.programmes.length ? "Totals by class, programme and method" : "Totals by class and method", table([["Class", c => c.className + (manyCampuses() && c.campus ? " · " + c.campus : "")], ["Invoices", c => c.invoices, { num: 1 }], ["Billed", c => money(c.billed), { num: 1 }], ["Paid", c => money(c.paid), { num: 1 }], ["Outstanding", c => money(c.outstanding), { num: 1 }]], report.classes), report.programmes.length > 0 && table([["Programme", p => p.name], ["Invoices", p => p.invoices, { num: 1 }], ["Billed", p => money(p.billed), { num: 1 }], ["Paid", p => money(p.paid), { num: 1 }], ["Outstanding", p => money(p.outstanding), { num: 1 }]], report.programmes, { caption: "Totals by programme" }), table([["Method", m => words(m.method)], ["Payments", m => m.count, { num: 1 }], ["Total", m => money(m.total), { num: 1 }], ["Matched to statement", m => money(m.reconciled), { num: 1 }]], report.methods)),
      can("finance.record") && more("Match a bank statement", form({ submit: "Match", keep: true, done: r => r.matched.length + " matched, " + r.different.length + " with a different amount" + (r.different.length ? " (" + r.different.map(d => d.reference).join(", ") + ")" : "") + ", " + r.unknown.length + " not recorded here" + (r.unknown.length ? " (" + r.unknown.map(d => d.reference).join(", ") + ")" : "") + ".", fields: [{ name: "lines", label: "Paste lines: reference, amount", type: "textarea", wide: true, rows: 6, placeholder: "FT-1001, 20000", max: 100000 }], onsubmit: v => api("reconcile", "POST", { lines: v.lines.split("\n").map(x => x.trim()).filter(Boolean).map(x => { const at = x.lastIndexOf(","); return { reference: x.slice(0, at).trim(), amount: x.slice(at + 1).trim() }; }) }) })));
  }
  function invoiceView({ school: name, invoice: i, lines, payments }, reload) {
    const line = status(), box = h("section", { className: "ws-box ac-card", "aria-label": "Invoice " + i.number }), extra = h("div", { className: "ac-no-print" }), key = crypto.randomUUID();
    box.append(window.GradePathShell.badge() || "", h("h3", {}, name), h("p", {}, "Invoice " + i.number + " · " + i.fullName + " (" + i.admissionNo + ")" + (i.className ? " · " + i.className : "") + " · " + i.term + (i.dueOn ? " · due " + date(i.dueOn) : "")),
      table([["Item", l => l.name], ["Amount", l => money(l.amount), { num: 1 }]], [...lines, { name: "Total", amount: i.total }, { name: "Paid", amount: i.paid }, { name: "Balance", amount: i.balance }], { caption: "Invoice lines" }),
      h("h4", {}, "Payments and receipts"), table([["Receipt", p => p.receipt], ["Date", p => date(p.paidOn)], ["How", p => words(p.method) + (p.reference ? " · " + p.reference : "")], ["Amount", p => money(p.amount), { num: 1 }], ["", p => window.GradePathFinance.paymentActions(p, { can, api, line, box: extra, reload })]], payments, { caption: "Payments", empty: "No payments yet." }),
      h("div", { className: "actions ac-no-print" }, button("Print", () => K.printOnly(box)), can("finance.invoice") && i.status !== "void" && !i.paid ? button("Cancel invoice", e => { const reason = window.prompt("Why is this invoice being cancelled?"); if (reason) act(line, () => api("invoices/" + i.id + "/void", "POST", { reason }), "Cancelled.", e.currentTarget).then(ok => ok && reload()); }) : null), line.el, extra);
    if (can("finance.record") && i.status !== "void" && i.balance > 0) box.append(h("div", { className: "ac-no-print" }, h("h4", {}, "Record a payment"), form({ submit: "Record payment", done: r => "Receipt " + r.payment.receipt + ". Balance " + money(r.balance ?? 0) + ".", fields: [{ name: "amount", label: "Amount (₦)", required: true, inputMode: "decimal" }, { name: "method", label: "How it was paid", type: "select", options: ["transfer", "cash", "pos", "cheque", "other"].map(m => [m, m === "pos" ? "POS" : words(m)]) }, { name: "reference", label: "Bank or POS reference", max: 80 }, { name: "paidOn", label: "Date paid", type: "date", value: today(), max: today() }], onsubmit: async v => { const r = await api("invoices/" + i.id + "/pay", "POST", { ...v, requestKey: key }); setTimeout(reload, 1500); return r; } })));
    if (can("finance.invoice") && i.status !== "void" && i.total > 0) box.append(h("div", { className: "ac-no-print" }, window.GradePathFinance.discountForm(i.id, api, reload)));
    return box;
  }

  /* ---------- staff and messages ---------- */
  async function renderStaff(panel, reload) {
    const d = await api("directory"), line = status(), given = d.canAssign ? (await api("roles")).roles.filter(r => r.mayGive) : [];
    const where = a => [a.campus, a.department].filter(Boolean).join(", ") || "whole school";
    panel.append(h("p", { className: "help" }, d.canEdit ? "Add people under Invite staff. Roles decide what each person can do: a bursar, for example, gets School fees." : "People who work here."), line.el);
    const access = p => {
      if (!p.access || p.roles.includes("owner")) return [];
      const act2 = (work, done) => event => act(line, work, done, event.currentTarget).then(ok => ok && reload());
      return [h("h4", {}, "Roles"), p.roles.includes("admin") ? h("p", { className: "help" }, "Administrator of the whole school.") : null,
        table([["Role", a => a.name], ["Where", where], ["For", a => a.thisSessionOnly ? "This session" : "Until taken away"], ...(d.canAssign || d.canEdit ? [["", a => button("Take away", e => window.confirm("Take " + a.name + " away from " + p.name + "? They lose what it allows straight away.") && act2(() => api("role-holders/" + a.id + "/remove", "POST"), "Taken away.")(e), "quiet")]] : [])], p.access, { caption: "Roles of " + p.name, empty: "No extra role. They work with the classes and subjects they are given." }),
        given.length && !p.locked ? form({ submit: "Give role", done: "Given.", fields: [{ name: "roleId", label: "Role", type: "select", options: given.map(r => [r.id, r.name]) }, ...(manyCampuses() ? [{ name: "campusId", label: "Campus", type: "select", options: campusOptions(info.wide.includes("roles.assign") ? "Every campus" : "") }] : []),
          ...(info.departments.length ? [{ name: "departmentId", label: "Department", type: "select", options: departmentOptions("Every department") }] : []), { name: "thisSession", label: "Only for this school session", type: "checkbox" }], onsubmit: v => api("role-holders", "POST", { ...v, userId: p.userId }).then(r => { reload(); return r; }) }) : null,
        d.canEdit && !p.locked && manyCampuses() && p.campusId ? more("Move " + p.name + " to another campus", h("p", { className: "help" }, "Their roles at " + (info.campuses.find(c => c.id === p.campusId)?.name || "this campus") + " move with them. Their classes there need a new teacher."), form({ submit: "Move", done: "Moved.", fields: [{ name: "campusId", label: "New campus", type: "select", options: campusOptions().filter(([id]) => id !== p.campusId) }], onsubmit: v => api("staff/" + p.userId + "/transfer", "POST", v).then(() => refresh()) })) : null].filter(Boolean);
    };
    for (const p of d.staff) panel.append(named(p.userId, more(p.name + (p.jobTitle ? " · " + p.jobTitle : "") + " · " + job(p) + (p.locked ? " · locked out" : ""), p.formClasses.length ? h("p", {}, "Form teacher of " + p.formClasses.join(", ")) : null, h("p", { className: "help" }, p.teaches.length ? "Teaches " + p.teaches.join("; ") : "No subjects assigned."),
      d.canEdit ? form({ submit: "Save record", keep: true, fields: [{ name: "fullName", label: "Full name", value: p.fullName, required: true, max: 80 }, { name: "jobTitle", label: "Job title", value: p.jobTitle, max: 60 }, { name: "staffNo", label: "Staff number", value: p.staffNo, max: 20 }, { name: "phone", label: "Phone", type: "tel", value: p.phone, max: 20 }, { name: "qualification", label: "Qualification", value: p.qualification, max: 120 }, { name: "startedOn", label: "Started", type: "date", value: p.startedOn || "" }, { name: "employmentStatus", label: "Employment", type: "select", value: p.employmentStatus, options: ["active", "on_leave", "suspended", "left"].map(s => [s, words(s)]), hint: "Suspended or left locks them out straight away" },
        ...(manyCampuses() ? [{ name: "campusId", label: "Home campus", type: "select", value: p.campusId || "", options: campusOptions("Whole school") }] : []), ...(info.departments.length ? [{ name: "departmentId", label: "Department", type: "select", value: p.departmentId || "", options: departmentOptions("None") }] : [])], onsubmit: v => api("directory/" + p.userId, "POST", { campusId: p.campusId, departmentId: p.departmentId, ...v }).then(r => { reload(); return r; }) }) : null, ...access(p))));
  }
  /* Owner and administrator come first, then the roles they hold. Everyone else is simply staff. */
  const job = p => [...p.roles.filter(r => r !== "teacher").map(r => r === "admin" ? "Administrator" : words(r)), ...new Set((p.access || []).map(a => a.name))].join(", ") || "Staff";

  async function renderMessages(panel, reload) {
    const { threads } = await api("messages"), line = status(), view = h("div", {});
    const open = async t => { const { messages } = await api("messages/" + t.studentId + "?guardianId=" + t.guardianId); view.replaceChildren(h("section", { className: "ws-box", "aria-label": "Messages about " + t.student }, h("h3", {}, t.guardian + " about " + t.student), conversation(messages), form({ submit: "Send reply", done: "Sent.", fields: [{ name: "body", label: "Reply", type: "textarea", required: true, max: 2000, wide: true, rows: 3 }], onsubmit: v => api("messages/" + t.studentId, "POST", { ...v, guardianId: t.guardianId }).then(() => open(t)) }))); };
    panel.append(h("p", { className: "help" }, "Messages from parents. Form teachers see their own class; people who message parents for the school see all."), line.el, table([["From", t => t.guardian], ["About", t => t.student], ["Last message", t => when(t.lastAt)], ["", t => [t.unread ? tag(t.unread + " new", "accent") : null, button("Open", e => act(line, () => open(t), "", e.currentTarget), "quiet")].filter(Boolean)]], threads, { sort: true, caption: "Conversations", empty: "No messages yet." }), view);
  }

  let tabs = null;
  /* After a change to the setup, everything on the page that depends on it loads again and the same tab stays open. */
  const refresh = () => { document.dispatchEvent(new CustomEvent("gradepath-school-changed")); return open(school, tabs.current()).then(() => true); };

  async function open(detail, at) {
    const card = document.getElementById("school-ops");
    if (!detail || detail.status !== "active" || !detail.roles.some(r => ["owner", "admin", "teacher"].includes(r))) { card.hidden = true; window.GradePathShell.waiting(); return; }
    await window.GradePathShell.loadLook(detail);
    school = detail; for (const key of Object.keys(chosen)) delete chosen[key];
    card.hidden = false;
    let dash;
    try { [info, dash] = await Promise.all([api("overview"), api("dashboard")]); }
    catch (error) { host.replaceChildren(h("p", { className: "notice" }, error.message)); return; }
    info.registersDue = dash.registersDue;
    const admin = detail.roles.some(r => ["owner", "admin"].includes(r));
    tabs = window.GradePathShell.menu(host, [{ id: "today", label: "Today", render: renderToday }, on("admissions") && can("admissions.manage") && { id: "admissions", label: "Admissions", render: renderAdmissions }, can("students.edit", "students.move") && { id: "students", label: "Students", render: renderStudents }, on("attendance") && { id: "attendance", label: "Attendance", render: renderAttendance }, on("timetable") && { id: "timetable", label: "Timetable", render: renderTimetable },
      on("calendar") && { id: "calendar", label: "Calendar", render: renderCalendar }, on("coursework") && { id: "assignments", label: "Assignments", render: renderAssignments }, on("finance") && can("finance.view") && { id: "fees", label: "School fees", render: renderFees }, ...window.GradePathFinance.tabs({ school, info }), ...window.GradePathAccounting.tabs({ school, info }), { id: "staff", label: "Staff", render: renderStaff }, ...window.GradePathPeople.tabs({ school, info }), on("parents") && { id: "messages", label: "Messages", render: renderMessages },
      ...window.GradePathApprovals.tabs({ school, info }), ...window.GradePathProgrammes.tabs({ school, info }), ...window.GradePathDocuments.tabs({ school, info }), ...window.GradePathImport.tabs({ school, info }), ...window.GradePathJamb.tabs({ school, info }), ...window.GradePathTrends.tabs({ school, info }), ...window.GradePathNotices.tabs({ school, info }), ...window.GradePathSetup.tabs({ school, info, refresh }),
      admin && { id: "plan", label: "GradePath plan", render: (panel, reload) => window.GradePathPlans.render(panel, "school", school.id, reload) }, admin && { id: "organisation", label: "Organisation", render: (panel, reload) => window.GradePathPlans.campus(panel, school, reload) }].filter(Boolean), school, at);
  }
  document.addEventListener("gradepath-school", event => open(event.detail));
})();
