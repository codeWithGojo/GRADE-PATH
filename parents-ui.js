/* Phase 6 pages. (1) In School Box online: admins manage parents and guardians (add with children, one-time codes, suspend,
   unlink, access log); staff post announcements and send a notice about one student. (2) The Parents page: a guardian
   redeems a school's code with explicit consent, confirms or declines later links, reads notifications, and sees each
   child's published results, report cards, School Box tests and announcements. The server checks everything. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  if (!$("parents") && !$("pg-guardians-section")) return;
  const node = (tag, text, props = {}) => Object.assign(document.createElement(tag), text === undefined ? {} : { textContent: text }, props);
  const option = (value, text) => node("option", text, { value });
  const button = (text, onClick, className = "secondary") => { const b = node("button", text, { type: "button", className }); b.addEventListener("click", onClick); return b; };
  const when = ms => ms ? new Date(ms).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" }) : "";
  const day = ms => ms ? new Date(ms).toLocaleDateString("en-NG", { dateStyle: "medium" }) : "";
  const fmt = n => n === null || n === undefined ? "–" : String(Math.round(n * 100) / 100);
  const RELATIONS = [["mother", "Mother"], ["father", "Father"], ["guardian", "Guardian"], ["other", "Other"]];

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

  /* Report card markup shared by both sides of this file (the For schools one lives in academics-ui.js). */
  function renderCard(c) {
    const header = node("header", undefined, { className: "ac-card-head" });
    header.append(node("h3", c.school.name), node("p", "Report card · " + c.term.name));
    const facts = node("dl", undefined, { className: "ac-card-facts" });
    for (const [label, value] of [["Name", c.student.fullName], ["Admission no.", c.student.admissionNo], ["Class", c.class.name], ["Students in class", c.classSize],
      ["Position", c.overall.positionText ? c.overall.positionText + " of " + c.classSize : "–"], ["Average", fmt(c.overall.average)],
      ["Attendance", c.comments.daysOpen !== null ? (c.comments.daysPresent ?? "–") + " of " + c.comments.daysOpen + " days" : "–"]]) {
      const wrap = node("div"); wrap.append(node("dt", label), node("dd", String(value ?? "–"))); facts.append(wrap);
    }
    const table = node("table", undefined, { className: "ac-card-table" });
    const head = node("tr");
    head.append(node("th", "Subject"), ...c.components.map(x => node("th", x.name + " (" + x.maxScore + ")")), node("th", "Total"), node("th", "Grade"), node("th", "Position"), node("th", "Class avg."), node("th", "Remark"));
    table.createTHead().append(head);
    const body = table.createTBody();
    for (const s of c.subjects) {
      const tr = node("tr");
      tr.append(node("td", s.name), ...c.components.map(x => node("td", String(s.components[x.id] ?? "–"))), node("td", fmt(s.total)), node("td", s.grade), node("td", s.positionText), node("td", fmt(s.classAverage)), node("td", s.remark));
      body.append(tr);
    }
    const comments = node("div", undefined, { className: "ac-card-comments" });
    comments.append(node("p", "Form teacher" + (c.formTeacher ? " (" + c.formTeacher + ")" : "") + ": " + (c.comments.formComment || "—")), node("p", c.headTitle + ": " + (c.comments.principalComment || "—")));
    const wrap = node("div", undefined, { className: "table-wrap" }); wrap.append(table);
    return [header, facts, wrap, comments, node("p", "Grades: " + c.bands.map(b => b.grade + " " + b.minScore + "+").join(" · "), { className: "help" })];
  }
  function printCard(id) {
    $(id).classList.add("ac-print-target");
    document.body.classList.add("ac-printing");
    window.addEventListener("afterprint", () => { document.body.classList.remove("ac-printing"); $(id).classList.remove("ac-print-target"); }, { once: true });
    window.print();
  }

  /* ================= For schools: guardians, announcements, notices ================= */

  let school = null, students = [];
  const sayStaff = (message, tone = "") => { window.GradePathKit.tell($("sa-status"), message, tone); };
  const spath = suffix => "/schools/" + school.id + suffix;
  const may = key => Boolean(school?.permissions?.includes(key)), parentsOn = () => !school?.modulesOff?.includes("parents");
  const staffDo = async (work, done) => { try { await work(); if (done) sayStaff(done, "success"); } catch (error) { sayStaff(error.message, "error"); } };

  function childRow() {
    const row = node("div", undefined, { className: "inline-form ac-row pg-child" });
    const pick = node("select", undefined, { className: "pg-student" });
    pick.append(option("", "Choose a student"), ...students.map(s => option(s.id, s.fullName + " · " + s.admissionNo + (s.className ? " · " + s.className : ""))));
    const rel = node("select", undefined, { className: "pg-relationship" });
    rel.append(...RELATIONS.map(([v, t]) => option(v, t)));
    const field = (text, input) => { const l = node("label", text + " ", { className: "field" }); l.append(input); return l; };
    row.append(field("Child", pick), field("Relationship", rel), button("Remove", () => row.remove()));
    return row;
  }

  async function openSchool(next) {
    school = next;
    $("pg-code").hidden = true;
    $("pg-news-section").hidden = !parentsOn();
    if (!parentsOn()) return;
    students = (await api(spath("/students"))).students;
    $("pg-children").replaceChildren(childRow());
    const overview = await api(spath("/overview"));
    $("pg-audience").replaceChildren(...(school.wide?.includes("announcements.post") ? [option("", "Whole school")] : []), ...overview.classes.filter(c => c.status === "active").map(c => option(c.id, c.name)));
    $("pg-notice-student").replaceChildren(option("", "Choose a student"), ...students.map(s => option(s.id, s.fullName + (s.className ? " · " + s.className : ""))));
    await Promise.all([may("guardians.manage") ? loadGuardians() : null, loadAnnouncements()]);
  }

  async function loadGuardians() {
    const list = (await api(spath("/guardians"))).guardians;
    $("pg-list").replaceChildren(...list.map(g => {
      const item = node("li"); item.dataset.record = g.id;
      item.append(node("strong", g.fullName), " · ", ...window.GradePathKit.reach(g.email, g.phone), " · "
        + (g.status === "suspended" ? "suspended" : g.signedUp ? "joined" : g.inviteExpiresAt ? "code valid until " + day(g.inviteExpiresAt) : "code expired"));
      const kids = node("ul");
      for (const c of g.children) {
        const status = c.status === "active" ? "linked " + day(c.consentAt) : c.status === "pending" ? "waiting for their consent" : "unlinked" + (c.revokeReason ? " (" + c.revokeReason + ")" : "");
        const row = node("li", c.fullName + " · " + c.relationship + " · " + status + " ");
        if (c.status !== "revoked") row.append(button("Unlink", () => {
          const reason = window.prompt("Unlink " + g.fullName + " from " + c.fullName + "? They lose access straight away. Reason (kept in the record):", "");
          if (reason !== null) staffDo(async () => { await api(spath("/guardian-unlink"), "POST", { guardianId: g.id, studentId: c.studentId, reason }); await loadGuardians(); }, "Unlinked.");
        }));
        kids.append(row);
      }
      item.append(kids);
      if (!g.signedUp && g.status !== "suspended") item.append(button("New code", () => staffDo(async () => { showCode(g.email, await api(spath("/guardians/" + g.id + "/invite"), "POST", {})); await loadGuardians(); })), " ");
      item.append(button(g.status === "suspended" ? "Give access back" : "Stop their access", () => {
        if (g.status !== "suspended" && !window.confirm("Stop " + g.fullName + "'s access? They can't see any of their children here until you give it back.")) return;
        staffDo(async () => { await api(spath("/guardians/" + g.id + "/" + (g.status === "suspended" ? "reactivate" : "suspend")), "POST", {}); await loadGuardians(); }, "Updated.");
      }));
      return item;
    }));
    if (!list.length) $("pg-list").replaceChildren(node("li", "No guardians yet."));
  }

  function showCode(email, invite) {
    $("pg-code").hidden = false;
    $("pg-code").replaceChildren("Give this code to " + email + ": ", node("strong", invite.token),
      ". They sign in to GradePath with that email, open Parents, enter the code and give consent. It works once, until " + day(invite.expiresAt) + ". It won't be shown again.");
  }

  async function loadAnnouncements() {
    const list = (await api(spath("/announcements"))).announcements;
    $("pg-announcements").replaceChildren(...list.map(a => {
      const item = node("li");
      item.append(node("strong", a.title), " · " + a.audience + " · " + when(a.createdAt) + (a.withdrawn ? " · withdrawn" : ""), node("p", a.body, { className: "help" }));
      if (!a.withdrawn) item.append(button("Withdraw", () => staffDo(async () => { await api(spath("/announcements/" + a.id + "/withdraw"), "POST", {}); await loadAnnouncements(); }, "Withdrawn.")));
      return item;
    }));
  }

  if ($("pg-guardians-section")) {
  $("pg-add-child").addEventListener("click", () => $("pg-children").append(childRow()));
  $("pg-add").addEventListener("submit", event => {
    event.preventDefault();
    staffDo(async () => {
      const children = [...document.querySelectorAll("#pg-children .pg-child")].map(row => ({ studentId: row.querySelector(".pg-student").value, relationship: row.querySelector(".pg-relationship").value })).filter(c => c.studentId);
      const email = $("pg-email").value.trim();
      const added = await api(spath("/guardians"), "POST", { fullName: $("pg-name").value, email, phone: $("pg-phone").value, children });
      if (added.token) showCode(email, added);
      else { $("pg-code").hidden = false; $("pg-code").textContent = added.guardian.fullName + " already has a GradePath account here. The new child appears on their Parents page for them to confirm."; }
      $("pg-name").value = ""; $("pg-email").value = ""; $("pg-phone").value = "";
      $("pg-children").replaceChildren(childRow());
      await loadGuardians();
    }, "Guardian saved.");
  });
  $("pg-log-section").addEventListener("toggle", () => {
    if (!$("pg-log-section").open) return;
    staffDo(async () => {
      const log = (await api(spath("/guardian-log"))).log;
      $("pg-log").tBodies[0].replaceChildren(...log.map(r => { const tr = node("tr"); tr.append(node("td", when(r.at)), node("td", r.guardian), node("td", r.student || "–"), node("td", r.action + (r.detail ? " · " + r.detail : ""))); return tr; }));
    });
  });
  $("pg-announce").addEventListener("submit", event => {
    event.preventDefault();
    staffDo(async () => {
      const posted = await api(spath("/announcements"), "POST", { title: $("pg-title").value, body: $("pg-body").value, classId: $("pg-audience").value || null });
      $("pg-title").value = ""; $("pg-body").value = "";
      await loadAnnouncements();
      sayStaff("Posted. " + posted.notified + " parent notification" + (posted.notified === 1 ? "" : "s") + " sent.", "success");
    });
  });
  $("pg-notice").addEventListener("submit", event => {
    event.preventDefault();
    staffDo(async () => {
      const sent = await api(spath("/notices"), "POST", { studentId: $("pg-notice-student").value, kind: $("pg-notice-kind").value, title: $("pg-notice-title").value, body: $("pg-notice-body").value });
      $("pg-notice-title").value = ""; $("pg-notice-body").value = "";
      sayStaff(sent.guardians ? "Sent to " + sent.guardians + " guardian" + (sent.guardians === 1 ? "" : "s") + "." : "This student has no linked guardians yet, so nobody was notified.", sent.guardians ? "success" : "error");
    });
  });
  document.addEventListener("gradepath-school", event => { if (event.detail) openSchool(event.detail).catch(error => sayStaff(error.message, "error")); });
  }

  /* ================= Parents page ================= */

  if (!$("parents")) return;
  let loaded = false, pendingCode = "", openChild = null;
  const say = (message, tone = "") => { window.GradePathKit.tell($("pp-status"), message, tone); };
  const act = async (work, done) => { try { await work(); if (done) say(done, "success"); } catch (error) { say(error.message, "error"); } };

  async function load() {
    if (location.protocol === "file:") { say("The Parents page needs the GradePath website."); return; }
    let data; const K = window.GradePathKit, calm = loaded ? () => {} : K.waiting($("pp-wait"), "head", "list");
    try { data = await api("/guardian/children"); }
    catch (error) {
      calm(); $("pp-wait").replaceChildren(); $("pp-main").hidden = true;
      $("pp-signin").hidden = error.status !== 401;
      $("pp-intro").textContent = error.status === 401 ? "Sign in with the email your child's school has for you." : error.status === 503 ? "School accounts aren't available on this site, so there are no live records to show. You can open the example to see how it works." : error.message;
      return;
    }
    calm(); $("pp-wait").replaceChildren(); loaded = true;
    $("pp-signin").hidden = true;
    $("pp-main").hidden = false;
    $("pp-intro").textContent = data.children.length ? "Choose a child to see their published results." : "When your child's school gives you a code, enter it below to link your children.";
    $("pp-consent-text").textContent = data.consentText;
    $("pp-email-pref").checked = data.emailNotices;
    $("pp-pending").replaceChildren(...data.pending.map(p => {
      const box = node("div", undefined, { className: "notice" });
      const tick = node("input", undefined, { type: "checkbox" });
      const label = node("label", undefined, { className: "sa-pick-row" }); label.append(tick, " " + data.consentText);
      box.append(node("p", p.school + " has linked you to " + p.fullName + " (" + p.relationship + "). Confirm to see their results."), label,
        button("Confirm", () => act(async () => { await api("/guardian/children/" + p.studentId + "/respond", "POST", { accept: true, consent: tick.checked }); await load(); }, p.fullName + " linked."), "primary"), " ",
        button("This isn't my child", () => act(async () => { await api("/guardian/children/" + p.studentId + "/respond", "POST", { accept: false }); await load(); }, "Declined. The school can see this.")));
      return box;
    }));
    $("pp-children").replaceChildren(...data.children.map(c => {
      const item = node("li");
      item.append(node("strong", c.fullName), " · " + c.school + (c.className ? " · " + c.className : "") + (c.term ? " · " + c.term : "") + (c.left ? " · left the school" : "") + " ",
        button("Open", () => showChild(c.studentId).catch(error => say(error.message, "error"))));
      return item;
    }));
    if (!data.children.length) $("pp-children").replaceChildren(node("li", "No children linked yet."));
    await loadNotices();
  }

  async function loadNotices() {
    const data = await api("/notifications");
    $("pp-unread").hidden = !data.unread;
    $("pp-unread").textContent = data.unread + " new";
    $("pp-notices").replaceChildren(...data.notifications.slice(0, 15).map(n => {
      const item = node("li", undefined, { className: n.read ? "" : "pp-unread" });
      item.append(node("strong", n.title), " · " + when(n.createdAt));
      if (n.body) item.append(node("p", n.body, { className: "help" }));
      return item;
    }));
    if (!data.notifications.length) $("pp-notices").replaceChildren(node("li", "Nothing yet."));
  }

  async function showChild(studentId) {
    const data = await api("/guardian/children/" + studentId);
    openChild = studentId;
    $("pp-child").hidden = false;
    $("pp-card").hidden = true;
    $("pp-child-name").textContent = data.student.fullName;
    $("pp-child-place").textContent = data.school + " · Admission no. " + data.student.admissionNo + (data.className ? " · " + data.className : "") + (data.term ? " · " + data.term : "");
    $("pp-terms").tHead.hidden = !data.terms.length;
    $("pp-terms").tBodies[0].replaceChildren(...data.terms.map(t => {
      const tr = node("tr");
      tr.append(node("td", t.name), node("td", t.className), node("td", fmt(t.average)), node("td", t.positionText ? t.positionText + " of " + t.classSize : "–"),
        node("td", t.daysOpen !== null ? (t.daysPresent ?? "–") + " / " + t.daysOpen : "–"));
      const td = node("td"); td.append(button("Report card", () => showCard(studentId, t.termId).catch(error => say(error.message, "error")))); tr.append(td);
      return tr;
    }));
    if (!data.terms.length) { const tr = node("tr"); tr.append(node("td", "No published results yet.", { colSpan: 6 })); $("pp-terms").tBodies[0].replaceChildren(tr); }
    $("pp-exams").replaceChildren(...data.exams.map(e => node("li", e.title + " · " + e.score + " / " + e.maxScore + " · " + day(e.submittedAt))));
    if (!data.exams.length) $("pp-exams").replaceChildren(node("li", "None yet."));
    $("pp-news").replaceChildren(...data.announcements.map(a => { const item = node("li"); item.append(node("strong", a.title), " · " + a.audience + " · " + day(a.createdAt), node("p", a.body, { className: "help" })); return item; }));
    if (!data.announcements.length) $("pp-news").replaceChildren(node("li", "None yet."));
    document.dispatchEvent(new CustomEvent("gradepath-child", { detail: studentId }));
    $("pp-child").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function showCard(studentId, termId) {
    const card = await api("/guardian/children/" + studentId + "/report-cards/" + termId);
    $("pp-card-body").replaceChildren(...renderCard(card));
    $("pp-card").hidden = false;
  }

  $("pp-code-form").addEventListener("submit", event => {
    event.preventDefault();
    act(async () => {
      const preview = await api("/guardian/preview", "POST", { token: $("pp-code").value.trim() });
      pendingCode = $("pp-code").value.trim();
      $("pp-consent").hidden = false;
      $("pp-consent-box").checked = false;
      $("pp-consent-what").textContent = preview.school + " wants to share school records with you (" + preview.guardian + ") for: " + preview.children.map(c => c.fullName + " (" + c.relationship + ")").join(", ") + ".";
      $("pp-consent-text").textContent = preview.consentText;
      say("");
    });
  });
  $("pp-cancel").addEventListener("click", () => { $("pp-consent").hidden = true; pendingCode = ""; });
  $("pp-link").addEventListener("click", () => act(async () => {
    const done = await api("/guardian/accept", "POST", { token: pendingCode, consent: $("pp-consent-box").checked });
    $("pp-consent").hidden = true; $("pp-code").value = ""; pendingCode = "";
    await load();
    say("Linked " + done.children + " child" + (done.children === 1 ? "" : "ren") + " at " + done.school + ".", "success");
  }));
  $("pp-read-all").addEventListener("click", () => act(async () => { await api("/notifications/read", "POST", { all: true }); await loadNotices(); }));
  $("pp-email-pref").addEventListener("change", () => act(() => api("/guardian/preferences", "POST", { emailNotices: $("pp-email-pref").checked }),
    $("pp-email-pref").checked ? "We'll email you when there's something new." : "Emails off. You'll still see notices here."));
  $("pp-child-close").addEventListener("click", () => { $("pp-child").hidden = true; openChild = null; });
  $("pp-card-close").addEventListener("click", () => { $("pp-card").hidden = true; });
  $("pp-card-print").addEventListener("click", () => printCard("pp-card"));
  $("pp-withdraw").addEventListener("click", () => {
    if (!openChild || !window.confirm("Stop seeing this child's school records? The school is told, and you'd need a new code to start again.")) return;
    act(async () => { await api("/guardian/children/" + openChild + "/withdraw", "POST", { reason: "Withdrawn by guardian" }); $("pp-child").hidden = true; openChild = null; await load(); }, "Consent withdrawn.");
  });

  const ready = () => { if (!$("parents").hidden && !loaded) load().catch(error => say(error.message, "error")); };
  window.addEventListener("hashchange", () => setTimeout(ready));
  window.addEventListener("gradepath-session", () => { loaded = false; ready(); });
  new MutationObserver(ready).observe($("parents"), { attributes: true, attributeFilter: ["hidden"] });
  ready();
})();
