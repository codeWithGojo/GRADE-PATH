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
    show("sa-join", true);
    show("sa-create", schools.length === 0);
    $("sa-intro").textContent = schools.length ? "Manage your school's records, staff, School Boxes and results." : "Create your school. You'll be its owner and can invite staff. If your school already uses GradePath, ask its admin for an invite code instead.";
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
    document.querySelectorAll("#school-admin .sa-admin").forEach(node => { node.hidden = !admin; });
    await loadRecords().catch(error => say(error.message, "error"));
    document.dispatchEvent(new CustomEvent("gradepath-school", { detail: current }));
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

  /* ---------- School records (Phase 2) ---------- */

  const LEVELS = [["PRY1", "Primary 1"], ["PRY2", "Primary 2"], ["PRY3", "Primary 3"], ["PRY4", "Primary 4"], ["PRY5", "Primary 5"], ["PRY6", "Primary 6"],
    ["JSS1", "JSS 1"], ["JSS2", "JSS 2"], ["JSS3", "JSS 3"], ["SS1", "SS 1"], ["SS2", "SS 2"], ["SS3", "SS 3"], ["OTHER", "Other"]];
  const TERM_NAMES = ["", "First term", "Second term", "Third term"];
  const node = (tag, text, props = {}) => Object.assign(document.createElement(tag), text === undefined ? {} : { textContent: text }, props);
  const option = (value, text) => node("option", text, { value });
  const button = (text, onClick, className = "secondary") => { const b = node("button", text, { type: "button", className }); b.addEventListener("click", onClick); return b; };
  const path = suffix => "/schools/" + current.id + suffix;
  let records = null;

  /* Runs an admin action, reports the outcome, and redraws. */
  async function act(work, done) {
    try { await work(); if (done) say(done, "success"); await loadRecords(); }
    catch (error) { say(error.message, "error"); }
  }

  async function loadRecords() {
    records = await api(path("/overview"));
    const admin = isAdmin(current);
    const staffName = id => { const person = records.staff.find(p => p.userId === id); return person ? person.name || person.email || "Staff member" : "–"; };
    const teacherOptions = () => [option("", "No one yet"), ...records.staff.map(p => option(p.userId, p.name || p.email || "Staff member"))];
    const subjectName = id => records.subjects.find(s => s.id === id)?.name ?? "?";

    $("sa-term").textContent = records.currentTerm ? "Current term: " + TERM_NAMES[records.currentTerm.number] + ", " + records.currentTerm.sessionName + "."
      : admin ? "No current term yet. Open \"Year and terms\", add the session and its terms, then make one current." : "Your school hasn't set the current term yet.";

    // Year and terms
    $("sa-term-session").replaceChildren(...records.sessions.map(s => option(s.id, s.name)));
    $("sa-sessions").replaceChildren(...records.sessions.map(s => {
      const item = node("li"); item.append(node("strong", s.name));
      const terms = node("ul");
      for (const term of s.terms) {
        const row = node("li", TERM_NAMES[term.number] + (term.startsOn ? " · " + term.startsOn + " to " + (term.endsOn || "?") : "") + (term.isCurrent ? " · current" : ""));
        if (admin && !term.isCurrent) row.append(" ", button("Make current", () => act(() => api(path("/terms/" + term.id + "/current"), "POST", {}), TERM_NAMES[term.number] + " " + s.name + " is now the current term.")));
        terms.append(row);
      }
      if (!s.terms.length) terms.append(node("li", "No terms yet."));
      item.append(terms);
      return item;
    }));

    // Classes and subjects
    $("sa-class-level").replaceChildren(...LEVELS.map(([value, text]) => option(value, text)));
    $("sa-class-teacher").replaceChildren(...teacherOptions());
    $("sa-class-list").replaceChildren(...records.classes.map(c => {
      const item = node("li"); item.append(node("strong", c.name), " · " + (LEVELS.find(([v]) => v === c.level)?.[1] ?? c.level) + " · " + c.students + " students · form teacher: " + staffName(c.formTeacherId) + (c.status === "archived" ? " · archived" : ""));
      const subjectsLine = node("p", c.subjects.length ? "Subjects: " + c.subjects.map(link => subjectName(link.subjectId) + (link.teacherId ? " (" + staffName(link.teacherId) + ")" : "")).join(", ") : "No subjects yet.", { className: "help" });
      item.append(subjectsLine);
      if (admin) {
        const editor = node("details"); editor.append(node("summary", "Edit class, subjects and teachers"));
        const teacher = node("select"); teacher.append(...teacherOptions()); teacher.value = c.formTeacherId || "";
        editor.append(node("label", "Form teacher ", { className: "field" })); editor.lastChild.append(teacher);
        const picks = records.subjects.map(s => {
          const link = c.subjects.find(l => l.subjectId === s.id);
          const box = node("input", undefined, { type: "checkbox", checked: Boolean(link) });
          const who = node("select"); who.append(...teacherOptions()); who.value = link?.teacherId || "";
          const row = node("label", undefined, { className: "sa-pick-row" }); row.append(box, " " + s.name + " — taught by ", who);
          editor.append(row);
          return { subjectId: s.id, box, who };
        });
        if (!records.subjects.length) editor.append(node("p", "Add subjects first.", { className: "help" }));
        editor.append(button("Save class", () => act(async () => {
          await api(path("/classes/" + c.id), "POST", { formTeacherId: teacher.value || null });
          await api(path("/classes/" + c.id + "/subjects"), "POST", { subjects: picks.filter(p => p.box.checked).map(p => ({ subjectId: p.subjectId, teacherId: p.who.value || null })) });
        }, c.name + " saved."), "primary"));
        editor.append(" ", button(c.status === "archived" ? "Restore class" : "Archive class", () => act(() => api(path("/classes/" + c.id), "POST", { status: c.status === "archived" ? "active" : "archived" }), c.name + " updated.")));
        item.append(editor);
      }
      return item;
    }));
    if (!records.classes.length) $("sa-class-list").replaceChildren(node("li", admin ? "No classes yet." : "You haven't been given a class yet. Ask your school admin."));

    // Students
    const activeClasses = records.classes.filter(c => c.status === "active");
    const filterValue = $("sa-student-filter").value;
    $("sa-student-filter").replaceChildren(option("", "All students"), ...(admin ? [option("none", "Not in a class")] : []), ...records.classes.map(c => option(c.id, c.name)));
    $("sa-student-filter").value = [...$("sa-student-filter").options].some(o => o.value === filterValue) ? filterValue : "";
    $("sa-student-class").replaceChildren(option("", "No class yet"), ...activeClasses.map(c => option(c.id, c.name)));
    await loadStudents(activeClasses, admin);

    // Staff (admins only)
    if (admin) {
      const owner = current.roles.includes("owner");
      $("sa-invite-role").options[1].disabled = !owner;
      $("sa-staff").replaceChildren(...records.staff.map(person => {
        const item = node("li"); item.append(node("strong", person.name || person.email), " · " + person.email + " · " + person.roles.join(", "));
        for (const role of person.roles.filter(r => r === "teacher" || (r === "admin" && owner))) {
          item.append(" ", button("Remove as " + role, () => {
            if (window.confirm("Remove " + (person.name || person.email) + " as " + role + "? They lose access straight away.")) act(() => api(path("/staff/" + person.userId + "/remove"), "POST", { role }), "Removed.");
          }));
        }
        return item;
      }));
      const invites = (await api(path("/invites"))).invites.filter(i => !i.acceptedAt && !i.revokedAt && i.expiresAt > Date.now());
      $("sa-invites").replaceChildren(...invites.map(i => {
        const item = node("li", "Invited " + i.email + " as " + i.role + " · expires " + when(i.expiresAt) + " ");
        item.append(button("Cancel invite", () => act(() => api(path("/invites/" + i.id + "/revoke"), "POST", {}), "Invite cancelled.")));
        return item;
      }));
    }
  }

  async function loadStudents(activeClasses, admin) {
    const classId = $("sa-student-filter").value;
    const list = (await api(path("/students" + (classId ? "?classId=" + encodeURIComponent(classId) : "")))).students;
    const rows = list.map(s => {
      const tr = node("tr");
      tr.append(node("td", s.admissionNo), node("td", s.fullName + (s.gender ? " (" + s.gender + ")" : "")));
      const classCell = node("td"), actions = node("td");
      if (admin) {
        const move = node("select"); move.append(option("", "No class"), ...activeClasses.map(c => option(c.id, c.name))); move.value = s.classId || "";
        move.setAttribute("aria-label", "Class for " + s.fullName);
        move.addEventListener("change", () => act(() => api(path("/students/" + s.id), "POST", { classId: move.value }), s.fullName + " moved."));
        classCell.append(move);
        actions.append(button("Left school", () => {
          if (window.confirm(s.fullName + " has left the school? Their records stay; they no longer appear in class lists.")) act(() => api(path("/students/" + s.id), "POST", { status: "left" }), s.fullName + " marked as left.");
        }));
      } else classCell.textContent = s.className || "–";
      tr.append(classCell, actions);
      return tr;
    });
    $("sa-student-table").tBodies[0].replaceChildren(...(rows.length ? rows : [(() => { const tr = node("tr"); tr.append(node("td", "No students here yet.", { colSpan: 4 })); return tr; })()]));
  }

  /* Pasted lines: admission no, full name, class[, gender]. Commas or tabs (from Excel). */
  function parseBulk(text) {
    return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
      const [admissionNo = "", fullName = "", className = "", gender = ""] = line.split(line.includes("\t") ? "\t" : ",").map(part => part.trim());
      return { admissionNo, fullName, className, gender };
    });
  }

  const submit = (id, work) => $(id).addEventListener("submit", event => { event.preventDefault(); work(); });
  submit("sa-session-form", () => act(async () => { await api(path("/sessions"), "POST", { name: $("sa-session-name").value.trim() }); $("sa-session-name").value = ""; }, "Session added. Now add its terms."));
  submit("sa-term-form", () => act(() => api(path("/terms"), "POST", { sessionId: $("sa-term-session").value, number: Number($("sa-term-number").value),
    startsOn: $("sa-term-start").value || null, endsOn: $("sa-term-end").value || null }), "Term added."));
  submit("sa-class-form", () => act(async () => {
    await api(path("/classes"), "POST", { name: $("sa-class-name").value.trim(), level: $("sa-class-level").value, formTeacherId: $("sa-class-teacher").value || null });
    $("sa-class-name").value = "";
  }, "Class added."));
  submit("sa-subject-form", () => act(async () => {
    await api(path("/subjects"), "POST", { name: $("sa-subject-name").value.trim(), code: $("sa-subject-code").value.trim() });
    $("sa-subject-name").value = ""; $("sa-subject-code").value = "";
  }, "Subject added. Tick it on each class that takes it."));
  submit("sa-student-form", () => act(async () => {
    await api(path("/students"), "POST", { admissionNo: $("sa-student-adm").value, fullName: $("sa-student-name").value, gender: $("sa-student-gender").value, classId: $("sa-student-class").value });
    $("sa-student-adm").value = ""; $("sa-student-name").value = ""; $("sa-student-adm").focus();
  }, "Student added."));
  submit("sa-bulk-form", () => {
    const list = parseBulk($("sa-bulk").value);
    if (!list.length) { say("Paste at least one line.", "error"); return; }
    act(async () => { const added = await api(path("/students"), "POST", { students: list }); $("sa-bulk").value = ""; say(added.added + " students added.", "success"); });
  });
  submit("sa-invite-form", async () => {
    try {
      const email = $("sa-invite-email").value.trim();
      const { token } = await api(path("/invites"), "POST", { email, role: $("sa-invite-role").value });
      $("sa-invite-code").hidden = false;
      $("sa-invite-code").replaceChildren("Send this to " + email + ": sign in to GradePath with that email, open For schools, and enter the invite code ",
        node("strong", token), ". It works once, for that email only, within 7 days. It won't be shown again.");
      $("sa-invite-email").value = "";
      await loadRecords();
    } catch (error) { say(error.message, "error"); }
  });
  $("sa-student-filter").addEventListener("change", () => loadStudents(records.classes.filter(c => c.status === "active"), isAdmin(current)).catch(error => say(error.message, "error")));
  submit("sa-join", async () => {
    try {
      const joined = await api("/invites/accept", "POST", { token: $("sa-join-code").value.trim() });
      $("sa-join-code").value = "";
      current = joined.school;
      say("You joined " + joined.school.name + " as " + joined.role + ".", "success");
      loaded = false;
      await load();
    } catch (error) { say(error.message, "error"); }
  });

  /* Load when the For schools page opens, and again after signing in or out. */
  const ready = () => { if (!$("schools").hidden && !loaded) load().catch(error => say(error.message, "error")); };
  window.addEventListener("hashchange", () => setTimeout(ready));
  window.addEventListener("gradepath-session", () => { loaded = false; ready(); });
  new MutationObserver(ready).observe($("schools"), { attributes: true, attributeFilter: ["hidden"] });
  ready();
})();
