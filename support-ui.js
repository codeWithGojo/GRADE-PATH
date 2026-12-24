/* Help on the account page: write to GradePath and read the replies. Also shows GradePath's announcements at the top of the
   workspace. The server returns only the signed-in person's own tickets (server/support.mjs). */
(function () {
  "use strict";
  const K = window.GradePathKit; if (!K || typeof document === "undefined") return;
  const { h, api, when, tag, button, status, form, table, heading } = K;
  const card = document.getElementById("help-desk"), host = document.getElementById("help-body"), banner = document.getElementById("site-announcements");
  const STATES = { open: "Waiting for GradePath", answered: "GradePath replied", closed: "Closed" };
  let who = null;

  async function list() {
    const [found, mine] = await Promise.all([api("/support"), api("/schools").then(d => d.schools).catch(() => [])]);
    const ask = !found.open ? h("p", { className: "notice" }, "Support isn't taking new messages right now. You can still reply to the ones below.") : form({ submit: "Send message", done: "", fields: [
      { name: "topic", label: "What is it about?", type: "select", options: Object.entries(found.topics) },
      ...(mine.length ? [{ name: "schoolId", label: "School (optional)", type: "select", options: [["", "Not about a school"], ...mine.map(s => [s.id, s.name])] }] : []),
      { name: "subject", label: "Subject", required: true, max: 120 },
      { name: "message", label: "Message", type: "textarea", required: true, max: 4000, wide: true, hint: "Don't include passwords, card details or a student's private records." }
    ], onsubmit: async values => { const { ticket } = await api("/support", "POST", values); await thread(ticket.id, "Sent. Your ticket number is " + ticket.number + "."); } });
    host.replaceChildren(ask, ...(found.tickets.length ? [...heading("Your messages"), table([["Number", t => t.number], ["Subject", t => t.subject], ["Status", t => tag(STATES[t.status], t.status === "answered" ? "good" : "")], ["Updated", t => when(t.updatedAt)], ["", t => button("Open", () => thread(t.id).catch(show), "quiet")]], found.tickets)] : []));
  }
  async function thread(id, note = "") {
    const { ticket, messages } = await api("/support/" + id), line = status();
    if (note) line.say(note, "success");
    host.replaceChildren(h("div", { className: "actions" }, button("Back to your messages", () => list().catch(show))),
      h("h3", { tabIndex: -1 }, ticket.subject), h("p", { className: "help" }, ticket.number + " · " + ticket.topicName + " · " + STATES[ticket.status]), line.el,
      h("ul", { className: "ws-chat" }, messages.map(m => h("li", { className: m.staff ? "" : "school" }, h("strong", {}, m.staff ? "GradePath" : "You"), " ", h("span", { className: "help" }, when(m.at)), h("p", {}, m.body)))),
      form({ submit: ticket.status === "closed" ? "Reply and reopen" : "Send reply", done: "", fields: [{ name: "message", label: "Reply", type: "textarea", required: true, max: 4000, wide: true }], onsubmit: async values => { await api("/support/" + id, "POST", values); await thread(id, "Sent."); } }),
      ...(ticket.status === "closed" ? [] : [h("div", { className: "actions" }, button("This is sorted, close it", event => K.act(line, async () => { await api("/support/" + id, "POST", { close: true }); await thread(id, "Closed."); }, "", event.currentTarget), "quiet"))]));
    host.querySelector("h3").focus();
  }
  const show = error => host.replaceChildren(h("p", { className: "status", role: "alert", "data-tone": "error" }, error.message), button("Try again", () => list().catch(show)));

  /* Someone who closes an announcement doesn't see that one again in this browser. */
  const hidden = () => { try { return JSON.parse(localStorage.getItem("gradepath-hidden-announcements") || "[]"); } catch { return []; } };
  async function announcements() {
    const seen = hidden(), found = (await api("/announcements")).announcements.filter(a => !seen.includes(a.id));
    banner.replaceChildren(...found.map(a => { const box = h("div", { className: "notice site-announcement", "data-tone": a.tone }, h("div", {}, h("strong", {}, a.title), h("p", {}, a.body)), h("button", { type: "button", className: "quiet", "aria-label": "Hide announcement: " + a.title, onclick: () => {
      try { localStorage.setItem("gradepath-hidden-announcements", JSON.stringify([a.id, ...seen, ...hidden()].filter((x, i, all) => all.indexOf(x) === i).slice(0, 30))); } catch { /* storage is off */ }
      box.remove(); banner.hidden = !banner.children.length; } }, "Hide")); return box; }));
    banner.hidden = !found.length;
  }
  window.addEventListener("gradepath-session", event => {
    const session = event.detail, next = session?.online ? session.account?.id || "visitor" : null;
    card.hidden = !(session?.account && session.helpOpen);
    if (next === who) return;
    who = next; host.replaceChildren();
    if (!next || !session.helpOpen) { banner.hidden = true; return; }
    announcements().catch(() => { banner.hidden = true; });
    if (session.account) list().catch(show);
  });
})();
