/* Phase 8 on the For schools page: GradePath admins list schools and suspend or reactivate them. The card is hidden
   for everyone else, and the server checks the admin role on every request. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  if (!$("platform-admin")) return;
  const node = (tag, text, props = {}) => Object.assign(document.createElement(tag), text === undefined ? {} : { textContent: text }, props);
  let schools = [], adminId = null;

  const say = (message, tone = "") => { $("pf-status").textContent = message; $("pf-status").dataset.tone = tone; };
  const fail = error => say(error.message, "error");

  async function api(path, data) {
    const response = await fetch("/api/platform/schools" + path, { method: data ? "POST" : "GET", credentials: "same-origin", cache: "no-store",
      signal: AbortSignal.timeout(30_000), ...(data ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) } : {}) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "That didn't work. Try again.");
    return body;
  }

  function draw() {
    const term = $("pf-search").value.trim().toLowerCase();
    const shown = schools.filter(s => (s.name + " " + s.ownerEmail).toLowerCase().includes(term));
    const active = schools.filter(s => s.status === "active").length;
    $("pf-summary").textContent = schools.length + " school" + (schools.length === 1 ? "" : "s") + ", " + active + " active, "
      + schools.reduce((sum, s) => sum + s.students, 0) + " students.";
    const lines = shown.map(s => {
      const tr = node("tr");
      tr.append(...[s.name, s.ownerEmail || "–", s.students, s.staff, s.boxes,
        s.lastSyncAt ? new Date(s.lastSyncAt).toLocaleDateString("en-NG", { dateStyle: "medium" }) : "Never", s.status].map(value => node("td", String(value))));
      const td = node("td");
      if (s.status !== "closed") {
        const b = node("button", s.status === "active" ? "Suspend" : "Reactivate", { type: "button", className: "secondary" });
        b.addEventListener("click", () => change(s, b));
        td.append(b);
      }
      tr.append(td);
      return tr;
    });
    if (!lines.length) { const tr = node("tr"); tr.append(node("td", schools.length ? "No school matches." : "No schools yet.", { colSpan: 8 })); lines.push(tr); }
    $("pf-table").tBodies[0].replaceChildren(...lines);
  }

  async function change(school, button) {
    const suspend = school.status === "active";
    let reason = "";
    if (suspend) {
      reason = (window.prompt("Why are you suspending " + school.name + "? Its staff, parents and School Boxes lose access until you reactivate it.") || "").trim();
      if (!reason) return;
    } else if (!window.confirm("Reactivate " + school.name + "?")) return;
    button.disabled = true;
    try {
      await api("/" + school.id + "/status", { status: suspend ? "suspended" : "active", reason });
      await load();
      say(school.name + (suspend ? " is suspended." : " is active again."), "success");
    } catch (error) { button.disabled = false; fail(error); }
  }

  async function load() {
    say("");
    schools = (await api("")).schools;
    draw();
  }

  function session(detail) {
    const account = detail?.account;
    const next = detail?.siteAdmin && account?.role === "admin" ? account.id : null;
    if (next === adminId) return;
    adminId = next;
    schools = [];
    $("platform-admin").hidden = !adminId;
    $("pf-table").tBodies[0].replaceChildren();
    $("pf-summary").textContent = "";
    if (adminId) load().catch(fail);
  }

  $("pf-refresh").addEventListener("click", () => load().catch(fail));
  $("pf-search").addEventListener("input", draw);
  window.addEventListener("gradepath-session", event => session(event.detail));
})();
