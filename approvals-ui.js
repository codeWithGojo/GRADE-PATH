/* Results approval: the Approvals tab on the For schools page and the approval steps under School setup. A teacher submits
   from here, from Score entry or from a course; each step is approved by a different person. The server checks everything again. */
(function () {
  "use strict";
  const K = window.GradePathKit;
  if (!K) return;
  const { h, api: call, when, tag, button, status, act, form, table, more, heading } = K;
  const plural = (n, one) => n + " " + one + (n === 1 ? "" : "s"), fmt = v => v === null || v === undefined ? "–" : String(v);
  const label = i => i.name + (i.className ? ", " + i.className : i.title ? " " + i.title : "");
  const stateText = i => i.status === "approved" ? "Approved" : i.status === "returned" ? "Sent back" : "Waiting for " + i.waitingFor + (i.steps > 1 ? " (step " + (i.step + 1) + " of " + i.steps + ")" : "");
  let chosen = "";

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
    if (!info.approvals) return [];
    const api = (path, method, data) => call("/schools/" + school.id + "/" + path, method, data);
    return [{ id: "approvals", label: "Approvals", render: (panel, reload) => render(panel, reload, api) }];
  }

  async function render(panel, reload, api) {
    const data = await api("approvals"), detail = h("div", {}), line = status();
    const mine = data.items.filter(i => i.can.approve), others = data.items.filter(i => !i.can.approve);
    const show = async id => { chosen = id; detail.replaceChildren(card(await api("approvals/" + id), reload, api)); };
    const open = i => button("Open", e => act(line, () => show(i.id), "", e.currentTarget).then(() => detail.scrollIntoView({ block: "nearest" })), "quiet");
    const columns = [["Results", i => [h("strong", {}, i.name), i.className || i.title ? " " + (i.className || i.title) : ""]], ["Submitted by", i => [i.submittedBy, h("span", { className: "help ws-block" }, when(i.submittedAt))]],
      ["State", i => [i.results === "published" ? tag("published", "accent") : stateText(i), i.status === "returned" && i.note ? h("span", { className: "help ws-block" }, i.note) : ""]], ["", i => [open(i)]]];
    panel.append(h("p", { className: "help" }, data.term.name + ". " + (data.stages.length ? "Submitted results go through: " + data.stages.map(s => s.name).join(", then ") + ". Then they can be published." : "Approval is switched off. Results submitted earlier are still listed here.")), line.el);
    if (mine.length) panel.append(...heading("Waiting for you"), table(columns, mine, { caption: "Waiting for you" }));
    if (data.ready.length) panel.append(...heading("Ready to submit", "Submit when every mark is in."), table([["Results", r => [h("strong", {}, r.name), " " + (r.className || r.title)]], ["", r => [button("Submit for approval", e => act(line, () => submit(b => api("approvals", "POST", b), r.kind === "course" ? { offeringId: r.offeringId } : { classId: r.classId, subjectId: r.subjectId, termId: data.term.id }, label(r)), x => x === true ? "" : "Submitted.", e.currentTarget).then(x => x && x !== true && reload()))]]], data.ready, { caption: "Ready to submit" }));
    panel.append(...heading(mine.length || data.ready.length ? "Everything else this term" : "This term"), table(columns, others, { caption: "Submitted results", empty: "Nothing else has been submitted." }), detail);
    if (data.items.some(i => i.id === chosen)) await show(chosen);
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

  window.GradePathApprovals = { tabs, submit, settingsPart, stateText };
})();
