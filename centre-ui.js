/* CBT centres (staff side) and the Exam hall (booking a seat and sitting an exam, no account needed).
   The clock, the marking and the answers live on the server. If the connection drops, answers wait on this device and are
   sent again; the server treats a repeat as the same answer. */
(function () {
  "use strict";
  const K = window.GradePathKit;
  if (!K) return;
  const { h, api: call, money, when, date, percent, words, tag, button, status, act, form, table, stats, more, heading } = K;
  const host = document.getElementById("centres-body");
  let centre = null, chosen = {};
  const api = (path, method, data) => call("/centres/" + centre.id + (path ? "/" + path : ""), method, data);
  const manages = () => centre.role !== "invigilator";
  const localInput = ms => { const d = new Date(ms); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };

  async function load() {
    let centres;
    try { ({ centres } = await call("/centres")); } catch (error) { host.replaceChildren(...K.gate(error, "Sign in to register or run a CBT centre.")); return; }
    const body = h("div", {}), start = more(centres.length ? "Register or join another centre" : "Register your centre", form({ submit: "Register centre", fields: [{ name: "name", label: "Centre name", required: true, max: 120 }, { name: "slug", label: "Short address (letters, numbers, hyphens)", required: true, max: 40 }], onsubmit: v => call("/centres", "POST", v).then(r => { load(); return r; }) }), form({ submit: "Accept invite", fields: [{ name: "code", label: "Or enter an invite code", required: true, max: 23 }], onsubmit: v => call("/centre-invites/accept", "POST", v).then(r => { load(); return r; }) }));
    start.open = !centres.length;
    const show = c => {
      centre = c; chosen = {};
      K.tabs(body, [c.status === "approved" ? { id: "home", label: "Dashboard", render: home } : null, manages() && c.status !== "approved" ? { id: "profile", label: "Centre details", render: profile } : null, { id: "sessions", label: "Sessions", render: sessions }, manages() && { id: "exams", label: "Exams", render: exams }, { id: "labs", label: "Labs and computers", render: labs }, manages() && { id: "candidates", label: "Candidates", render: candidates }, manages() && { id: "results", label: "Results", render: results }, manages() && { id: "people", label: "People", render: people },
        c.status === "approved" && manages() ? { id: "profile", label: "Centre details", render: profile } : null, c.role === "owner" && { id: "plan", label: "GradePath plan", render: (p, r) => window.GradePathPlans.render(p, "centre", c.id, r) }, manages() && { id: "activity", label: "Activity", render: activity }].filter(Boolean), "CBT centre");
    };
    const pick = centres.length > 1 ? h("select", { onchange: () => show(centres.find(c => c.id === pick.value)) }, centres.map(c => h("option", { value: c.id }, c.name))) : null;
    host.replaceChildren(...(pick ? [h("label", { className: "field ws-narrow" }, "Centre", pick)] : centres.length ? [h("p", {}, h("strong", {}, centres[0].name), " ", tag(centres[0].status), " ", tag(centres[0].role))] : [h("p", { className: "help" }, "Run paid or free computer-based exams: labs, bookings, invigilators, live delivery and results. GradePath checks each centre before it opens.")]), body, start);
    if (centres.length) show(centres[0]);
  }

  async function profile(panel, reload) {
    const { centre: c } = await api(""), locked = ["approved"].includes(c.status) || centre.role !== "owner";
    panel.append(h("p", { className: c.status === "rejected" ? "notice" : "help" }, { draft: "Fill this in and send it to GradePath for approval. You can set up labs and exams while you wait.", pending: "Sent on " + date(c.submittedAt) + ". GradePath will check it. Saving a change puts it back to draft.", approved: "Approved on " + date(c.reviewedAt) + ". Contact GradePath to change these details.", rejected: "Not approved: " + c.reviewNote + " Fix it and send it again.", suspended: c.reviewNote }[c.status]));
    if (c.status === "approved") panel.append(h("p", {}, "Candidates book at ", h("a", { href: "/exam-hall?centre=" + c.slug }, location.origin + "/exam-hall?centre=" + c.slug)));
    const f = [["name", "Centre name", 120], ["registrationNo", "CAC or accreditation number", 40], ["address", "Street address", 200], ["city", "City or town", 60], ["state", "State", 40], ["contactName", "Contact person", 80], ["email", "Email", 120, "email"], ["phone", "Phone", 20, "tel"]].map(([name, label, max, type]) => ({ name, label, max, type, value: c[name], disabled: locked }));
    if (locked) { panel.append(table([["Detail", x => x.label], ["", x => x.value || "–"]], f, { caption: "Centre details" })); return; }
    panel.append(form({ submit: "Save", keep: true, fields: [...f, { name: "submit", label: "Send to GradePath for approval", type: "checkbox" }], onsubmit: v => api("", "POST", v).then(r => { centre.status = r.centre.status; reload(); return r; }) }));
  }

  async function home(panel) {
    const d = await api("dashboard");
    if (manages()) panel.append(stats([["Candidates", d.candidates], ["Running now", d.running], ["Seats in use", d.seats, "across active labs"], ["Taken, 30 days", money(d.revenue), money(d.outstanding) + " not yet paid"], ["Computers to fix", d.faulty], ["Open incidents", d.incidents]]));
    panel.append(...heading("Next sessions"), sessionTable(d.sessions));
    if (manages()) panel.append(...heading("Lab use, last 30 days"), table([["Lab", l => l.name], ["Sessions", l => l.sessions, { num: 1 }], ["Seats used", l => l.seats ? l.used + " of " + l.seats : "–", { num: 1 }], ["Rate", l => percent(l.rate), { num: 1 }]], d.labs, { empty: "Add a lab first." }), ...heading("Latest activity"), activityTable(d.activity));
  }
  const activityTable = list => table([["What", a => words(a.action.replace(".", " "))], ["Who", a => a.by || "–"], ["When", a => when(a.at)]], list, { caption: "Activity", empty: "Nothing yet." });
  const activity = async panel => panel.append(h("p", { className: "help" }, "Every change is recorded and can't be edited."), activityTable((await api("activity?limit=100")).activity));
  const sessionTable = (list, open) => table([["Exam", s => s.title], ["When", s => when(s.startsAt)], ["Lab", s => s.lab], ["Booked", s => s.booked + " of " + s.capacity, { num: 1 }], ["Status", s => tag(s.status, s.status === "running" ? "accent" : undefined)], ...(open ? [["", s => button("Open", () => open(s), "quiet")]] : [])], list, { caption: "Sessions", empty: "No sessions here." });

  /* ---------- sessions: schedule, then run one ---------- */
  async function sessions(panel, reload) {
    if (chosen.session) return runSession(panel, reload);
    const { sessions: list } = await api("sessions?view=" + (chosen.past ? "past" : "upcoming"));
    panel.append(h("div", { className: "actions" }, button(chosen.past ? "Show upcoming" : "Show past sessions", () => { chosen.past = !chosen.past; reload(); }, "quiet")), sessionTable(list, s => { chosen.session = s.id; reload(); }));
    if (!manages()) return;
    const [{ exams: all }, { labs: rooms }] = await Promise.all([api("exams"), api("labs")]), open = all.filter(e => e.status === "open"), active = rooms.filter(l => l.status === "active");
    panel.append(more("Schedule a session", open.length && active.length ? form({ submit: "Schedule", done: "Scheduled.", fields: [{ name: "examId", label: "Exam", type: "select", options: open.map(e => [e.id, e.title + " (" + e.minutes + " min)"]) }, { name: "labId", label: "Lab", type: "select", options: active.map(l => [l.id, l.name + " (" + l.capacity + " seats)"]) }, { name: "startsAt", label: "Starts", type: "datetime-local", required: true }, { name: "capacity", label: "Seats to offer", type: "number", min: 1, max: 2000, required: true, value: active[0].capacity }], onsubmit: v => api("sessions", "POST", { ...v, capacity: Number(v.capacity) }).then(r => { reload(); return r; }) }) : h("p", { className: "help" }, "You need one open exam and one lab in use.")));
  }
  async function runSession(panel, reload) {
    const d = await api("sessions/" + chosen.session), s = d.session, line = status(), codes = h("div", {}), live = ["scheduled", "running"].includes(s.status);
    const go = (path, body, done) => e => act(line, () => api(path, "POST", body || {}), done, e.currentTarget).then(ok => { if (ok) reload(); return ok; });
    panel.append(h("div", { className: "actions" }, button("← All sessions", () => { chosen.session = null; reload(); }, "quiet"), button("Refresh", reload, "quiet")), h("h3", {}, s.title, " ", tag(s.status, s.status === "running" ? "accent" : undefined)), h("p", { className: "help" }, when(s.startsAt) + " · " + s.lab + " · " + s.booked + " of " + s.capacity + " seats · " + s.minutes + " minutes"));
    if (s.status === "scheduled") panel.append(h("div", { className: "actions" }, button("Start the session", go("sessions/" + s.id + "/status", { status: "running" }, "Started. Checked-in candidates can begin."), "primary"), manages() ? button("Cancel session", e => { const reason = window.prompt("Why is it cancelled?"); if (reason) go("sessions/" + s.id + "/status", { status: "cancelled", reason }, "Cancelled.")(e); }) : null));
    if (s.status === "running") panel.append(h("div", { className: "actions" }, button("Finish the session", e => window.confirm("Finish now? Anyone still writing is submitted as they are.") && go("sessions/" + s.id + "/status", { status: "finished" }, "Finished and marked.")(e), "primary")));
    panel.append(line.el, codes, table([["Seat", b => b.seat, { num: 1 }], ["Candidate", b => [h("strong", {}, b.fullName), h("span", { className: "help ws-block" }, b.reference + (b.registrationNo ? " · " + b.registrationNo : ""))]], ["Identity", b => tag(b.verification)], ["Payment", b => b.fee ? tag(b.payment) : "Free"], ["Status", b => [tag(b.status, b.status === "writing" ? "accent" : undefined), b.status === "writing" ? h("span", { className: "help ws-block" }, b.answered + " of " + b.questions + " answered · " + Math.ceil((b.leftMs || 0) / 60000) + " min left · " + (b.online ? "online" : "not responding")) : b.score !== null ? h("span", { className: "help ws-block" }, b.score + " / " + b.maxScore) : null].filter(Boolean)],
      ["", b => !live ? "" : [b.verification !== "verified" ? button("Identity checked", go("candidates/" + b.candidateId, { verification: "verified" }, "Identity recorded."), "quiet") : null, b.status === "confirmed" ? button("Check in", go("bookings/" + b.id + "/check-in", {}, "Checked in."), "quiet") : null, b.status === "writing" ? button("Add 5 minutes", go("bookings/" + b.id + "/extend", { minutes: 5 }, "5 minutes added."), "quiet") : null,
        manages() && b.payment === "unpaid" && b.status !== "cancelled" ? button("Record payment", e => { const method = window.prompt("How was it paid? Type cash, transfer, pos or other.", "cash"); if (!method) return; const reference = ["transfer", "pos"].includes(method.trim().toLowerCase()) ? window.prompt("Bank or POS reference") || "" : ""; go("bookings/" + b.id + "/payment", { method: method.trim().toLowerCase(), reference }, "Payment recorded.")(e); }, "quiet") : null,
        manages() && !["cancelled", "completed", "no_show"].includes(b.status) ? button("New exam code", e => act(line, async () => codes.replaceChildren(K.secret("Exam code for " + b.fullName, (await api("bookings/" + b.id + "/new-code", "POST", {})).code, "The old code has stopped working.")), "", e.currentTarget), "quiet") : null, manages() && ["reserved", "confirmed"].includes(b.status) ? button("Cancel booking", e => { const reason = window.prompt("Why is the booking cancelled?"); if (reason) go("bookings/" + b.id + "/cancel", { reason }, "Cancelled.")(e); }, "quiet") : null, manages() && b.status === "cancelled" && b.payment === "paid" ? button("Record refund", go("bookings/" + b.id + "/refund", {}, "Refund recorded."), "quiet") : null].filter(Boolean)]], d.bookings, { caption: "Candidates in this session", empty: "Nobody is booked yet." }));
    if (manages() && s.status === "scheduled") {
      const [{ members }, { sessions: next }] = await Promise.all([api("people"), api("sessions")]), others = next.filter(x => x.id !== s.id && x.examId === s.examId && x.status === "scheduled"), movable = d.bookings.filter(b => ["reserved", "confirmed"].includes(b.status));
      panel.append(more("Book a candidate", form({ submit: "Book", done: "", fields: [{ name: "fullName", label: "Full name", required: true, max: 80 }, { name: "phone", label: "Phone", type: "tel", required: true, max: 20 }, { name: "email", label: "Email", type: "email" }, { name: "registrationNo", label: "Registration number", max: 30 }], onsubmit: async v => { const { booking: b } = await api("bookings", "POST", { ...v, sessionId: s.id }); chosen.note = [v.fullName, b]; await reload(); } })),
        others.length && movable.length ? more("Move a booking to another session", form({ submit: "Move", done: "Moved.", fields: [{ name: "id", label: "Candidate", type: "select", options: movable.map(b => [b.id, b.fullName]) }, { name: "sessionId", label: "To", type: "select", options: others.map(x => [x.id, when(x.startsAt) + ", " + x.lab]) }], onsubmit: v => api("bookings/" + v.id + "/move", "POST", { sessionId: v.sessionId }).then(r => { reload(); return r; }) })) : null,
        more("Change time, lab or seats", await rescheduleForm(s, reload)),
        more("Invigilators", form({ submit: "Save invigilators", keep: true, fields: [{ name: "userIds", label: "Who supervises", type: "select", multiple: true, options: members.map(m => [m.userId, m.name]), value: d.invigilators.map(i => i.userId), hint: "Hold Ctrl to choose more than one" }], onsubmit: v => api("sessions/" + s.id + "/assign", "POST", v).then(r => { reload(); return r; }) })));
    }
    if (chosen.note) { const [name, b] = chosen.note; codes.replaceChildren(K.secret("Exam code for " + name + ", seat " + b.seat, b.code, "Reference " + b.reference + ". Give both to the candidate. The code is shown once.")); chosen.note = null; }
    panel.append(...heading("Invigilators"), table([["Name", i => i.name], ["Attendance", i => tag(i.attendance)], ["", i => live && manages() ? [button("Present", go("sessions/" + s.id + "/attendance", { userId: i.userId, attendance: "present" }, "Saved."), "quiet"), button("Absent", go("sessions/" + s.id + "/attendance", { userId: i.userId, attendance: "absent" }, "Saved."), "quiet")] : ""]], d.invigilators, { empty: "Nobody assigned." }));
    if (!manages() && live) panel.append(button("I'm here", go("sessions/" + s.id + "/attendance", {}, "You're signed in.")));
    panel.append(...heading("Incidents"), table([["What happened", i => [i.detail, i.candidate ? h("span", { className: "help ws-block" }, i.candidate) : null].filter(Boolean)], ["Level", i => tag(i.severity, i.severity === "serious" ? "accent" : undefined)], ["When", i => when(i.at)], ["Resolved", i => i.resolved ? i.resolution : manages() ? button("Resolve", e => { const resolution = window.prompt("How was it resolved?"); if (resolution) go("incidents/" + i.id, { resolution }, "Resolved.")(e); }, "quiet") : "Open"]], d.incidents, { empty: "None reported." }),
      more("Report an incident", form({ submit: "Report", done: "Recorded.", fields: [{ name: "detail", label: "What happened", type: "textarea", required: true, max: 1000, rows: 3, wide: true }, { name: "severity", label: "Level", type: "select", options: [["note", "Note"], ["minor", "Minor"], ["serious", "Serious"]] }, { name: "bookingId", label: "Candidate", type: "select", options: [["", "Whole session"], ...d.bookings.map(b => [b.id, b.fullName])] }], onsubmit: v => api("sessions/" + s.id + "/incidents", "POST", v).then(r => { reload(); return r; }) })));
  }
  async function rescheduleForm(s, reload) {
    const { labs: rooms } = await api("labs");
    return form({ submit: "Save", keep: true, fields: [{ name: "startsAt", label: "Starts", type: "datetime-local", required: true, value: localInput(s.startsAt) }, { name: "labId", label: "Lab", type: "select", value: s.labId, options: rooms.filter(l => l.status === "active").map(l => [l.id, l.name + " (" + l.capacity + ")"]) }, { name: "capacity", label: "Seats", type: "number", min: 1, value: s.capacity, required: true }], onsubmit: v => api("sessions/" + s.id, "POST", { ...v, examId: s.examId, capacity: Number(v.capacity) }).then(r => { reload(); return r; }) });
  }

  /* ---------- exams, labs, people ---------- */
  async function exams(panel, reload) {
    const d = await api("exams"), line = status(), pool = [...d.subjects.centre.map(s => ["centre|" + s.subject, s.subject + " · your questions (" + s.count + ")"]), ...d.subjects.gradepath.map(s => ["gradepath|" + s.subject, s.subject + " · GradePath (" + s.count + ")"])];
    panel.append(line.el, table([["Exam", e => [h("strong", {}, e.title), h("span", { className: "help ws-block" }, e.subjects.map(s => s.count + " " + s.name).join(", ") + " · " + e.minutes + " min · " + (e.source === "centre" ? "your questions" : "GradePath questions"))]], ["Fee", e => e.fee ? money(e.fee) : "Free", { num: 1 }], ["Status", e => tag(e.status)], ["", e => e.status === "draft" ? button("Open for booking", x => window.confirm("Open " + e.title + "? Its questions are chosen now and can't change.") && act(line, () => api("exams/" + e.id, "POST", { status: "open" }), "Open.", x.currentTarget).then(ok => ok && reload()), "quiet") : e.status === "open" ? button("Close", x => act(line, () => api("exams/" + e.id, "POST", { status: "closed" }), "Closed.", x.currentTarget).then(ok => ok && reload()), "quiet") : ""]], d.exams, { caption: "Exams", empty: "No exams yet." }),
      more("Create an exam", h("p", { className: "help" }, "GradePath questions are practice questions, not official JAMB or WAEC papers, and many still await teacher review. For a graded exam, add your own."), form({ submit: "Create exam", fields: [{ name: "title", label: "Title", required: true, max: 120 }, { name: "subjects", label: "Subjects", type: "select", multiple: true, required: true, options: pool, hint: "Hold Ctrl to choose more. Use one source per exam." }, { name: "count", label: "Questions per subject", type: "number", min: 1, max: 100, value: 10, required: true }, { name: "minutes", label: "Minutes", type: "number", min: 5, max: 300, value: 30, required: true }, { name: "fee", label: "Fee (₦), blank for free", inputMode: "decimal" }, { name: "showScore", label: "Show candidates their score at the end", type: "checkbox" }, { name: "instructions", label: "Instructions", type: "textarea", rows: 3, max: 2000, wide: true }],
        onsubmit: v => { const picked = v.subjects.map(x => x.split("|")), source = picked[0][0]; if (picked.some(x => x[0] !== source)) throw new Error("Choose subjects from one source."); return api("exams", "POST", { ...v, source, minutes: Number(v.minutes), subjects: picked.map(x => ({ name: x[1], count: Number(v.count) })) }).then(r => { reload(); return r; }); } })),
      more("Add your own questions", form({ submit: "Add questions", done: r => r.added + " questions added.", fields: [{ name: "subject", label: "Subject", required: true, max: 60 }, { name: "topic", label: "Topic", required: true, max: 80, value: "General" }, { name: "text", label: "Questions", type: "textarea", rows: 10, max: 400000, required: true, wide: true, placeholder: "What is the powerhouse of the cell?\nA. Nucleus\nB. Mitochondrion\nC. Ribosome\nD. Vacuole\nAnswer: B\nWhy: It releases energy in respiration.", hint: "Leave an empty line between questions. Each one needs an Answer line and a Why line." }], onsubmit: v => api("questions", "POST", { questions: parseQuestions(v) }).then(r => { reload(); return r; }) })));
  }
  function parseQuestions({ subject, topic, text }) {
    return text.split(/\n\s*\n/).map(x => x.trim()).filter(Boolean).map((block, index) => {
      const lines = block.split("\n").map(l => l.trim()), options = lines.filter(l => /^[A-E][.)]\s/i.test(l)).map(l => l.slice(2).trim()), answer = /^answer:\s*([A-E])/im.exec(block)?.[1], why = /^why:\s*(.+)$/im.exec(block)?.[1] || "";
      if (!answer || options.length < 2) throw new Error("Question " + (index + 1) + " needs lettered options and a line like Answer: B.");
      if (!why) throw new Error("Question " + (index + 1) + " needs a line that says why the answer is right, like Why: It releases energy.");
      return { subject: subject.trim(), topic: topic.trim(), stem: lines.slice(0, lines.findIndex(l => /^A[.)]\s/i.test(l))).join(" "), options, answer: answer.toUpperCase().charCodeAt(0) - 65, explanation: why };
    });
  }
  async function labs(panel, reload) {
    const { labs: list } = await api("labs"), line = status();
    panel.append(line.el);
    if (!list.length) panel.append(h("p", { className: "empty" }, "No labs yet."));
    for (const l of list) panel.append(more(l.name + " · " + l.capacity + " seats · " + l.working + " of " + l.devices.length + " computers working" + (l.status !== "active" ? " · " + words(l.status) : ""), table([["Computer", d => d.label], ["Status", d => tag(d.status, d.status === "working" ? undefined : "accent")], ["Problem", d => d.issue || "–"], ["", d => { const set = (next, ask, done) => button(ask[0], e => { const note = window.prompt(ask[1]); if (note) act(line, () => api("devices/" + d.id, "POST", { status: next, note }), done, e.currentTarget).then(ok => ok && reload()); }, "quiet"); return [set("faulty", ["Report a fault", "What's wrong with it?"], "Reported."), ...(manages() ? [d.status !== "working" ? set("working", ["Fixed", "What was fixed?"], "Back in use.") : null, set("retired", ["Retire", "Why is it retired?"], "Retired.")] : [])].filter(Boolean); }]], l.devices, { caption: "Computers in " + l.name, empty: "No computers added." }),
      manages() ? form({ submit: "Save lab", keep: true, fields: [{ name: "name", label: "Name", value: l.name, required: true, max: 60 }, { name: "capacity", label: "Seats", type: "number", min: 1, max: 2000, value: l.capacity, required: true }, { name: "status", label: "Status", type: "select", value: l.status, options: [["active", "In use"], ["maintenance", "Under maintenance"], ["closed", "Closed"]] }], onsubmit: v => api("labs/" + l.id, "POST", { ...v, capacity: Number(v.capacity) }).then(r => { reload(); return r; }) }) : null,
      manages() ? form({ submit: "Add computers", done: r => r.added + " added.", fields: [{ name: "prefix", label: "Name starts with", value: "PC", max: 20 }, { name: "from", label: "First number", type: "number", min: 1, value: l.devices.length + 1 }, { name: "count", label: "How many", type: "number", min: 1, max: 200, value: 1, required: true }], onsubmit: v => api("devices", "POST", { ...v, labId: l.id }).then(r => { reload(); return r; }) }) : null));
    if (manages()) panel.append(more("Add a lab", form({ submit: "Add lab", fields: [{ name: "name", label: "Name", required: true, max: 60 }, { name: "capacity", label: "Seats", type: "number", min: 1, max: 2000, required: true }], onsubmit: v => api("labs", "POST", { ...v, capacity: Number(v.capacity) }).then(r => { reload(); return r; }) })));
  }
  async function candidates(panel, reload) {
    const { candidates: list } = await api("candidates?limit=100&q=" + encodeURIComponent(chosen.q || "")), line = status();
    const search = h("input", { type: "search", value: chosen.q || "", maxLength: 60, onchange: () => { chosen.q = search.value; reload(); } });
    panel.append(h("label", { className: "field ws-narrow" }, "Search by name, phone or number", search), line.el, table([["Name", c => c.fullName], ["Phone", c => c.phone], ["Number", c => c.registrationNo || "–"], ["Bookings", c => c.bookings, { num: 1 }], ["Identity", c => [tag(c.verification), c.note ? h("span", { className: "help ws-block" }, c.note) : null].filter(Boolean)], ["", c => c.verification === "refused" ? "" : button("Refuse identity", e => { const note = window.prompt("Why did the identity check fail?"); if (note) act(line, () => api("candidates/" + c.id, "POST", { verification: "refused", note }), "Recorded.", e.currentTarget).then(ok => ok && reload()); }, "quiet")]], list, { caption: "Candidates", empty: "No candidates found." }));
  }
  async function results(panel) {
    const { results: list } = await api("results?limit=500"), line = status();
    const csv = () => { const cell = v => { const s = String(v ?? ""); return '"' + (/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"'; }; const text = [["Reference", "Name", "Registration number", "Exam", "Score", "Out of", "Submitted"], ...list.map(r => [r.reference, r.fullName, r.registrationNo, r.exam, r.score, r.maxScore, new Date(r.submittedAt).toISOString()])].map(r => r.map(cell).join(",")).join("\r\n"); K.openFile({ name: "results.csv", mime: "text/csv", data: btoa(String.fromCharCode(...new TextEncoder().encode("﻿" + text))) }); };
    panel.append(table([["Candidate", r => [h("strong", {}, r.fullName), h("span", { className: "help ws-block" }, r.reference)]], ["Exam", r => r.exam], ["Score", r => r.score + " / " + r.maxScore, { num: 1 }], ["Subjects", r => r.subjects.map(s => s.name + " " + s.correct + "/" + s.total).join(", ")], ["Submitted", r => when(r.submittedAt)]], list, { caption: "Results", empty: "No results yet." }), line.el);
    if (list.length) panel.append(h("div", { className: "actions" }, button("Download as a spreadsheet (CSV)", e => act(line, async () => csv(), "Downloaded.", e.currentTarget))));
  }
  async function people(panel, reload) {
    const d = await api("people"), line = status(), codes = h("div", {});
    panel.append(line.el, table([["Name", m => m.name], ["Email", m => m.email], ["Role", m => tag(m.role)], ["", m => m.role === "owner" ? "" : button("Remove", e => window.confirm("Remove " + m.name + "?") && act(line, () => api("people/" + m.userId + "/remove", "POST"), "Removed.", e.currentTarget).then(ok => ok && reload()), "quiet")]], d.members, { caption: "People" }), d.invites.length ? h("p", { className: "help" }, "Waiting: " + d.invites.map(i => i.email).join(", ")) : null,
      more("Invite someone", form({ submit: "Get an invite code", done: "", fields: [{ name: "email", label: "Email", type: "email", required: true }, { name: "fullName", label: "Full name", max: 80 }, { name: "phone", label: "Phone", type: "tel", max: 20 }, { name: "role", label: "Role", type: "select", options: [["invigilator", "Invigilator"], ...(centre.role === "owner" ? [["manager", "Manager"]] : [])] }], onsubmit: async v => { const r = await api("people", "POST", v); codes.replaceChildren(K.secret("Invite code for " + r.email, r.code, "They sign in with that email, open CBT centres and enter the code. Works once.")); } }), codes));
  }
  if (host) K.onPage("centres", load);

  /* ================= Exam hall ================= */
  const hall = document.getElementById("exam-body");
  let code = "", timer = null, saver = null;
  const remember = value => { try { value ? sessionStorage.setItem("gradepath-exam", value) : sessionStorage.removeItem("gradepath-exam"); } catch { /* private mode: a refresh asks for the code again */ } };
  const pendingKey = () => "gradepath-exam-wait-" + code.slice(0, 5);

  async function openHall() {
    clearInterval(timer); clearInterval(saver);
    try { code = sessionStorage.getItem("gradepath-exam") || ""; } catch { code = ""; }
    if (code) { try { await enter(code); return; } catch (error) { if (error.status !== 0) remember(""); } }
    const slug = (new URLSearchParams(location.search).get("centre") || "").toLowerCase(), result = h("div", {}), nodes = [];
    nodes.push(h("section", { className: "card" }, h("h2", {}, "Sit your exam"), form({ submit: "Enter", done: "", fields: [{ name: "code", label: "Your exam code", required: true, max: 23, placeholder: "ABCDE-FGHJK-MNPQR-STUVW" }], onsubmit: v => enter(v.code) })));
    if (/^[a-z0-9-]{3,40}$/.test(slug)) {
      try {
        const p = await call("/centre-page/" + slug);
        nodes.push(h("section", { className: "card" }, h("h2", {}, "Book a seat at " + p.centre.name), h("p", { className: "help" }, [p.centre.address, p.centre.phone].filter(Boolean).join(" · ")), table([["Exam", s => s.title], ["When", s => when(s.startsAt)], ["Fee", s => s.fee ? money(s.fee) : "Free", { num: 1 }], ["Seats left", s => s.seatsLeft, { num: 1 }]], p.sessions, { caption: "Sessions", empty: "No sessions are open for booking." }),
          p.sessions.some(s => s.seatsLeft) ? form({ submit: "Book my seat", done: "", fields: [{ name: "sessionId", label: "Session", type: "select", options: p.sessions.filter(s => s.seatsLeft).map(s => [s.id, s.title + ", " + when(s.startsAt)]) }, { name: "fullName", label: "Full name, as on your ID", required: true, max: 80, autocomplete: "name" }, { name: "phone", label: "Phone", type: "tel", required: true, max: 20, autocomplete: "tel" }, { name: "email", label: "Email", type: "email", autocomplete: "email" }, { name: "registrationNo", label: "Registration number, if you have one", max: 30 }, { name: "consent", label: p.centre.name + " may use these details for my booking and results.", type: "checkbox", required: true }],
            onsubmit: async v => { const b = await call("/centre-page/" + slug, "POST", v); result.replaceChildren(K.secret("Seat " + b.seat + " booked. Your exam code", b.code, "Reference " + b.reference + ". Write both down; we can't show the code again." + (b.fee ? " Pay " + money(b.fee) + " to the centre to confirm your seat." : "") + " Bring an ID.")); result.scrollIntoView({ block: "center" }); } }) : null, result));
      } catch (error) { nodes.push(h("section", { className: "card" }, ...K.gate(error, ""))); }
    }
    hall.replaceChildren(...nodes);
  }

  async function enter(value) {
    const v = await call("/exam/view", "POST", { code: value });
    code = value; remember(value);
    if (v.phase === "writing") return write(v);
    if (v.phase === "finished") return finished(v);
    const line = status();
    hall.replaceChildren(h("section", { className: "card" }, h("h2", {}, v.exam), h("p", {}, h("strong", {}, v.candidate), " · seat " + v.seat + ", " + v.lab + " · " + v.centre), h("p", {}, when(v.startsAt) + " · " + v.minutes + " minutes"), v.instructions ? h("p", { className: "ws-answer" }, v.instructions) : null,
      v.phase === "ready" ? button("Start my exam", e => act(line, async () => write(await call("/exam/start", "POST", { code })), "", e.currentTarget), "primary") : h("p", { className: "notice" }, v.payment === "unpaid" ? "Your fee isn't recorded yet. See the centre's desk." : "Wait for the invigilator to check you in and start the session."), " ", button("Check again", e => act(line, () => enter(code), "", e.currentTarget)), " ", button("Use another code", () => { remember(""); openHall(); }, "quiet"), line.el));
  }

  function finished(v) {
    clearInterval(timer); clearInterval(saver); remember("");
    try { localStorage.removeItem(pendingKey()); } catch { /* ignore */ }
    hall.replaceChildren(h("section", { className: "card" }, h("h2", { tabIndex: -1 }, "Exam submitted"), h("p", {}, v.candidate + " · " + v.exam + " · " + v.reference), v.maxScore ? stats([["Your score", v.score + " / " + v.maxScore], ...v.subjects.map(s => [s.name, s.score + " / 100"])]) : h("p", {}, "Your answers are safe. The centre will give you your result."), h("p", { className: "help" }, "You can leave this computer now."), button("Done", openHall)));
    hall.querySelector("h2").focus();
  }

  /* Question text with maths and underlining. richHtml escapes everything else, so a question can't carry code. */
  const rich = (tag, props, text) => { const el = h(tag, props); el.innerHTML = window.GradePathBank.richHtml(text); return el; };

  function write(v) {
    clearInterval(timer); clearInterval(saver);
    const list = v.subjects.flatMap(s => s.questions.map((q, i) => ({ ...q, subject: s.name, n: i + 1, of: s.questions.length }))), answers = { ...v.answers };
    let at = 0, waiting = {}, sending = false, submitting = false, ends = performance.now() + v.leftMs;
    try { waiting = JSON.parse(localStorage.getItem(pendingKey()) || "{}"); } catch { waiting = {}; }
    for (const id of Object.keys(waiting)) { if (!list.some(q => q.id === id)) delete waiting[id]; else if (waiting[id] === null) delete answers[id]; else answers[id] = waiting[id]; }
    const clock = h("span", { className: "cbt-timer", role: "timer", "aria-label": "Time left" }), saved = h("span", { className: "cbt-save", role: "status" }), line = status(), question = h("section", { className: "cbt-question", tabIndex: -1, "aria-live": "off" }), grid = h("div", { className: "cbt-grid", role: "group", "aria-label": "Questions" });
    const keep = () => { try { Object.keys(waiting).length ? localStorage.setItem(pendingKey(), JSON.stringify(waiting)) : localStorage.removeItem(pendingKey()); } catch { /* storage full: still held in memory */ } };
    const note = () => { const n = Object.keys(waiting).length; saved.textContent = n ? n + (n === 1 ? " answer" : " answers") + " waiting to send" : "All answers saved"; saved.dataset.state = n ? "error" : ""; };
    async function send(submit = false) {
      if (sending) return submit ? new Promise(resolve => setTimeout(resolve, 400)).then(() => send(true)) : undefined;
      const batch = { ...waiting };
      sending = true;
      try {
        const r = await call("/exam/save", "POST", { code, answers: batch, submit });
        for (const [id, choice] of Object.entries(batch)) if (waiting[id] === choice) delete waiting[id];
        keep(); note();
        if (r.finished) { finished(r); return r; }
        ends = performance.now() + r.leftMs; line.say("");
        return r;
      } catch (error) {
        note();
        if (submit) throw error;
        line.say(error.status === 0 ? "No connection. Keep going: your answers are kept on this computer and sent when it returns." : error.message, "error");
        return undefined;
      } finally { sending = false; }
    }
    function choose(q, index) { answers[q.id] = index; waiting[q.id] = index; keep(); note(); draw(); question.querySelector('[aria-checked="true"]').focus({ preventScroll: true }); clearTimeout(write.soon); write.soon = setTimeout(send, 900); }
    function draw(focus) {
      const q = list[at];
      question.replaceChildren(...[h("p", { className: "cbt-meta" }, q.subject + " · question " + q.n + " of " + q.of), q.passage ? h("details", { className: "cbt-passage", open: true }, h("summary", {}, "Passage"), rich("p", {}, typeof q.passage === "string" ? q.passage : q.passage.text || "")) : null, rich("p", { className: "cbt-stem" }, q.stem), q.image ? h("img", { className: "cbt-figure", src: q.image.src, alt: q.image.alt || "Diagram for this question" }) : null,
        h("div", { className: "cbt-options", role: "radiogroup", "aria-label": "Answers" }, q.options.map((o, i) => h("button", { type: "button", className: "cbt-option", role: "radio", "aria-checked": String(answers[q.id] === i), onclick: () => choose(q, i) }, h("span", { className: "cbt-letter", "aria-hidden": "true" }, String.fromCharCode(65 + i)), rich("span", {}, o))))].filter(Boolean));
      grid.replaceChildren(...list.map((x, i) => h("button", { type: "button", className: (answers[x.id] !== undefined ? "answered " : "") + (i === at ? "current" : ""), "aria-label": x.subject + " question " + x.n + (answers[x.id] !== undefined ? ", answered" : ", not answered"), "aria-current": i === at ? "true" : undefined, onclick: () => { at = i; draw(true); } }, String(x.n))));
      if (focus) question.focus({ preventScroll: true });
    }
    const move = step => { at = Math.max(0, Math.min(list.length - 1, at + step)); draw(true); };
    const submit = e => { const left = list.filter(q => answers[q.id] === undefined).length; if (submitting || !window.confirm((left ? left + (left === 1 ? " question has" : " questions have") + " no answer. " : "") + "Submit your exam? You can't change it after.")) return; submitting = true; act(line, () => send(true), "", e.currentTarget).finally(() => { submitting = false; }); };
    hall.replaceChildren(h("div", { className: "cbt-screen" }, h("div", { className: "cbt-bar" }, h("strong", {}, v.candidate + " · seat " + v.seat), h("div", { className: "cbt-bar-end" }, saved, clock)), h("div", { className: "cbt-main" }, h("div", { className: "ws-stack" }, question, h("div", { className: "cbt-foot" }, button("Previous", () => move(-1)), button("Next", () => move(1)), button("Submit exam", submit, "primary")), line.el), h("div", { className: "cbt-side" }, grid))));
    const show = () => { const left = Math.max(0, ends - performance.now()); clock.textContent = window.GradePathCBT.formatTime(left); clock.dataset.low = String(left < 300_000); if (left === 0 && !submitting) { submitting = true; send(true).catch(() => { line.say("Time is up. Your answers are kept here and will be sent when the connection returns.", "error"); }).finally(() => { setTimeout(() => { submitting = false; }, 5000); }); } };
    hall.onkeydown = event => { if (event.ctrlKey || event.altKey || event.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || !hall.contains(question)) return; const a = window.GradePathCBT.keyAction(event.key); if (a?.type === "answer" && a.index < list[at].options.length) { event.preventDefault(); choose(list[at], a.index); } else if (a?.type === "next" || a?.type === "prev") { event.preventDefault(); move(a.type === "next" ? 1 : -1); } };
    timer = setInterval(show, 1000); saver = setInterval(() => { if (!submitting) send(); }, 25_000);
    window.addEventListener("online", () => { if (hall.contains(question)) send(); });
    draw(true); show(); note();
    if (Object.keys(waiting).length) send();
  }
  if (hall) K.onPage("exam", openHall, { session: false });
})();
