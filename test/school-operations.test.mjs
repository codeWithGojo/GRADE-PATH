// Migration 010 services end to end against real Postgres (PGlite) as the restricted app role, plus raw-SQL checks that
// the database itself refuses what the app would refuse.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createAcademics } from "../server/academics.mjs";
import { createGuardians } from "../server/guardians.mjs";
import { createSchoolFeatures } from "../server/school-routes.mjs";
import { kobo, day, readUpload, normalCode, secretCode, page } from "../server/school-kit.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const PDF = Buffer.from("%PDF-1.4\n% synthetic test file\n").toString("base64");
const person = id => ({ id, email: id + "@example.com" });
const owner = person("ops-owner"), other = person("ops-other"), maths = person("ops-maths"), english = person("ops-english"), bursar = person("ops-bursar"),
  pupil = person("ops-pupil"), pupil2 = person("ops-pupil2"), mum = person("ops-mum"), stranger = person("ops-stranger");
const NOW = Date.UTC(2026, 9, 6, 9); // Tuesday 6 October 2026, 10:00 in Lagos
let clock = NOW, tenancy, core, guardians, f, school, rival, ids = {};
const status = code => error => { assert.equal(error.status, code, error.message); return true; };
const ctx = (user, extra = {}) => ({ userId: user.id, schoolId: school.id, ...extra });
const raw = (user, query, extra) => tenancy.withContext(ctx(user, extra), async tx => (await tx.execute(query)).rows);
const denied = error => /row-level security|permission denied/.test(error.cause?.message ?? error.message);

async function join(user, role) {
  const { token } = await core.invite(owner, school.id, { email: user.email, role });
  await core.acceptInvite(user, { token });
}

before(async () => {
  const { db } = await migratedDatabase({ users: [owner, other, maths, english, bursar, pupil, pupil2, mum, stranger].map(u => u.id) });
  const now = () => clock;
  tenancy = createTenancy(db, { now });
  core = createSchoolCore(tenancy, { now });
  const academics = createAcademics(tenancy, { now });
  guardians = createGuardians(tenancy, academics, { now });
  f = createSchoolFeatures(tenancy, { guardians, academics, now }).services;
  school = await tenancy.createSchool(owner, { name: "Unity College", slug: "unity-ops" });
  rival = await tenancy.createSchool(other, { name: "Rival School", slug: "rival-ops" });
  for (const who of [maths, english, bursar]) await join(who, "teacher");
  const session = await core.addSession(owner, school.id, { name: "2026/2027" }), next = await core.addSession(owner, school.id, { name: "2027/2028" });
  const term = await core.addTerm(owner, school.id, { sessionId: session.id, number: 1, startsOn: "2026-09-14", endsOn: "2026-12-18" });
  await core.setCurrentTerm(owner, school.id, term.id);
  const ss1 = await core.addClass(owner, school.id, { name: "SS1 Gold", level: "SS1", formTeacherId: maths.id }), ss2 = await core.addClass(owner, school.id, { name: "SS2 Gold", level: "SS2" });
  const mth = await core.addSubject(owner, school.id, { name: "Mathematics" }), eng = await core.addSubject(owner, school.id, { name: "English" });
  for (const c of [ss1, ss2]) await core.setClassSubjects(owner, school.id, c.id, { subjects: [{ subjectId: mth.id, teacherId: maths.id }, { subjectId: eng.id, teacherId: english.id }] });
  const { students } = await core.addStudents(owner, school.id, { students: [{ admissionNo: "U/1", fullName: "Ada Obi", classId: ss1.id }, { admissionNo: "U/2", fullName: "Bola Ade", classId: ss1.id }] });
  ids = { session: session.id, next: next.id, term: term.id, ss1: ss1.id, ss2: ss2.id, mth: mth.id, eng: eng.id, ada: students[0].id, bola: students[1].id };
  await f.portal.saveStaff(owner, school.id, bursar.id, { fullName: "Bisi Bursar", jobTitle: "Bursar" });
  await f.access.assign(owner, school.id, { userId: bursar.id, roleId: "bursar" });
  const added = await guardians.addGuardian(owner, school.id, { fullName: "Mrs Obi", email: mum.email, children: [{ studentId: ids.ada, relationship: "mother" }] });
  const { CONSENT_VERSION } = await import("../server/guardians.mjs");
  await guardians.acceptInvite(mum, { token: added.token, consent: true, consentVersion: CONSENT_VERSION });
});

test("helpers: money, dates, uploads, codes and paging are strict", () => {
  assert.equal(kobo("25,000.50"), 2_500_050); assert.equal(kobo("₦1"), 100);
  for (const bad of ["", "-5", "1.234", "1e5", "0", null, "ten"]) assert.throws(() => kobo(bad), status(400));
  assert.throws(() => day("2026-02-30"), status(400)); assert.equal(day("2028-02-29"), "2028-02-29");
  assert.equal(readUpload({ name: "../../x.exe", data: PDF }).name, ".._.._x.pdf", "type and ending come from the content");
  assert.throws(() => readUpload({ name: "x.pdf", data: Buffer.from("<html>").toString("base64") }), status(400));
  const code = secretCode(); assert.match(code, /^([A-Z2-9]{5}-){3}[A-Z2-9]{5}$/); assert.equal(normalCode(" " + code.toLowerCase().replace(/-/g, " ")), code);
  assert.deepEqual(page({ limit: "9999", offset: "-3" }), { limit: 100, offset: 0 });
});

test("admissions: closed by default, then apply, upload, review, register, and the guardian is linked", async () => {
  const form = { fullName: "Chidi Eze", gender: "M", dateOfBirth: "2012-03-04", level: "SS1", guardianName: "Mr Eze", guardianEmail: "Eze@Example.com", guardianPhone: "0803 000 0000", relationship: "father", consent: true };
  assert.equal((await f.admissions.publicForm("unity-ops")).isOpen, false);
  await assert.rejects(f.admissions.apply("unity-ops", form), status(409));
  await assert.rejects(f.admissions.saveForm(maths, school.id, { isOpen: true, levels: ["SS1"] }), status(403), "needs the admissions duty");
  await f.admissions.saveForm(owner, school.id, { isOpen: true, levels: ["SS1"], numberPrefix: "UC/", intro: "Welcome" });
  assert.deepEqual(await f.admissions.publicForm("unity-ops"), { school: "Unity College", isOpen: true, intro: "Welcome", levels: ["SS1"] });
  await assert.rejects(f.admissions.apply("unity-ops", { ...form, consent: false }), status(400));
  await assert.rejects(f.admissions.apply("unity-ops", { ...form, level: "SS3" }), status(400));
  await assert.rejects(f.admissions.apply("no-such-school", form), status(404));
  const sent = await f.admissions.apply("unity-ops", form);
  assert.equal((await f.admissions.status({ code: sent.code.toLowerCase() })).status, "submitted");
  await assert.rejects(f.admissions.status({ code: secretCode() }), status(404));
  const { document } = await f.admissions.upload({ code: sent.code, name: "birth.pdf", label: "Birth certificate", data: PDF });
  // Another applicant's code can't see this application or its file.
  const second = await f.admissions.apply("unity-ops", { ...form, fullName: "Dayo Ali", guardianEmail: "ali@example.com" });
  assert.equal((await f.admissions.status({ code: second.code })).documents.length, 0);
  assert.equal((await tenancy.withContext({ schoolId: school.id }, tx => tx.execute(sql`SELECT 1 FROM gradepath.applications`))).rows.length, 0, "no code, no rows");
  await assert.rejects(f.admissions.list(maths, school.id), status(403));
  assert.equal((await raw(maths, sql`SELECT 1 FROM gradepath.applications`)).length, 0, "the database hides applications from other teachers");
  const list = await f.admissions.list(owner, school.id, { q: "chidi" });
  assert.equal(list.total, 1);
  const app = list.applications[0];
  assert.equal((await f.admissions.document(owner, school.id, document.id)).data, PDF);
  await assert.rejects(f.admissions.document(maths, school.id, document.id), status(403));
  assert.equal((await f.admissions.verifyDocument(owner, school.id, document.id, { verified: "accepted" })).verified, "accepted");
  await assert.rejects(f.admissions.register(owner, school.id, app.id, {}), status(409), "must be approved first");
  await f.admissions.decide(owner, school.id, app.id, { status: "approved" });
  await assert.rejects(f.admissions.decide(owner, school.id, app.id, { status: "approved" }), status(409));
  await assert.rejects(f.admissions.register(owner, school.id, app.id, { admissionNo: "U/1" }), status(409), "number already used");
  assert.equal((await f.admissions.status({ code: sent.code })).status, "approved", "the failed registration changed nothing");
  const done = await f.admissions.register(owner, school.id, app.id, { classId: ids.ss1 });
  assert.equal(done.student.admissionNo, "UC/2026/001");
  assert.ok(done.guardian.invite.token);
  await assert.rejects(f.admissions.register(owner, school.id, app.id, {}), status(409));
  await assert.rejects(f.admissions.upload({ code: sent.code, name: "late.pdf", data: PDF }), status(409));
  const profile = await f.admissions.profile(owner, school.id, done.student.id);
  assert.deepEqual([profile.classes[0].className, profile.guardians[0].email, profile.history[0].kind], ["SS1 Gold", "eze@example.com", "admitted"]);
  const [dayo] = (await f.admissions.list(owner, school.id, { q: "dayo" })).applications;
  await assert.rejects(f.admissions.decide(owner, school.id, dayo.id, { status: "rejected" }), status(400), "a reason is required");
  await f.admissions.decide(owner, school.id, dayo.id, { status: "rejected", note: "Class is full." });
  assert.equal((await f.admissions.status({ code: second.code })).decisionNote, "Class is full.");
  await assert.rejects(f.admissions.list(other, school.id), status(403), "another school's owner");
  ids.chidi = done.student.id;
});

test("attendance: only the form teacher or attendance staff mark, corrections replace, guardians hear once", async () => {
  const marks = [{ studentId: ids.ada, status: "absent" }, { studentId: ids.bola, status: "present" }, { studentId: ids.chidi, status: "late", note: "Bus" }];
  const base = { classId: ids.ss1, date: "2026-10-06", marks };
  await assert.rejects(f.attendance.save(english, school.id, base), status(403));
  await assert.rejects(raw(english, sql`INSERT INTO gradepath.attendance_registers(id, school_id, class_id, term_id, day, created_at, updated_at) VALUES ('x', ${school.id}, ${ids.ss1}, ${ids.term}, '2026-10-06', 0, 0)`), denied);
  await assert.rejects(f.attendance.save(maths, school.id, { ...base, date: "2026-10-07" }), status(400), "future");
  await assert.rejects(f.attendance.save(maths, school.id, { ...base, date: "2026-09-01" }), status(400), "outside the term");
  await assert.rejects(f.attendance.save(maths, school.id, { ...base, marks: [{ studentId: "nobody", status: "present" }] }), status(400));
  assert.deepEqual(await f.attendance.save(maths, school.id, base), { date: "2026-10-06", saved: 3, absent: 1, notified: 1 });
  assert.equal((await f.attendance.save(maths, school.id, base)).notified, 0, "no second notice for the same day");
  marks[0].status = "excused";
  await f.attendance.save(maths, school.id, base);
  const sheet = await f.attendance.register(maths, school.id, { classId: ids.ss1, date: "2026-10-06" });
  assert.deepEqual(sheet.students.map(s => s.status), ["excused", "present", "late"]);
  const report = await f.attendance.report(maths, school.id, { classId: ids.ss1 });
  assert.deepEqual([report.days[0].present, report.days[0].rate], [2, 66.7]);
  await assert.rejects(f.attendance.summary(maths, school.id), status(403));
  assert.equal((await f.attendance.summary(owner, school.id)).classes.find(c => c.classId === ids.ss1).taken, true);
  await f.attendance.saveStaff(owner, school.id, { date: "2026-10-06", marks: [{ userId: maths.id, status: "late" }] });
  await assert.rejects(f.attendance.saveStaff(owner, school.id, { date: "2026-10-06", marks: [{ userId: stranger.id, status: "late" }] }), status(400));
  assert.equal((await f.attendance.staffReport(owner, school.id)).staff.find(s => s.userId === maths.id).late, 1);
});

test("timetable: clashes are refused by the database, drafts stay private, publishing tells families", async () => {
  await assert.rejects(f.timetable.savePeriods(owner, school.id, { periods: [{ label: "1", starts: "09:00", ends: "08:00" }] }), status(400));
  await assert.rejects(f.timetable.savePeriods(owner, school.id, { periods: [{ label: "1", starts: "08:00", ends: "09:00" }, { label: "2", starts: "08:30", ends: "09:30" }] }), status(400), "overlap");
  const { periods } = await f.timetable.savePeriods(owner, school.id, { periods: [{ label: "Period 1", starts: "08:00", ends: "08:40" }, { label: "Break", starts: "08:40", ends: "09:00", isBreak: true }, { label: "Period 2", starts: "09:00", ends: "09:40" }] });
  const { room } = await f.timetable.addRoom(owner, school.id, { name: "Lab 1", capacity: 40 });
  await assert.rejects(f.timetable.addRoom(maths, school.id, { name: "Lab 2" }), status(403));
  const lesson = { weekday: 2, periodId: periods[0].id, classId: ids.ss1, subjectId: ids.mth, roomId: room.id };
  await f.timetable.addLesson(owner, school.id, lesson);
  await assert.rejects(f.timetable.addLesson(owner, school.id, { ...lesson, periodId: periods[1].id }), status(400), "break");
  await assert.rejects(f.timetable.addLesson(owner, school.id, { ...lesson, subjectId: ids.eng, roomId: "" }), e => status(409)(e) && /class already/.test(e.message));
  await assert.rejects(f.timetable.addLesson(owner, school.id, { ...lesson, classId: ids.ss2, roomId: "" }), e => status(409)(e) && /teacher/.test(e.message));
  await assert.rejects(f.timetable.addLesson(owner, school.id, { ...lesson, classId: ids.ss2, subjectId: ids.eng }), e => status(409)(e) && /room/.test(e.message));
  await assert.rejects(f.timetable.savePeriods(owner, school.id, { periods: [{ label: "P", starts: "08:00", ends: "08:40", isBreak: true }] }), status(409));
  assert.equal((await f.timetable.view(maths, school.id, { teacherId: "me" })).lessons.length, 0, "draft hidden from teachers");
  assert.equal((await f.portal.childRecord(mum, ids.ada)).timetable.lessons.length, 0, "draft hidden from parents");
  assert.equal((await f.timetable.publish(owner, school.id, { status: "published" })).notified, 1);
  assert.equal((await f.timetable.view(maths, school.id, { teacherId: "me" })).lessons.length, 1);
  assert.equal((await f.portal.dashboard(maths, school.id)).lessons[0].room, "Lab 1");
});

test("calendar: staff-only events stay with staff and holidays stop registers", async () => {
  await f.timetable.saveEvent(owner, school.id, "", { kind: "event", title: "Staff briefing", startsOn: "2026-10-08", audience: "staff" });
  const { event } = await f.timetable.saveEvent(owner, school.id, "", { kind: "holiday", title: "Mid-term break", startsOn: "2026-10-01", endsOn: "2026-10-02" });
  await f.timetable.saveEvent(owner, school.id, "", { kind: "exam", title: "Mock exams", startsOn: "2026-11-02" });
  await assert.rejects(f.timetable.saveEvent(owner, school.id, "", { kind: "exam", title: "Backwards", startsOn: "2026-11-02", endsOn: "2026-11-01" }), status(400));
  await assert.rejects(f.timetable.saveEvent(maths, school.id, event.id, { kind: "holiday", title: "Longer break", startsOn: "2026-10-01" }), status(403));
  await assert.rejects(f.attendance.save(maths, school.id, { classId: ids.ss1, date: "2026-10-01", marks: [{ studentId: ids.ada, status: "present" }] }), status(409));
  assert.deepEqual((await f.portal.childRecord(mum, ids.ada)).calendar.map(e => e.title), ["Mock exams"]);
});

test("students link with a one-time code, hand in work, and never reach another student's", async () => {
  const issued = await f.portal.issueCode(owner, school.id, ids.ada);
  await assert.rejects(f.portal.issueCode(maths, school.id, ids.ada), status(403));
  assert.equal((await f.portal.linkStudent(pupil, { code: issued.code })).fullName, "Ada Obi");
  await assert.rejects(f.portal.linkStudent(pupil2, { code: issued.code }), status(400), "used once");
  const old = await f.portal.issueCode(owner, school.id, ids.bola), fresh = await f.portal.issueCode(owner, school.id, ids.bola);
  await assert.rejects(f.portal.linkStudent(pupil2, { code: old.code }), status(400), "a newer code cancels the old one");
  await f.portal.linkStudent(pupil2, { code: fresh.code });

  const due = NOW + 86_400_000;
  await assert.rejects(f.coursework.create(english, school.id, { classId: ids.ss1, subjectId: ids.mth, title: "Algebra", dueAt: due }), status(403));
  const { assignment } = await f.coursework.create(maths, school.id, { classId: ids.ss1, subjectId: ids.mth, title: "Algebra", dueAt: due, maxScore: 20 });
  await f.coursework.attach(maths, school.id, assignment.id, { name: "sheet.pdf", data: PDF });
  assert.equal((await f.portal.self(pupil, ids.ada)).assignments.length, 0, "drafts are hidden");
  await assert.rejects(f.portal.submit(pupil, ids.ada, assignment.id, { answer: "x = 2" }), status(404));
  await f.coursework.update(maths, school.id, assignment.id, { status: "published" });
  const seen = (await f.portal.self(pupil, ids.ada)).assignments[0];
  assert.equal((await f.portal.selfFile(pupil, ids.ada, seen.files[0].id)).data, PDF);
  await f.portal.submit(pupil, ids.ada, assignment.id, { answer: "x = 2", file: { name: "w.pdf", data: PDF } });
  await f.portal.submit(pupil, ids.ada, assignment.id, { answer: "x = 3" });
  await assert.rejects(f.portal.self(pupil2, ids.ada), status(404));
  await assert.rejects(f.portal.submit(pupil2, ids.ada, assignment.id, { answer: "fake" }), status(404));
  const file = (await f.portal.self(pupil, ids.ada)).assignments[0].submission.files[0];
  await assert.rejects(f.portal.selfFile(pupil2, ids.bola, file.id), status(404), "a classmate can't open the upload");
  assert.equal((await raw(pupil2, sql`SELECT 1 FROM gradepath.submissions`)).length, 0);
  await assert.rejects(raw(pupil2, sql`INSERT INTO gradepath.submissions(id, school_id, assignment_id, student_id, submitted_at, score, graded_at) VALUES ('cheat', ${school.id}, ${assignment.id}, ${ids.bola}, 0, 20, 0)`), denied, "students can't grade themselves");
  assert.equal((await raw(english, sql`SELECT 1 FROM gradepath.submissions`)).length, 0, "other teachers can't read answers");
  clock = due + 1000;
  assert.equal((await f.portal.submit(pupil2, ids.bola, assignment.id, { answer: "x = 9" })).submission.late, true);
  clock = NOW;
  const work = await f.coursework.submissions(maths, school.id, assignment.id);
  assert.equal(work.students.find(s => s.studentId === ids.ada).submission.answer, "x = 3");
  await assert.rejects(f.coursework.grade(maths, school.id, assignment.id, { studentId: ids.ada, score: 21 }), status(400));
  await assert.rejects(f.coursework.grade(english, school.id, assignment.id, { studentId: ids.ada, score: 2 }), status(403));
  await f.coursework.grade(maths, school.id, assignment.id, { studentId: ids.ada, score: 18, feedback: "Good" });
  await assert.rejects(f.portal.submit(pupil, ids.ada, assignment.id, { answer: "x = 4" }), status(409));
  assert.deepEqual(((await f.portal.childRecord(mum, ids.ada)).assignments[0].submission.score), 18);
  await assert.rejects(f.coursework.addResource(maths, school.id, { classId: ids.ss1, subjectId: ids.mth, title: "Bad", url: "javascript:alert(1)" }), status(400));
  const { resource } = await f.coursework.addResource(maths, school.id, { classId: ids.ss1, subjectId: ids.mth, title: "Notes", url: "https://example.org/notes" });
  assert.equal((await f.portal.self(pupil, ids.ada)).resources[0].title, "Notes");
  await assert.rejects(f.coursework.archiveResource(english, school.id, resource.id), status(404));
  await f.coursework.archiveResource(maths, school.id, resource.id);
});

test("fees: a bursar bills, records and corrects; totals always add up; other teachers and families are kept out", async () => {
  await f.finance.addItem(bursar, school.id, { name: "Tuition", amount: "50,000" });
  await f.finance.addItem(bursar, school.id, { name: "Lab fee", amount: "5000", classId: ids.ss1 });
  await assert.rejects(f.finance.addItem(maths, school.id, { name: "Sneaky", amount: "1" }), status(403));
  assert.deepEqual({ ...(await f.finance.issue(bursar, school.id, { classId: ids.ss1, studentIds: [ids.bola], discount: "5000", discountName: "Sibling" })), notified: 0, discountId: "" }, { discountId: "", issued: 1, total: 5_500_000, notified: 0, discountWaiting: true });
  const [discount] = (await f.office.requests(bursar, school.id)).requests; assert.equal(discount.kind, "discount");
  await assert.rejects(f.office.decide(bursar, school.id, discount.id, { decision: "approve" }), status(403), "the asker can't approve it");
  await f.office.decide(owner, school.id, discount.id, { decision: "approve" });
  assert.equal((await f.finance.issue(bursar, school.id, { classId: ids.ss1, dueOn: "2026-10-30" })).issued, 2, "the already billed student is skipped");
  await assert.rejects(f.finance.issue(bursar, school.id, { classId: ids.ss1 }), status(409));
  const { invoices, total } = await f.finance.invoices(bursar, school.id, {});
  assert.equal(total, 3); assert.equal(new Set(invoices.map(i => i.number)).size, 3);
  const ada = invoices.find(i => i.studentId === ids.ada);
  const pay = { amount: "20000", method: "transfer", reference: "FT-1001", requestKey: "form-0001" };
  const first = await f.finance.pay(bursar, school.id, ada.id, pay);
  assert.equal(first.balance, 3_500_000);
  assert.equal((await f.finance.pay(bursar, school.id, ada.id, pay)).repeated, true, "double click records one payment");
  await assert.rejects(f.finance.pay(bursar, school.id, ada.id, { ...pay, requestKey: "form-0002" }), e => status(409)(e) && /reference/.test(e.message));
  await assert.rejects(f.finance.pay(bursar, school.id, ada.id, { amount: "99999", method: "cash", requestKey: "form-0003" }), status(400), "more than the balance");
  await assert.rejects(f.finance.voidInvoice(bursar, school.id, ada.id, { reason: "Wrong class" }), status(409), "has payments");
  await assert.rejects(raw(bursar, sql`DELETE FROM gradepath.fee_payments`), denied);
  await assert.rejects(raw(bursar, sql`UPDATE gradepath.fee_payments SET amount_kobo = 100`), denied, "amounts can't be rewritten");
  assert.equal((await raw(maths, sql`SELECT 1 FROM gradepath.invoices`)).length, 0, "teachers without the role see no fees");
  assert.deepEqual((await raw(mum, sql`SELECT student_id FROM gradepath.invoices`)).map(r => r.student_id), [ids.ada], "a parent sees only their child's invoice");
  const match = await f.finance.reconcile(bursar, school.id, { lines: [{ reference: "ft-1001", amount: "20000" }, { reference: "FT-9", amount: "10" }] });
  assert.deepEqual([match.matched.length, match.unknown.length], [1, 1]);
  const report = await f.finance.report(bursar, school.id);
  assert.deepEqual([report.billed, report.paid, report.outstanding], [16_000_000, 2_000_000, 14_000_000]);
  const bounced = (await f.office.request(bursar, school.id, { kind: "reversal", paymentId: first.payment.id, reason: "Bounced" })).request;
  await assert.rejects(f.office.request(bursar, school.id, { kind: "reversal", paymentId: first.payment.id, reason: "Again" }), status(409));
  assert.equal((await f.finance.report(bursar, school.id)).paid, 2_000_000, "nothing changes until someone else approves");
  await f.office.decide(owner, school.id, bounced.id, { decision: "approve" });
  assert.equal((await f.finance.report(bursar, school.id)).paid, 0);
  await f.finance.pay(bursar, school.id, ada.id, { ...pay, requestKey: "form-0004" }); // the reference is free again after a reversal
  assert.equal((await f.portal.childRecord(mum, ids.ada)).fees.balance, 3_500_000);
  assert.equal((await f.portal.dashboard(bursar, school.id)).fees.paid, 2_000_000);
  assert.equal((await f.portal.dashboard(maths, school.id)).fees, undefined);
  await f.portal.saveStaff(owner, school.id, bursar.id, { fullName: "Bisi Bursar", employmentStatus: "suspended" });
  await assert.rejects(f.finance.report(bursar, school.id), status(403), "suspended staff lose access at once");
  assert.equal((await raw(bursar, sql`SELECT 1 FROM gradepath.invoices`)).length, 0, "and the database agrees");
});

test("parents and the form teacher exchange messages; nobody else can read them", async () => {
  await f.portal.childSend(mum, ids.ada, { body: "She has a clinic visit tomorrow." });
  assert.equal((await f.portal.inbox(maths, school.id)).threads[0].unread, 1);
  assert.equal((await f.portal.inbox(english, school.id)).threads.length, 0);
  const { guardianId } = (await f.portal.inbox(maths, school.id)).threads[0];
  assert.equal((await f.portal.thread(maths, school.id, ids.ada, guardianId)).messages.length, 1);
  await assert.rejects(f.portal.reply(english, school.id, ids.ada, { guardianId, body: "Hi" }), status(403));
  clock += 1000;
  await f.portal.reply(maths, school.id, ids.ada, { guardianId, body: "Thank you." });
  assert.deepEqual((await f.portal.childMessages(mum, ids.ada)).messages.map(m => m.fromSchool), [false, true]);
  await assert.rejects(f.portal.childMessages(stranger, ids.ada), status(404));
  await assert.rejects(f.portal.childSend(mum, ids.bola, { body: "Not my child" }), status(404));
});

test("consent withdrawn: the parent loses the record straight away", async () => {
  await guardians.withdrawConsent(mum, ids.ada, {});
  await assert.rejects(f.portal.childRecord(mum, ids.ada), status(404));
  assert.equal((await raw(mum, sql`SELECT 1 FROM gradepath.invoices`)).length, 0);
});

test("promotion, repeat, transfer and return keep a history", async () => {
  const from = { fromSessionId: ids.session, fromClassId: ids.ss1 };
  await assert.rejects(f.admissions.promote(owner, school.id, { ...from, outcome: "promoted", studentIds: ["nobody"], toSessionId: ids.next, toClassId: ids.ss2 }), status(400));
  await f.admissions.promote(owner, school.id, { ...from, outcome: "promoted", studentIds: [ids.ada, ids.bola], toSessionId: ids.next, toClassId: ids.ss2 });
  await assert.rejects(f.admissions.promote(owner, school.id, { ...from, outcome: "repeated", studentIds: [ids.ada], toSessionId: ids.next, toClassId: ids.ss1 }), status(409));
  await f.admissions.move(owner, school.id, ids.chidi, { kind: "class_change", classId: ids.ss2 });
  await f.admissions.move(owner, school.id, ids.chidi, { kind: "transfer_out", note: "Moved to Abuja" });
  await assert.rejects(f.admissions.move(owner, school.id, ids.chidi, { kind: "class_change", classId: ids.ss1 }), status(409));
  await f.admissions.move(owner, school.id, ids.chidi, { kind: "returned" });
  assert.deepEqual((await f.admissions.profile(owner, school.id, ids.chidi)).history.map(h => h.kind).sort(), ["admitted", "class_change", "returned", "transfer_out"]);
});

test("another school's staff reach nothing, by service or by raw SQL", async () => {
  for (const work of [() => f.finance.report(other, school.id), () => f.portal.dashboard(other, school.id), () => f.admissions.profile(other, school.id, ids.ada), () => f.coursework.list(other, school.id)]) await assert.rejects(work(), status(403));
  await assert.rejects(f.admissions.profile(other, rival.id, ids.ada), status(404));
  const inRival = query => tenancy.withContext({ userId: other.id, schoolId: rival.id }, async tx => (await tx.execute(query)).rows);
  for (const table of ["applications", "attendance_marks", "invoices", "fee_payments", "submissions", "school_files", "guardian_messages", "staff_profiles", "timetable_lessons", "calendar_events"]) {
    assert.equal((await inRival(sql.raw("SELECT 1 FROM gradepath." + table))).length, 0, table);
  }
  await assert.rejects(inRival(sql`INSERT INTO gradepath.rooms(id, school_id, name, created_at) VALUES ('evil', ${school.id}, 'Planted', 0)`), denied);
});
