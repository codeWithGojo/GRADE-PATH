/* GradePath plans for schools, organisations and CBT centres; organisations and campuses; and GradePath's own admin tabs
   for centres, plans, customers and revenue. A plan changes only after the server has verified the payment. */
(function () {
  "use strict";
  const K = window.GradePathKit;
  if (!K) return;
  const { h, api, money, when, date, percent, words, tag, button, status, act, form, table, stats, more, heading } = K;
  const STATES = { free: "Free", trial: "Free trial", active: "Active", cancelling: "Ends soon", grace: "Payment overdue", expired: "Ended", ended: "Ended", suspended: "Suspended" };
  const EVERY = { weekly: "a week", monthly: "a month", annual: "a year", free: "" };

  /* ---------- one customer's plan ---------- */
  async function render(panel, category, ownerId, reload) {
    const path = "/plan/" + category + "/" + ownerId, p = await api(path), line = status(), receipt = h("div", {});
    const after = (work, done) => event => act(line, work, done, event.currentTarget).then(ok => ok && setTimeout(reload, 900));
    const pay = code => event => act(line, async () => { const opened = await api(path + "/checkout", "POST", { plan: code }); try { sessionStorage.setItem("gradepath-plan-check", JSON.stringify({ path, reference: opened.reference })); } catch { /* the plan can still be checked with the button */ } location.assign(opened.url); }, "Opening Paystack…", event.currentTarget);
    const s = p.subscription, live = ["active", "cancelling", "grace"].includes(p.state);
    panel.append(h("div", { className: "section-head" }, h("h3", {}, p.plan?.name || "Free"), STATES[p.state] === (p.plan?.name || "Free") ? null : tag(STATES[p.state], ["grace", "suspended", "expired"].includes(p.state) ? "accent" : undefined)));
    if (p.test && p.enabled) panel.append(h("p", { className: "notice" }, "Test mode: no real money moves."));
    if (p.state === "suspended") panel.append(h("p", { className: "notice" }, "GradePath has suspended this plan. " + p.suspendReason));
    if (s && ["trial", "active", "cancelling"].includes(p.state)) panel.append(h("p", {}, (p.state === "cancelling" ? "Runs until " : p.state === "trial" ? "Trial ends " : "Paid until ") + date(s.periodEnd) + "." + (s.nextPlan ? " You chose a different plan after that; pay for it when this one ends." : "")));
    if (p.state === "grace") panel.append(h("p", { className: "notice" }, "Your plan ended on " + date(s.periodEnd) + ". Pay by " + date(p.graceUntil) + " to keep its limits. Your records are safe either way."));
    panel.append(...heading("What you're using"), table([["Item", u => u.label], ["In use", u => u.used.toLocaleString("en-NG"), { num: 1 }], ["Limit", u => u.limit === null ? "No limit" : u.limit.toLocaleString("en-NG"), { num: 1 }], ["", u => u.limit ? h("meter", { min: 0, max: u.limit, value: Math.min(u.used, u.limit), high: u.limit * .9, "aria-label": u.label }) : ""]], p.usage, { caption: "Usage" }), line.el);
    panel.append(...heading("Plans"));
    if (!p.plans.length) panel.append(h("p", { className: "empty" }, "No paid plans are on sale yet."));
    else panel.append(h("div", { className: "ws-plans" }, p.plans.map(plan => {
      const current = live && s?.plan === plan.code;
      return h("section", { className: "ws-box", "aria-label": plan.name }, h("h4", {}, plan.name), h("p", { className: "ws-price" }, money(plan.amount), " ", h("span", { className: "help" }, EVERY[plan.interval])), plan.description ? h("p", {}, plan.description) : null,
        h("ul", {}, p.usage.map(u => h("li", {}, u.label + ": " + (plan.limits[u.quota] === undefined ? "no limit" : plan.limits[u.quota].toLocaleString("en-NG"))))),
        h("div", { className: "actions" }, p.enabled ? button(current ? "Renew" : live ? "Switch to this plan" : "Choose", pay(plan.code), "primary") : null, plan.trialDays && !p.trialUsed && !s ? button("Try free for " + plan.trialDays + " days", after(() => api(path + "/trial", "POST", { plan: plan.code }), "Trial started.")) : null,
          live && !current && s.nextPlan !== plan.code ? button("Use after this period", after(() => api(path + "/change", "POST", { action: "next", plan: plan.code }), "Saved."), "quiet") : null));
    })));
    if (p.plans.length && !p.enabled) panel.append(h("p", { className: "help" }, "Online payment isn't switched on yet. Contact GradePath to pay."));
    if (live) panel.append(h("div", { className: "actions" }, p.state === "cancelling" ? button("Keep my plan", after(() => api(path + "/change", "POST", { action: "resume" }), "Your plan will continue.")) : button("Cancel at the end of this period", event => { if (window.confirm("Stop the plan on " + date(s.periodEnd) + "? You keep its limits until then.")) after(() => api(path + "/change", "POST", { action: "cancel" }), "Your plan will end on " + date(s.periodEnd) + ".")(event); })));
    const open = p.invoices.find(i => i.status === "open");
    if (open) panel.append(h("div", { className: "actions" }, button("Check payment for " + open.number, after(async () => { const r = await api(path + "/verify", "POST", { reference: open.reference }); if (r.status !== "paid") throw new Error(r.status === "failed" ? "That payment failed. You can try again." : "No payment has arrived yet."); }, "Payment confirmed."))));
    panel.append(...heading("Invoices and receipts"), table([["Invoice", i => i.number], ["Plan", i => i.plan], ["Amount", i => money(i.amount), { num: 1 }], ["Status", i => tag(i.refunded ? "refunded " + money(i.refunded) : i.status)], ["Date", i => date(i.paidAt || i.createdAt)], ["", i => button("View", e => act(line, async () => receipt.replaceChildren(receiptView((await api(path + "/invoices/" + i.id)).invoice)), "", e.currentTarget), "quiet")]], p.invoices, { caption: "Invoices", empty: "No invoices yet." }), receipt);
  }
  function receiptView(i) {
    const box = h("section", { className: "ws-box ac-card", "aria-label": "Invoice " + i.number }, h("h4", {}, i.receipt ? "Receipt " + i.receipt : "Invoice " + i.number), h("p", {}, "GradePath · " + i.customer), table([["Item", r => r[0]], ["", r => r[1], { num: 1 }]], [[i.plan, money(i.price)], i.credit ? ["Unused time on your last plan", "−" + money(i.credit)] : null, [i.paidAt ? "Paid " + when(i.paidAt) : "To pay", money(i.amount)], i.refunded ? ["Refunded", money(i.refunded)] : null, i.periodStart ? ["Covers", date(i.periodStart) + " to " + date(i.periodEnd)] : null].filter(Boolean), { caption: "Amounts" }));
    if (i.test) box.append(h("p", { className: "help" }, "Test payment. Not a real transaction."));
    box.append(h("div", { className: "actions ac-no-print" }, button("Print", () => { box.classList.add("ac-print-target"); document.body.classList.add("ac-printing"); window.addEventListener("afterprint", () => { document.body.classList.remove("ac-printing"); box.classList.remove("ac-print-target"); }, { once: true }); window.print(); })));
    return box;
  }

  /* Back from Paystack: ask our server what happened. The address bar proves nothing. */
  async function returned() {
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem("gradepath-plan-check") || "null"); } catch { /* ignore */ }
    const reference = new URLSearchParams(location.search).get("reference");
    if (!saved || !reference || reference !== saved.reference || !/^\/plan\/(school|organisation|centre)\/[\w-]{1,64}$/.test(saved.path)) return;
    sessionStorage.removeItem("gradepath-plan-check");
    history.replaceState(null, "", location.pathname);
    const note = document.getElementById("global-status");
    note.hidden = false;
    try { const r = await api(saved.path + "/verify", "POST", { reference }); note.dataset.tone = r.status === "paid" ? "success" : r.status === "failed" ? "error" : "info"; note.textContent = r.status === "paid" ? "Payment confirmed. Your plan is active." : r.status === "failed" ? "That payment failed. Your plan hasn't changed." : "We haven't received that payment yet. Check again from your plan."; }
    catch (error) { note.dataset.tone = "error"; note.textContent = error.message; }
  }
  window.addEventListener("gradepath-session", event => { if (event.detail?.account) returned(); }, { once: true });

  /* ---------- a school's link to an organisation ---------- */
  async function campus(panel, school, reload) {
    const path = "/school-organisation/" + school.id, { link } = await api(path), line = status(), owner = school.roles.includes("owner");
    panel.append(...heading("Organisation", "Schools with one owner can join an organisation. It sees totals for students, staff, attendance and fees. It can't open student records."), line.el);
    if (link) { panel.append(h("p", {}, "Part of ", h("strong", {}, link.organisation), " since " + date(link.joinedAt) + ".")); if (owner) panel.append(button("Leave this organisation", e => window.confirm("Leave " + link.organisation + "? It will stop seeing this school's totals.") && act(line, () => api(path + "/leave", "POST"), "Left.", e.currentTarget).then(ok => ok && reload()))); return; }
    if (!owner) { panel.append(h("p", { className: "help" }, "Only the school's owner can join an organisation.")); return; }
    panel.append(form({ submit: "Check code", keep: true, done: "", fields: [{ name: "code", label: "Code from the organisation", required: true, max: 23 }], onsubmit: async v => { const r = await api(path + "/join", "POST", v); if (window.confirm("Join " + r.organisation + "? It will see: " + r.sees)) { await api(path + "/join", "POST", { ...v, confirm: true }); reload(); } } }));
  }

  /* ---------- organisations ---------- */
  const orgHost = document.getElementById("organisations-body");
  async function loadOrganisations() {
    if (!orgHost) return;
    let organisations;
    try { ({ organisations } = await api("/organisations")); } catch (error) { orgHost.replaceChildren(...K.gate(error, "Sign in to manage several schools together.")); return; }
    const body = h("div", {}), start = more(organisations.length ? "Add or join another organisation" : "Set up an organisation", form({ submit: "Create organisation", fields: [{ name: "name", label: "Organisation name", required: true, max: 120 }, { name: "slug", label: "Short address (letters, numbers, hyphens)", required: true, max: 40 }], onsubmit: v => api("/organisations", "POST", v).then(r => { loadOrganisations(); return r; }) }), form({ submit: "Accept invite", fields: [{ name: "code", label: "Or enter an invite code", required: true, max: 23 }], onsubmit: v => api("/organisation-invites/accept", "POST", v).then(r => { loadOrganisations(); return r; }) }));
    const show = o => K.tabs(body, [{ id: "campuses", label: "Campuses", render: (p, r) => campuses(p, o, r) }, o.role !== "viewer" && { id: "people", label: "People", render: (p, r) => orgPeople(p, o, r) }, o.role !== "viewer" && { id: "plan", label: "GradePath plan", render: (p, r) => render(p, "organisation", o.id, r) }].filter(Boolean), "Organisation");
    const pick = organisations.length > 1 ? h("select", { onchange: () => show(organisations.find(o => o.id === pick.value)) }, organisations.map(o => h("option", { value: o.id }, o.name))) : null;
    orgHost.replaceChildren(...(pick ? [h("label", { className: "field ws-narrow" }, "Organisation", pick)] : organisations.length ? [h("p", {}, h("strong", {}, organisations[0].name))] : [h("p", { className: "help" }, "For owners of more than one school. See every campus's totals in one place.")]), body, start);
    if (organisations.length) show(organisations[0]);
  }
  async function campuses(panel, o, reload) {
    const d = await api("/organisations/" + o.id + "/dashboard"), line = status(), codes = h("div", {}), t = d.totals;
    panel.append(stats([["Campuses", d.campuses.length], ["Students", t.students], ["Staff", t.staff], ["Attendance, 30 days", percent(t.attendance)], ["Fees paid", money(t.paid), money(t.outstanding) + " outstanding"]]), line.el,
      table([["Campus", c => [h("strong", {}, c.name), c.school !== c.name ? h("span", { className: "help ws-block" }, c.school) : null].filter(Boolean)], ["Students", c => c.students, { num: 1 }], ["Staff", c => c.staff, { num: 1 }], ["Attendance", c => percent(c.attendance), { num: 1 }], ["Billed", c => money(c.billed), { num: 1 }], ["Paid", c => money(c.paid), { num: 1 }], ["Outstanding", c => money(c.outstanding), { num: 1 }], ...(d.role === "owner" ? [["", c => button("Remove", e => window.confirm("Remove " + c.name + "? The school keeps all its records.") && act(line, () => api("/organisations/" + o.id + "/campuses/" + c.linkId + "/remove", "POST"), "Removed.", e.currentTarget).then(ok => ok && reload()), "quiet")]] : [])], d.campuses, { caption: "Campuses", empty: "No campuses yet." }));
    if (d.role !== "viewer") panel.append(more("Add a campus", h("p", { className: "help" }, "Create the school on GradePath first. Then its owner enters this code under Run your school, Organisation."), form({ submit: "Get a code", done: "", fields: [{ name: "campusName", label: "Campus name", max: 80 }], onsubmit: async v => { const r = await api("/organisations/" + o.id + "/campuses", "POST", v); codes.replaceChildren(K.secret("Campus code", r.code, "Works once, until " + date(r.expiresAt) + ".")); } }), codes));
  }
  async function orgPeople(panel, o, reload) {
    const [{ members }, d] = await Promise.all([api("/organisations/" + o.id + "/people"), api("/organisations/" + o.id + "/dashboard")]), line = status(), codes = h("div", {}), name = id => d.campuses.find(c => c.schoolId === id)?.name || "Former campus";
    panel.append(line.el, table([["Person", m => K.email(m.email)], ["Role", m => tag(m.role)], ["Sees", m => m.allCampuses ? "Every campus" : m.campuses.map(name).join(", ")], ["", m => d.role === "owner" && m.role !== "owner" ? button("Remove", e => act(line, () => api("/organisations/" + o.id + "/people/" + m.userId + "/remove", "POST"), "Removed.", e.currentTarget).then(ok => ok && reload()), "quiet") : ""]], members, { caption: "People" }));
    if (d.role === "owner") panel.append(more("Invite someone", form({ submit: "Get an invite code", done: "", fields: [{ name: "email", label: "Email", type: "email", required: true }, { name: "role", label: "Role", type: "select", options: [["viewer", "Viewer: sees totals"], ["admin", "Admin: adds campuses and pays"]] }, { name: "campuses", label: "Limit a viewer to these campuses", type: "select", multiple: true, options: d.campuses.map(c => [c.schoolId, c.name]), hint: "Choose none for every campus" }], onsubmit: async v => { const r = await api("/organisations/" + o.id + "/people", "POST", v); codes.replaceChildren(K.secret("Invite code for " + r.email, r.code, "They sign in with that email and enter the code here. Works once.")); } }), codes));
  }
  K.onPage("schools", loadOrganisations);

  /* ---------- GradePath admin ---------- */
  const admin = document.getElementById("platform-more");
  let adminId = null;
  window.addEventListener("gradepath-session", event => {
    const next = event.detail?.siteAdmin && event.detail.account?.role === "admin" ? event.detail.account.id : null;
    if (!admin || next === adminId) return;
    adminId = next; admin.replaceChildren();
    if (next) K.tabs(admin, [{ id: "revenue", label: "Revenue", render: revenue }, { id: "customers", label: "Customers", render: customers }, { id: "plans", label: "Plans and prices", render: plans }, { id: "centres", label: "CBT centres", render: centres }], "GradePath admin");
  });
  async function revenue(panel) {
    const r = await api("/platform/revenue"), line = status(), top = Math.max(1, ...r.trend.map(t => t.amount)), s = r.subscriptions;
    if (r.test) panel.append(h("p", { className: "notice" }, "Test mode: these are test payments, not real income."));
    panel.append(h("p", { className: "help" }, "From payments GradePath has verified with Paystack, less refunds. Schools, organisations and centres only."), stats([["Net income", money(r.net), r.refunded ? money(r.refunded) + " refunded" : ""], ["Monthly value of paid plans", money(r.mrr)], ["This month against last", r.growth === null ? "–" : percent(r.growth)], ["Paying", s.active + s.grace + s.cancelling, s.trial + " on trial"], ["Ended", s.expired + s.ended, s.suspended + " suspended"], ["Failed payments", r.failedPayments], ["Students on Plus", r.students.active, "Counted, not in the totals"]]),
      ...heading("Income by month"), table([["Month", t => t.month], ["Income", t => money(t.amount), { num: 1 }], ["", t => h("meter", { min: 0, max: top, value: Math.max(0, t.amount), "aria-label": t.month })]], r.trend, { caption: "Income by month" }),
      ...heading("By plan and customer"), table([["Plan or customer", x => words(x[0])], ["Income", x => money(x[1]), { num: 1 }]], [...Object.entries(r.byPlan), ...Object.entries(r.byCategory)], { empty: "No payments yet." }),
      h("div", { className: "actions" }, button("Send renewal reminders now", e => act(line, () => api("/platform/reminders", "POST"), x => x.sent + " reminders sent.", e.currentTarget))), line.el);
  }
  async function customers(panel, reload) {
    const { customers: list } = await api("/platform/customers?limit=100"), line = status();
    panel.append(line.el, table([["Customer", c => c.name], ["Type", c => words(c.category)], ["Plan", c => c.plan], ["State", c => tag(STATES[c.state])], ["Until", c => date(c.periodEnd) || "–"], ["", c => button(c.state === "suspended" ? "Lift suspension" : "Suspend plan", e => { const on = c.state !== "suspended", reason = on ? window.prompt("Reason (the customer sees this)") : ""; if (!on || reason) act(line, () => api("/platform/customers/" + c.id, "POST", { suspended: on, reason }), "Saved.", e.currentTarget).then(ok => ok && reload()); }, "quiet")]], list, { sort: true, caption: "Customers", empty: "Nobody has opened a plan yet." }));
  }
  async function plans(panel, reload) {
    const { plans: list, quotas } = await api("/platform/plans");
    const fields = (p, category) => [{ name: "name", label: "Name", value: p.name, required: true, max: 60 }, ...(p.interval === "free" ? [] : [{ name: "amount", label: "Price (₦) " + (EVERY[p.interval] || ""), value: p.amount ? p.amount / 100 : "", inputMode: "decimal" }, { name: "trialDays", label: "Free trial (days)", type: "number", min: 0, max: 90, value: p.trialDays || 0 }]), { name: "description", label: "Description", value: p.description, max: 300 },
      ...Object.entries(quotas[category]).map(([key, label]) => ({ name: "limit-" + key, label: label + " limit", type: "number", min: 0, value: p.limits[key] ?? "", hint: "Blank means no limit" })), ...(p.interval === "free" ? [] : [{ name: "onSale", label: "On sale", type: "checkbox", value: p.onSale }])];
    panel.append(h("p", { className: "help" }, "Limits apply as soon as you save. Nothing is deleted when a customer is over a limit; they just can't add more."));
    for (const p of list) panel.append(more(words(p.category) + " · " + p.name + " · " + (p.interval === "free" ? "Free" : p.amount ? money(p.amount) + " " + EVERY[p.interval] : "No price set") + (p.onSale ? " · On sale" : ""), form({ submit: "Save plan", keep: true, fields: fields(p, p.category), onsubmit: v => api("/platform/plans/" + p.code, "POST", { ...v, limits: Object.fromEntries(Object.keys(quotas[p.category]).map(k => [k, v["limit-" + k]])) }).then(r => { reload(); return r; }) })));
  }
  async function centres(panel, reload) {
    const { centres: list } = await api("/platform/centres"), line = status();
    panel.append(line.el);
    if (!list.length) panel.append(h("p", { className: "empty" }, "No centres yet."));
    for (const c of list) {
      const note = h("input", { type: "text", maxLength: 500, "aria-label": "Note to " + c.name, placeholder: "Reason (needed to refuse or suspend)" }), go = (next, done) => e => act(line, () => api("/platform/centres/" + c.id, "POST", { status: next, note: note.value }), done, e.currentTarget).then(ok => ok && reload());
      panel.append(more(c.name + " · " + (c.state || "No state") + " · " + words(c.status), table([["Detail", r => r[0]], ["", r => r[1]]], [["Address", [c.address, c.city, c.state].filter(Boolean).join(", ") || "–"], ["Contact", K.reach(c.contactName, c.phone, c.email)], ["Registration number", c.registrationNo || "–"], ["Owner", c.ownerEmail], ["Labs and bookings", c.labs + " labs, " + c.bookings + " bookings"], ["Last note", c.reviewNote || "–"]], { caption: "Centre details" }),
        h("div", { className: "actions" }, note, c.status === "pending" ? [button("Approve", go("approved", "Approved."), "primary"), button("Refuse", go("rejected", "Refused."))] : c.status === "approved" ? button("Suspend", go("suspended", "Suspended.")) : c.status === "suspended" ? button("Reactivate", go("approved", "Reactivated."), "primary") : h("span", { className: "help" }, "Waiting for the centre to send its details."))));
    }
  }

  window.GradePathPlans = { render, campus };
})();
