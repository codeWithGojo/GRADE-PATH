/* "Your school on GradePath" card on the For schools page: create a school, link School Boxes with one-time
   codes, revoke them, and see uploaded results. Everything is checked on the server (membership and role in
   Postgres with row-level security); this page only shows what the server returns. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const when = ms => ms ? new Date(ms).toLocaleString() : "never";
  let schools = [], current = null, loaded = false;

  function say(message, tone = "") { $("sa-status").textContent = message; $("sa-status").dataset.tone = tone; }

  async function api(path, method = "GET", data) {
    const response = await fetch("/api" + path, {
      method, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(30_000),
      headers: data ? { "Content-Type": "application/json" } : undefined, body: data ? JSON.stringify(data) : undefined
    });
    let result = {};
    try { result = await response.json(); } catch { /* not JSON */ }
    if (!response.ok) throw Object.assign(new Error(result.error || "GradePath couldn't complete that."), { status: response.status });
    return result;
  }

  const show = (id, visible) => { $(id).hidden = !visible; };
  const isAdmin = school => school.roles.some(role => role === "owner" || role === "admin");

  async function load() {
    if (location.protocol === "file:") { say("School accounts need the GradePath website."); return; }
    try {
      schools = (await api("/schools")).schools;
    } catch (error) {
      show("sa-signin", error.status === 401);
      show("sa-create", false); show("sa-school", false);
      $("sa-intro").textContent = error.status === 401 ? "Sign in to set up your school, link School Boxes and see results uploaded from them."
        : error.status === 503 ? "School accounts aren't switched on for this GradePath server yet." : error.message;
      return;
    }
    loaded = true;
    show("sa-signin", false);
    show("sa-create", schools.length === 0);
    $("sa-intro").textContent = schools.length ? "Manage your school's School Boxes and results." : "Create your school. You'll be its owner, and can add staff later.";
    $("sa-pick").replaceChildren(...schools.map(school => Object.assign(document.createElement("option"), { value: school.id, textContent: school.name })));
    show("sa-pick-field", schools.length > 1);
    current = schools.find(school => school.id === current?.id) || schools[0] || null;
    if (current) { $("sa-pick").value = current.id; await openSchool(); }
  }

  async function openSchool() {
    show("sa-school", true);
    $("sa-role").hidden = false;
    $("sa-role").textContent = current.status === "active" ? current.roles.join(", ") : current.status;
    const admin = isAdmin(current);
    show("sa-issue", admin);
    $("sa-code").hidden = true;
    const [devices, results, history] = await Promise.all([
      admin ? api("/schools/" + current.id + "/devices").then(data => data.devices) : [],
      api("/schools/" + current.id + "/results").then(data => data.results).catch(() => []),
      admin ? api("/schools/" + current.id + "/sync-history").catch(() => null) : null
    ]);
    $("sa-devices").replaceChildren(...devices.map(device => {
      const item = document.createElement("li");
      const label = device.status === "active" ? "linked " + when(device.activatedAt) + " · last upload " + when(device.lastSyncAt)
        : device.status === "pending" ? "waiting for its code to be entered" : "removed " + when(device.revokedAt);
      item.append(Object.assign(document.createElement("strong"), { textContent: device.name }), " — " + label + (device.appVersion ? " · v" + device.appVersion : ""));
      if (device.status !== "revoked") {
        const button = Object.assign(document.createElement("button"), { type: "button", textContent: "Remove", className: "secondary" });
        button.addEventListener("click", () => revoke(device));
        item.append(" ", button);
      }
      return item;
    }));
    $("sa-results").tBodies[0].replaceChildren(...results.map(row => {
      const tr = document.createElement("tr");
      for (const text of [row.studentName + " (" + row.studentLoginId + ")", row.className || "–", row.examTitle, row.score + " / " + row.maxScore, when(row.submittedAt)]) {
        tr.append(Object.assign(document.createElement("td"), { textContent: text }));
      }
      return tr;
    }));
    if (!results.length) $("sa-results").tBodies[0].replaceChildren(Object.assign(document.createElement("tr"), { innerHTML: '<td colspan="5">No results uploaded yet.</td>' }));
    const conflicts = history?.conflicts?.length || 0;
    $("sa-sync").textContent = history ? (history.batches.length ? "Last upload " + when(history.batches[0].receivedAt) + "." : "No uploads yet.")
      + (conflicts ? " " + conflicts + " result(s) arrived again with different marks; the first copy was kept." : "") : "";
  }

  async function revoke(device) {
    if (!window.confirm("Remove " + device.name + "? It will stop uploading straight away. Results it already uploaded stay.")) return;
    try { await api("/schools/" + current.id + "/devices/" + device.id + "/revoke", "POST"); say(device.name + " removed.", "success"); await openSchool(); }
    catch (error) { say(error.message, "error"); }
  }

  $("sa-create").addEventListener("submit", async event => {
    event.preventDefault();
    try {
      const { school } = await api("/schools", "POST", { name: $("sa-name").value.trim(), slug: $("sa-slug").value.trim().toLowerCase() });
      current = school;
      say(school.name + " is set up.", "success");
      await load();
    } catch (error) { say(error.message, "error"); }
  });
  $("sa-name").addEventListener("input", () => {
    if ($("sa-slug").dataset.touched) return;
    $("sa-slug").value = $("sa-name").value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  });
  $("sa-slug").addEventListener("input", () => { $("sa-slug").dataset.touched = "1"; });
  $("sa-pick").addEventListener("change", () => { current = schools.find(school => school.id === $("sa-pick").value); say(""); openSchool().catch(error => say(error.message, "error")); });
  $("sa-issue").addEventListener("submit", async event => {
    event.preventDefault();
    try {
      const issued = await api("/schools/" + current.id + "/devices", "POST", { name: $("sa-device-name").value.trim() });
      await openSchool();
      $("sa-code").hidden = false;
      $("sa-code").replaceChildren("Link code for " + issued.device.name + ": ", Object.assign(document.createElement("strong"), { textContent: issued.code }),
        ". Type it into that computer's School Box now. It works once and expires " + when(issued.expiresAt) + ". It won't be shown again.");
      $("sa-device-name").value = "";
      say("");
    } catch (error) { say(error.message, "error"); }
  });

  /* Load when the For schools page opens, and again after signing in or out. */
  const ready = () => { if (!$("schools").hidden && !loaded) load().catch(error => say(error.message, "error")); };
  window.addEventListener("hashchange", () => setTimeout(ready));
  window.addEventListener("gradepath-session", () => { loaded = false; ready(); });
  new MutationObserver(ready).observe($("schools"), { attributes: true, attributeFilter: ["hidden"] });
  ready();
})();
