// Import and export. What matters most: what is saved is exactly what was shown, an import is never a way round a permission or a campus,
// and a download holds only what the person could open on its own page.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createAcademics } from "../server/academics.mjs";
import { createGuardians } from "../server/guardians.mjs";
import { createSchoolFeatures } from "../server/school-routes.mjs";
import { anyDay } from "../server/bulk.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";
const Sheets = createRequire(import.meta.url)("../sheets.js");

const who = id => ({ id: "u-" + id, email: "u-" + id + "@example.com" });
const owner = who("owner"), registrar = who("registrar"), north = who("north"), teacher = who("teacher"), bursar = who("bursar"), rival = who("rival"), nina = who("nina"), obi = who("obi"), pat = who("pat"), pupil = who("pupil"), manager = who("manager");
let db, tenancy, core, f, S, R, main, cN, gold, blue, far, quota = Infinity, clock = Date.UTC(2026, 9, 5, 9);
const status = (code, text = /./) => error => { assert.equal(error.status, code, error.message); assert.match(error.message, text); return true; };
const check = (user, rows, more = {}, kind = "students", school = S) => f.bulk[kind](user, school, { rows, ...more });
const save = async (user, rows, more = {}, kind = "students") => { const seen = await check(user, rows, more, kind); return f.bulk[kind](user, S, { rows, ...more, mark: seen.mark }); };
const byNumber = async (user = owner) => Object.fromEntries((await core.listStudents(user, S, { status: "all" })).map(s => [s.admissionNo, s]));
const actions = report => report.rows.map(r => r.action).join();
const invites = async () => (await core.listInvites(owner, S)).filter(i => !i.acceptedAt && !i.revokedAt);
const everything = async (user, id, q = {}) => { const first = await f.bulk.download(user, S, id, q), all = [...first.rows]; let next = first.next; while (next) { const p = await f.bulk.download(user, S, id, { ...q, after: next }); all.push(...p.rows); next = p.next; } return { ...first, rows: all }; };

before(async () => {
  const people = [owner, registrar, north, teacher, bursar, rival, nina, obi, pat, pupil, manager], now = () => (clock += 1000);
  ({ db } = await migratedDatabase({ users: people.map(u => u.id) })); tenancy = createTenancy(db, { now }); core = createSchoolCore(tenancy, { now });
  const academics = createAcademics(tenancy, { now }), guardians = createGuardians(tenancy, academics, { now });
  f = createSchoolFeatures(tenancy, { guardians, academics, now, limits: { check: async (_tx, _school, _what, n) => { if (n > quota) throw Object.assign(new Error("full"), { status: 402 }); } } }).services;
  S = (await tenancy.createSchool(owner, { name: "Unity", slug: "unity" })).id; R = (await tenancy.createSchool(rival, { name: "Rival", slug: "rival" })).id;
  const session = await core.addSession(owner, S, { name: "2026/2027" }), term = await core.addTerm(owner, S, { sessionId: session.id, number: 1 }); await core.setCurrentTerm(owner, S, term.id);
  cN = (await f.access.saveCampus(owner, S, "", { name: "North" })).id; main = (await core.overview(owner, S)).campuses.find(c => c.isDefault);
  for (const [user, input] of [[registrar, { roleId: "registrar" }], [north, { roleId: "registrar", campusId: cN }], [teacher, {}], [bursar, { roleId: "bursar" }], [manager, { roleId: "administrator", campusId: cN }]]) { const { token } = await core.invite(owner, S, { email: user.email, role: "teacher", ...input }); await core.acceptInvite(user, { token }); }
  gold = (await core.addClass(owner, S, { name: "SS1 Gold", level: "SS1" })).id; blue = (await core.addClass(owner, S, { name: "SS2 Blue", level: "SS2" })).id; far = (await core.addClass(owner, S, { name: "SS1 Gold", level: "SS1", campusId: cN })).id;
});

test("dates are read the way they are written in Nigeria, and impossible ones refused", () => {
  for (const v of ["2011-03-25", "25/3/2011", "25-03-2011", "25.03.2011", "25 Mar 2011", "25 March, 2011", "25-Mar-2011"]) assert.equal(anyDay(v, "date"), "2011-03-25", v);
  for (const v of ["03/25/2011", "31/02/2011", "25 Foo 2011", "40627", "11/3/25"]) assert.throws(() => anyDay(v, "date"), /real date/, v);
});

test("a check saves nothing, shows every row, and nothing is saved while one row is wrong", async () => {
  const rows = [
    { line: 2, admissionNo: "u/001", fullName: "Ada  Obi", className: "ss1 gold", gender: "Female", dateOfBirth: "25/3/2011", campus: main.name },
    { line: 3, admissionNo: "U/002", fullName: "Ben Musa", className: "SS2 Blue" }, { line: 5, admissionNo: "U/001", fullName: "Someone Else" }, { line: 6, admissionNo: "U/003", fullName: "Cy", className: "SS9" }, { line: 7, admissionNo: "", fullName: "No Number" },
    { line: 8, admissionNo: "U/004", fullName: "X" }, { line: 9, admissionNo: "U/005", fullName: "Dee Two", className: "SS1 Gold" }, { line: 10, admissionNo: "U/006", fullName: "Eve", dateOfBirth: "31/2/2011" }, { line: 11, admissionNo: "U/007", fullName: "Fay", dateOfBirth: "2030-01-01" }, { line: 12, admissionNo: "U/008", fullName: "Gil", campus: "Moon" }, { line: 13, admissionNo: "U/009", fullName: "Hal", gender: "Q" }, { line: 14, admissionNo: "U/010", fullName: "z".repeat(81) }];
  const report = await check(owner, rows);
  assert.deepEqual(report.rows.map(r => [r.line, r.action, r.note]), [[2, "add", ""], [3, "add", ""], [5, "problem", "Admission number U/001 is also on row 2."], [6, "problem", "There is no class called SS9."], [7, "problem", "No admission number."], [8, "problem", "Enter the student's full name."],
    [9, "problem", "More than one campus has a class called SS1 Gold. Say which campus."], [10, "problem", "Use a real date for the date of birth, like 2026-09-14."], [11, "problem", "The date of birth can't be right: 2030-01-01."], [12, "problem", "There is no open campus called Moon."], [13, "problem", "Gender is F, M or blank."], [14, "problem", "That name is longer than 80 characters."]]);
  assert.deepEqual(report.counts, { add: 2, change: 0, same: 0, skip: 0, problem: 10 });
  await assert.rejects(f.bulk.students(owner, S, { rows, mark: report.mark }), status(409, /Nothing was saved/)); assert.deepEqual(await byNumber(), {});
  const good = rows.slice(0, 2), seen = await check(owner, good); assert.deepEqual(await byNumber(), {});
  await assert.rejects(f.bulk.students(owner, S, { rows: [good[0], { ...good[1], fullName: "Ben Changed" }], mark: seen.mark }), status(409, /Check it again/));
  assert.deepEqual((await f.bulk.students(owner, S, { rows: good, mark: seen.mark })).counts, { add: 2, change: 0, same: 0, skip: 0, problem: 0 });
  const here = await byNumber(); assert.deepEqual([here["U/001"].fullName, here["U/001"].gender, here["U/001"].dateOfBirth, here["U/001"].classId, here["U/001"].campusId], ["Ada Obi", "F", "2011-03-25", gold, main.id]); assert.equal(here["U/002"].classId, blue);
  await assert.rejects(f.bulk.students(owner, S, { rows: good, mark: seen.mark }), status(409), "saving twice does nothing the second time"); assert.equal(Object.keys(await byNumber()).length, 2);
});

test("students already here are left alone unless asked, blanks wipe nothing, and a class move is on their record", async () => {
  const rows = [{ line: 2, admissionNo: "U/001", fullName: "Ada Obi-Eze", className: "SS2 Blue" }, { line: 3, admissionNo: "U/002", fullName: "Ben Musa", className: "" }];
  const left = await check(owner, rows); assert.equal(actions(left), "skip,skip"); await assert.rejects(f.bulk.students(owner, S, { rows, mark: left.mark }), status(400, /nothing to save/));
  const seen = await check(owner, rows, { update: true }); assert.equal(actions(seen), "change,same");
  assert.deepEqual(seen.rows[0].changes, [{ field: "Name", from: "Ada Obi", to: "Ada Obi-Eze" }, { field: "Class", from: "SS1 Gold", to: "SS2 Blue" }]);
  await save(owner, rows, { update: true }); const ada = (await byNumber())["U/001"]; assert.deepEqual([ada.fullName, ada.classId, ada.gender, ada.dateOfBirth], ["Ada Obi-Eze", blue, "F", "2011-03-25"]);
  const { movements } = await f.admissions.profile(owner, S, ada.id).then(p => ({ movements: JSON.stringify(p) })); assert.match(movements, /From an imported list/);
  // Something changes between the check and the save.
  const again = [{ line: 2, admissionNo: "U/001", gender: "M" }], stale = await check(owner, again, { update: true }); await core.updateStudent(owner, S, ada.id, { fullName: "Ada Obi" });
  await assert.rejects(f.bulk.students(owner, S, { rows: again, update: true, mark: stale.mark }), status(409, /changed after you checked/)); assert.equal((await byNumber())["U/001"].gender, "F");
  await core.updateStudent(owner, S, ada.id, { status: "left" }); assert.match((await check(owner, again, { update: true })).rows[0].note, /marked as left/); await core.updateStudent(owner, S, ada.id, { status: "active" });
});

test("the same person under two numbers is pointed out, not refused", async () => {
  const report = await check(owner, [{ line: 2, admissionNo: "N/1", fullName: "ada obi", dateOfBirth: "2011-03-25" }, { line: 3, admissionNo: "N/2", fullName: "Ada Obi", dateOfBirth: "2012-01-01" }, { line: 4, admissionNo: "N/3", fullName: "Kemi Ojo" }, { line: 5, admissionNo: "N/4", fullName: "KEMI OJO" }]);
  assert.equal(actions(report), "add,add,add,add"); assert.deepEqual(report.rows.map(r => r.note), ["Same name as U/001, who is already here. Is this the same person?", "", "", "Same name as row 4. Is this the same person twice?"]);
});

test("an import can't do what the person couldn't do one at a time", async () => {
  const rows = [{ line: 2, admissionNo: "P/1", fullName: "Pam One" }];
  for (const user of [teacher, bursar, rival, pupil]) await assert.rejects(check(user, rows), status(403)); await assert.rejects(check(owner, rows, {}, "students", R), status(403));
  for (const user of [teacher, bursar, registrar, rival, pupil, north]) await assert.rejects(check(user, [{ email: "a@b.com" }], {}, "staff"), status(403));
  // Someone at North adds to North only, whatever the file says, and learns nothing about a student elsewhere.
  assert.equal((await check(north, [{ line: 2, admissionNo: "P/2", fullName: "Pam Two", campus: main.name }])).rows[0].action, "problem"); assert.match((await check(north, [{ line: 2, admissionNo: "P/2", fullName: "Pam Two", className: "SS2 Blue" }])).rows[0].note, /no class called/);
  await save(north, [{ line: 2, admissionNo: "P/2", fullName: "Pam Two", className: "SS1 Gold" }]); const pam = (await byNumber())["P/2"]; assert.deepEqual([pam.campusId, pam.classId], [cN, far]);
  const hidden = [{ line: 2, admissionNo: "U/001", fullName: "Peeking" }], peek = await check(north, hidden, { update: true }); assert.ok(!JSON.stringify(peek).includes("Ada")); assert.deepEqual(peek.rows[0].changes.filter(c => c.from), []);
  await assert.rejects(f.bulk.students(north, S, { rows: hidden, update: true, mark: peek.mark }), status(409)); assert.equal((await byNumber())["U/001"].fullName, "Ada Obi");
  assert.match((await check(owner, [{ line: 2, admissionNo: "P/2", campus: main.name }], { update: true })).rows[0].note, /at North/);
  await assert.rejects(check(owner, Array.from({ length: 2001 }, (_, i) => ({ admissionNo: "Q/" + i, fullName: "Q Q" }))), status(400, /at most 2,000/)); for (const bad of [undefined, [], "x"]) await assert.rejects(check(owner, bad), status(400)); assert.equal(actions(await check(owner, [null, 5])), "problem,problem");
  quota = 0; await assert.rejects(save(owner, rows), error => error.status === 402); quota = Infinity; assert.equal((await byNumber())["P/1"], undefined);
});

test("staff: invited in one go, with a record that fills in when they join, and only as the school wrote it", async () => {
  const rows = [{ line: 2, email: "U-Nina@example.com", fullName: "Nina Bello", staffNo: "st/9", jobTitle: "Bursar", phone: "+234 801 234 5678", startedOn: "2/9/2024", role: "bursar", campus: "North" }, { line: 3, email: obi.email, fullName: "Obi Eze" }, { line: 4, email: "bad" }, { line: 5, email: obi.email }, { line: 6, email: "x@example.com", role: "Wizard" }, { line: 7, email: "y@example.com", staffNo: "ST/9" }, { line: 8, email: "z@example.com", phone: "call me" }, { line: 9, email: "o@example.com", role: "Owner" }];
  const report = await check(owner, rows, {}, "staff"); assert.deepEqual(report.rows.map(r => r.note), ["", "", "That email address isn't right.", "This email is also on row 3.", "There is no role called Wizard.", "Staff number ST/9 is also on row 2.", "Phone numbers use digits, spaces and +.", "There is no role called Owner."]);
  assert.equal(report.invites, undefined); assert.equal((await invites()).length, 0);
  const done = await save(owner, rows.slice(0, 2), {}, "staff"); assert.deepEqual(done.invites.map(i => [i.name, i.email, i.code.length]), [["Nina Bello", nina.email, 32], ["Obi Eze", obi.email, 32]]); assert.deepEqual((await invites()).map(i => i.name), ["Nina Bello", "Obi Eze"]);
  assert.ok(!JSON.stringify(await invites()).includes("801"), "a list of invites has no phone numbers");
  // At the database: the invited person can't write a better record for themselves than the one they were given, and other staff can't read invites.
  const digest = (await import("node:crypto")).createHash("sha256").update(done.invites[0].code).digest("hex"), forge = (change, user = nina) => tenancy.withContext({ userId: user.id, schoolId: S, credentialHash: digest }, async tx => { const v = { name: "Nina Bello", no: "ST/9", job: "Bursar", campus: cN, ...change };
    if (user === nina) await tx.execute(sql`UPDATE gradepath.school_invites SET accepted_at = 1, accepted_by = ${user.id} WHERE token_hash = ${digest}`);
    await tx.execute(sql`INSERT INTO gradepath.staff_profiles(school_id, user_id, full_name, staff_no, job_title, phone, started_on, campus_id, created_at, updated_at) VALUES (${S}, ${v.user ?? user.id}, ${v.name}, ${v.no}, ${v.job}, '+234 801 234 5678', '2024-09-02', ${v.campus}, 1, 1)`); throw new Error("allowed"); });
  await assert.rejects(forge({}), /allowed/); for (const change of [{ job: "Principal" }, { name: "Queen" }, { no: "ST/1" }, { campus: null }, { campus: main.id }, { user: obi.id }]) await assert.rejects(forge(change), e => /row-level security/.test(e.cause?.message ?? e.message), JSON.stringify(change)); await assert.rejects(forge({}, pat), e => /row-level security/.test(e.cause?.message ?? e.message));
  const read = user => tenancy.inSchool(user.id, S, ["teacher"], async tx => (await tx.execute(sql`SELECT id FROM gradepath.school_invites`)).rows.length); assert.equal(await read(teacher), 0); assert.equal(await read(registrar), 0);
  const again = await check(owner, rows.slice(0, 1), {}, "staff"); assert.deepEqual([again.rows[0].action, again.rows[0].note], ["skip", "Already invited, and hasn't joined yet."]);
  // New codes for people who lost theirs; the old one stops working.
  const renewed = await save(owner, rows.slice(0, 1), { renew: true }, "staff"); await assert.rejects(core.acceptInvite(nina, { token: done.invites[0].code }), status(400)); await assert.rejects(core.acceptInvite(obi, { token: renewed.invites[0].code }), status(403));
  await core.acceptInvite(nina, { token: renewed.invites[0].code }); await core.acceptInvite(obi, { token: done.invites[1].code });
  const { staff } = await f.portal.directory(owner, S), her = staff.find(p => p.userId === nina.id); assert.deepEqual([her.fullName, her.staffNo, her.jobTitle, her.phone, her.startedOn, her.campusId, her.access[0].name, her.access[0].campus], ["Nina Bello", "ST/9", "Bursar", "+234 801 234 5678", "2024-09-02", cN, "Bursar", "North"]);
});

test("staff: someone whose staff number was given away can still join, and records change only when asked", async () => {
  const { invites: [mine] } = await save(owner, [{ line: 2, email: pat.email, fullName: "Pat Ike", staffNo: "ST/50" }], {}, "staff"); await f.portal.saveStaff(owner, S, obi.id, { fullName: "Obi Eze", staffNo: "ST/50", qualification: "NCE" });
  await core.acceptInvite(pat, { token: mine.code }); const find = async id => (await f.portal.directory(owner, S)).staff.find(p => p.userId === id); assert.deepEqual([(await find(pat.id)).fullName, (await find(pat.id)).staffNo], ["Pat Ike", ""]);
  const rows = [{ line: 2, email: obi.email, jobTitle: "Head of Science", role: "Principal or Rector" }, { line: 3, email: pat.email, staffNo: "ST/50" }]; assert.equal(actions(await check(owner, rows, {}, "staff")), "skip,skip");
  const report = await check(owner, rows, { update: true }, "staff"); assert.equal(actions(report), "change,problem"); assert.match(report.rows[0].note, /Use the Staff page/); assert.deepEqual(report.rows[0].changes, [{ field: "Job title", from: "", to: "Head of Science" }]); assert.match(report.rows[1].note, /belongs to someone else/);
  await save(owner, rows.slice(0, 1), { update: true }, "staff"); const now = await find(obi.id); assert.deepEqual([now.jobTitle, now.qualification, now.staffNo, now.access.map(a => a.name)], ["Head of Science", "NCE", "ST/50", ["Teacher or Lecturer"]]);
  // A manager of one campus: nobody elsewhere, nobody above, nobody school-wide.
  const north1 = await check(manager, [{ line: 2, email: owner.email, jobTitle: "Clerk" }, { line: 3, email: obi.email, jobTitle: "Clerk" }, { line: 4, email: "new@example.com" }, { line: 5, email: "new2@example.com", campus: "North" }, { line: 6, email: "new3@example.com", campus: main.name }, { line: 7, email: "new4@example.com", campus: "North", role: "Principal or Rector" }], { update: true }, "staff");
  assert.equal(actions(north1).split(",").slice(0, 5).join(), "problem,problem,problem,add,problem"); assert.ok(!JSON.stringify(north1).includes("Head of Science"));
});

test("downloads hold what the person may see on its page and nothing else, and go back in unchanged", async () => {
  const ids = async user => (await f.bulk.choices(user, S)).downloads.map(d => d.id).sort().join();
  assert.equal(await ids(owner), "applications,attendance,classes,guardians,invoices,payments,scores,staff,students" + ""); assert.equal(await ids(bursar), (await ids(bursar)).split(",").filter(i => !["scores", "staff", "applications", "attendance", "guardians"].includes(i)).join()); assert.equal(await ids(teacher), "");
  for (const id of ["students", "staff", "guardians", "scores", "payments"]) { await assert.rejects(f.bulk.download(teacher, S, id), status(403)); await assert.rejects(f.bulk.download(rival, S, id), status(403)); await assert.rejects(f.bulk.download(pupil, S, id), status(403)); } for (const id of ["__proto__", "salaries"]) await assert.rejects(f.bulk.download(owner, S, id), status(404));
  const all = await everything(owner, "students"), theirs = await everything(north, "students"); assert.equal(all.rows.length, 3); assert.deepEqual(theirs.rows.map(r => r[0]), ["P/2"]);
  const staff = await everything(owner, "staff"); assert.ok(staff.rows.some(r => r[0] === nina.email && r[4] === "+234 801 234 5678" && r[7] === "Bursar" && r[8] === "North")); assert.ok(staff.rows.some(r => r[7] === "Owner"));
  const campusStaff = (await everything(manager, "staff")).rows.map(r => r[0]); assert.ok(campusStaff.includes(nina.email)); assert.ok(!campusStaff.includes(obi.email) && !campusStaff.includes(owner.email));
  // Out to Excel and CSV, back in with "update" on: every row the same.
  const fields = [["admissionNo", "Admission no"], ["fullName", "Full name"], ["className", "Class"], ["gender", "Gender"], ["dateOfBirth", "Date of birth"], ["campus", "Campus"]].map(([key, name]) => ({ key, names: [name] }));
  for (const file of [await Sheets.writeXlsx([{ name: all.name, columns: all.columns, rows: all.rows }]), Sheets.writeCsv([all.columns, ...all.rows])]) { const [sheet] = await Sheets.read(file); assert.equal(actions(await check(owner, Sheets.match(sheet, fields).rows, { update: true })), "same,same,same"); }
});

test("downloads of scores, attendance and money agree with the pages, term by term", async () => {
  const ada = (await byNumber())["U/001"], maths = (await core.addSubject(owner, S, { name: "Mathematics" })).id; await core.setClassSubjects(owner, S, ada.classId, { subjects: [{ subjectId: maths, teacherId: teacher.id }] });
  const academics = createAcademics(tenancy, { now: () => (clock += 1000) }), parts = await academics.setComponents(owner, S, { components: [{ name: "Test", maxScore: 40 }, { name: "Exam", maxScore: 60 }] });
  await academics.saveScores(teacher, S, { classId: ada.classId, subjectId: maths, entries: [{ studentId: ada.id, componentId: parts[0].id, score: 31.5 }] });
  await f.attendance.save(owner, S, { classId: ada.classId, date: "2026-10-05", marks: [{ studentId: ada.id, status: "late" }] });
  await f.finance.addItem(owner, S, { name: "Tuition", amount: "50000" }); await f.finance.issue(owner, S, { classId: ada.classId }); const bill = (await f.finance.invoices(owner, S, {})).invoices.find(i => i.studentId === ada.id); await f.finance.pay(owner, S, bill.id, { amount: "20000.50", method: "cash", paidOn: "2026-10-05", requestKey: "pay-000001" });
  assert.deepEqual((await everything(owner, "scores")).rows, [["U/001", "Ada Obi", "SS2 Blue", "Mathematics", "Test", 31.5, 40, "not final"]]); assert.deepEqual((await everything(owner, "attendance")).rows, [["U/001", "Ada Obi", "SS2 Blue", 1, 0, 1, 0, 0]]);
  const mine = (await everything(bursar, "invoices")).rows.find(r => r[1] === "U/001"); assert.deepEqual(mine.slice(1, 7), ["U/001", "Ada Obi", "SS2 Blue", 50000, 20000.5, 29999.5]); assert.equal(mine[9], "part-paid"); assert.deepEqual((await everything(bursar, "payments")).rows.map(r => [r[4], r[5], r[8], r[9]]), [[20000.5, 20000.5, "2026-10-05", "recorded"]]);
  assert.ok((await everything(owner, "classes")).rows.some(r => r[0] === "SS2 Blue" && r[3] === "Mathematics" && r[4] === "u-teacher")); for (const id of ["guardians", "applications"]) assert.deepEqual((await everything(owner, id)).rows, []);
  const other = await core.addTerm(owner, S, { sessionId: (await core.overview(owner, S)).sessions[0].id, number: 2 }); for (const id of ["scores", "attendance", "invoices", "payments"]) assert.equal((await everything(owner, id, { termId: other.id })).rows.length, 0); await assert.rejects(f.bulk.download(owner, S, "scores", { termId: "nope" }), status(404));
  await f.access.setModule(owner, S, "finance", { enabled: false }); await assert.rejects(f.bulk.download(owner, S, "payments"), status(403)); await f.access.setModule(owner, S, "finance", { enabled: true });
  const log = (await f.access.activity(owner, S, {})).entries.map(e => e.action); for (const action of ["data.download"]) assert.ok(log.includes(action));
});

test("a full list: 2,000 students in one go, downloaded whole, page by page", async () => {
  const rows = Array.from({ length: 2000 }, (_, i) => ({ line: i + 2, admissionNo: "B/" + String(i).padStart(4, "0"), fullName: "Bulk Student " + i, className: "SS2 Blue", gender: i % 2 ? "F" : "M" }));
  const report = await check(owner, rows); assert.equal(report.counts.add, 2000); await f.bulk.students(owner, S, { rows, mark: report.mark });
  const more = rows.map(r => ({ ...r, admissionNo: "C" + r.admissionNo.slice(1), className: "" })), third = more.map(r => ({ ...r, admissionNo: "D" + r.admissionNo.slice(1) })); await save(owner, more); await save(owner, third);
  const first = await f.bulk.download(owner, S, "students"); assert.equal(first.rows.length, 5000); assert.ok(first.next); const all = await everything(owner, "students"); assert.equal(all.rows.length, 6003); assert.equal(new Set(all.rows.map(r => r[0])).size, 6003);
});
