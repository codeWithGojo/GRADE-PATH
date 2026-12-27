/* The Approval Centre in School Box online: everything waiting for this person (results, money, leave, payroll and journals), what they
   asked for, and what they decided. Teachers also submit results here, and the approval steps are set under School setup. Every decision
   goes to the part it belongs to, and the server checks it again. The owner sets here how much each role may approve. */
(function () {
  "use strict";
  const K = window.GradePathKit;
  if (!K) return;
  const { h, api: call, when, date, money, words, tag, button, status, act, form, table, more, heading } = K;
  const plural = (n, one) => n + " " + one + (n === 1 ? "" : "s"), fmt = v => v === null || v === undefined ? "–" : String(v);
  const label = i => i.name + (i.className ? ", " + i.className : i.title ? " " + i.title : "");
  const stateText = i => i.status === "approved" ? "Approved" : i.status === "returned" ? "Sent back" : "Waiting for " + i.waitingFor + (i.steps > 1 ? " (step " + (i.step + 1) + " of " + i.steps + ")" : "");
  let chosen = "", manyCampuses = false;

  /* post(body) sends a submission. When students have no marks the server says so, and the person decides. */
  async function submit(post, body, name) {
    if (!window.confirm("Submit " + name + " for approval? The marks can't change until they are approved or sent back.")) return null;
    try { return await post(body); }
    catch (error) {
      if (error.status !== 409 || !/no marks yet\.$/.test(error.message)) throw error;
      return window.confirm(error.message + " Submit anyway?") ? post({ ...body, confirmed: true }) : null;
    }
  }

  function tabs({ school, info }) {
    const on = module => !info.modulesOff.includes(module), can = (...keys) => keys.some(key => info.permissions.includes(key)), wide = (...keys) => keys.some(key => info.wide.includes(key));
    if (!info.approvals && !(on("finance") && can("finance.approve", "finance.expense", "finance.reverse", "finance.invoice")) && !(on("hr") && can("leave.manage")) && !(on("payroll") && wide("salary.approve", "salary.manage")) && !(on("accounting") && wide("ledger.approve", "ledger.post")) && !(on("finance") && wide("finance.limits"))) return [];
    const api = (path, method, data) => call("/schools/" + school.id + "/" + path, method, data);
    manyCampuses = info.campuses.length > 1;
    return [{ id: "approvals", label: "Approval Centre", render: (panel, reload) => render(panel, reload, api, school, info) }];
  }

  /* ---------- everything waiting ---------- */
  const small = text => text ? h("span", { className: "help ws-block" }, text) : "", days = n => plural(n, "working day");
  const KIND = { results: "Results", money: "Money", leave: "Leave", payroll: "Payroll", journals: "Journal" }, OUTCOME = { approve: "Approved", return: "Sent back" };
  /* Where a money request stands under an approval limit. Also used on the Money page. */
  const moneySteps = r => [r.waitingFor && small("Waiting for " + r.waitingFor + (r.steps.length > 1 ? " (step " + (r.step + 1) + " of " + r.steps.length + ")" : "")), ...(r.approvals || []).map(a => small("Approved by " + a.by + " as " + a.as + ", " + when(a.at))),
    r.together && small(r.together.amount ? "Counted together with " + r.together.requests.join(", ") + ": " + money(r.together.amount) + " in all" : "Counted together with other recent requests about the same thing")].filter(Boolean);
  const approved = r => r?.request?.waitingFor ? "Approved. It now goes to " + r.request.waitingFor + "." : "Approved.";
  /* What a decision needs to be made on, in plain words. */
  const about = i => i.kind === "results" ? [small(i.about), small("Step: " + i.stage + (i.steps > 1 ? " (" + (i.step + 1) + " of " + i.steps + ")" : ""))]
    : i.kind === "money" ? [small([words(i.what), i.category, i.student, i.vendor, i.about, manyCampuses && i.campus].filter(Boolean).join(" · ")), small(i.reason), ...moneySteps(i)]
    : i.kind === "leave" ? [small(i.type + (i.paid ? "" : " (unpaid)") + ", " + date(i.startsOn) + (i.endsOn === i.startsOn ? "" : " to " + date(i.endsOn)) + ", " + days(i.days)), small(i.reason), i.can.approve && i.leftNow !== undefined ? small(i.leftNow - i.days < 0 ? days(i.days - i.leftNow) + " more than is left this year" : days(i.leftNow) + " left this year") : ""]
    : i.kind === "payroll" ? [small((i.extra ? "Extra payment, " : "") + i.people + (i.people === 1 ? " person" : " people") + ", take-home pay")]
    : [small(i.number + ", " + date(i.day) + (i.reverses ? ", reverses " + i.reverses : "")), ...i.lines.map(l => small(l.code + " " + l.name + ": " + (l.debit ? "debit " + money(l.debit) : "credit " + money(l.credit))))];
  const amount = i => i.kind === "journals" ? money(i.total) : i.percent ? i.percent + "%" : i.amount ? money(i.amount) : "";
  const what = i => [h("strong", {}, i.title || i.memo), ...about(i)];
  const decidePath = i => ({ money: "finance-requests/", leave: "leave/", journals: "journals/" })[i.kind] + i.id + "/decision", cancelPath = i => ({ money: "finance-requests/", leave: "leave/", journals: "journals/" })[i.kind] + i.id + "/cancel";

  let kindShown = "";
  async function render(panel, reload, api, school, info) {
    const setsLimits = !info.modulesOff.includes("finance") && info.wide.includes("finance.limits");
    const [centre, limits, data] = await Promise.all([api("approval-centre"), setsLimits ? api("approval-limits") : null, info.approvals ? api("approvals").catch(error => { if (/current term/i.test(error.message)) return null; throw error; }) : null]);
    const detail = h("div", {}), line = status(), again = ok => { if (ok) reload(); };
    const showResults = async id => { chosen = id; detail.replaceChildren(card(await api("approvals/" + id), reload, api)); };
    const open = work => button("Open", e => act(line, work, "", e.currentTarget).then(ok => ok && detail.scrollIntoView({ block: "nearest" })), "quiet");
    /* Marks and pay are only approved with the whole list in view. */
    const openItem = i => open(() => i.kind === "results" ? showResults(i.id) : window.GradePathPeople.runView(i.id, { api, school, reload }).then(view => detail.replaceChildren(view)));
    const reject = i => e => { const note = window.prompt("Why are you rejecting this?"); if (note) act(line, () => api(decidePath(i), "POST", { decision: "reject", note }), "Rejected.", e.currentTarget).then(again); };
    const actions = i => ["results", "payroll"].includes(i.kind) ? [openItem(i)] : [button("Approve", e => act(line, () => api(decidePath(i), "POST", { decision: "approve", ...(i.kind === "money" && { step: i.step }) }), approved, e.currentTarget).then(again), "primary"), button("Reject", reject(i))];
    const kinds = Object.keys(KIND).filter(k => centre.waiting.some(i => i.kind === k)); if (!kinds.includes(kindShown)) kindShown = "";
    const list = h("div", { className: "sb-cards" }), draw = () => list.replaceChildren(table([["Kind", i => tag(KIND[i.kind])], ["Request", what], ["Amount", amount, { num: 1 }], ["Asked by", i => [i.askedBy, small(when(i.askedAt))]], ["", actions]], centre.waiting.filter(i => !kindShown || i.kind === kindShown), { caption: "Waiting for you", empty: "Nothing is waiting for you." }));
    const pick = h("select", { onchange: () => { kindShown = pick.value; draw(); } }, [["", "Everything (" + centre.waiting.length + ")"], ...kinds.map(k => [k, KIND[k] + " (" + centre.waiting.filter(i => i.kind === k).length + ")"])].map(([value, text]) => h("option", { value, selected: value === kindShown }, text)));
    draw();
    if (centre.decides.length || centre.waiting.length) panel.append(...heading("Waiting for you", "The longest wait comes first. Nobody can approve what they asked for or worked on."), kinds.length > 1 ? h("label", { className: "field ws-narrow" }, "Show", pick) : null, line.el, list);
    else panel.append(line.el);
    if (centre.applications) panel.append(h("p", {}, h("a", { href: "#admissions" }, plural(centre.applications, "application") + " to decide"), " under Admissions."));
    panel.append(detail);
    const mine = centre.mine.filter(i => i.kind !== "results" || !data?.items.some(r => r.id === i.id)); // this term's results are listed below
    if (mine.length) panel.append(...heading("You asked for", "Someone else has to decide on these."), h("div", { className: "sb-cards" }, table([["Kind", i => tag(KIND[i.kind])], ["Request", what], ["Amount", amount, { num: 1 }], ["Asked", i => when(i.askedAt)], ["", i => i.can.cancel ? button("Cancel", e => window.confirm("Cancel this request?") && act(line, () => api(cancelPath(i), "POST", {}), "Cancelled.", e.currentTarget).then(again), "quiet") : ""]], mine, { caption: "You asked for" })));
    if (data) panel.append(...resultsPart(data, { api, reload, line, open: i => open(() => showResults(i.id)) }));
    else if (info.approvals) panel.append(h("p", { className: "notice" }, "Submitting results needs a current term. ", h("a", { href: "#terms" }, "Open Year and terms"), "."));
    if (centre.decided.length) panel.append(more("Your latest decisions", table([["Kind", d => tag(KIND[d.kind])], ["Request", d => [d.title, small(d.about)]], ["Decision", d => [OUTCOME[d.outcome] || words(d.outcome), small(d.note)]], ["When", d => when(d.at)]], centre.decided, { caption: "Your latest decisions" })));
    if (limits) panel.append(limitsPart(limits, { api, reload, campuses: info.campuses.filter(c => c.status === "active") }));
    const back = data?.items.find(i => i.id === chosen) || centre.waiting.find(i => i.kind === "results" && i.id === chosen); // what was open stays open
    if (back) await showResults(back.id);
  }

  /* Results this term: ready to submit, and where each submission is. */
  function resultsPart(data, { api, reload, line, open }) {
    const columns = [["Results", i => [h("strong", {}, i.name), i.className || i.title ? " " + (i.className || i.title) : ""]], ["Submitted by", i => [i.submittedBy, small(when(i.submittedAt))]],
      ["State", i => [i.results === "published" ? tag("published", "accent") : stateText(i), i.status === "returned" ? small(i.note) : ""]], ["", i => [open(i)]]], others = data.items.filter(i => !i.can.approve);
    return [...heading("Results this term", data.term.name + ". " + (data.stages.length ? "Submitted results go through: " + data.stages.map(s => s.name).join(", then ") + ". Then they can be published." : "Approval is switched off. Results submitted earlier are still listed here.")),
      ...(data.ready.length ? [h("h4", {}, "Ready to submit"), h("p", { className: "help" }, "Submit when every mark is in."), table([["Results", r => [h("strong", {}, r.name), " " + (r.className || r.title)]], ["", r => [button("Submit for approval", e => act(line, () => submit(b => api("approvals", "POST", b), r.kind === "course" ? { offeringId: r.offeringId } : { classId: r.classId, subjectId: r.subjectId, termId: data.term.id }, label(r)), x => x === true ? "" : "Submitted.", e.currentTarget).then(x => x && x !== true && reload()))]]], data.ready, { caption: "Ready to submit" }), h("h4", {}, "Submitted")] : []),
      table(columns, others, { caption: "Submitted results", empty: "Nothing else has been submitted." })];
  }

  function card(r, reload, api) {
    const line = status(), box = h("section", { className: "ws-box", "aria-label": label(r) }), base = "approvals/" + r.id;
    const totals = r.students.map(s => s.total).filter(t => t !== null), blank = r.students.length - totals.length;
    box.append(h("h3", {}, label(r)), h("p", {}, stateText(r) + ". Submitted by " + r.submittedBy + ", " + when(r.submittedAt) + "."),
      h("p", { className: "help" }, plural(totals.length, "student") + " with marks" + (blank ? ", " + blank + " without" : "") + (totals.length ? ". Highest " + Math.max(...totals) + ", lowest " + Math.min(...totals) + ", average " + (Math.round(totals.reduce((a, b) => a + b, 0) / totals.length * 10) / 10) + "." : ".")), line.el);
    if (r.can.why) box.append(h("p", { className: "notice" }, r.can.why));
    box.append(table([["Student", s => [s.fullName, h("span", { className: "help ws-block" }, s.admissionNo)]], ...r.components.map(c => [c.name + " (" + c.maxScore + ")", s => fmt(s.scores[c.id]), { num: 1 }]), ["Total", s => fmt(s.total), { num: 1 }], ["Grade", s => s.grade || "–"]], r.students, { caption: "Marks for " + label(r), empty: "No students." }));
    if (r.history.length) box.append(h("h4", {}, "Decisions"), h("ul", { className: "ws-list" }, r.history.map(d => h("li", {}, (d.decision === "approve" ? "Approved" : "Sent back") + (d.stage && d.decision === "approve" ? " as " + d.stage : "") + " by " + d.by, h("span", { className: "help" }, when(d.at) + (d.note ? " · " + d.note : ""))))));
    const again = ok => { if (ok) reload(); };
    box.append(h("div", { className: "actions" }, r.can.approve ? button("Approve", e => act(line, () => api(base + "/decision", "POST", { decision: "approve", step: r.step }), "Approved.", e.currentTarget).then(again), "primary") : null,
      r.can.withdraw ? button("Take back", e => window.confirm("Take back " + label(r) + " so you can change the marks?") && act(line, () => api(base + "/withdraw", "POST", {}), "Taken back.", e.currentTarget).then(again)) : null));
    if (r.can.sendBack) box.append(more("Send back to be corrected", form({ submit: "Send back", done: "Sent back.", fields: [{ name: "note", label: "What needs correcting?", type: "textarea", rows: 3, max: 400, required: true, wide: true }], onsubmit: v => api(base + "/decision", "POST", { decision: "return", note: v.note }).then(reload) })));
    return box;
  }

  /* ---------- how much each role may approve ---------- */
  const upTo = (b, i) => b.upTo === null ? (i ? "Above that" : "Any amount") : "Up to " + money(b.upTo);
  function limitsPart({ limits, roles, kinds, waiting }, { api, reload, campuses }) {
    const line = status(), box = h("div", {}), save = v => api("approval-limits", "POST", v).then(r => { reload(); return r; });
    const edit = l => { box.replaceChildren(limitEditor(l, { roles, kinds, campuses, save })); box.querySelector("select, input").focus(); };
    const empty = [...new Set(limits.flatMap(l => l.bands.flatMap(b => b.roles)).filter(r => !r.holders).map(r => r.name))];
    const part = more("Approval limits for money (" + (limits.length || "none") + ")", h("p", { className: "help" }, limits.length ? "Expenses, refunds, reversals, discounts and scholarships. The closest limit is used: one for the campus before one for the whole school, then one for that kind of request before one for every kind." : "No limits yet: anyone who can approve money can approve any amount. Set a limit to decide which role approves how much."),
      waiting ? h("p", { className: "notice" }, plural(waiting, "request") + (waiting === 1 ? " is" : " are") + " already waiting. A change here applies only to requests sent after it.") : null,
      empty.length ? h("p", { className: "notice" }, "Nobody has this role yet, so only the owner can approve its step: " + empty.join(", ") + ".") : null, line.el,
      limits.length ? h("div", { className: "sb-cards" }, table([["For", l => [h("strong", {}, l.about), small(l.days ? "Requests within " + plural(l.days, "day") + " count together" : "Each request counts alone")]], ["Who approves", l => l.bands.map((b, i) => h("span", { className: "ws-block" }, upTo(b, i) + ": " + b.roles.map(r => r.name).join(", then ")))],
        ["", l => [button("Change", () => edit(l), "quiet"), button("Remove", e => window.confirm("Remove this limit? New requests then follow the next closest limit, or need one approval of any amount if there is none.") && act(line, () => api("approval-limits/" + l.id + "/remove", "POST", {}), "Removed.", e.currentTarget).then(ok => ok && reload()), "quiet")]]], limits, { caption: "Approval limits" })) : null,
      h("div", { className: "actions" }, button("Set a limit", () => edit(null))), box);
    return part;
  }
  /* Amounts going up, and for each the roles that approve in turn. */
  function limitEditor(limit, { roles, kinds, campuses, save }) {
    const bands = limit ? limit.bands.map(b => ({ upTo: b.upTo === null ? "" : String(b.upTo / 100), roles: b.roles.map(r => r.id) })) : [{ upTo: "", roles: [""] }, { upTo: "", roles: [""] }];
    const line = status(), list = h("div", {}), choose = (label, options, value, onchange) => h("label", { className: "field" }, label, h("select", { onchange: e => onchange(e.currentTarget.value) }, options.map(([v, text]) => h("option", { value: v, selected: v === value }, text))));
    let kind = limit?.kind || "", campusId = limit?.campusId || "", days = limit ? limit.days : 7;
    const redraw = find => { draw(); (find && list.querySelector(find))?.focus(); };
    function draw() {
      list.replaceChildren(...bands.map((b, i) => {
        const last = i === bands.length - 1, name = last ? (i ? "Anything above that" : "Any amount") : "Amount " + (i + 1);
        return h("fieldset", { className: "ws-box" }, h("legend", {}, name), h("div", { className: "fields ws-fields" },
          last ? null : h("label", { className: "field" }, "Up to (₦)", h("input", { type: "text", inputMode: "decimal", maxLength: 16, value: b.upTo, id: "limit-amount-" + i, oninput: e => { b.upTo = e.currentTarget.value; } })),
          b.roles.map((role, s) => choose(s ? "Then" : "Who approves", [["", s ? "No more steps" : "Choose a role"], ...roles.map(r => [r.id, r.name + (r.holders ? "" : " (nobody yet)")])], role, v => { if (s && !v) { b.roles.splice(s); redraw(); } else b.roles[s] = v; }))),
          h("div", { className: "actions" }, b.roles.length < 4 ? button("Add a step", () => { b.roles.push(""); redraw("fieldset:nth-of-type(" + (i + 1) + ") label:last-of-type select"); }, "quiet") : null, last || bands.length < 2 ? null : button("Remove this amount", () => { bands.splice(i, 1); redraw("select"); }, "quiet")));
      }));
    }
    draw();
    const send = () => { if (bands.some(b => !b.roles[0])) throw new Error("Choose who approves each amount."); return save({ kind, campusId, days, bands: bands.map(b => ({ upTo: b.upTo, roles: b.roles.filter(Boolean) })) }); };
    return h("section", { className: "ws-box", "aria-label": limit ? "Change a limit" : "Set a limit" }, h("h4", {}, limit ? limit.about : "Set a limit"),
      limit ? null : h("div", { className: "fields ws-fields" }, choose("Kind of request", [["", "Every kind"], ...kinds.map(k => [k.id, k.name])], kind, v => { kind = v; }), campuses.length > 1 ? choose("Campus", [["", "Whole school"], ...campuses.map(c => [c.id, c.name])], campusId, v => { campusId = v; }) : null, h("p", { className: "help ws-wide" }, "If there is already a limit for the same kind and campus, this replaces it.")),
      list, h("div", { className: "actions" }, button("Add an amount", () => { if (bands.length >= 6) { line.say("Six amounts at most.", "error"); return; } bands.splice(bands.length - 1, 0, { upTo: "", roles: [""] }); redraw("#limit-amount-" + (bands.length - 2)); }, "quiet")),
      h("label", { className: "field ws-narrow" }, "Count requests together for (days)", h("input", { type: "number", min: 0, max: 90, value: days, oninput: e => { days = e.currentTarget.value; } }), h("span", { className: "help" }, "So one large amount can't pass as several small ones. Expenses count together for the same vendor, or the same person and category. The rest count together for the same student. 0 counts each request alone.")),
      h("p", { className: "help" }, "Nobody approves their own request or approves twice. The owner can take any step. A scholarship given as a percentage takes the highest amount. For someone like a director, first create a role under Roles that can approve money."),
      line.el, h("div", { className: "actions" }, button("Save limit", e => act(line, send, "Saved.", e.currentTarget), "primary")));
  }

  /* ---------- the steps (School setup) ---------- */
  const WHO = [["results.review", "Anyone who can review results, like a head of department"], ["results.approve", "Anyone who can give final approval, like the principal"]];
  async function settingsPart(api, refresh, headTitle) {
    const { stages } = await api("approval-stages"), line = status();
    const save = list => api("approval-stages", "POST", { stages: list }).then(refresh);
    return [...heading("Results approval", stages.length ? "Results go through these steps before they can be published. Each step needs a different person, and nobody approves marks they entered." : "Off: anyone who can publish results can do it straight away. Add steps to have results checked first."),
      !stages.length ? h("div", { className: "actions" }, button("Use two steps: head of department, then " + headTitle.toLowerCase(), e => act(line, () => save([{ name: "Head of department", permission: "results.review" }, { name: headTitle, permission: "results.approve" }]), "Saved.", e.currentTarget))) : null, line.el,
      more(stages.length ? "Change the steps" : "Set your own steps", form({ submit: "Save steps", keep: true, fields: [0, 1, 2, 3].flatMap(i => [{ name: "name" + i, label: "Step " + (i + 1), max: 40, value: stages[i]?.name || "", hint: i ? "" : "Leave every name empty to switch approval off" }, { name: "who" + i, label: "Who approves step " + (i + 1), type: "select", options: WHO, value: stages[i]?.permission || "results.review" }]),
        onsubmit: v => save([0, 1, 2, 3].filter(i => v["name" + i].trim()).map(i => ({ name: v["name" + i], permission: v["who" + i] }))) }))].filter(Boolean);
  }

  window.GradePathApprovals = { tabs, submit, settingsPart, stateText, moneySteps, approved };
})();
