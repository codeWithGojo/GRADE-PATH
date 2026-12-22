// Phase 6: guardians on PGlite as the restricted app role. Linking with consent, multiple guardians and children,
// revocation, suspension, published-only data, notifications and their permissions, access log, cross-school isolation.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createAcademics } from "../server/academics.mjs";
import { createDevices } from "../server/devices.mjs";
import { createGuardians, CONSENT_VERSION } from "../server/guardians.mjs";
import { migratedDatabase, ulid } from "./helpers/pglite.mjs";

const u = id => ({ id, email: id + "@example.com" });
const owner = u("g-owner"), form = u("g-form"), other = u("g-teacher"), mum = u("g-mum"), dad = u("g-dad"), aunt = u("g-aunt"), stranger = u("g-stranger"), rival = u("g-rival");
let pg, tenancy, core, academics, devices, guardians, sent, school, bravo, klass, otherClass, kids, term, comps, bravoKid;
const expectStatus = status => error => error.status === status;

before(async () => {
  const database = await migratedDatabase({ users: [owner, form, other, mum, dad, aunt, stranger, rival].map(p => p.id) });
  pg = database.pg;
  tenancy = createTenancy(database.db);
  core = createSchoolCore(tenancy);
  academics = createAcademics(tenancy);
  devices = createDevices(tenancy);
  sent = [];
  guardians = createGuardians(tenancy, academics, { channels: { email: { enabled: true, send: async message => { sent.push(message); return true; } } }, publicOrigin: "https://example.test" });

  school = await tenancy.createSchool(owner, { name: "Unity College", slug: "unity" });
  bravo = await tenancy.createSchool(rival, { name: "Bravo", slug: "bravo" });
  for (const person of [form, other]) {
    const { token } = await core.invite(owner, school.id, { email: person.email, role: "teacher" });
    await core.acceptInvite(person, { token });
  }
  const session = await core.addSession(owner, school.id, { name: "2026/2027" });
  term = await core.addTerm(owner, school.id, { sessionId: session.id, number: 1 });
  await core.setCurrentTerm(owner, school.id, term.id);
  klass = await core.addClass(owner, school.id, { name: "JSS2 Red", level: "JSS2", formTeacherId: form.id });
  otherClass = await core.addClass(owner, school.id, { name: "SS1 Blue", level: "SS1" });
  const mth = await core.addSubject(owner, school.id, { name: "Mathematics" });
  await core.setClassSubjects(owner, school.id, klass.id, { subjects: [{ subjectId: mth.id }] });
  await core.setClassSubjects(owner, school.id, otherClass.id, { subjects: [{ subjectId: mth.id }] });
  kids = (await core.addStudents(owner, school.id, { students: [
    { admissionNo: "U/1", fullName: "Ada Obi", className: "JSS2 Red" }, { admissionNo: "U/2", fullName: "Obi Obi", className: "SS1 Blue" },
    { admissionNo: "U/3", fullName: "Zara Musa", className: "JSS2 Red" }] })).students;
  comps = await academics.setComponents(owner, school.id, { components: [{ name: "CA", maxScore: 40 }, { name: "Exam", maxScore: 60 }] });
  await academics.saveScores(owner, school.id, { classId: klass.id, subjectId: mth.id, entries: [
    { studentId: kids[0].id, componentId: comps[0].id, score: 30 }, { studentId: kids[0].id, componentId: comps[1].id, score: 50 },
    { studentId: kids[2].id, componentId: comps[1].id, score: 40 }] });
  await academics.saveScores(owner, school.id, { classId: otherClass.id, subjectId: mth.id, entries: [{ studentId: kids[1].id, componentId: comps[1].id, score: 33 }] });
  await academics.saveComments(owner, school.id, { studentId: kids[0].id, formComment: "Steady work.", daysOpen: 60, daysPresent: 57 });
  // A School Box result linked to Ada.
  const { code } = await devices.issue(owner, school.id, { name: "Lab" });
  const { secret } = await devices.register({ code });
  await devices.sync(secret, { batchId: ulid(800), results: [{ id: ulid(801), examId: "W1", examTitle: "Week 1 test", template: "weekly", studentRef: "a", studentLoginId: "U-1",
    studentName: "Ada Obi", className: "JSS2 Red", score: 30, maxScore: 40, submittedAt: Date.now() - 1000, studentCloudId: kids[0].id, detail: {} }] });
  bravoKid = (await core.addStudents(rival, bravo.id, { students: [{ admissionNo: "B/1", fullName: "Bravo Kid" }] })).students[0];
});

test("linking: invite code + matching email + explicit consent; admission number alone gives nothing", async () => {
  await assert.rejects(guardians.addGuardian(form, school.id, { fullName: "Ngozi Obi", email: mum.email, children: [{ studentId: kids[0].id, relationship: "mother" }] }), expectStatus(403));
  await assert.rejects(guardians.addGuardian(owner, school.id, { fullName: "Ngozi Obi", email: mum.email, children: [{ studentId: bravoKid.id, relationship: "mother" }] }), /Student not found/);
  const added = await guardians.addGuardian(owner, school.id, { fullName: "Ngozi Obi", email: mum.email, phone: "+234 801 000 0000",
    children: [{ studentId: kids[0].id, relationship: "mother" }, { studentId: kids[1].id, relationship: "mother" }] });
  assert.match(added.token, /^[A-Z2-9]{5}(-[A-Z2-9]{5}){3}$/);
  assert.equal((await guardians.children(mum)).children.length, 0, "nothing before accepting");
  await assert.rejects(guardians.child(mum, kids[0].id), expectStatus(404));

  await assert.rejects(guardians.previewInvite(dad, { token: added.token }), /Sign in with that email/);
  await assert.rejects(guardians.previewInvite(mum, { token: "AAAAA-BBBBB-CCCCC-DDDDD" }), /wrong, used or expired/);
  const preview = await guardians.previewInvite(mum, { token: added.token.toLowerCase() });
  assert.deepEqual([preview.school, preview.children.map(c => c.fullName)], ["Unity College", ["Ada Obi", "Obi Obi"]]);
  await assert.rejects(guardians.acceptInvite(mum, { token: added.token }), /consent/);
  assert.deepEqual(await guardians.acceptInvite(mum, { token: added.token, consent: true }), { school: "Unity College", children: 2 });
  await assert.rejects(guardians.acceptInvite(mum, { token: added.token, consent: true }), /used/, "single use");

  assert.equal((await pg.query("SELECT count(*)::int AS n FROM gradepath.guardian_links")).rows[0].n, 0, "no context, no rows");
  const consent = (await tenancy.withContext({ schoolId: school.id }, tx => tx.execute(sql`SELECT status, consent_version, consent_by FROM gradepath.guardian_links WHERE student_id = ${kids[0].id}`))).rows[0];
  assert.deepEqual(consent, { status: "active", consent_version: CONSENT_VERSION, consent_by: mum.id });
  const list = await guardians.children(mum);
  assert.deepEqual(list.children.map(c => [c.fullName, c.className, c.school]).sort(), [["Ada Obi", "JSS2 Red", "Unity College"], ["Obi Obi", "SS1 Blue", "Unity College"]]);
  // A stranger who knows Ada's id (the same as knowing her admission number) gets nothing.
  await assert.rejects(guardians.child(stranger, kids[0].id), expectStatus(404));
  await assert.rejects(guardians.childReportCard(stranger, kids[0].id, term.id), expectStatus(404));
});

test("verified email is required where email is set up", async () => {
  const strict = createGuardians(tenancy, academics, { requireVerifiedEmail: true });
  const { token } = await guardians.addGuardian(owner, school.id, { fullName: "Aunty Ife", email: aunt.email, children: [{ studentId: kids[2].id, relationship: "guardian" }] });
  await assert.rejects(strict.acceptInvite(aunt, { token, consent: true }), /Verify your email/);
  await pg.query("UPDATE gradepath.users SET email_verified = 1 WHERE id = $1", [aunt.id]);
  assert.equal((await strict.acceptInvite(aunt, { token, consent: true })).children, 1);
});

test("multiple guardians per child, a later child needs fresh consent, and only published results are shown", async () => {
  const dadInvite = await guardians.addGuardian(owner, school.id, { fullName: "Emeka Obi", email: dad.email, children: [{ studentId: kids[0].id, relationship: "father" }] });
  await guardians.acceptInvite(dad, { token: dadInvite.token, consent: true });
  // Mum is already signed up: a new child waits for her consent, no new code.
  const more = await guardians.addGuardian(owner, school.id, { fullName: "Ngozi Obi", email: mum.email, children: [{ studentId: kids[2].id, relationship: "mother" }] });
  assert.equal(more.token, undefined);
  assert.deepEqual((await guardians.children(mum)).pending.map(p => p.fullName), ["Zara Musa"]);
  await assert.rejects(guardians.child(mum, kids[2].id), expectStatus(404));
  await assert.rejects(guardians.respondToLink(mum, kids[2].id, { accept: true }), /consent/);
  await guardians.respondToLink(mum, kids[2].id, { accept: true, consent: true });
  assert.equal((await guardians.children(mum)).children.length, 3);

  let page = await guardians.child(dad, kids[0].id);
  assert.deepEqual([page.student.fullName, page.className, page.terms.length], ["Ada Obi", "JSS2 Red", 0], "nothing published yet");
  assert.deepEqual(page.exams.map(e => [e.title, e.score, e.maxScore]), [["Week 1 test", 30, 40]]);
  await assert.rejects(guardians.childReportCard(dad, kids[0].id, term.id), /isn't published/);

  sent.length = 0;
  await academics.setLock(owner, school.id, { classId: klass.id, status: "published" });
  assert.equal((await guardians.resultsPublished(owner, school.id, { classId: klass.id, termId: term.id })).notified, 4, "mum+dad for Ada, mum+aunt for Zara");
  assert.equal((await guardians.resultsPublished(owner, school.id, { classId: klass.id, termId: term.id })).notified, 0, "publishing again adds nothing");
  assert.equal(sent.length, 4);
  assert.ok(sent.every(m => !/\b80\b|\b50\b|A1/.test(m.text)), "emails carry no marks");
  assert.match(sent.find(m => m.to === dad.email).subject, /Ada's First term 2026\/2027 report card is ready/);

  page = await guardians.child(dad, kids[0].id);
  assert.deepEqual(page.terms.map(t => [t.average, t.positionText, t.daysPresent]), [[80, "1st", 57]]);
  const card = await guardians.childReportCard(dad, kids[0].id, term.id);
  assert.deepEqual([card.subjects[0].total, card.subjects[0].components[comps[0].id], card.comments.formComment], [80, 30, "Steady work."]);
  assert.ok(!("highest" in card.subjects[0]) && !("lowest" in card.subjects[0]), "other students' best and worst marks stay out");
  // Obi's class (SS1 Blue) isn't published: mum still can't see his card.
  await assert.rejects(guardians.childReportCard(mum, kids[1].id, term.id), /isn't published/);
});

test("notifications: own only, mark read, email preference, permissions to send", async () => {
  const mine = await guardians.notifications(dad);
  assert.equal(mine.notifications.length, 1);
  assert.equal((await guardians.notifications(stranger)).notifications.length, 0);
  assert.equal((await guardians.markRead(stranger, { ids: [mine.notifications[0].id] })).marked, 0, "can't touch someone else's");
  assert.equal((await guardians.markRead(dad, { all: true })).marked, 1);
  assert.equal((await guardians.notifications(dad)).unread, 0);

  await assert.rejects(guardians.sendNotice(other, school.id, { studentId: kids[0].id, kind: "attendance", title: "Absent", body: "Absent today." }), expectStatus(403));
  await guardians.setPreferences(dad, { emailNotices: false });
  sent.length = 0;
  assert.equal((await guardians.sendNotice(form, school.id, { studentId: kids[0].id, kind: "attendance", title: "Ada was absent today", body: "Please call the school." })).guardians, 2);
  assert.deepEqual(sent.map(m => m.to), [mum.email], "dad turned email off; he still sees it in the app");
  assert.equal((await guardians.notifications(dad)).unread, 1);

  await assert.rejects(guardians.postAnnouncement(form, school.id, { title: "Sports day", body: "Friday." }), /whole school/);
  await assert.rejects(guardians.postAnnouncement(form, school.id, { title: "SS1 trip", body: "Monday.", classId: otherClass.id }), /own class/);
  await guardians.postAnnouncement(form, school.id, { title: "JSS2 Red test", body: "Maths test on Friday.", classId: klass.id });
  await guardians.postAnnouncement(owner, school.id, { title: "Mid-term break", body: "School closes on Friday." });
  assert.deepEqual((await guardians.child(dad, kids[0].id)).announcements.map(a => a.title), ["Mid-term break", "JSS2 Red test"]);
  assert.deepEqual((await guardians.child(mum, kids[1].id)).announcements.map(a => a.title), ["Mid-term break"], "class notices go to that class only");
  assert.equal((await guardians.notifications(mum)).notifications.filter(n => n.title === "Unity College: Mid-term break").length, 1, "one copy per parent, not per child");
});

test("revocation, withdrawal and suspension stop access at once; the access log is append-only", async () => {
  const before = (await guardians.listGuardians(owner, school.id)).find(g => g.email === dad.email);
  assert.deepEqual(before.children.map(c => c.status), ["active"]);
  await guardians.revokeLink(owner, school.id, { guardianId: before.id, studentId: kids[0].id, reason: "Court order" });
  await assert.rejects(guardians.child(dad, kids[0].id), expectStatus(404));
  await assert.rejects(guardians.childReportCard(dad, kids[0].id, term.id), expectStatus(404));
  sent.length = 0;
  await guardians.sendNotice(owner, school.id, { studentId: kids[0].id, kind: "academic", title: "Note", body: "Body." });
  assert.ok(!(await guardians.notifications(dad)).notifications.some(n => n.title === "Note"), "no notices after revocation");

  await guardians.withdrawConsent(mum, kids[1].id, { reason: "Moving schools" });
  assert.ok(!(await guardians.children(mum)).children.some(c => c.studentId === kids[1].id));
  const mumRow = (await guardians.listGuardians(owner, school.id)).find(g => g.email === mum.email);
  assert.deepEqual(mumRow.children.find(c => c.studentId === kids[1].id).revokeReason, "Moving schools");

  await guardians.setGuardianStatus(owner, school.id, mumRow.id, "suspended");
  assert.deepEqual((await guardians.children(mum)).children, []);
  await assert.rejects(guardians.child(mum, kids[0].id), expectStatus(404));
  await guardians.setGuardianStatus(owner, school.id, mumRow.id, "active");
  assert.equal((await guardians.child(mum, kids[0].id)).student.fullName, "Ada Obi");

  const log = await guardians.accessLog(owner, school.id);
  assert.ok(log.some(row => row.action === "view.report_card" && row.guardian === "Emeka Obi"));
  assert.ok(log.some(row => row.action === "consent.withdraw" && row.detail === "Moving schools"));
  await assert.rejects(guardians.accessLog(form, school.id), expectStatus(403));
  const count = async () => (await tenancy.withContext({ schoolId: school.id }, tx => tx.execute(sql`SELECT count(*)::int AS n FROM gradepath.guardian_access_log`))).rows[0].n;
  const n = await count();
  const denied = error => /permission denied/.test(error.cause?.message ?? error.message);
  await assert.rejects(tenancy.withContext({ schoolId: school.id }, tx => tx.execute(sql`UPDATE gradepath.guardian_access_log SET action = 'x'`)), denied);
  await assert.rejects(tenancy.withContext({ schoolId: school.id }, tx => tx.execute(sql`DELETE FROM gradepath.guardian_access_log`)), denied);
  assert.equal(await count(), n, "updates and deletes change nothing");
  assert.equal((await tenancy.withContext({ schoolId: school.id }, tx => tx.execute(sql`SELECT count(*)::int AS n FROM gradepath.guardian_access_log WHERE action = 'x'`))).rows[0].n, 0);
});

test("cross-school isolation", async () => {
  await assert.rejects(guardians.listGuardians(rival, school.id), expectStatus(403));
  assert.deepEqual(await guardians.listGuardians(rival, bravo.id), []);
  await assert.rejects(guardians.addGuardian(rival, bravo.id, { fullName: "Spy", email: "spy@example.com", children: [{ studentId: kids[0].id, relationship: "other" }] }), /Student not found/);
  const visible = await tenancy.withContext({ schoolId: bravo.id }, tx => tx.execute(sql`SELECT
    (SELECT count(*)::int FROM gradepath.guardians) AS g, (SELECT count(*)::int FROM gradepath.guardian_links) AS l,
    (SELECT count(*)::int FROM gradepath.notifications) AS n, (SELECT count(*)::int FROM gradepath.guardian_access_log) AS a`));
  assert.deepEqual(visible.rows[0], { g: 0, l: 0, n: 0, a: 0 });
  // A guardian in Unity sees only their own rows, even with no school context.
  const own = await tenancy.withContext({ userId: dad.id }, tx => tx.execute(sql`SELECT count(*)::int AS n FROM gradepath.guardians`));
  assert.equal(own.rows[0].n, 1);
});
