/* The Money tab in School Box online: what needs a second person, the statement, expenses, other income and budgets,
   and the parts of an invoice that ask for a refund, a reversal or a discount. The server and database decide everything again. */
(function () {
  "use strict";
  const K = window.GradePathKit;
  if (!K) return;
  const { h, money, when, date, today, words, tag, button, status, act, form, table, stats, more, heading } = K;
  const HOW = [["transfer", "Transfer"], ["cash", "Cash"], ["pos", "POS"], ["cheque", "Cheque"], ["other", "Other"]];
  const USUAL = { income: ["Donations", "Uniforms and books", "Hall and facility hire"], expense: ["Fuel and power", "Repairs and maintenance", "Stationery and printing", "Transport", "Internet and phones", "Teaching materials"] };
  const ASKED = "Sent for approval. Nothing changes until someone else approves it.";
  let chosen = {};
  const value = r => r.percent ? r.percent + "%" : money(r.amount);
  const state = r => r.reversed ? tag("reversed") : r.ended ? tag("ended") : r.kind === "expense" && r.status === "approved" ? tag(r.paid ? "paid" : "to pay") : tag(r.status === "pending" ? "waiting" : r.status, r.status === "pending" ? "accent" : "");
  const what = r => [h("strong", {}, r.title), h("span", { className: "help ws-block" }, [r.kind === "expense" ? r.category : words(r.kind), r.student, r.vendor, r.about].filter(Boolean).join(" · ")), r.reason ? h("span", { className: "help ws-block" }, r.reason) : ""];

  function tabs({ school, info }) {
    chosen = {};
    const can = (...keys) => keys.some(key => info.permissions.includes(key));
    if (info.modulesOff.includes("finance") || !can("finance.report", "finance.approve", "finance.expense", "finance.budget", "finance.reverse")) return [];
    const api = (path, method, data) => K.api("/schools/" + school.id + "/" + path, method, data);
    const campuses = info.campuses.filter(c => c.status === "active").map(c => [c.id, c.name]);
    return [{ id: "money", label: "Money", render: (panel, reload) => render(panel, reload, { api, can, campuses, info }) }];
  }

  async function render(panel, reload, { api, can, campuses, info }) {
    const range = "from=" + (chosen.from || "") + "&to=" + (chosen.to || "") + "&campusId=" + (chosen.campusId || ""), mayList = can("finance.view", "finance.report", "finance.approve", "finance.expense", "finance.reverse", "finance.invoice");
    const [asked, setup, statement, income, budgets] = await Promise.all([mayList ? api("finance-requests?limit=100") : { requests: [] }, api("finance-setup"), can("finance.report") ? api("statement?" + range) : null, can("finance.view", "finance.report") ? api("other-income?limit=50") : null, info.wide.some(k => ["finance.budget", "finance.report"].includes(k)) ? api("budgets") : null]);
    const line = status(), again = ok => { if (ok) reload(); }, mine = asked.requests.filter(r => r.can.approve), others = asked.requests.filter(r => !r.can.approve), base = r => "finance-requests/" + r.id;
    const of = kind => setup.categories.filter(c => c.kind === kind).map(c => [c.id, c.name]), campusField = campuses.length > 1 ? [{ name: "campusId", label: "Campus", type: "select", options: campuses }] : [];
    const reject = r => e => { const note = window.prompt("Why are you rejecting this?"); if (note) act(line, () => api(base(r) + "/decision", "POST", { decision: "reject", note }), "Rejected.", e.currentTarget).then(again); };
    const reverse = body => e => { const reason = window.prompt("Why should this be reversed?"); if (reason) act(line, () => api("finance-requests", "POST", { kind: "reversal", reason, ...body }), ASKED, e.currentTarget).then(again); };
    const actions = r => [r.can.approve && button("Approve", e => act(line, () => api(base(r) + "/decision", "POST", { decision: "approve", step: r.step }), window.GradePathApprovals.approved, e.currentTarget).then(again), "primary"), r.can.approve && button("Reject", reject(r)),
      r.can.pay && button("Mark as paid", () => { payBox.replaceChildren(payForm(r)); payBox.scrollIntoView({ block: "nearest" }); }, "quiet"), r.can.cancel && button("Cancel", e => act(line, () => api(base(r) + "/cancel", "POST", {}), "Cancelled.", e.currentTarget).then(again), "quiet"),
      r.can.end && button("End", e => window.confirm("End this scholarship? Invoices already sent don't change.") && act(line, () => api(base(r) + "/end", "POST", {}), "Ended.", e.currentTarget).then(again), "quiet"), r.can.reverse && button("Reverse", reverse({ expenseId: r.id }), "quiet")].filter(Boolean);
    const payBox = h("div", {}), payForm = r => h("section", { className: "ws-box", "aria-label": "Mark as paid" }, h("h3", {}, r.title + ", " + money(r.amount)), form({ submit: "Save as paid", done: "Marked as paid.", fields: payFields("Date paid"), onsubmit: v => api(base(r) + "/paid", "POST", v).then(x => { reload(); return x; }) }));
    const columns = [["Request", what], ["Amount", value, { num: 1 }], ["Asked by", r => [r.askedBy, h("span", { className: "help ws-block" }, when(r.askedAt))]], ["State", r => [state(r), ...window.GradePathApprovals.moneySteps(r), r.can.why ? h("span", { className: "help ws-block" }, r.can.why) : "", r.decidedBy ? h("span", { className: "help ws-block" }, "by " + r.decidedBy + (r.decidedFor ? " for " + r.decidedFor : "")) : "", r.note ? h("span", { className: "help ws-block" }, r.note) : ""]], ["", actions]];

    if (statement) panel.append(stats([["Money in", money(statement.totalIn)], ["Money out", money(statement.totalOut)], ["Left over", money(statement.net)], ["Approved, still to pay", money(statement.toPay)]]), h("p", { className: "help" }, date(statement.from) + " to " + date(statement.to) + (statement.wholeSchool ? "" : ", for the campuses you can see or chose") + ". Only what is recorded here." + (statement.salaries === null ? " Salaries aren't in these figures." : " Salaries are counted as take-home pay; record tax and pension you send on as expenses.")));
    panel.append(line.el, mine.length ? [...heading("Waiting for you", "You are the second person. Check it before you approve."), table(columns, mine, { caption: "Waiting for you" })] : null, payBox);
    if (can("finance.expense")) panel.append(more("Ask for an expense", of("expense").length ? form({ submit: "Ask for approval", done: ASKED, fields: [{ name: "title", label: "What is it for?", required: true, max: 80 }, { name: "amount", label: "Amount (₦)", required: true, inputMode: "decimal" }, { name: "categoryId", label: "Category", type: "select", options: of("expense") }, { name: "vendorId", label: "Paid to", type: "select", options: [["", "Not listed"], ...setup.vendors.map(v => [v.id, v.name])] }, ...campusField, { name: "reason", label: "Note (optional)", max: 400, wide: true }], onsubmit: v => api("finance-requests", "POST", { kind: "expense", ...v }).then(x => { setTimeout(reload, 1200); return x; }) }) : h("p", { className: "help" }, "Expense categories come first. They are set under Categories.")));
    if (can("finance.invoice")) panel.append(scholarshipPart(api, reload));
    if (mayList) panel.append(more("Requests (" + others.length + ")", h("p", { className: "help" }, "Expenses, refunds, reversals, discounts and scholarships. The person who asks can't approve."), table(columns, others, { sort: true, caption: "Requests", empty: "Nothing has been asked for yet." })));
    if (statement) panel.append(statementPart(statement, reload, campuses));
    if (income) panel.append(more("Other income", h("p", { className: "help" }, "Money that isn't school fees, like donations or hall hire."), table([["Receipt", i => i.receipt], ["For", i => [i.title, h("span", { className: "help ws-block" }, i.category + (campuses.length > 1 ? " · " + i.campus : ""))]], ["Date", i => date(i.receivedOn)], ["Amount", i => money(i.amount), { num: 1 }], ["", i => i.reversed ? tag("reversed") : i.waiting ? tag("reversal waiting") : can("finance.reverse") && button("Reverse", reverse({ incomeId: i.id }), "quiet")]], income.income, { sort: true, caption: "Other income", empty: "None recorded." }),
      can("finance.record") && (of("income").length ? incomeForm(api, reload, of("income"), campusField) : h("p", { className: "help" }, "Income categories come first. They are set under Categories."))));
    if (budgets) panel.append(budgetPart(api, reload, budgets, setup.categories, info.wide.includes("finance.report")));
    if (can("finance.expense")) panel.append(more("Vendors", table([["Name", v => [h("strong", {}, v.name), v.note ? h("span", { className: "help ws-block" }, v.note) : ""]], ["Contact", v => K.reach(v.phone, v.email)], ["", v => button("Remove", e => window.confirm("Remove " + v.name + " from the list? Past expenses keep the name.") && act(line, () => api("vendors/" + v.id, "POST", { ...v, archived: true }), "Removed.", e.currentTarget).then(again), "quiet")]], setup.vendors, { sort: true, caption: "Vendors", empty: "No vendors yet." }),
      form({ submit: "Add vendor", done: "Added.", fields: [{ name: "name", label: "Name", required: true, max: 80 }, { name: "phone", label: "Phone", type: "tel", max: 20 }, { name: "email", label: "Email", type: "email", max: 180 }, { name: "note", label: "Note", max: 200 }], onsubmit: v => api("vendors", "POST", v).then(x => { reload(); return x; }) })));
    if (info.wide.includes("finance.budget")) panel.append(more("Categories", ...["expense", "income"].flatMap(kind => [h("h4", {}, kind === "income" ? "Income" : "Expenses"), of(kind).length ? h("ul", { className: "ws-list" }, of(kind).map(([id, name]) => h("li", {}, name, " ", button("Remove", e => window.confirm("Remove " + name + "? What was recorded under it stays.") && act(line, () => api("finance-categories/" + id + "/archive", "POST", {}), "Removed.", e.currentTarget).then(again), "quiet")))) : h("div", { className: "actions" }, button("Add the usual " + kind + " categories", e => act(line, () => api("finance-categories", "POST", { kind, names: USUAL[kind] }), "Added.", e.currentTarget).then(again))) ]),
      form({ submit: "Add category", done: "Added.", fields: [{ name: "name", label: "Category", required: true, max: 60 }, { name: "kind", label: "Kind", type: "select", options: [["expense", "Expense"], ["income", "Income"]] }], onsubmit: v => api("finance-categories", "POST", { kind: v.kind, names: [v.name] }).then(x => { reload(); return x; }) })));
  }

  const payFields = label => [{ name: "method", label: "How it was paid", type: "select", options: HOW }, { name: "reference", label: "Bank, POS or cheque reference", max: 80 }, { name: "paidOn", label, type: "date", value: today(), max: today() }];
  function incomeForm(api, reload, categories, campusField) {
    const requestKey = crypto.randomUUID(); // pressing Save twice records it once
    return form({ submit: "Record income", done: r => "Receipt " + r.receipt + ".", fields: [{ name: "title", label: "From whom, or what for?", required: true, max: 120 }, { name: "amount", label: "Amount (₦)", required: true, inputMode: "decimal" }, { name: "categoryId", label: "Category", type: "select", options: categories }, ...payFields("Date received"), ...campusField], onsubmit: v => api("other-income", "POST", { ...v, requestKey }).then(x => { setTimeout(reload, 1200); return x; }) });
  }
  function statementPart(s, reload, campuses) {
    const row = (name, amount) => ({ name, amount }), rows = [row("School fees received", s.fees), ...(s.refunds ? [row("Refunds given back", -s.refunds)] : []), ...s.income, row("Total in", s.totalIn), ...s.expenses.map(e => row(e.name, -e.amount)), ...(s.salaries ? [row("Salaries (take-home pay)", -s.salaries)] : []), row("Total out", -s.totalOut), row(s.net < 0 ? "Overspent" : "Left over", s.net)];
    const total = r => ["Total in", "Total out", "Left over", "Overspent"].includes(r.name);
    return more("Statement", form({ submit: "Show", filter: true, keep: true, done: "", fields: [{ name: "from", label: "From", type: "date", value: s.from }, { name: "to", label: "To", type: "date", value: s.to, max: today() }, ...(campuses.length > 1 ? [{ name: "campusId", label: "Campus", type: "select", value: chosen.campusId || "", options: [["", "Every campus I can see"], ...campuses] }] : [])], onsubmit: async v => { chosen = { from: v.from, to: v.to, campusId: v.campusId || "" }; reload(); } }),
      table([["", r => total(r) ? h("strong", {}, r.name) : r.name], ["Amount", r => total(r) ? h("strong", {}, money(r.amount)) : money(r.amount), { num: 1 }]], rows, { caption: "Statement" }));
  }
  function budgetPart(api, reload, { budgets, canSet }, categories, mayCompare) {
    const view = h("div", {}), line = status();
    const editor = (b, lines = []) => { // one amount per category
      const amount = id => { const l = lines.find(x => x.categoryId === id); return l?.budget ? l.budget / 100 : ""; };
      return form({ submit: b ? "Save budget" : "Create budget", keep: true, fields: [{ name: "name", label: "Name", required: true, max: 60, value: b?.name || "" }, { name: "startsOn", label: "First day", type: "date", required: true, value: b?.startsOn || "" }, { name: "endsOn", label: "Last day", type: "date", required: true, value: b?.endsOn || "" }, ...categories.map(c => ({ name: "c-" + c.id, label: c.name + " (₦, " + c.kind + ")", inputMode: "decimal", value: amount(c.id) }))],
        onsubmit: v => api("budgets" + (b ? "/" + b.id : ""), "POST", { name: v.name, startsOn: v.startsOn, endsOn: v.endsOn, lines: categories.map(c => ({ categoryId: c.id, amount: String(v["c-" + c.id] ?? "").trim() })) }).then(x => { reload(); return x; }) });
    };
    const left = l => l.kind === "expense" ? l.budget - l.actual : l.actual - l.budget;
    const show = async id => { const d = await api("budgets/" + id); view.replaceChildren(h("h4", {}, d.budget.name + ", " + date(d.budget.startsOn) + " to " + date(d.budget.endsOn)), table([["Category", l => [l.name, h("span", { className: "help ws-block" }, words(l.kind))]], ["Budget", l => money(l.budget), { num: 1 }], ["So far", l => money(l.actual), { num: 1 }], ["Difference", l => [money(Math.abs(left(l))), h("span", { className: "help ws-block" }, l.kind === "expense" ? (left(l) < 0 ? "over budget" : "left") : left(l) < 0 ? "still to come" : "above plan")], { num: 1 }]], d.lines, { caption: "Budget against what happened" }), h("p", { className: "help" }, "School fees received in this time: " + money(d.fees) + "."), ...(canSet ? [more("Change this budget", editor(d.budget, d.lines))] : [])); };
    return more("Budgets", line.el, table([["Budget", b => b.name], ["For", b => date(b.startsOn) + " to " + date(b.endsOn)], ["", b => mayCompare && button("Open", e => act(line, () => show(b.id), "", e.currentTarget), "quiet")]], budgets, { caption: "Budgets", empty: "No budget yet." }), view, canSet && (categories.length ? more("New budget", editor()) : h("p", { className: "help" }, "Add categories first.")));
  }
  /* The student is typed by name; the list loads when this part is opened. */
  function scholarshipPart(api, reload) {
    let students = null; const list = h("datalist", { id: "ws-scholars" }), label = s => s.fullName + " (" + s.admissionNo + ")";
    const f = form({ submit: "Ask for approval", done: ASKED, fields: [{ name: "student", label: "Student", required: true, max: 120, hint: "Start typing a name, then choose from the list" }, { name: "title", label: "Scholarship name", required: true, max: 80 }, { name: "percent", label: "Percent off the fees", type: "number", min: 1, max: 100 }, { name: "amount", label: "Or a fixed amount (₦)", inputMode: "decimal" }, { name: "reason", label: "Why?", required: true, max: 400, wide: true }],
      onsubmit: async v => { const s = (students || []).find(x => label(x) === v.student.trim()); if (!s) throw new Error("Choose the student from the list."); const r = await api("finance-requests", "POST", { kind: "scholarship", studentId: s.id, title: v.title, percent: v.percent, amount: v.amount, reason: v.reason }); setTimeout(reload, 1200); return r; } });
    f.inputs.student.setAttribute("list", "ws-scholars");
    const el = more("Give a scholarship", h("p", { className: "help" }, "Once approved, it comes off every new invoice for this student until you end it."), f, list);
    el.addEventListener("toggle", async () => { if (students || !el.open) return; try { students = (await api("students")).students; list.replaceChildren(...students.map(s => h("option", { value: label(s) }))); } catch (error) { f.line.say(error.message, "error"); } });
    return el;
  }

  /* ---------- on an invoice ---------- */
  /* What can be done about one payment, as buttons for its row. */
  function paymentActions(p, { can, api, line, box, reload }) {
    if (p.reversed) return h("span", { className: "help" }, "Reversed: " + p.reverseReason);
    const note = [p.refunded ? h("span", { className: "help ws-block" }, money(p.refunded) + " refunded") : "", p.waiting ? h("span", { className: "help ws-block" }, words(p.waiting) + " waiting for approval") : ""];
    if (p.waiting || !can("finance.reverse")) return note;
    const done = ok => { if (ok) setTimeout(reload, 1200); };
    return [...note, !p.refunded && button("Reverse", e => { const reason = window.prompt("Why should this payment be reversed?"); if (reason) act(line, () => api("finance-requests", "POST", { kind: "reversal", paymentId: p.id, reason }), ASKED, e.currentTarget).then(done); }, "quiet ac-no-print"),
      p.refunded < p.amount && button("Refund", () => box.replaceChildren(h("h4", {}, "Refund from " + p.receipt), h("p", { className: "help" }, "The balance goes up by what you give back. If the family no longer owes it, ask for a discount too."), form({ submit: "Ask for approval", done: ASKED, fields: [{ name: "amount", label: "Amount (₦)", required: true, inputMode: "decimal" }, ...payFields("Refund date"), { name: "reason", label: "Why?", required: true, max: 400, wide: true }], onsubmit: v => api("finance-requests", "POST", { kind: "refund", paymentId: p.id, ...v }).then(x => { done(true); return x; }) })), "quiet ac-no-print")].filter(Boolean);
  }
  const discountForm = (invoiceId, api, reload) => more("Ask for a discount", form({ submit: "Ask for approval", done: ASKED, fields: [{ name: "title", label: "Name on the invoice", required: true, max: 80, value: "Discount" }, { name: "amount", label: "Amount (₦)", required: true, inputMode: "decimal" }, { name: "reason", label: "Why?", required: true, max: 400, wide: true }], onsubmit: v => api("finance-requests", "POST", { kind: "discount", invoiceId, ...v }).then(x => { setTimeout(reload, 1200); return x; }) }));

  window.GradePathFinance = { tabs, paymentActions, discountForm };
})();
