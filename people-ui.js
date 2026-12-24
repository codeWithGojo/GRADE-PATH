/* Staff leave and workload, and salaries and payroll, in School Box online. Only people with a salary permission get the Payroll
   tab; everyone else sees their own payslips. The server and the database decide everything again. */
(function () {
  "use strict";
  const K = window.GradePathKit;
  if (!K) return;
  const { h, money, when, date, today, words, tag, button, status, act, form, table, stats, more, heading } = K;
  const HOW = [["transfer", "Transfer"], ["cash", "Cash"], ["cheque", "Cheque"], ["other", "Other"]];
  const USUAL_LEAVE = [{ name: "Annual leave", days: 20 }, { name: "Sick leave" }, { name: "Maternity leave" }, { name: "Study leave" }, { name: "Leave without pay", paid: false }];
  const EARNINGS = ["Basic", "Housing", "Transport"], DEDUCTIONS = ["Tax", "Pension"];
  const span = r => date(r.startsOn) + (r.endsOn === r.startsOn ? "" : " to " + date(r.endsOn));
  const daysText = n => n + (n === 1 ? " day" : " days");
  const small = text => h("span", { className: "help ws-block" }, text);

  function tabs({ school, info }) {
    const wide = (...keys) => keys.some(k => info.wide.includes(k)), on = m => !info.modulesOff.includes(m);
    const api = (path, method, data) => K.api("/schools/" + school.id + "/" + path, method, data), salaries = wide("salary.view", "salary.manage", "salary.approve");
    return [on("hr") && { id: "leave", label: "Leave", render: (panel, reload) => leaveTab(panel, reload, api) },
      on("payroll") && salaries && { id: "payroll", label: "Payroll", render: (panel, reload) => payrollTab(panel, reload, api, school) },
      on("payroll") && { id: "payslips", label: "My payslips", render: panel => payslipsTab(panel, api, school) }].filter(Boolean);
  }

  /* ---------- leave and workload ---------- */
  async function leaveTab(panel, reload, api) {
    const [d, load] = await Promise.all([api("leave"), api("workload")]), line = status(), again = ok => { if (ok) reload(); };
    const waiting = d.team.filter(r => r.can.decide), others = d.team.filter(r => !r.can.decide), state = r => [tag(r.status === "pending" ? "waiting" : r.status, r.status === "pending" ? "accent" : ""), r.decidedBy ? small("by " + r.decidedBy) : "", r.note ? small(r.note) : ""];
    const refuse = (r, decision, question, done) => e => { const note = window.prompt(question); if (note) act(line, () => api("leave/" + r.id + "/decision", "POST", { decision, note }), done, e.currentTarget).then(again); };
    const about = r => [h("strong", {}, r.type), small(span(r) + " · " + daysText(r.days)), r.reason ? small(r.reason) : ""];
    const actions = r => [r.can.decide && button("Approve", e => act(line, () => api("leave/" + r.id + "/decision", "POST", { decision: "approve" }), "Approved.", e.currentTarget).then(again), "primary"), r.can.decide && button("Reject", refuse(r, "reject", "Why are you rejecting this?", "Rejected.")), r.can.callOff && button("Call off", refuse(r, "call_off", "Why is this leave being called off?", "Called off."), "quiet"),
      r.can.cancel && button("Cancel", e => act(line, () => api("leave/" + r.id + "/cancel", "POST", {}), "Cancelled.", e.currentTarget).then(again), "quiet")].filter(Boolean);
    const set = d.balances.filter(b => b.days !== null);
    panel.append(set.length ? stats(set.map(b => [b.name + " left", b.left, "of " + daysText(b.days) + " in " + d.year + (b.waiting ? ", " + b.waiting + " waiting" : "")])) : null, line.el);
    if (waiting.length) panel.append(...heading("Waiting for you"), table([["Who", r => [r.who, r.leftNow === undefined ? "" : small(r.leftNow - r.days < 0 ? daysText(r.days - r.leftNow) + " more than is left" : daysText(r.leftNow) + " left this year")]], ["Leave", about], ["Asked", r => when(r.askedAt)], ["", actions]], waiting, { caption: "Leave waiting for you" }));
    panel.append(...heading("My leave", "Counted from Monday to Friday. Take off any public holidays yourself by asking for the days around them."), table([["Leave", about], ["State", state], ["", actions]], d.mine, { caption: "My leave", empty: "You haven't asked for leave." }),
      d.types.length ? more("Ask for leave", form({ submit: "Ask for leave", done: "Sent. You'll see the answer here.", fields: [{ name: "typeId", label: "Kind of leave", type: "select", options: d.types.map(t => [t.id, t.name + (t.paid ? "" : " (unpaid)")]) }, { name: "startsOn", label: "First day", type: "date", required: true }, { name: "endsOn", label: "Last day", type: "date", required: true }, { name: "reason", label: "Reason (optional)", max: 400, wide: true, hint: "Only you and whoever decides on your leave can read this" }],
        onsubmit: v => api("leave", "POST", v).then(x => { setTimeout(reload, 1200); return x; }) })) : h("p", { className: "help" }, d.can.setTypes ? "Set the kinds of leave first, below." : "Your school hasn't set its kinds of leave yet."));
    if (d.can.manage) panel.append(more("Staff leave (" + others.length + (d.awayToday ? ", " + d.awayToday + " away today" : "") + ")", table([["Who", r => r.who], ["Leave", about], ["State", state], ["", actions]], others, { caption: "Staff leave", empty: "No other staff leave." })));
    panel.append(load.all ? more("Workload", workload(load)) : more("What I teach", workload(load)));
    if (d.can.setTypes) panel.append(more("Kinds of leave", d.types.length ? table([["Kind", t => t.name], ["Days a year", t => t.days ?? "Not set", { num: 1 }], ["Paid", t => t.paid ? "Yes" : "No"], ["", t => button("Remove", e => window.confirm("Remove " + t.name + "? Leave already recorded stays.") && act(line, () => api("leave-types/" + t.id + "/archive", "POST", {}), "Removed.", e.currentTarget).then(again), "quiet")]], d.types, { caption: "Kinds of leave" })
      : h("div", { className: "actions" }, button("Add the usual kinds", e => act(line, () => api("leave-types", "POST", { types: USUAL_LEAVE }), "Added.", e.currentTarget).then(again))),
      form({ submit: "Add kind of leave", done: "Added.", fields: [{ name: "name", label: "Name", required: true, max: 60 }, { name: "days", label: "Days a year (blank for no set number)", type: "number", min: 1, max: 366 }, { name: "paid", label: "This leave is paid", type: "checkbox", value: true }], onsubmit: v => api("leave-types", "POST", v).then(x => { reload(); return x; }) })));
  }
  function workload(d) {
    const hours = m => (Math.round(m / 6) / 10) + " h", courses = d.staff.some(s => s.courses);
    return h("div", { className: "ws-stack" }, h("p", { className: "help" }, d.term ? d.term + ". Counted from the timetable, class subjects" + (courses ? " and courses." : ".") + (d.hasTimetable ? "" : " There's no timetable this term, so lessons show as 0.") : "Set the current term to count lessons."),
      table([["Name", s => [h("strong", {}, s.name), small([s.jobTitle, s.campus].filter(Boolean).join(" · "))]], ["Lessons a week", s => [String(s.lessons), s.lessons ? small(hours(s.minutes) + " over " + daysText(s.days)) : ""], { num: 1 }], ["Subjects", s => s.subjects, { num: 1 }], ["Classes", s => s.classes, { num: 1 }], ...(courses ? [["Courses", s => s.courses ? s.courses + " (" + s.units + " units)" : "0", { num: 1 }]] : []), ["Form class", s => s.formClasses || "–"]], d.staff, { caption: "Workload" }));
  }

  /* ---------- pay lines ---------- */
  /* Rows of kind, name and naira. read() gives them back for the server, which checks every one. */
  function lineEditor(lines) {
    const list = h("div", { className: "pay-lines" }), sum = h("p", { className: "help", role: "status" }), rowsOf = () => [...list.children].map(r => ({ kind: r.querySelector("select").value, name: r.querySelectorAll("input")[0].value, amount: r.querySelectorAll("input")[1].value }));
    const count = () => { const n = { earning: 0, deduction: 0 }; for (const l of rowsOf()) n[l.kind] += Math.round(Number(String(l.amount).replace(/[,\s₦]/g, "")) * 100) || 0; sum.textContent = "Earnings " + money(n.earning) + ", deductions " + money(n.deduction) + ", take-home " + money(n.earning - n.deduction) + "."; };
    const add = (l = {}) => {
      const row = h("div", { className: "pay-line field", role: "group", "aria-label": "Pay line" }, h("select", { "aria-label": "Kind", onchange: count }, [["earning", "Earning"], ["deduction", "Deduction"]].map(([value, text]) => h("option", { value, selected: value === (l.kind || "earning") }, text))),
        h("input", { type: "text", "aria-label": "Name", maxLength: 60, value: l.name || "", placeholder: "Basic", autocomplete: "off" }), h("input", { type: "text", "aria-label": "Amount in naira", inputMode: "decimal", value: l.amount ? String(l.amount / 100) : "", placeholder: "0", autocomplete: "off", oninput: count }),
        button("Remove", () => { const next = row.nextElementSibling || row.previousElementSibling; row.remove(); count(); (next?.querySelector("input") || adder).focus(); }, "quiet"));
      list.append(row); return row;
    };
    const adder = button("Add a line", () => add().querySelector("input").focus(), "quiet"), fill = from => { list.replaceChildren(); from.forEach(add); count(); };
    fill(lines?.length ? lines : [...EARNINGS.map(name => ({ kind: "earning", name })), ...DEDUCTIONS.map(name => ({ kind: "deduction", name }))]);
    return { el: h("div", { className: "ws-stack" }, h("p", { className: "help" }, "GradePath doesn't work out tax or pension. Enter the amounts your accountant gives you. Lines without an amount are left out."), list, h("div", { className: "actions" }, adder), sum), read: () => rowsOf().filter(l => l.amount.trim()), fill };
  }
  function payForm({ lines, structures = [], fields = [], submit, onsubmit }) {
    const editor = lineEditor(lines), f = form({ submit, keep: true, fields: [...(structures.length ? [{ name: "structure", label: "Start from a salary structure", type: "select", options: [["", "Choose, or fill in below"], ...structures.map(s => [s.id, s.name])] }] : []), ...fields], onsubmit: v => onsubmit({ ...v, lines: editor.read() }) });
    f.querySelector(".ws-fields").after(editor.el);
    if (f.inputs.structure) f.inputs.structure.addEventListener("change", () => { const s = structures.find(x => x.id === f.inputs.structure.value); if (s) editor.fill(s.lines); });
    return f;
  }
  function payslip(p, school) {
    const box = h("section", { className: "ws-box ac-card", "aria-label": "Payslip for " + p.title }), rows = [...p.lines.map(l => ({ name: l.name, amount: l.kind === "earning" ? l.amount : -l.amount })), { name: "Take-home pay", amount: p.net, total: true }];
    box.append(window.GradePathShell.badge() || "", h("h3", {}, school.name), h("p", {}, "Payslip · " + p.title), h("p", {}, [p.name, p.staffNo, p.jobTitle].filter(Boolean).join(" · ") + (p.paidOn ? " · paid " + date(p.paidOn) : "")),
      table([["", r => r.total ? h("strong", {}, r.name) : r.name], ["Amount", r => r.total ? h("strong", {}, money(r.amount)) : money(r.amount), { num: 1 }]], rows, { caption: "Payslip lines" }), p.note ? h("p", {}, p.note) : "", h("div", { className: "actions ac-no-print" }, button("Print or save as PDF", () => K.printOnly(box))));
    return box;
  }

  /* ---------- payroll ---------- */
  const STATE = { draft: "draft", submitted: "waiting for approval", approved: "to pay", paid: "paid", cancelled: "cancelled" };
  async function payrollTab(panel, reload, api, school) {
    const d = await api("payroll"), line = status(), box = h("div", {}), again = ok => { if (ok) reload(); }, show = el => { box.replaceChildren(el); box.scrollIntoView({ block: "nearest" }); };
    const openRun = id => act(line, async () => show(await runView(id)), "");
    const paidStaff = d.staff.filter(p => p.lines.length), monthly = paidStaff.reduce((n, p) => n + p.net, 0);
    panel.append(stats([["On salary", paidStaff.length], ["Take-home pay a month", money(monthly)], ["Waiting for approval", d.runs.filter(r => r.status === "submitted").length]]), h("p", { className: "help" }, "Only the owner and people the owner gives a salary role can see this. Whoever works on a payroll can't approve it."), line.el,
      ...heading("Payroll"), table([["Payroll", r => [h("strong", {}, r.name), small(r.kind === "extra" ? "Extra payment, " + date(r.period).replace(/^1\s/, "") : r.people + (r.people === 1 ? " person" : " people"))]], ["Take-home", r => money(r.net), { num: 1 }], ["State", r => [tag(STATE[r.status], r.status === "submitted" ? "accent" : ""), r.paidOn ? small(date(r.paidOn)) : r.sentBy && r.status === "submitted" ? small("from " + r.sentBy) : ""]], ["", r => button("Open", () => openRun(r.id), "quiet")]], d.runs, { caption: "Payroll", empty: "No payroll yet." }));
    if (d.can.manage) panel.append(more("Start a payroll", h("p", { className: "help" }, "A monthly payroll starts with everyone who has a salary that month. An extra payment starts empty, for a bonus, arrears or a correction."),
      form({ submit: "Start", done: "", fields: [{ name: "month", label: "Month", type: "month", required: true, value: d.today.slice(0, 7) }, { name: "kind", label: "Kind", type: "select", options: [["monthly", "Monthly salaries"], ["extra", "Extra payment"]] }, { name: "name", label: "Name (extra payments only)", max: 60, placeholder: "End of year bonus" }], onsubmit: async v => { const { run } = await api("payroll", "POST", v); show(await runView(run.id)); } })));
    panel.append(box, more("Salaries", table([["Name", p => [h("strong", {}, p.name), small([p.jobTitle, p.staffNo, p.state === "active" ? "" : words(p.state)].filter(Boolean).join(" · "))]], ["Earnings", p => p.lines.length ? money(p.gross) : "–", { num: 1 }], ["Take-home", p => p.lines.length ? money(p.net) : "–", { num: 1 }], ["Since", p => [p.from ? date(p.from) : "No salary set", p.nextFrom ? small("Changes " + date(p.nextFrom)) : ""]],
      ["", p => [d.can.manage && button(p.lines.length ? "Change" : "Set salary", () => show(salaryForm(p)), "quiet"), button("History", () => act(line, async () => show(await historyView(p)), ""), "quiet")].filter(Boolean)]], d.staff, { caption: "Salaries" })));
    panel.append(more("Salary structures", h("p", { className: "help" }, "A starting point, like Grade level 8. Changing one doesn't change anyone's pay until you set their salary again."),
      table([["Structure", s => s.name], ["Earnings", s => money(s.gross), { num: 1 }], ["Take-home", s => money(s.net), { num: 1 }], ["", s => d.can.manage && [button("Change", () => show(h("section", { className: "ws-box", "aria-label": "Change " + s.name }, h("h3", {}, s.name), structureForm(s))), "quiet"), button("Remove", e => window.confirm("Remove " + s.name + "? Nobody's pay changes.") && act(line, () => api("salary-structures/" + s.id + "/archive", "POST", {}), "Removed.", e.currentTarget).then(again), "quiet")]]], d.structures, { caption: "Salary structures", empty: "None yet." }), d.can.manage && more("New salary structure", structureForm())));

    function structureForm(s) { return payForm({ lines: s?.lines, submit: s ? "Save structure" : "Add structure", fields: [{ name: "name", label: "Name", required: true, max: 60, value: s?.name || "" }], onsubmit: v => api("salary-structures" + (s ? "/" + s.id : ""), "POST", v).then(x => { reload(); return x; }) }); }
    function salaryForm(p) {
      const f = payForm({ lines: p.lines, structures: d.structures, submit: "Save salary", fields: [{ name: "from", label: "Starts on", type: "date", required: true, value: d.today.slice(0, 8) + "01" }, { name: "note", label: "Note", max: 200, placeholder: "Promotion" }], onsubmit: v => api("salaries/" + p.userId, "POST", v).then(x => { reload(); return x; }) });
      return h("section", { className: "ws-box", "aria-label": "Salary for " + p.name }, h("h3", {}, p.name), f, p.lines.length ? h("div", { className: "actions" }, button("Stop this salary", e => window.confirm("Stop paying " + p.name + " from " + date(f.inputs.from.value || d.today) + "?") && act(line, () => api("salaries/" + p.userId, "POST", { stop: true, from: f.inputs.from.value || d.today }), "Stopped.", e.currentTarget).then(again), "quiet")) : null);
    }
    async function historyView(p) {
      const hist = await api("salaries/" + p.userId), view = h("div", {});
      return h("section", { className: "ws-box", "aria-label": "Pay history for " + p.name }, h("h3", {}, p.name), table([["From", s => date(s.from)], ["Take-home", s => s.lines.length ? money(s.net) : "Stopped", { num: 1 }], ["Set by", s => [s.setBy, s.note ? small(s.note) : ""]]], hist.salaries, { caption: "Salary history", empty: "No salary has been set." }),
        table([["Payslip", s => s.title], ["Paid", s => date(s.paidOn)], ["Take-home", s => money(s.net), { num: 1 }], ["", s => button("Open", () => view.replaceChildren(payslip(s, school)), "quiet")]], hist.payslips, { caption: "Payslips", empty: "No payslips yet." }), view);
    }
    async function runView(id) {
      const { run: r, slips, leftOut, can } = await api("payroll/" + id), say = status(), detail = h("div", {}), reopen = async () => { reload(); }, section = h("section", { className: "ws-box", "aria-label": "Payroll " + r.name });
      const go = (step, extra, done) => e => act(say, () => api("payroll/" + r.id + "/step", "POST", { step, ...extra }), done, e.currentTarget).then(ok => ok && setTimeout(reopen, 900));
      const why = (step, question, done) => e => { const note = window.prompt(question), at = e.currentTarget; if (note) act(say, () => api("payroll/" + r.id + "/step", "POST", { step, note }), done, at).then(ok => ok && setTimeout(reopen, 900)); };
      const stay = async () => { section.replaceWith(await runView(r.id)); };
      const edit = p => detail.replaceChildren(h("h4", {}, p.name), payForm({ lines: p.lines, structures: d.structures, submit: "Save on this payroll", fields: [{ name: "note", label: "Note on the payslip", max: 200, value: p.note || "" }], onsubmit: v => api("payroll/" + r.id + "/slips", "POST", { userId: p.userId, ...v }).then(async x => { await stay(); return x; }) }));
      const change = p => !p.before ? (r.kind === "extra" ? "" : "New") : p.net === p.before.net ? "No change" : (p.net > p.before.net ? "Up " : "Down ") + money(Math.abs(p.net - p.before.net));
      section.append(h("h3", {}, r.name), h("p", { className: "help" }, [words(STATE[r.status]), "made by " + r.madeBy, r.sentBy && "sent by " + r.sentBy, r.approvedBy && "approved by " + r.approvedBy, r.paidOn && "paid " + date(r.paidOn) + (r.reference ? " (" + r.reference + ")" : "")].filter(Boolean).join(" · ")), r.note ? h("p", { className: "notice" }, r.note) : "",
        stats([["People", r.people], ["Earnings", money(r.gross)], ["Deductions", money(r.deductions)], ["Take-home", money(r.net)]]),
        table([["Name", p => [p.name, p.note ? small(p.note) : ""]], ["Earnings", p => money(p.gross), { num: 1 }], ["Deductions", p => money(p.deductions), { num: 1 }], ["Take-home", p => [money(p.net), change(p) ? small(change(p)) : ""], { num: 1 }], ["", p => [button("Payslip", () => { detail.replaceChildren(payslip(p, school)); detail.scrollIntoView({ block: "nearest" }); }, "quiet"), can.edit && p.userId && button("Edit", () => edit(p), "quiet"), can.edit && p.userId && button("Take off", e => act(say, () => api("payroll/" + r.id + "/slips", "POST", { userId: p.userId, remove: true }), "Taken off.", e.currentTarget).then(ok => ok && stay()), "quiet")].filter(Boolean)]], slips, { caption: "Payslips on this payroll", empty: "Nobody is on this payroll yet." }), detail);
      if (can.edit && leftOut.length) { const pick = h("select", { "aria-label": "Person to add" }, leftOut.map(p => h("option", { value: p.userId }, p.name + (p.lines.length ? "" : " (no salary set)")))); section.append(h("div", { className: "ws-row" }, h("label", { className: "field" }, "Not on this payroll (" + leftOut.length + ")", pick), button("Add", () => edit(leftOut.find(p => p.userId === pick.value))))); }
      if (can.why) section.append(h("p", { className: "notice" }, can.why));
      section.append(h("div", { className: "actions" }, [can.approve && button("Approve", go("approve", {}, "Approved."), "primary"), can.send && button("Send for approval", go("send", {}, "Sent. Someone else approves it."), "primary"), can.back && button("Send back", why("back", "What needs to change?", "Sent back.")), slips.length && button("Download list", () => download(r, slips), "quiet"), can.cancel && button("Cancel payroll", why("cancel", "Why is this payroll being cancelled?", "Cancelled."), "quiet"), button("Close", () => section.remove(), "quiet")].filter(Boolean)), say.el);
      if (can.pay) section.append(h("h4", {}, "Mark as paid"), h("p", { className: "help" }, "Pay your staff from your bank first; GradePath doesn't move money. Staff see their payslips after this, and it can't be undone."), form({ submit: "Mark as paid", done: "Paid. Staff can see their payslips.", fields: [{ name: "method", label: "How it was paid", type: "select", options: HOW }, { name: "reference", label: "Bank reference", max: 80 }, { name: "paidOn", label: "Date paid", type: "date", value: today(), max: today() }], onsubmit: v => api("payroll/" + r.id + "/step", "POST", { step: "paid", ...v }).then(x => { setTimeout(reopen, 1200); return x; }) }));
      return section;
    }
  }
  /* A cell that starts like a formula gets an apostrophe, so a spreadsheet shows it instead of running it. */
  function download(run, slips) {
    const cell = v => { const s = String(v ?? ""), safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s; return '"' + safe.replace(/"/g, '""') + '"'; }, rows = [["Name", "Staff number", "Job title", "Earnings", "Deductions", "Take-home", "Note"], ...slips.map(p => [p.name, p.staffNo, p.jobTitle, p.gross / 100, p.deductions / 100, p.net / 100, p.note])];
    const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map(r => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" })); h("a", { href: url, download: "payroll-" + run.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".csv" }).click(); setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  async function payslipsTab(panel, api, school) {
    const { payslips } = await api("payslips"), view = h("div", {});
    panel.append(h("p", { className: "help" }, "Your payslips appear here once your school marks a payroll as paid. Colleagues can't see them."), table([["Payslip", p => p.title], ["Paid", p => date(p.paidOn)], ["Take-home", p => money(p.net), { num: 1 }], ["", p => button("Open", () => { view.replaceChildren(payslip(p, school)); view.scrollIntoView({ block: "nearest" }); }, "quiet")]], payslips, { caption: "My payslips", empty: "No payslips yet." }), view);
  }

  window.GradePathPeople = { tabs };
})();
