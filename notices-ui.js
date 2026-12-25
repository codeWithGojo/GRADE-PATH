/* Notifications for staff in School Box online, the choices each person makes about them, and how their own Today page is laid out.
   The choices are saved with the person's account, so they are the same on every device. */
(function () {
  "use strict";
  const K = window.GradePathKit, { h, when, button, status, act, heading, more } = K;
  const KINDS = { approval: ["Something needs your decision", "Leave, payments, results, payroll or journals you can approve."], decision: ["An answer to something you asked for", "Approved, rejected or sent back."], message: ["A message from a parent", "Sent to a student's form teacher."] };
  const PARTS = { numbers: "Figures", waiting: "Waiting for you", lessons: "Your lessons today", events: "Coming up" };

  function tabs({ school, info }) {
    const api = (path, method, data) => K.api("/schools/" + school.id + "/" + path, method, data), owner = school.roles.some(r => ["owner", "admin"].includes(r));
    const decides = Object.keys(KINDS).filter(k => k !== "message" || !info.modulesOff.includes("parents"));
    /* Leave has its own page for whoever asked; everything else is followed in the Approval Centre. */
    const pageFor = n => n.kind === "billing" ? "plan" : n.kind === "message" ? "messages" : n.kind === "decision" && n.about === "leave" ? "leave" : "approvals";
    async function render(panel, reload) {
      const d = await api("my-notices"), line = status(), at = window.GradePathShell; at.count("notices", d.unread);
      const mark = body => api("my-notices", "POST", body).then(r => at.count("notices", r.unread));
      panel.append(d.unread ? h("div", { className: "actions" }, button("Mark all as read", e => act(line, () => mark({ all: true }), "All marked as read.", e.currentTarget).then(reload))) : null, line.el);
      panel.append(d.notices.length ? h("ul", { className: "sb-notices" }, d.notices.map(n => {
        const page = pageFor(n), title = at.has(page) ? h("a", { href: "#" + page, onclick: () => { if (!n.read) mark({ ids: [n.id] }).catch(() => {}); } }, n.title) : h("span", {}, n.title);
        return h("li", { className: n.read ? "" : "sb-new" }, h("div", {}, n.read ? null : h("span", { className: "tag" }, "New"), title), n.body ? h("p", {}, n.body) : null, h("p", { className: "help" }, when(n.createdAt)));
      })) : h("p", { className: "empty" }, "No notifications yet."));
      const boxes = {}, tick = (kind, key, label, value, disabled) => h("label", { className: "ws-check" }, (boxes[kind] ??= {})[key] = h("input", { type: "checkbox", checked: value, disabled }), h("span", {}, label)), said = status();
      panel.append(...heading("What you are told about", "Only you see and change these. What waits for you stays on Today and in the Approval Centre either way." + (d.emailReady ? "" : " Email isn't set up on GradePath yet, so notifications appear here only.")),
        h("div", { className: "ws-tick-groups" }, d.choices.filter(c => decides.includes(c.kind)).map(c => {
          const set = h("fieldset", { className: "ws-ticks" }, h("legend", {}, KINDS[c.kind][0]), h("p", { className: "help" }, KINDS[c.kind][1]), tick(c.kind, "on", "Show here", c.on), d.emailReady ? tick(c.kind, "email", "Email me too", c.email, !c.on) : null);
          boxes[c.kind].on.addEventListener("change", () => { const mail = boxes[c.kind].email; if (mail) { mail.disabled = !boxes[c.kind].on.checked; if (mail.disabled) mail.checked = false; } });
          return set;
        })), owner ? h("p", { className: "help" }, "Notices about your school's GradePath plan always appear.") : null,
        h("div", { className: "actions" }, button("Save choices", async e => {
          const notices = Object.fromEntries(Object.entries(boxes).map(([kind, b]) => [kind, { on: b.on.checked, email: b.email ? b.email.checked : d.choices.find(c => c.kind === kind).email }]));
          if (await act(said, () => api("my-choices", "POST", { notices }), "Saved.", e.currentTarget)) reload();
        }, "primary")), said.el);
    }
    return [{ id: "notices", label: "Notifications", render }];
  }

  /* Today: move a part up or down, or leave it out. `there` names the parts this person has. */
  function arrange({ api, layout, there, reload }) {
    let order = layout.order.filter(p => there.includes(p)); const hidden = new Set(layout.hidden), line = status(), list = h("ul", { className: "ws-list sb-arrange" });
    const move = (part, by) => { const from = order.indexOf(part), to = from + by; order.splice(from, 1); order.splice(to, 0, part); draw(); line.say(PARTS[part] + " is now number " + (to + 1) + " of " + order.length + ".");
      const row = list.children[to], again = [...row.querySelectorAll("button")].filter(b => !b.disabled); (again[by < 0 ? 0 : again.length - 1]).focus(); };
    const draw = () => list.replaceChildren(...order.map((part, i) => { const up = button("Up", () => move(part, -1), "quiet"), down = button("Down", () => move(part, 1), "quiet"); up.disabled = !i; down.disabled = i === order.length - 1; up.setAttribute("aria-label", "Move " + PARTS[part] + " up"); down.setAttribute("aria-label", "Move " + PARTS[part] + " down");
      return h("li", {}, part === "waiting" ? h("span", {}, PARTS[part], h("span", { className: "help ws-block" }, "Always shown")) : h("label", { className: "ws-check" }, h("input", { type: "checkbox", checked: !hidden.has(part), onchange: e => e.target.checked ? hidden.delete(part) : hidden.add(part) }), h("span", {}, PARTS[part])), h("div", { className: "sb-moves" }, up, down)); }));
    const save = today => e => act(line, () => api("my-choices", "POST", { today }), "Saved.", e.currentTarget).then(ok => ok && reload());
    draw();
    return more("Arrange this page", h("p", { className: "help" }, "Only your own Today page changes, on every device you sign in on."), list,
      h("div", { className: "actions" }, button("Save", e => save({ order, hidden: [...hidden] })(e), "primary"), button("Put it back as it was", e => save({ order: [], hidden: [] })(e), "quiet")), line.el);
  }
  window.GradePathNotices = { tabs, arrange };
})();
