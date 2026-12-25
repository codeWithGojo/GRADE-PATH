/* School records in School Box online: create a school, link School Boxes with one-time
   codes, revoke them, and see uploaded results. Everything is checked on the server (membership and role in
   Postgres with row-level security); this page only shows what the server returns. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const when = ms => ms ? new Date(ms).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" }) : "never";
  let schools = [], current = null, loaded = false;

  function say(message, tone = "") { window.GradePathKit.tell($("sa-status"), message, tone); }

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
  /* What this person may do, from /overview: anywhere, or in the whole school. The server checks again. */
  const can = key => Boolean(records?.permissions.includes(key)), wide = key => Boolean(records?.wide.includes(key)), on = module => !records?.modulesOff.includes(module);

  async function load() {
    if (location.protocol === "file:") { say("School accounts need the GradePath website."); return; }
    try {
      schools = (await api("/schools")).schools;
    } catch (error) {
      show("sa-create", false); show("sa-school", false);
      $("sa-intro").textContent = error.status === 401 ? "Sign in to open your school."
        : error.status === 503 ? "School accounts aren't switched on for this GradePath server yet." : error.message;
      return;
    }
    loaded = true;
    show("sa-join", true);
    show("sa-create", schools.length === 0);
    $("sa-intro").textContent = schools.length ? "Manage your school's records, staff, School Boxes and results." : "Create your school. You'll be its owner and can invite staff. If your school already uses GradePath, ask its admin for an invite code instead.";
    $("sa-pick").replaceChildren(...schools.map(school => Object.assign(document.createElement("option"), { value: school.id, textContent: school.name })));
    show("sa-pick-field", schools.length > 1); if (!schools.length) window.GradePathShell.waiting();
    current = schools.find(school => school.id === current?.id) || schools[0] || null;
    if (current) { $("sa-pick").value = current.id; await openSchool(); }
  }

  /* A school GradePath hasn't opened: say why, and let the owner correct a refused one. */
  function notOpen(school) {
    const refused = school.status === "rejected", owner = school.roles.includes("owner"), box = $("sa-waiting");
    const text = { pending: school.name + " is waiting for GradePath to check it. You can use it as soon as it's approved. You don't need to do anything.", reviewing: "GradePath is checking " + school.name + " now. We may get in touch with you. You can use it as soon as it's approved.", suspended: school.name + " is suspended. Write to GradePath from Your account, Help.", closed: school.name + " is closed.",
      rejected: "GradePath couldn't open " + school.name + " yet." + (owner ? " Correct the details below and send them again." : "") };
    box.replaceChildren(Object.assign(document.createElement("p"), { textContent: text[school.status] || "This school isn't open." }));
    if (refused && school.reviewNote) box.append(Object.assign(document.createElement("p"), { textContent: "Reason: " + school.reviewNote }));
    show("sa-waiting", true);
    if (refused && owner) for (const [id, value] of [["sa-name", school.name], ["sa-slug", school.slug], ["sa-phone", school.phone], ["sa-place", school.place], ["sa-about", school.about]]) $(id).value = value || "";
    $("sa-slug").disabled = refused; $("sa-create-go").textContent = refused ? "Send again" : "Create school";
    show("sa-create", refused && owner);
  }

  async function openSchool() {
    show("sa-waiting", false); if (schools.length) show("sa-create", false);
    if (current.status !== "active") {
      show("sa-school", false); records = null;
      $("sa-role").hidden = false; $("sa-role").textContent = { pending: "waiting for approval", reviewing: "being checked", rejected: "needs changes" }[current.status] || current.status;
      document.dispatchEvent(new CustomEvent("gradepath-school", { detail: null }));
      notOpen(current);
      return;
    }
    show("sa-school", true);
    $("sa-role").hidden = false;
    $("sa-role").textContent = current.status === "active" ? current.roles.map(role => role === "teacher" ? "staff" : role).join(", ") : current.status;
    $("sa-code").hidden = true;
    await loadRecords().catch(error => { records = null; say(error.message, "error"); });
    const boxes = wide("exams.manage") && on("exams");
    show("sa-issue", boxes); show("sa-boxes", on("exams") && Boolean(records));
    document.dispatchEvent(new CustomEvent("gradepath-school", { detail: current }));
    const [devices, results, history] = await Promise.all([
      boxes ? api("/schools/" + current.id + "/devices").then(data => data.devices) : [],
      api("/schools/" + current.id + "/results").then(data => data.results).catch(() => []),
      boxes ? api("/schools/" + current.id + "/sync-history").catch(() => null) : null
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
      const details = { name: $("sa-name").value.trim(), slug: $("sa-slug").value.trim().toLowerCase(), phone: $("sa-phone").value.trim(), place: $("sa-place").value.trim(), about: $("sa-about").value.trim() };
      const again = current?.status === "rejected", { school } = await api(again ? "/schools/" + current.id + "/reapply" : "/schools", "POST", details);
      current = school;
      say(school.status === "pending" ? "Sent. GradePath will check " + details.name + " before it opens." : details.name + " is set up.", "success");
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

  const { levels, levelName } = window.GradePathKit;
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
    Object.assign(current, { permissions: records.permissions, wide: records.wide, modulesOff: records.modulesOff }); // the other cards on this page use these
    document.querySelectorAll("#school-admin [data-needs]").forEach(node => { node.hidden = !can(node.dataset.needs) || Boolean(node.dataset.module && !on(node.dataset.module)); });
    document.querySelectorAll("#school-admin [data-needs-all]").forEach(node => { node.hidden = !wide(node.dataset.needsAll); });
    const calendar = wide("academics.manage"), academics = can("academics.manage"), campuses = records.campuses.filter(c => c.status === "active"), many = records.campuses.length > 1;
    const campusName = id => records.campuses.find(c => c.id === id)?.name || "", className = c => c.name + (many ? " · " + campusName(c.campusId) : "");
    const campusOptions = first => [...(first ? [option("", first)] : []), ...campuses.map(c => option(c.id, c.name))];
    const staffName = id => { const person = records.staff.find(p => p.userId === id); return person ? person.name || person.email || "Staff member" : "–"; };
    const teacherOptions = () => [option("", "No one yet"), ...records.staff.map(p => option(p.userId, p.name || p.email || "Staff member"))];
    const subjectName = id => records.subjects.find(s => s.id === id)?.name ?? "?";

    $("sa-term").textContent = records.currentTerm ? "Current term: " + records.currentTerm.name + ", " + records.currentTerm.sessionName + "."
      : calendar ? (records.sessions.length ? "Now add the term you are in. It becomes the current term." : "Add your school year first. Then you can add its terms.") : "Your school hasn't set the current term yet.";

    // Year and terms
    for (const o of $("sa-term-number").options) o.textContent = records.termNames[o.value - 1];
    /* A term belongs to a year, so its form waits for the first one. The year just added is the one chosen. */
    const year = records.sessions.find(s => s.name === addedYear)?.id || $("sa-term-session").value; addedYear = "";
    $("sa-term-session").replaceChildren(...records.sessions.map(s => option(s.id, s.name))); if (records.sessions.some(s => s.id === year)) $("sa-term-session").value = year;
    show("sa-term-form", records.sessions.length > 0); $("sa-session-form").querySelector("button").classList.toggle("primary", !records.sessions.length);
    if (!records.sessions.length && !$("sa-session-name").value) { const now = new Date(), from = now.getFullYear() - (now.getMonth() < 7 ? 1 : 0); $("sa-session-name").value = from + "/" + (from + 1); }
    $("sa-sessions").replaceChildren(...records.sessions.map(s => {
      const item = node("li"); item.append(node("strong", s.name));
      const terms = node("ul");
      for (const term of s.terms) {
        const row = node("li", term.name + (term.startsOn ? " · " + term.startsOn + " to " + (term.endsOn || "?") : "") + (term.isCurrent ? " · current" : ""));
        if (calendar && !term.isCurrent) row.append(" ", button("Make current", () => act(() => api(path("/terms/" + term.id + "/current"), "POST", {}), term.name + " " + s.name + " is now the current term.")));
        terms.append(row);
      }
      if (!s.terms.length) terms.append(node("li", "No terms yet."));
      item.append(terms);
      return item;
    }));

    // Classes and subjects
    const level = $("sa-class-level").value, campus = $("sa-class-campus").value;
    $("sa-class-level").replaceChildren(...levels(records.kind).map(([value, text]) => option(value, text)));
    if ([...$("sa-class-level").options].some(o => o.value === level)) $("sa-class-level").value = level;
    show("sa-class-campus-field", many); $("sa-class-campus").replaceChildren(...campusOptions()); if (campus) $("sa-class-campus").value = campus;
    for (const id of ["sa-class-department", "sa-subject-department"]) { show(id + "-field", records.departments.length > 0); $(id).replaceChildren(option("", "None"), ...records.departments.map(d => option(d.id, d.name))); }
    $("sa-class-teacher").replaceChildren(...teacherOptions());
    $("sa-class-list").replaceChildren(...records.classes.map(c => {
      const item = node("li"); item.dataset.record = c.id; item.append(node("strong", className(c)), " · " + levelName(c.level) + " · " + c.students + " students · form teacher: " + staffName(c.formTeacherId) + (c.status === "archived" ? " · archived" : ""));
      const subjectsLine = node("p", c.subjects.length ? "Subjects: " + c.subjects.map(link => subjectName(link.subjectId) + (link.teacherId ? " (" + staffName(link.teacherId) + ")" : "")).join(", ") : "No subjects yet.", { className: "help" });
      item.append(subjectsLine);
      if (academics) {
        const editor = node("details"); editor.append(node("summary", "Edit class, subjects and teachers"));
        // Built when it's first opened: every class, times every subject, times every teacher, is a lot of menu.
        editor.addEventListener("toggle", () => {
          const teacher = node("select"); teacher.append(...teacherOptions()); teacher.value = c.formTeacherId || "";
          editor.append(node("label", "Form teacher ", { className: "field" })); editor.lastChild.append(teacher);
          const department = node("select"); department.append(option("", "None"), ...records.departments.map(d => option(d.id, d.name))); department.value = c.departmentId || "";
          if (records.departments.length) { editor.append(node("label", "Department ", { className: "field" })); editor.lastChild.append(department); }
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
            await api(path("/classes/" + c.id), "POST", { formTeacherId: teacher.value || null, departmentId: department.value || null });
            await api(path("/classes/" + c.id + "/subjects"), "POST", { subjects: picks.filter(p => p.box.checked).map(p => ({ subjectId: p.subjectId, teacherId: p.who.value || null })) });
          }, c.name + " saved."), "primary"));
          editor.append(" ", button(c.status === "archived" ? "Restore class" : "Archive class", () => act(() => api(path("/classes/" + c.id), "POST", { status: c.status === "archived" ? "active" : "archived" }), c.name + " updated.")));
        }, { once: true });
        item.append(editor);
      }
      return item;
    }));
    if (!records.classes.length) $("sa-class-list").replaceChildren(node("li", academics ? "No classes yet." : "You haven't been given a class yet. Ask your school admin."));

    // Students
    const activeClasses = records.classes.filter(c => c.status === "active");
    const filterValue = $("sa-student-filter").value;
    $("sa-student-filter").replaceChildren(option("", "All students"), ...(can("students.view") ? [option("none", "Not in a class")] : []), ...records.classes.map(c => option(c.id, className(c))));
    $("sa-student-filter").value = [...$("sa-student-filter").options].some(o => o.value === filterValue) ? filterValue : "";
    $("sa-student-class").replaceChildren(option("", "No class yet"), ...activeClasses.map(c => option(c.id, className(c))));
    show("sa-student-campus-field", many); $("sa-student-campus").replaceChildren(...campusOptions("The class's campus"));
    await loadStudents(activeClasses);

    // Staff
    if (can("staff.manage")) {
      const owner = current.roles.includes("owner"), roles = (await api(path("/roles"))).roles.filter(r => r.mayGive);
      const roleName = i => i.role === "admin" ? "administrator" : roles.find(r => r.id === i.roleId)?.name || (i.roleId ? "staff with a role" : "staff");
      $("sa-invite-role").replaceChildren(option("", "Teacher or other staff"), ...(owner ? [option("admin", "Administrator, whole school")] : []), ...roles.filter(r => r.id !== "teacher").map(r => option(r.id, r.name)));
      show("sa-invite-campus-field", many); $("sa-invite-campus").replaceChildren(...campusOptions(wide("staff.manage") ? "Every campus" : ""));
      $("sa-staff").replaceChildren(...records.staff.map(person => {
        const item = node("li"); item.append(node("strong", person.name || person.email), person.name && person.email ? " · " : "", person.name && person.email ? window.GradePathKit.email(person.email) : "", " · " + person.roles.map(role => role === "teacher" ? "staff" : role).join(", "));
        for (const role of person.roles.filter(r => r === "teacher" || (r === "admin" && owner))) {
          item.append(" ", button("Remove as " + (role === "teacher" ? "staff" : role), () => {
            if (window.confirm("Remove " + (person.name || person.email) + " as " + (role === "teacher" ? "staff" : role) + "? They lose access straight away.")) act(() => api(path("/staff/" + person.userId + "/remove"), "POST", { role }), "Removed.");
          }));
        }
        return item;
      }));
      const invites = (await api(path("/invites"))).invites.filter(i => !i.acceptedAt && !i.revokedAt && i.expiresAt > Date.now());
      $("sa-invites").replaceChildren(...invites.map(i => {
        const item = node("li"); item.append("Invited " + (i.name ? i.name + ", " : ""), window.GradePathKit.email(i.email), " as " + roleName(i) + (many && i.campusId ? " at " + campusName(i.campusId) : "") + " · expires " + when(i.expiresAt) + " ");
        item.append(button("Cancel invite", () => act(() => api(path("/invites/" + i.id + "/revoke"), "POST", {}), "Invite cancelled.")));
        return item;
      }));
    }
  }

  async function loadStudents(activeClasses) {
    const { campuses } = records, many = campuses.length > 1, campusName = id => campuses.find(c => c.id === id)?.name || "";
    const classId = $("sa-student-filter").value;
    const list = (await api(path("/students" + (classId ? "?classId=" + encodeURIComponent(classId) : "")))).students;
    if (!list.length && !classId) $("sa-student-add").open = true; // a new school starts by adding people
    const row = s => {
      const tr = node("tr"); tr.dataset.record = s.id;
      tr.append(node("td", s.admissionNo), node("td", s.fullName + (s.gender ? " (" + s.gender + ")" : "")));
      const classCell = node("td"), actions = node("td");
      if (many) classCell.append(node("span", campusName(s.campusId), { className: "help" }), " ");
      if (can("students.edit")) {
        const move = node("select"); move.append(option("", "No class"), ...activeClasses.filter(c => !many || c.campusId === s.campusId).map(c => option(c.id, c.name))); move.value = s.classId || "";
        move.setAttribute("aria-label", "Class for " + s.fullName);
        move.addEventListener("change", () => act(() => api(path("/students/" + s.id), "POST", { classId: move.value }), s.fullName + " moved."));
        classCell.append(move);
        actions.append(button("Mark as left", () => {
          if (window.confirm(s.fullName + " has left the school? Their records stay; they no longer appear in class lists.")) act(() => api(path("/students/" + s.id), "POST", { status: "left" }), s.fullName + " marked as left.");
        }, "quiet"));
      } else classCell.append(s.className || "–");
      tr.append(classCell, actions);
      return tr;
    };
    // A school can have thousands of students, so the table is drawn 50 at a time.
    const body = $("sa-student-table").tBodies[0], find = $("sa-student-find"), wide = (...parts) => { const tr = node("tr"), td = node("td", "", { colSpan: 4 }); td.append(...parts); tr.append(td); return tr; };
    const draw = shown => {
      const words = find.value.trim().toLowerCase().split(/\s+/).filter(Boolean), found = list.filter(s => words.every(w => (s.admissionNo + " " + s.fullName).toLowerCase().includes(w)));
      body.replaceChildren(...found.slice(0, shown).map(row));
      if (!found.length) body.append(wide(list.length ? "No student matches that." : "No students here yet."));
      if (found.length > shown) body.append(wide("Showing " + shown + " of " + found.length + " students. ", button("Show 50 more", () => { draw(shown + 50); body.rows[shown]?.querySelector("select, button")?.focus(); })));
    };
    find.oninput = () => draw(50); draw(50);
  }

  let addedYear = "";
  const submit = (id, work) => $(id).addEventListener("submit", event => { event.preventDefault(); work(); });
  submit("sa-session-form", () => act(async () => { const name = $("sa-session-name").value.trim(); await api(path("/sessions"), "POST", { name }); addedYear = name; $("sa-session-form").reset(); }, "School year added. Now add its terms."));
  submit("sa-term-form", () => act(async () => { const { term } = await api(path("/terms"), "POST", { sessionId: $("sa-term-session").value, number: Number($("sa-term-number").value),
    startsOn: $("sa-term-start").value || null, endsOn: $("sa-term-end").value || null });
    if (!records.currentTerm) await api(path("/terms/" + term.id + "/current"), "POST", {}); // the first term is the one the school is in; "Make current" changes it
    $("sa-term-start").value = $("sa-term-end").value = ""; }, "Term added."));
  submit("sa-class-form", () => act(async () => {
    await api(path("/classes"), "POST", { name: $("sa-class-name").value.trim(), level: $("sa-class-level").value, campusId: $("sa-class-campus").value, departmentId: $("sa-class-department").value, formTeacherId: $("sa-class-teacher").value || null });
    $("sa-class-name").value = "";
  }, "Class added."));
  submit("sa-subject-form", () => act(async () => {
    await api(path("/subjects"), "POST", { name: $("sa-subject-name").value.trim(), code: $("sa-subject-code").value.trim(), departmentId: $("sa-subject-department").value });
    $("sa-subject-name").value = ""; $("sa-subject-code").value = "";
  }, "Subject added. Tick it on each class that takes it."));
  submit("sa-student-form", () => act(async () => {
    await api(path("/students"), "POST", { admissionNo: $("sa-student-adm").value, fullName: $("sa-student-name").value, gender: $("sa-student-gender").value, classId: $("sa-student-class").value, campusId: $("sa-student-campus").value });
    $("sa-student-adm").value = ""; $("sa-student-name").value = ""; $("sa-student-adm").focus();
  }, "Student added."));
  submit("sa-invite-form", async () => {
    try {
      const email = $("sa-invite-email").value.trim();
      const role = $("sa-invite-role").value, admin = role === "admin";
      const { token, joined } = await api(path("/invites"), "POST", { email, role: admin ? "admin" : "teacher", ...(admin ? {} : { roleId: role, campusId: $("sa-invite-campus").value }) });
      $("sa-invite-code").hidden = false;
      if (joined) $("sa-invite-code").textContent = email + " is added. Give them a name and job title under Staff.";
      else $("sa-invite-code").replaceChildren("Send this to " + email + ": open " + location.origin + "/school, sign in with that email, choose Join a school and enter the code ",
        node("strong", token), ". It works once, for that email only, within 7 days. It won't be shown again.");
      $("sa-invite-form").reset(); // an emptied box alone would turn red
      await loadRecords();
    } catch (error) { say(error.message, "error"); }
  });
  $("sa-student-filter").addEventListener("change", () => loadStudents(records.classes.filter(c => c.status === "active")).catch(error => say(error.message, "error")));
  submit("sa-join", async () => {
    try {
      const joined = await api("/invites/accept", "POST", { token: $("sa-join-code").value.trim() });
      $("sa-join-code").value = "";
      current = joined.school;
      say("You joined " + joined.school.name + (joined.role === "admin" ? " as an administrator." : "."), "success");
      loaded = false;
      await load();
    } catch (error) { say(error.message, "error"); }
  });

  document.addEventListener("gradepath-school-changed", () => loadRecords().catch(error => say(error.message, "error")));

  /* Load once school-start.js knows who is signed in, and again after signing in or out. */
  window.addEventListener("gradepath-session", event => { loaded = false; if (event.detail?.account) load().catch(error => say(error.message, "error")); });
})();
