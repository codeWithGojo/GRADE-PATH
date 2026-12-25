/* The Document Centre in School Box online: issue letters, certificates, transcripts and fee statements, find what was issued, and write the
   templates. Staff also have "My documents", and students and parents a Documents tab. The server fills in and checks everything. */
(function () {
  "use strict";
  const K = window.GradePathKit;
  if (!K) return;
  const { h, money, when, date, words, tag, button, status, act, form, table, stats, more, heading } = K;
  const plural = (n, one) => n + " " + one + (n === 1 ? "" : "s"), small = text => text ? h("span", { className: "help ws-block" }, text) : "";
  const KIND = { letter: "Letter", certificate: "Certificate", transcript: "Transcript", statement: "Fee statement" };
  const WHOM = { any: "Anyone", current: "People here now", graduated: "Graduated students", left: "People who have left" };
  const gpa = v => v === null || v === undefined ? "–" : Number(v).toFixed(2), mark = v => v === null || v === undefined ? "–" : String(Math.round(v * 10) / 10);
  const longDate = ms => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  let chosen = {};

  /* ---------- the document as it prints ---------- */
  function transcriptBody(c) {
    const parts = [];
    if (c.courses) {
      const r = c.courses;
      if (r.programme) parts.push(h("p", {}, h("strong", {}, [r.programme.name, r.programme.award].filter(Boolean).join(", ")), " · " + (r.programme.completed ? "Completed" : r.programme.level)));
      for (const t of r.terms) parts.push(h("h4", {}, t.name), table([["Course", x => x.code + " " + x.title], ["Units", x => x.units, { num: 1 }], ["Mark", x => mark(x.total), { num: 1 }], ["Grade", x => x.grade], ["Points", x => x.points, { num: 1 }]], t.results, { caption: t.name }), h("p", {}, "GPA " + gpa(t.gpa) + ", CGPA so far " + gpa(t.cgpa)));
      parts.push(h("p", {}, h("strong", {}, "CGPA " + gpa(r.cgpa) + " out of " + gpa(r.scale)), ", " + plural(r.passedUnits, "unit") + " passed" + (r.award ? ". " + r.award : "") + "."));
    }
    for (const t of c.classes || []) parts.push(h("h4", {}, t.term + " · " + t.className), table([["Subject", s => s.name], ["Total", s => mark(s.total), { num: 1 }], ["Grade", s => s.grade], ["Remark", s => s.remark]], t.subjects, { caption: t.term }), h("p", {}, "Average " + mark(t.average)));
    if (c.grades) parts.push(h("p", {}, "Grades: " + c.grades.map(g => g.grade + " from " + g.from).join(", ") + "."));
    return parts;
  }
  function statementBody(c) {
    const parts = [stats([["Billed", money(c.billed)], ["Paid", money(c.billed - c.balance)], ["Balance", money(c.balance)]]), table([["Invoice", i => [h("strong", {}, i.number), small(i.term + " · " + date(i.day))]], ["Billed", i => money(i.total), { num: 1 }], ["Paid", i => money(i.paid), { num: 1 }], ["Balance", i => money(i.balance), { num: 1 }]], c.invoices, { caption: "Invoices" })];
    const paid = c.invoices.flatMap(i => i.payments.map(p => ({ ...p, invoice: i.number }))), back = paid.reduce((n, p) => n + p.amount, 0) - (c.billed - c.balance);
    if (paid.length) parts.push(h("h4", {}, "Payments"), table([["Receipt", p => [p.receipt, small("for " + p.invoice)]], ["Date", p => date(p.day)], ["How", p => words(p.method)], ["Amount", p => money(p.amount), { num: 1 }]], paid, { caption: "Payments" }));
    if (back > 0) parts.push(h("p", {}, "Refunded: " + money(back) + "."));
    if (c.only?.length) parts.push(h("p", {}, "This covers bills from " + c.only.join(" and ") + " only."));
    return parts;
  }
  function paper(d) {
    const c = d.content, official = d.kind === "transcript" || d.kind === "statement", over = { withdrawn: "Withdrawn. This document is no longer valid.", replaced: "Replaced by a newer version. This one is no longer valid.", preview: "Preview. Not issued yet." }[d.status];
    const lines = c.body ? h("div", { className: "gp-paper-body" }, c.body.split("\n\n").map((text, i) => h("p", { className: d.kind === "certificate" && text === c.to.name ? "gp-paper-name" : "" }, text))) : null;
    return h("article", { className: "gp-paper gp-" + d.kind, "aria-label": d.title + " for " + d.recipient }, over ? h("p", { className: "gp-paper-over" }, over) : null,
      h("header", {}, d.look ? window.GradePathBrand.badge(d.look) : null, h("div", {}, h("p", { className: "gp-paper-school" }, c.school.name), c.school.address ? h("p", {}, c.school.address) : null)),
      d.issuedAt && !official && d.kind === "letter" ? h("p", { className: "gp-paper-date" }, longDate(d.issuedAt)) : null, h("h3", {}, d.title),
      official ? h("p", {}, h("strong", {}, c.to.name), " · " + [c.to.number, c.to.born && "born " + c.to.born, c.to.className].filter(Boolean).join(" · ")) : null,
      lines, ...(d.kind === "transcript" ? transcriptBody(c) : d.kind === "statement" ? statementBody(c) : []),
      d.kind === "statement" ? null : h("div", { className: "gp-paper-sign" }, h("span", { className: "gp-paper-line" }), h("p", {}, c.signer?.name || "Signed for the school"), c.signer?.title ? h("p", {}, c.signer.title) : null),
      h("footer", {}, d.number ? d.number + " · issued " + longDate(d.issuedAt) : "No number until it is issued"));
  }
  /* One or many papers, each on its own page when printed. */
  const sheet = (list, ...actions) => { const papers = h("div", { className: "gp-papers" }, list.map(paper)); return [h("div", { className: "actions" }, button("Print or save as PDF", () => K.printOnly(papers), "primary"), ...actions), papers]; };

  /* A person's own shared documents: a student, a parent's child, or a member of staff. get(id) asks the server. */
  async function ownPart(panel, get, empty) {
    const { documents } = await get(""), line = status(), view = h("div", {});
    panel.append(h("p", { className: "help" }, "Documents the school has shared with you."), line.el, table([["Document", d => [h("strong", {}, d.title), small(d.number)]], ["Issued", d => date(d.issuedAt)], ["", d => button("Open", e => act(line, async () => { view.replaceChildren(...sheet([await get("/" + d.id)])); }, "", e.currentTarget).then(() => view.scrollIntoView({ block: "nearest" })), "quiet")]], documents, { caption: "Documents", empty }), view);
  }

  /* ---------- the staff pages ---------- */
  function tabs({ school, info }) {
    const can = (...keys) => keys.some(k => info.permissions.includes(k)), api = (path, method, data) => K.api("/schools/" + school.id + "/" + path, method, data);
    if (chosen.school !== school.id) chosen = { school: school.id };
    const money = !info.modulesOff.includes("finance") && can("finance.view", "finance.invoice");
    return [(can("documents.issue", "documents.staff", "documents.manage") || money) && { id: "documents", label: "Document Centre", render: (panel, reload) => centre(panel, reload, api, info) },
      { id: "my-documents", label: "My documents", render: panel => ownPart(panel, id => api("my-documents" + id), "The school hasn't shared any documents with you yet.") }].filter(Boolean);
  }

  async function centre(panel, reload, api, info) {
    const query = () => "issued-documents?" + new URLSearchParams({ q: chosen.q || "", kind: chosen.kind || "", offset: chosen.offset || 0 }), first = await api(query()), detail = h("div", { className: "ws-stack" }), show = async id => { detail.replaceChildren(...await one(id, api, show, refresh)); };
    const list = h("div", { className: "ws-stack" }), line = status(), templates = first.templates.filter(t => t.status === "active");
    const draw = data => list.replaceChildren(h("div", { className: "sb-cards" }, table([["Document", d => [h("strong", {}, d.title), small(d.number + " · " + KIND[d.kind])]], ["For", d => d.recipient], ["Issued", d => [date(d.issuedAt), small("by " + d.issuedBy)]], ["", d => d.status !== "issued" ? tag(d.status, "accent") : d.shared ? tag("shared") : ""],
      ["", d => button("Open", e => act(line, () => show(d.id), "", e.currentTarget).then(ok => ok && detail.scrollIntoView({ block: "nearest" })), "quiet")]], data.documents, { sort: true, caption: "Issued documents", empty: chosen.q || chosen.kind ? "Nothing matches." : "Nothing issued yet." })),
      h("div", { className: "actions" }, [chosen.offset > 0 && button("Newer", () => turn(Math.max(0, chosen.offset - 50))), data.next !== null && button("Older", () => turn(data.next))].filter(Boolean)));
    const refresh = async () => { draw(await api(query())); return true; }, turn = offset => { chosen.offset = offset; return act(line, refresh, ""); };
    const w = window.GradePathShell?.wanted("documents"); if (w) { await show(w.id); detail.dataset.record = w.id; }
    const can = first.can, choices = [can.students && ["For students", templates.filter(t => t.about === "student")], can.staff && ["For staff", templates.filter(t => t.about === "staff")]].filter(x => x && x[1].length), records = [can.transcripts && ["transcript", "Academic transcript"], can.statements && ["statement", "Statement of account"]].filter(Boolean);

    if (choices.length || records.length) {
      const body = h("div", {}), pick = h("select", { onchange: () => act(line, async () => { chosen.what = pick.value; body.replaceChildren(...(pick.value ? await issueForm(pick.value, templates, api, info, detail, show, refresh) : [])); }, "") }, h("option", { value: "" }, "Choose"), records.length ? h("optgroup", { label: "From records" }, records.map(([v, t]) => h("option", { value: v }, t))) : null, choices.map(([label, options]) => h("optgroup", { label }, options.map(t => h("option", { value: t.id }, t.name)))));
      panel.append(...heading("Issue a document", "GradePath fills it in from your school's records. Once issued, it keeps the words and figures it was issued with."), h("label", { className: "field ws-narrow" }, "Document", pick), body);
      if ([...pick.options].some(o => o.value && o.value === chosen.what)) { pick.value = chosen.what; body.replaceChildren(...await issueForm(chosen.what, templates, api, info, detail, show, refresh)); }
    } else if (can.students || can.staff) panel.append(h("p", { className: "notice" }, can.manage ? "Add a template below to issue your first letter or certificate." : "There are no letter or certificate templates yet. Ask someone who writes them, such as the principal."));
    if (can.students || can.staff || first.documents.length || info.permissions.includes("finance.view")) {
      const search = form({ submit: "Search", filter: true, keep: true, done: "", fields: [{ name: "q", label: "Name, number or title", value: chosen.q || "", max: 60 }, { name: "kind", label: "Kind", type: "select", value: chosen.kind || "", options: [["", "Every kind"], ...Object.entries(KIND)] }], onsubmit: v => { Object.assign(chosen, v, { offset: 0 }); return refresh(); } });
      panel.append(...heading("Issued documents"), search, line.el, list, detail); draw(first);
    } else panel.append(line.el, detail);
    if (can.manage) templatesPart(panel, first, api, reload);
    const links = [["results", "Report cards", info.permissions.some(p => p.startsWith("results."))], ["fees", "Invoices and receipts", info.permissions.includes("finance.view") && !info.modulesOff.includes("finance")], ["accounting", "Financial statements", info.wide.includes("ledger.view") && !info.modulesOff.includes("accounting")], ["payroll", "Payslips", info.wide.some(p => p.startsWith("salary.")) && !info.modulesOff.includes("payroll")]].filter(l => l[2]);
    if (links.length) panel.append(...heading("Kept on their own pages"), h("ul", { className: "ws-list" }, links.map(([id, label]) => h("li", {}, h("a", { href: "#" + id }, label)))));
  }

  /* Who it's for, then a preview, then issue. */
  async function issueForm(what, templates, api, info, detail, show, refresh) {
    const t = templates.find(x => x.id === what), kind = t?.kind || what, staff = t?.about === "staff", state = { graduated: "graduated", left: "left" }[t?.forWhom] || "active", line = status(), one = !t;
    const people = h("select", { multiple: !one, size: one ? undefined : 8, required: true }), note = h("p", { className: "help" }), filter = {};
    const load = async () => { const r = await api("document-people?" + new URLSearchParams({ about: staff ? "staff" : "student", classId: filter.classId?.value || "", status: filter.status?.value || "", q: filter.q?.value || "" })); people.replaceChildren(...r.people.map(p => h("option", { value: p.id }, p.name + (p.about ? " · " + p.about : "")))); note.textContent = r.more ? "Only the first 200 are shown. Choose a class or type a name." : r.people.length ? "" : "Nobody found."; };
    const again = () => act(line, load, ""), field = (label, el) => h("label", { className: "field" }, label, el), select = (options, value = "") => h("select", { onchange: again }, options.map(([v, text]) => h("option", { value: v, selected: v === value }, text)));
    if (!staff) { filter.classId = select([["", "Every class"], ...info.classes.filter(c => c.status === "active").map(c => [c.id, c.name])]); filter.status = select([["active", "Here now"], ["graduated", "Graduated"], ["left", "Left"]], state); filter.q = h("input", { type: "search", maxLength: 60, onchange: again }); }
    await load();
    const details = h("textarea", { rows: 4, maxLength: 1500 }), share = h("input", { type: "checkbox" }), read = () => { const personIds = [...people.selectedOptions].map(o => o.value).filter(Boolean); if (!personIds.length) throw new Error("Choose who it's for."); return { kind, templateId: t?.id, personIds, details: details.value, shared: share.checked }; };
    const preview = button("Preview", e => act(line, async () => { const r = await api("issued-documents", "POST", { ...read(), preview: true }); detail.replaceChildren(h("p", { className: "help" }, r.count > 1 ? "The first of " + r.count + "." : "How it will look."), h("div", { className: "gp-papers" }, paper({ ...r.preview, look: r.look }))); }, "", e.currentTarget).then(ok => ok && detail.scrollIntoView({ block: "nearest" })));
    const issue = button("Issue", e => { const n = people.selectedOptions.length; if (n > 1 && !window.confirm("Issue " + n + " documents, one for each person?")) return; act(line, async () => { const { issued } = await api("issued-documents", "POST", read()); await refresh(); if (issued.length === 1) await show(issued[0].id); else await several(issued, api, detail); return issued; }, r => r.length === 1 ? r[0].number + " issued." : r.length + " documents issued.", e.currentTarget).then(ok => ok && detail.scrollIntoView({ block: "nearest" })); }, "primary");
    return [h("div", { className: "ws-stack" }, staff ? null : h("div", { className: "fields ws-fields" }, field("Class", filter.classId), field("Students", filter.status), field("Name or number", filter.q)), field(one ? "Who it's for" : "Who it's for (choose one or more)", people), note, t?.asksDetails ? field("Details to add", details) : null,
      h("label", { className: "ws-check" }, share, " " + (staff ? "Let them open it in School Box" : info.modulesOff.includes("parents") ? "Let the student open it" : "Let the student and their parents open it")), h("div", { className: "actions" }, preview, issue), line.el)];
  }
  async function several(issued, api, detail) {
    const line = status();
    detail.replaceChildren(h("p", {}, issued.length + " documents issued, " + issued[0].number + " to " + issued.at(-1).number + "."), button("Open all to print", e => act(line, async () => {
      const all = [];
      for (let i = 0; i < issued.length; i += 5) { all.push(...await Promise.all(issued.slice(i, i + 5).map(d => api("issued-documents/" + d.id)))); line.say("Opened " + all.length + " of " + issued.length + "…"); }
      detail.replaceChildren(...sheet(all));
    }, "", e.currentTarget)), line.el);
  }

  async function one(id, api, show, refresh) {
    const d = await api("issued-documents/" + id), line = status(), post = (action, body) => api("issued-documents/" + d.id + "/" + action, "POST", body);
    const reload = async to => { await refresh(); await show(to || d.id); return true; }, parts = sheet([d], d.canChange && button(d.shared ? "Stop sharing" : "Share with " + (d.about === "staff" ? "them" : "the family"), e => act(line, () => post("share", { shared: !d.shared }).then(() => reload()), d.shared ? "No longer shared." : "Shared.", e.currentTarget)), d.canChange && button("Withdraw", e => { const reason = window.prompt("Why is this document being withdrawn? It can't be undone."); if (reason) act(line, () => post("withdraw", { reason }).then(() => reload()), "Document withdrawn.", e.currentTarget); }));
    const about = d.status === "issued" ? (d.shared ? d.about === "staff" ? "They can open it in School Box." : "The student and their parents can open it." : "Only staff can see it.") : (d.status === "withdrawn" ? "Withdrawn" : "Replaced") + " by " + d.endedBy + ", " + when(d.endedAt) + ". Reason: " + d.endedReason;
    return [h("p", { className: "help" }, "Issued by " + d.issuedBy + ", " + when(d.issuedAt) + ". " + about), ...parts, line.el,
      d.canChange ? more("Issue a corrected version", h("p", { className: "help" }, "It keeps the same number, uses today's records" + (["letter", "certificate"].includes(d.kind) ? " and the template as it is now" : "") + ", and this version stays on file."), form({ submit: "Issue new version", done: "Issued.", fields: [{ name: "reason", label: "What was wrong?", required: true, max: 300, wide: true }, ...(d.asksDetails ? [{ name: "details", label: "Details to add", type: "textarea", max: 1500, wide: true, value: d.content.details }] : [])], onsubmit: v => post("replace", v).then(r => reload(r.id)) })) : null,
      d.versions.length > 1 ? more("Versions", table([["Version", v => v.version], ["Issued", v => [date(v.issuedAt), small("by " + v.issuedBy)]], ["State", v => [tag(v.status), small(v.endedReason)]], ["", v => v.id === d.id ? "" : button("Open", e => act(line, () => show(v.id), "", e.currentTarget), "quiet")]], d.versions, { caption: "Versions" })) : null].filter(Boolean);
  }

  /* ---------- templates ---------- */
  function templatesPart(panel, data, api, reload) {
    const line = status(), done = work => e => act(line, work, "Saved.", e.currentTarget).then(ok => ok && reload());
    const editor = (t, submit, save) => {
      const f = form({ submit, keep: true, fields: [...(t.about ? [] : [{ name: "about", label: "About", type: "select", options: [["student", "Students"], ["staff", "Staff"]] }, { name: "kind", label: "Kind", type: "select", options: [["letter", "Letter"], ["certificate", "Certificate"]] }]),
        { name: "name", label: "Template name", required: true, max: 80, value: t.name }, { name: "forWhom", label: "For", type: "select", value: t.forWhom || "any", options: Object.entries(WHOM) }, { name: "title", label: "Heading on the document", required: true, max: 120, value: t.title, wide: true }, { name: "body", label: "What it says", type: "textarea", required: true, rows: 10, max: 6000, wide: true, value: t.body },
        { name: "signerName", label: "Signed by (name)", max: 80, value: t.signerName }, { name: "signerTitle", label: "Their title", max: 80, value: t.signerTitle }], onsubmit: save });
      const chips = h("div", { className: "actions", role: "group", "aria-label": "Details GradePath can fill in" }), draw = () => chips.replaceChildren(...data.fields[t.about || f.inputs.about.value].map(name => button("{" + name + "}", () => { const box = f.inputs.body; box.setRangeText("{" + name + "}", box.selectionStart, box.selectionEnd, "end"); box.focus(); }, "quiet")));
      f.inputs.about?.addEventListener("change", draw); draw();
      return h("div", { className: "ws-stack" }, h("p", { className: "help" }, "Words in { } are filled in from the records. Press one to add it. {details} is typed each time the document is issued."), chips, f);
    };
    const versions = t => { const box = h("div", {}); return more("Earlier wording", button("Show", e => act(line, async () => { const r = await api("document-templates/" + t.id); box.replaceChildren(...r.versions.map(v => h("div", { className: "ws-box" }, h("strong", {}, "Version " + v.version), small(when(v.savedAt) + " by " + v.savedBy), h("p", { className: "ws-answer" }, v.body)))); }, "", e.currentTarget), "quiet"), box); };
    const live = data.templates.filter(t => t.status === "active"), old = data.templates.filter(t => t.status !== "active");
    panel.append(...heading("Templates", "Changing a template never changes documents already issued."), line.el, h("div", {}, live.map(t => more(t.name + " · " + KIND[t.kind].toLowerCase() + " for " + (t.about === "staff" ? "staff" : "students"), editor(t, "Save template", v => api("document-templates/" + t.id, "POST", v).then(reload)), t.version > 1 ? versions(t) : null, button("Remove template", done(() => api("document-templates/" + t.id + "/archive", "POST")))))));
    if (data.starters.length) panel.append(more("Start from ready wording", h("p", { className: "help" }, "Read it, change it to suit your school, then save."), h("div", {}, data.starters.map(s => more(s.name + " · " + KIND[s.kind].toLowerCase() + " for " + (s.about === "staff" ? "staff" : "students"), editor(s, "Add this template", v => api("document-templates", "POST", { ...v, about: s.about, kind: s.kind }).then(reload)))))));
    panel.append(more("Write your own template", editor({}, "Add template", v => api("document-templates", "POST", v).then(reload))));
    if (old.length) panel.append(more("Removed templates", table([["Template", t => t.name], ["", t => button("Bring back", done(() => api("document-templates/" + t.id + "/restore", "POST")), "quiet")]], old, { caption: "Removed templates" })));
  }

  window.GradePathDocuments = { tabs, ownPart };
})();
