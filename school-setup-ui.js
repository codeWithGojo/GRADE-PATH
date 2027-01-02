/* How a school is set up, in School Box online: details, optional modules, campuses, departments, roles, the activity
   log and totals by campus. school-ops-ui.js shows these as tabs, and gives each person only the ones their roles allow.
   The server checks every action again. */
(function () {
  "use strict";
  const K = window.GradePathKit;
  if (!K) return;
  const { h, money, when, date, percent, words, tag, button, status, act, form, table, stats, more, heading } = K;
  const DEPARTMENT_KINDS = [["department", "Department"], ["faculty", "Faculty or school"], ["unit", "Unit"]];

  /* Every tab gets { school, info, refresh }. refresh() loads the school again and comes back to the same tab. */
  function tabs(ctx) {
    const { school, info } = ctx, can = key => info.permissions.includes(key), wide = key => info.wide.includes(key);
    const api = (path, method, data) => K.api("/schools/" + school.id + "/" + path, method, data);
    const open = info.campuses.filter(c => c.status === "active");
    return [
      can("students.view") && info.campuses.length > 1 && { id: "campuses", label: "Campuses", render: panel => renderCampuses(panel, api) },
      (can("roles.assign") || can("roles.manage")) && { id: "roles", label: "Roles", render: (panel, reload) => renderRoles(panel, reload, api) },
      (wide("settings.manage") || wide("campuses.manage") || wide("assessment.manage")) && { id: "setup", label: "School setup", render: panel => renderSetup(panel, api, ctx, open), typeOf: page => typePart(page, api, ctx) },
      wide("audit.view") && { id: "activity", label: "Activity log", render: panel => renderActivity(panel, api) }
    ];
  }

  /* ---------- totals by campus ---------- */
  async function renderCampuses(panel, api) {
    const r = await api("campus-report"), withFees = r.campuses.some(c => c.fees), one = r.campuses.length === 1;
    panel.append(h("p", { className: "help" }, "Attendance covers the last 30 days" + (withFees ? ", and fees the current term." : ".")),
      one ? null : stats([["Students", r.totals.students], ["Classes", r.totals.classes], ["Attendance", percent(r.totals.attendance)], r.totals.fees && ["Outstanding fees", money(r.totals.fees.outstanding), money(r.totals.fees.paid) + " paid"]]),
      table([["Campus", c => [h("strong", {}, c.name), c.status === "closed" ? [" ", tag("closed")] : null].flat().filter(Boolean)], ["Students", c => c.students, { num: 1 }], ["Classes", c => c.classes, { num: 1 }], ["Attendance", c => percent(c.attendance), { num: 1 }],
        ...(withFees ? [["Billed", c => c.fees ? money(c.fees.billed) : "–", { num: 1 }], ["Paid", c => c.fees ? money(c.fees.paid) : "–", { num: 1 }], ["Outstanding", c => c.fees ? money(c.fees.outstanding) : "–", { num: 1 }]] : [])], r.campuses, { caption: "Campuses" }));
  }

  /* ---------- roles ---------- */
  const areas = permissions => [...new Set(permissions.map(p => p.area))];

  /* A role's form: its name, then one group of tick boxes for each area. Only what this person can do themselves is offered. */
  function roleForm(data, role, onsubmit) {
    const boxes = {}, el = form({ submit: role ? "Save role" : "Create role", keep: Boolean(role), done: "Saved.", fields: [
      { name: "name", label: "Role name", required: true, max: 40, value: role?.name, placeholder: "Fees desk" }, { name: "description", label: "What it's for", max: 200, value: role?.description }],
      onsubmit: v => onsubmit({ ...v, permissions: Object.keys(boxes).filter(key => boxes[key].checked) }) });
    const groups = areas(data.permissions).map(area => h("fieldset", { className: "ws-ticks" }, h("legend", {}, area), data.permissions.filter(p => p.area === area).map(p => {
      const mine = data.held.includes(p.key);
      boxes[p.key] = h("input", { type: "checkbox", checked: Boolean(role?.permissions.includes(p.key)), defaultChecked: Boolean(role?.permissions.includes(p.key)), disabled: !mine });
      return h("label", { className: "ws-check" }, boxes[p.key], h("span", {}, p.label, p.sensitive ? [" ", tag("sensitive", "accent")] : null, mine ? null : h("span", { className: "help ws-block" }, "You don't have this yourself")));
    })));
    el.querySelector(".actions").before(h("div", { className: "ws-tick-groups" }, groups));
    return el;
  }

  async function renderRoles(panel, reload, api) {
    const data = await api("roles"), line = status(), label = key => data.permissions.find(p => p.key === key);
    const list = role => areas(role.permissions.map(label).filter(Boolean)).map(area => h("p", {}, h("strong", {}, area + ": "), role.permissions.map(label).filter(p => p?.area === area).map(p => p.label).join("; ") + "."));
    const show = role => more(role.name + (role.holders ? " · " + role.holders + (role.holders === 1 ? " person" : " people") : ""),
      role.description ? h("p", { className: "help" }, role.description) : null, ...(role.permissions.length ? list(role) : [h("p", {}, "No extra access. Teachers work with the classes and subjects they are given.")]),
      !role.builtIn && data.canManage ? [roleForm(data, role, v => api("roles/" + role.id, "POST", v).then(reload)),
        button("Archive role", e => window.confirm("Archive " + role.name + "? Anyone holding it loses what it allows straight away.") && act(line, () => api("roles/" + role.id, "POST", { name: role.name, description: role.description, permissions: role.permissions, status: "archived" }), "Archived.", e.currentTarget).then(ok => ok && reload()))] : null);
    const own = data.roles.filter(r => !r.builtIn);
    panel.append(h("p", { className: "help" }, "A role decides what someone can see and do. Give roles to people in the Staff tab, for the whole school or one campus or department. Only finance roles see money, and only the owner and salary roles see what staff earn."), line.el,
      ...heading("Ready-made roles"), h("div", {}, data.roles.filter(r => r.builtIn).map(show)),
      own.length || data.canManage ? heading("Your school's own roles") : null, own.length ? h("div", {}, own.map(show)) : data.canManage ? h("p", { className: "empty" }, "None yet. Create one when no ready-made role fits.") : null,
      data.canManage ? more("Create a role", roleForm(data, null, v => api("roles", "POST", v).then(reload))) : null);
  }

  /* ---------- school setup ---------- */
  const TYPE_HINT = "Changes the class levels you can pick. A university also gets programmes and courses. Nothing you've saved is deleted, and you can change it back.";
  /* The type of school on its own, for the Settings page. */
  async function typePart(page, api, { refresh }) {
    const s = await api("settings"); if (!s.can.settings) return;
    page.append(...heading("Type of school"), form({ submit: "Change type", keep: true, fields: [{ name: "kind", label: "This school is a", type: "select", value: s.kind, options: Object.entries(s.kinds), hint: TYPE_HINT }], onsubmit: v => api("settings", "POST", { name: s.name, kind: v.kind }).then(refresh) }));
  }
  async function renderSetup(panel, api, ctx, open) {
    const s = await api("settings"), line = status(), { refresh } = ctx;
    const done = work => event => act(line, work, "Saved.", event.currentTarget).then(ok => ok && refresh());
    panel.append(line.el);
    if (s.can.settings) panel.append(...heading("School details"), form({ submit: "Save details", keep: true, fields: [{ name: "name", label: "School name", value: s.name, required: true, max: 120 },
      { name: "kind", label: "Type of school", type: "select", value: s.kind, options: Object.entries(s.kinds), hint: TYPE_HINT }], onsubmit: v => api("settings", "POST", v).then(refresh) }),
    ...heading("Modules", "Switch off what your school doesn't use. Records are kept and come back when you switch it on again. Student records, classes and results are always on."),
    h("ul", { className: "ws-list ws-switches" }, s.modules.map(m => h("li", {}, h("div", {}, h("strong", {}, m.name), h("span", { className: "help" }, m.about)),
      h("button", { type: "button", "aria-label": "Switch " + (m.enabled ? "off " : "on ") + m.name, onclick: event => (!m.enabled || window.confirm("Switch off " + m.name + "? Staff, students and parents stop seeing it straight away. Nothing is deleted.")) && done(() => api("modules/" + m.id, "POST", { enabled: !m.enabled }))(event) }, m.enabled ? "Switch off" : "Switch on")))));
    const names = ctx.info.wide.includes("assessment.manage") ? [...await window.GradePathApprovals.settingsPart(api, refresh, ctx.info.headTitle), ...await window.GradePathProgrammes.settingsPart(api, refresh)] : [];
    if (!s.can.campuses) { panel.append(...names); return; }
    const campusFields = c => [{ name: "name", label: "Campus name", value: c?.name, required: true, max: 80 }, { name: "address", label: "Address", value: c?.address, max: 200 }];
    panel.append(...heading("Campuses", open.length > 1 ? "Classes, students and invoices each belong to one campus." : "Your school has one campus, so nothing else changes. Add another only if you run more than one site."),
      h("div", {}, s.campuses.map(c => more(c.name + (c.isDefault ? " · main" : "") + (c.status === "closed" ? " · closed" : ""), form({ submit: "Save campus", keep: true, fields: campusFields(c), onsubmit: v => api("campuses/" + c.id, "POST", { ...v, status: c.status }).then(refresh) }),
        c.isDefault ? null : button(c.status === "closed" ? "Open again" : "Close campus", done(() => api("campuses/" + c.id, "POST", { name: c.name, address: c.address, status: c.status === "closed" ? "active" : "closed" })))))),
      more("Add a campus", form({ submit: "Add campus", fields: campusFields(), onsubmit: v => api("campuses", "POST", v).then(refresh) })));
    const faculties = s.departments.filter(d => d.kind === "faculty" && d.status === "active");
    const departmentFields = d => [{ name: "name", label: "Name", value: d?.name, required: true, max: 80, placeholder: "Science" }, { name: "kind", label: "Kind", type: "select", value: d?.kind || "department", options: DEPARTMENT_KINDS },
      ...(faculties.some(x => x.id !== d?.id) ? [{ name: "parentId", label: "Part of", type: "select", value: d?.parentId || "", options: [["", "Nothing"], ...faculties.filter(x => x.id !== d?.id).map(x => [x.id, x.name])] }] : [])];
    const parent = d => s.departments.find(x => x.id === d.parentId)?.name;
    panel.append(...heading("Departments", "Optional. Group subjects and classes so a head of department sees only their own."),
      s.departments.length ? h("div", {}, s.departments.map(d => more(d.name + " · " + d.kind + (parent(d) ? " in " + parent(d) : "") + (d.status === "archived" ? " · archived" : ""), form({ submit: "Save", keep: true, fields: departmentFields(d), onsubmit: v => api("departments/" + d.id, "POST", { ...v, status: d.status }).then(refresh) }),
        button(d.status === "archived" ? "Restore" : "Archive", done(() => api("departments/" + d.id, "POST", { name: d.name, kind: d.kind, parentId: d.parentId, status: d.status === "archived" ? "active" : "archived" })))))) : h("p", { className: "empty" }, "No departments yet."),
      more("Add a department", form({ submit: "Add department", fields: departmentFields(), onsubmit: v => api("departments", "POST", v).then(refresh) })));
    panel.append(...names);
  }

  /* ---------- the activity log ---------- */
  const ACTIONS = { "document.issue": "Issued a document", "document.replace": "Issued a corrected document", "document.withdraw": "Withdrew a document", "document.share": "Shared a document", "document.unshare": "Stopped sharing a document", "document.view": "Opened a document", "document.template": "Saved a document template", "document.template_archive": "Removed a document template", "document.template_restore": "Brought back a document template", "jamb.enrol": "Enrolled JAMB candidates", "jamb.withdraw": "Withdrew a JAMB candidate", "jamb.schedule": "Scheduled a JAMB mock", "jamb.change": "Changed a JAMB mock", "jamb.cancel": "Cancelled a JAMB mock", "school.look": "Changed the school badge", "school.menu": "Changed the menu", "leave.request": "Asked for leave", "leave.approve": "Approved leave", "leave.reject": "Rejected leave", "leave.call_off": "Called off leave", "leave.cancel": "Cancelled a leave request", "leave.type": "Added kinds of leave", "leave.type_archive": "Removed a kind of leave", "salary.structure": "Saved a salary structure", "salary.structure_archive": "Removed a salary structure", "salary.set": "Set a salary", "salary.stop": "Stopped a salary", "payroll.create": "Started a payroll", "payroll.edit": "Changed a payslip on a draft payroll", "payroll.remove": "Took someone off a draft payroll", "payroll.send": "Sent a payroll for approval", "payroll.back": "Sent a payroll back", "payroll.approve": "Approved a payroll", "payroll.paid": "Marked a payroll as paid", "payroll.cancel": "Cancelled a payroll", "reversal.request": "Asked for a reversal", "reversal.approve": "Approved a reversal", "reversal.reject": "Rejected a reversal", "reversal.cancel": "Cancelled a request for a reversal", "refund.request": "Asked for a refund", "refund.approve": "Approved a refund", "refund.reject": "Rejected a refund", "refund.cancel": "Cancelled a request for a refund", "discount.request": "Asked for a discount", "discount.approve": "Approved a discount", "discount.reject": "Rejected a discount", "discount.cancel": "Cancelled a request for a discount", "scholarship.request": "Asked for a scholarship", "scholarship.approve": "Approved a scholarship", "scholarship.reject": "Rejected a scholarship", "scholarship.cancel": "Cancelled a request for a scholarship", "expense.request": "Asked for an expense", "expense.approve": "Approved an expense", "expense.reject": "Rejected an expense", "expense.cancel": "Cancelled a request for an expense", "expense.paid": "Marked an expense as paid", "scholarship.end": "Ended a scholarship", "finance.category": "Added money categories", "finance.category_archive": "Removed a money category", "vendor.save": "Saved a vendor", "income.record": "Recorded other income", "budget.save": "Saved a budget", "ledger.open": "Opened the books", "ledger.close": "Closed an accounting period", "ledger.reopen": "Reopened an accounting period", "ledger.account": "Saved an account in the books", "journal.request": "Asked for a journal", "journal.approve": "Approved a journal", "journal.reject": "Rejected a journal", "journal.cancel": "Cancelled a journal", "approval.stages": "Changed the approval steps", "approval.limits": "Set an approval limit", "approval.limits_remove": "Removed an approval limit", "approval.standin": "Added an approval stand-in", "approval.standin_end": "Ended an approval stand-in", "approval.deadline": "Changed the approval deadline", "expense.approve_step": "Approved a step of an expense", "refund.approve_step": "Approved a step of a refund", "reversal.approve_step": "Approved a step of a reversal", "discount.approve_step": "Approved a step of a discount", "scholarship.approve_step": "Approved a step of a scholarship", "approval.submit": "Submitted results for approval", "approval.approve": "Approved results", "approval.return": "Sent results back", "approval.withdraw": "Took back submitted results", "programme.place": "Put students on a programme", "programme.advance": "Moved students to another level", "programme.courses": "Changed a programme's courses", "course.open": "Started courses for a term", "course.lecturer": "Changed a course's lecturer", "course.register": "Registered students for courses", "course.drop": "Took students off a course", "course.choose": "A student chose their courses", "registration.window": "Set the course registration dates", "transcript.view": "Opened an academic record", "academic_settings.save": "Changed the academic names and rules", "role.give": "Gave a role", "role.take": "Took a role away", "role.create": "Created a role", "role.update": "Changed a role", "role.archive": "Archived a role", "module.on": "Switched on a module", "module.off": "Switched off a module",
    "staff.update": "Saved a staff record", "staff.remove": "Removed a member of staff", "staff.campus_transfer": "Moved a member of staff to another campus", "student.campus_transfer": "Moved a student to another campus", "student.add": "Added students", "student.import": "Imported a student list", "staff.import": "Imported a staff list", "data.download": "Downloaded records",
    "student.update": "Edited a student", "student.code": "Made a student login code", "student.link": "Linked a student's login", "student.unlink": "Unlinked a student's login", "invite.create": "Invited someone", "invite.accept": "Accepted an invite", "invite.revoke": "Cancelled an invite",
    "payment.record": "Recorded a payment", "payment.reverse": "Reversed a payment", "payments.reconcile": "Matched a bank statement", "invoice.issue": "Sent invoices", "invoice.void": "Cancelled an invoice", "fee.create": "Added a fee", "fee.archive": "Removed a fee",
    "scores.save": "Saved scores", "scores.import": "Brought in School Box marks", "assessment.set": "Changed how subjects are marked", "grading.set": "Changed the grades", "attendance.save": "Saved a register", "school.update": "Changed the school's details", "school.approve": "Approved the school", "school.refuse": "Asked for changes before opening", "school.review_start": "Started checking the school", "school.review_taken": "Passed the check to someone else", "school.review_end": "Stopped checking for now", "device.issue": "Added a School Box", "device.activate": "Linked a School Box", "device.revoke": "Removed a School Box" };
  /* Anything without its own wording reads as "Created a term", from "term.create". */
  const VERBS = { create: "Created", update: "Changed", delete: "Deleted", archive: "Archived", add: "Added", set: "Set", save: "Saved", submit: "Received", register: "Registered", publish: "Published", unpublish: "Unpublished", post: "Posted", send: "Sent", suspend: "Suspended", reactivate: "Reactivated", approved: "Approved", rejected: "Rejected", accepted: "Accepted", refused: "Refused" };
  const sentence = action => { const [thing, verb = ""] = action.split("."); return ACTIONS[action] || (VERBS[verb] ? VERBS[verb] + " " + words(thing).toLowerCase() : words(thing) + ": " + words(verb).toLowerCase()); };
  const AREAS = [["", "Everything"], ["role", "Roles"], ["staff", "Staff"], ["invite", "Invites"], ["student", "Students"], ["scores", "Scores"], ["results", "Results"], ["approval", "Approvals"], ["programme", "Programmes"], ["course", "Courses"], ["jamb", "JAMB"], ["document", "Documents"], ["payment", "Payments"], ["invoice", "Invoices"], ["fee", "Fees"], ["expense", "Expenses"], ["refund", "Refunds"], ["reversal", "Reversals"], ["discount", "Discounts"], ["scholarship", "Scholarships"], ["income", "Other income"], ["budget", "Budgets"], ["attendance", "Attendance"], ["module", "Modules"], ["campus", "Campuses"], ["device", "School Boxes"], ["guardian", "Parents"]];
  /* The parts of an entry worth reading: names, reasons and amounts, never internal ids. */
  const detail = d => Object.entries(d).filter(([key, v]) => !/id$|^(from|to|fields|permissions)$/i.test(key) && ["string", "number", "boolean"].includes(typeof v) && v !== "")
    .map(([key, v]) => /^(amount|total)$|kobo$/i.test(key) ? words(key.replace(/_?kobo$/i, "")) + ": " + money(v) : key === "role" && v === "teacher" ? "Role: Staff" : words(key.replace(/([A-Z])/g, " $1").toLowerCase()) + ": " + (v === true ? "yes" : v === false ? "no" : /^(status|kind|method)$/.test(key) ? words(v).toLowerCase() : v)).join(" · ");

  /* What an edit changed: "Class: was SS1 Gold, now SS2 Gold". Personal details are kept by name only. */
  const said = (name, v) => v === true ? "yes" : v === false ? "no" : v === "" || v === null ? "nothing" : /^(amount|total)$/.test(name) && typeof v === "number" ? money(v) : /At$/.test(name) && typeof v === "number" ? when(v) : /^\d{4}-\d\d-\d\d$/.test(v) ? date(v) : /^(status|kind|repeatRule|audience|shape)$/.test(name) ? words(v).toLowerCase() : String(v);
  const changed = e => {
    const known = e.changed.filter(c => "from" in c), hidden = e.changed.filter(c => !("from" in c)).map(c => words(c.name.replace(/([A-Z])/g, " $1")).toLowerCase());
    const part = c => (c.name ? (/ teacherId$|[a-z]teacher$| teacher$/.test(c.name) ? c.name : words(c.name.replace(/([A-Z])/g, " $1").toLowerCase())) + ": was " : "Was ") + said(c.name, c.from) + ", now " + said(c.name, c.to);
    const marks = e.marks.map(m => h("li", {}, m.student + ", " + m.item + ": was " + m.from + ", now " + (m.to === null ? "empty" : m.to))), left = (e.detail.marksChanged || 0) - marks.length;
    return [...known.map(c => h("span", { className: "ws-block" }, part(c))), hidden.length ? h("span", { className: "ws-block" }, "Also changed: " + hidden.join(", ")) : null,
      marks.length ? more("See the changed marks", h("ul", {}, marks, left > 0 ? h("li", {}, "and " + left + " more") : null)) : null].filter(Boolean);
  };

  async function renderActivity(panel, api) {
    const line = status(), box = h("div", {}), entries = [];
    let next = "";
    const pick = h("select", { onchange: () => act(line, () => load(true), "") }, AREAS.map(([value, text]) => h("option", { value }, text)));
    const older = button("Show older", event => act(line, () => load(false), "", event.currentTarget));
    async function load(fresh) {
      const page = await api("activity?" + new URLSearchParams({ area: pick.value, before: fresh ? "" : next }));
      if (fresh) entries.length = 0;
      entries.push(...page.entries); next = page.next; older.hidden = !next;
      box.replaceChildren(table([["When", e => when(e.at)], ["Who", e => e.actor], ["What", e => [sentence(e.action), detail(e.detail) ? h("span", { className: "help ws-block" }, detail(e.detail)) : null, ...changed(e)].filter(Boolean)], ["About", e => e.target || "–"]], entries, { caption: "Activity", empty: "Nothing recorded here yet." }));
    }
    await load(true);
    panel.append(h("p", { className: "help" }, "Who changed what, newest first, and what it was before. Nobody can edit or delete this log, including the school owner."), h("label", { className: "field ws-narrow" }, "Show", pick), line.el, box, older);
  }

  window.GradePathSetup = { tabs };
})();
