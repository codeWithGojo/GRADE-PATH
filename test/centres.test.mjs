// CBT centres end to end against real Postgres (PGlite) as the restricted app role.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createKit, secretCode } from "../server/school-kit.mjs";
import { createCentres } from "../server/centres.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const person = id => ({ id, email: id + "@example.com" });
const boss = person("cc-boss"), rival = person("cc-rival"), manager = person("cc-manager"), guard = person("cc-guard"), guard2 = person("cc-guard2"), staff = person("cc-platform"), nobody = person("cc-nobody"), schoolOwner = person("cc-school");
const HOUR = 3_600_000, NOW = Date.UTC(2026, 9, 6, 8);
let clock = NOW, tenancy, c, id, other, lab, lab2, exam, session, made = {};
const status = (code, text) => error => { assert.equal(error.status, code, error.stack); if (text) assert.match(error.message, text); return true; };
const denied = error => /row-level security|permission denied/.test(error.cause?.message ?? error.message);
const raw = (user, query, extra = {}) => tenancy.withContext({ userId: user.id, centreId: id, ...extra }, async tx => (await tx.execute(query)).rows);
const details = { name: "Lekki CBT Hub", address: "1 Admiralty Way", city: "Lekki", state: "Lagos", contactName: "Tolu A", email: "hub@example.com", phone: "0803 111 1111", registrationNo: "J-1" };

before(async () => {
  const { db } = await migratedDatabase({ users: [boss, rival, manager, guard, guard2, staff, nobody, schoolOwner].map(u => u.id), admins: [staff.id] });
  const now = () => clock;
  tenancy = createTenancy(db, { now });
  c = createCentres(createKit(tenancy, { now }));
});

test("a centre registers, waits for review, and can't approve itself", async () => {
  id = (await c.create(boss, { ...details, slug: "lekki-hub" })).centre.id;
  other = (await c.create(rival, { name: "Rival Hub", slug: "rival-hub" })).centre.id;
  await assert.rejects(c.create(rival, { name: "Copy", slug: "lekki-hub" }), status(409));
  lab = (await c.saveLab(boss, id, "", { name: "Hall A", capacity: 3 })).lab.id;
  lab2 = (await c.saveLab(boss, id, "", { name: "Hall B", capacity: 2 })).lab.id;
  await assert.rejects(c.schedule(boss, id, "", { startsAt: NOW + HOUR, capacity: 1 }), status(409, /approve/));
  await assert.rejects(c.update(rival, other, { name: "Rival Hub", submit: true }), status(400));
  assert.equal((await c.update(boss, id, { ...details, submit: true })).centre.status, "pending");
  await assert.rejects(raw(boss, sql`UPDATE gradepath.centres SET status = 'approved' WHERE id = ${id}`), denied);
  await assert.rejects(c.review(boss, id, { status: "approved" }), status(403));
  await assert.rejects(c.publicPage("lekki-hub"), status(404), "hidden until approved");
  assert.equal((await c.listForReview(staff, { status: "pending" })).centres.length, 1);
  await assert.rejects(c.review(staff, id, { status: "suspended", note: "no" }), status(400));
  assert.equal((await c.review(staff, id, { status: "approved" })).centre.status, "approved");
  await assert.rejects(c.update(boss, id, details), status(409));
});

test("people: invites work once, for the invited email, and managers can't promote", async () => {
  const m = await c.invite(boss, id, { email: manager.email, role: "manager" });
  await assert.rejects(c.acceptInvite(guard, { code: m.code }), status(403));
  await c.acceptInvite(manager, { code: m.code });
  await assert.rejects(c.acceptInvite(manager, { code: m.code }), status(400));
  await assert.rejects(c.invite(manager, id, { email: nobody.email, role: "manager" }), status(403));
  for (const g of [guard, guard2]) await c.acceptInvite(g, { code: (await c.invite(manager, id, { email: g.email, fullName: g.id })).code });
  await assert.rejects(c.invite(guard, id, { email: nobody.email }), status(403));
  await assert.rejects(raw(nobody, sql`INSERT INTO gradepath.centre_members(centre_id, user_id, role, created_at, updated_at) VALUES (${id}, ${nobody.id}, 'owner', 0, 0)`), denied);
  await assert.rejects(c.removeMember(manager, id, boss.id), status(403));
  assert.equal((await c.people(boss, id)).members.length, 4);
});

test("labs and devices: bulk add, fault reports and repair history", async () => {
  assert.equal((await c.addDevices(manager, id, { labId: lab, prefix: "PC", count: 3 })).added, 3);
  await assert.rejects(c.addDevices(manager, id, { labId: lab, label: "PC-01" }), status(409));
  await assert.rejects(c.addDevices(guard, id, { labId: lab, label: "X" }), status(403));
  const device = (await c.labs(guard, id)).labs[0].devices[0];
  assert.equal((await c.deviceStatus(guard, id, device.id, { status: "faulty", note: "No mouse" })).status, "working", "an invigilator only reports it");
  clock += 1000;
  await c.deviceStatus(manager, id, device.id, { status: "faulty", note: "Mouse port dead" });
  const hall = (await c.labs(boss, id)).labs[0];
  assert.deepEqual([hall.working, hall.devices[0].issue], [2, "Mouse port dead"]);
  await c.deviceStatus(manager, id, device.id, { status: "working", note: "Replaced port" });
  assert.equal((await raw(boss, sql`SELECT 1 FROM gradepath.device_maintenance WHERE resolved_at IS NULL`)).length, 0);
});

test("exams use checked questions and freeze when opened", async () => {
  const q = n => ({ subject: "Biology", topic: "Cells", stem: "Synthetic question " + n + "?", options: ["Alpha " + n, "Beta " + n, "Gamma " + n, "Delta " + n], answer: 1, explanation: "Because of rule " + n + "." });
  await assert.rejects(c.addQuestions(manager, id, { questions: [{ ...q(1), answer: 9 }] }), status(400, /Question 1/));
  assert.equal((await c.addQuestions(manager, id, { questions: [1, 2, 3, 4].map(q) })).added, 4);
  await assert.rejects(c.createExam(manager, id, { title: "Big", minutes: 30, source: "centre", subjects: [{ name: "Biology", count: 9 }] }), status(400, /has 4/));
  assert.ok((await c.exams(manager, id)).subjects.gradepath.length > 3, "GradePath's own bank is offered too");
  exam = (await c.createExam(manager, id, { title: "Biology mock", minutes: 30, source: "centre", subjects: [{ name: "Biology", count: 4 }], fee: "1500", showScore: true })).exam.id;
  await assert.rejects(c.examStatus(guard, id, exam, { status: "open" }), status(403));
  assert.equal((await c.examStatus(manager, id, exam, { status: "open" })).exam.status, "open");
  assert.equal("paper" in (await c.exams(guard, id)).exams[0], false);
});

test("scheduling refuses lab clashes and more seats than the lab has, in the database too", async () => {
  const base = { examId: exam, labId: lab, startsAt: NOW + 5 * HOUR, capacity: 2 };
  await assert.rejects(c.schedule(manager, id, "", { ...base, startsAt: NOW - 1 }), status(400));
  await assert.rejects(c.schedule(manager, id, "", { ...base, capacity: 4 }), status(400, /seats/));
  session = (await c.schedule(manager, id, "", base)).session.id;
  await assert.rejects(c.schedule(manager, id, "", { ...base, startsAt: NOW + 5.5 * HOUR }), status(409, /already/));
  made.later = (await c.schedule(manager, id, "", { ...base, startsAt: NOW + 7 * HOUR })).session.id;
  made.beside = (await c.schedule(manager, id, "", { ...base, labId: lab2 })).session.id;
  await assert.rejects(c.saveLab(manager, id, lab, { name: "Hall A", capacity: 1 }), status(409));
  await assert.rejects(raw(manager, sql`UPDATE gradepath.centre_sessions SET starts_at = ${NOW + 5 * HOUR}, ends_at = ${NOW + 6 * HOUR} WHERE id = ${made.later}`), /./);
});

test("booking: online and at the desk, one seat each, never over capacity", async () => {
  const form = { sessionId: session, fullName: "Ife Ojo", phone: "0803 222 2222", registrationNo: "r1", consent: true };
  const page = await c.publicPage("lekki-hub");
  assert.deepEqual([page.sessions.length, page.sessions[0].seatsLeft, page.sessions[0].fee], [3, 2, 150_000]);
  await assert.rejects(c.publicBook("lekki-hub", { ...form, consent: false }), status(400));
  made.ife = await c.publicBook("lekki-hub", form);
  assert.deepEqual([made.ife.seat, made.ife.status, "bookingId" in made.ife], [1, "reserved", false]);
  await assert.rejects(c.publicBook("lekki-hub", { ...form, fullName: "Someone Else" }), status(409));
  made.tobi = (await c.book(manager, id, { sessionId: session, fullName: "Tobi Ali", phone: "08030000000" })).booking;
  await assert.rejects(c.book(manager, id, { sessionId: session, fullName: "Third One", phone: "08030000001" }), status(409, /full/));
  assert.equal((await c.candidates(manager, id, { q: "third" })).candidates.length, 0, "a failed booking leaves no candidate behind");
  await assert.rejects(c.candidates(guard, id), status(403));
});

test("payment, move, cancel and refund rules", async () => {
  const detail = await c.sessionDetail(manager, id, session), ife = detail.bookings.find(b => b.fullName === "Ife Ojo"), tobi = detail.bookings.find(b => b.fullName === "Tobi Ali");
  made.ifeId = ife.id; made.tobiId = tobi.id;
  await assert.rejects(c.bookingAction(manager, id, ife.id, "check-in"), status(409, /payment/));
  await assert.rejects(c.bookingAction(manager, id, ife.id, "payment", { method: "transfer" }), status(400));
  assert.equal((await c.bookingAction(manager, id, ife.id, "payment", { method: "transfer", reference: "TX-1" })).booking.status, "confirmed");
  await assert.rejects(c.bookingAction(manager, id, ife.id, "payment", { method: "transfer", reference: "TX-2" }), status(409));
  await assert.rejects(c.bookingAction(manager, id, tobi.id, "payment", { method: "transfer", reference: "tx-1" }), status(409, /reference/));
  await c.bookingAction(manager, id, tobi.id, "payment", { method: "cash" });
  await c.bookingAction(manager, id, tobi.id, "move", { sessionId: made.later });
  assert.equal((await c.sessionDetail(manager, id, session)).session.booked, 1);
  await assert.rejects(c.bookingAction(manager, id, tobi.id, "refund"), status(409));
  await c.bookingAction(manager, id, tobi.id, "cancel", { reason: "Travelled" });
  assert.equal((await c.bookingAction(manager, id, tobi.id, "refund")).booking.payment, "refunded");
  await assert.rejects(c.bookingAction(manager, id, ife.id, "seat", { seat: 9 }), status(400));
});

test("invigilators: no double duty, and only their own sessions", async () => {
  await c.assign(manager, id, session, { userIds: [guard.id] });
  await assert.rejects(c.assign(manager, id, made.beside, { userIds: [guard.id] }), status(409, /already supervising/));
  await assert.rejects(c.assign(manager, id, session, { userIds: [nobody.id] }), status(400));
  assert.equal((await c.sessions(guard, id)).sessions.length, 1);
  assert.equal((await c.sessions(guard2, id)).sessions.length, 0);
  await assert.rejects(c.sessionDetail(guard2, id, session), status(403));
  await assert.rejects(c.markInvigilator(guard, id, session), status(409));
  clock = NOW + 4.8 * HOUR;
  assert.equal((await c.markInvigilator(guard, id, session)).attendance, "present");
  await assert.rejects(c.bookingAction(guard, id, made.ifeId, "cancel", { reason: "Late" }), status(403));
});

test("the exam: check-in, start, autosave, recovery, extra time, marking and results", async () => {
  const code = made.ife.code;
  await assert.rejects(c.candidateView({ code: secretCode() }), status(404));
  assert.equal((await c.candidateView({ code })).phase, "waiting");
  await assert.rejects(c.bookingAction(guard, id, made.ifeId, "check-in"), status(409, /identity/));
  const candidate = (await c.sessionDetail(guard, id, session)).bookings[0].candidateId;
  await c.verifyCandidate(guard, id, candidate, { verification: "verified" });
  await c.bookingAction(guard, id, made.ifeId, "check-in");
  await assert.rejects(c.begin({ code }), status(409));
  await c.sessionStatus(guard, id, session, { status: "running" });
  const paper = await c.begin({ code });
  const questions = paper.subjects[0].questions;
  assert.equal(questions.length, 4);
  assert.doesNotMatch(JSON.stringify(paper), /"answer"|explanation|Because of rule/, "answers never reach the candidate");
  await c.save({ code, answers: { [questions[0].id]: 1, [questions[1].id]: 1, bogus: 1, [questions[2].id]: 99 } });
  clock += 10 * 60_000;
  const again = await c.candidateView({ code }); // a refresh, or another computer after a power cut
  assert.deepEqual([Object.keys(again.answers).length, again.leftMs], [2, 20 * 60_000]);
  assert.equal((await c.sessionDetail(guard, id, session)).bookings[0].answered, 2);
  await c.bookingAction(guard, id, made.ifeId, "extend", { minutes: 5 });
  assert.equal((await c.candidateView({ code })).leftMs, 25 * 60_000);
  assert.equal((await tenancy.withContext({ centreId: id }, tx => tx.execute(sql`SELECT 1 FROM gradepath.centre_attempts`))).rows.length, 0, "without a code or membership, no attempt is visible");
  const incident = await c.report(guard, id, session, { bookingId: made.ifeId, severity: "minor", detail: "Power flickered" });
  await assert.rejects(c.resolveIncident(guard, id, incident.id, { resolution: "ok now" }), status(403));
  await c.resolveIncident(manager, id, incident.id, { resolution: "Generator on" });
  const done = await c.save({ code, answers: { [questions[2].id]: 0 }, submit: true });
  assert.deepEqual([done.finished, done.score, done.maxScore], [true, 50, 100]);
  assert.equal((await c.save({ code, answers: { [questions[3].id]: 1 }, submit: true })).score, 50, "nothing changes after submitting");
  assert.equal((await c.sessionStatus(guard, id, session, { status: "finished" })).session.status, "finished");
  assert.equal((await c.results(manager, id)).results[0].score, 50);
  await assert.rejects(c.results(guard, id), status(403));
});

test("time runs out on the server, and finishing marks unfinished scripts and no-shows", async () => {
  clock = NOW + 5 * HOUR + HOUR;
  const book = async name => { const b = (await c.book(manager, id, { sessionId: made.later, fullName: name, phone: "08031234567" })).booking; await c.bookingAction(manager, id, b.bookingId, "payment", { waive: true }); return b; };
  const a = await book("Slow Writer"), absent = await book("Never Came");
  const row = (await c.sessionDetail(manager, id, made.later)).bookings.find(b => b.id === a.bookingId);
  await c.verifyCandidate(manager, id, row.candidateId, { verification: "verified" });
  await c.bookingAction(manager, id, a.bookingId, "check-in");
  clock = NOW + 7 * HOUR;
  await c.sessionStatus(manager, id, made.later, { status: "running" });
  await c.begin({ code: a.code });
  clock += 31 * 60_000;
  assert.equal((await c.candidateView({ code: a.code })).phase, "finished");
  await c.sessionStatus(manager, id, made.later, { status: "finished" });
  const rows = (await c.sessionDetail(manager, id, made.later)).bookings;
  assert.equal(rows.find(b => b.id === absent.bookingId).status, "no_show");
  assert.equal((await c.dashboard(boss, id)).revenue, 150_000, "refunded and waived fees aren't revenue");
  assert.equal((await c.dashboard(guard, id)).revenue, undefined);
  assert.ok((await c.activity(manager, id, { limit: 5 })).activity.length === 5);
});

test("centres are walled off from each other and from schools", async () => {
  for (const work of [() => c.dashboard(rival, id), () => c.labs(nobody, id), () => c.results(rival, id)]) await assert.rejects(work(), status(403));
  await tenancy.createSchool(schoolOwner, { name: "Some School", slug: "cc-school" });
  await assert.rejects(c.dashboard(schoolOwner, id), status(403));
  const asRival = query => tenancy.withContext({ userId: rival.id, centreId: other }, async tx => (await tx.execute(query)).rows);
  for (const table of ["centre_labs", "centre_devices", "centre_questions", "centre_exams", "centre_sessions", "centre_candidates", "centre_bookings", "centre_attempts", "centre_staffing", "centre_incidents"]) assert.equal((await asRival(sql.raw("SELECT 1 FROM gradepath." + table))).length, 0, table);
  await assert.rejects(asRival(sql`INSERT INTO gradepath.centre_labs(id, centre_id, name, capacity, created_at, updated_at) VALUES ('evil', ${id}, 'Planted', 1, 0, 0)`), denied);
  // Claiming another centre's id without being a member shows no candidate or booking data.
  for (const table of ["centre_candidates", "centre_bookings", "centre_attempts", "centre_sessions"]) assert.equal((await raw(rival, sql.raw("SELECT 1 FROM gradepath." + table))).length, 0, table);
  await assert.rejects(raw(boss, sql`DELETE FROM gradepath.centre_bookings`), denied);
});

test("suspension stops everything until GradePath lifts it", async () => {
  await c.review(staff, id, { status: "suspended", note: "Complaint under review" });
  await assert.rejects(c.dashboard(boss, id), status(403, /suspended/));
  await assert.rejects(c.candidateView({ code: made.ife.code }), status(403));
  await assert.rejects(c.publicPage("lekki-hub"), status(404));
  await c.review(staff, id, { status: "approved" });
  assert.equal((await c.dashboard(boss, id)).role, "owner");
});
