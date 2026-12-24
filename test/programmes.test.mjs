// Programmes, courses, registration, course results and academic settings (migration 016): a university, a polytechnic
// and a primary school are each set up from nothing, then the rules are tried through the services and in raw SQL.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createAcademics } from "../server/academics.mjs";
import { createGuardians, CONSENT_VERSION } from "../server/guardians.mjs";
import { createSchoolFeatures } from "../server/school-routes.mjs";
import { awardFor, defaultAwards, defaultBands, checkBands, transcript } from "../server/results-calc.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const who = id => ({ id: "u-" + id, email: "u-" + id + "@example.com" });
const vc = who("vc"), rector = who("rector"), head = who("head"), registrar = who("registrar"), lecturer = who("lecturer"), other = who("other"), csHead = who("cs-head"), csRegistrar = who("cs-registrar"), bursar = who("bursar"), ada = who("ada"), bola = who("bola"), mum = who("mum");
let pg, tenancy, core, academics, guardians, f, p, uni, ids;
const raw = (user, query, schoolId = uni.id, more = {}) => tenancy.withContext({ userId: user.id, schoolId, ...more }, async tx => (await tx.execute(query)).rows);
const status = code => error => { assert.equal(error.status, code, error.message); return true; };
const blocked = error => /row-level security|permission denied/.test(error.cause?.message ?? error.message);
async function join(owner, school, user, input = {}) {
  const { token } = await core.invite(owner, school.id, { email: user.email, role: "teacher", ...input });
  await core.acceptInvite(user, { token });
}
async function institution(owner, name, slug, kind) {
  const school = await tenancy.createSchool(owner, { name, slug });
  await f.access.saveSettings(owner, school.id, { name, kind });
  const session = await core.addSession(owner, school.id, { name: "2026/2027" });
  const terms = [];
  for (const number of [1, 2]) terms.push(await core.addTerm(owner, school.id, { sessionId: session.id, number }));
  await core.setCurrentTerm(owner, school.id, terms[0].id);
  return { ...school, session, terms };
}
const course = (code, units, departmentId = null, title = code + " course") => p.saveCourse(vc, uni.id, "", { code, title, units, departmentId });
const enter = async (user, offeringId, marks) => p.saveScores(user, uni.id, offeringId, { entries: Object.entries(marks).flatMap(([studentId, [ca, exam]]) => [{ studentId, componentId: ids.ca, score: ca }, { studentId, componentId: ids.exam, score: exam }]) });

before(async () => {
  let db; ({ db, pg } = await migratedDatabase({ users: [vc, rector, head, registrar, lecturer, other, csHead, csRegistrar, bursar, ada, bola, mum].map(u => u.id) }));
  tenancy = createTenancy(db); core = createSchoolCore(tenancy); academics = createAcademics(tenancy); guardians = createGuardians(tenancy, academics);
  f = createSchoolFeatures(tenancy, { guardians, academics }).services; p = f.programmes;

  uni = await institution(vc, "Lakeside University", "lakeside", "university");
  const S = uni.id, science = await f.access.saveDepartment(vc, S, "", { name: "Faculty of Science", kind: "faculty" });
  const cs = await f.access.saveDepartment(vc, S, "", { name: "Computer Science", parentId: science.id }), maths = await f.access.saveDepartment(vc, S, "", { name: "Mathematics", parentId: science.id });
  const { [0]: ca, [1]: exam } = await academics.setComponents(vc, S, { components: [{ name: "CA", maxScore: 30 }, { name: "Exam", maxScore: 70 }] });
  ids = { cs: cs.id, maths: maths.id, ca: ca.id, exam: exam.id, first: uni.terms[0].id, second: uni.terms[1].id };
  await join(vc, uni, registrar, { roleId: "registrar" }); await join(vc, uni, lecturer); await join(vc, uni, other); await join(vc, uni, csHead, { roleId: "hod", departmentId: cs.id }); await join(vc, uni, bursar, { roleId: "bursar" });
  await join(vc, uni, csRegistrar, { roleId: "registrar", departmentId: cs.id });
  for (const [key, code, units, dept] of [["csc101", "CSC 101", 3, cs.id], ["csc102", "CSC 102", 2, cs.id], ["mth101", "MTH 101", 4, maths.id], ["gst101", "GST 101", 1, null], ["csc201", "CSC 201", 3, cs.id]]) ids[key] = (await course(code, units, dept)).id;
  ids.bsc = (await p.saveProgramme(vc, S, "", { name: "Computer Science", code: "csc", award: "B.Sc.", levels: ["100L", "200L", "300L", "400L"], departmentId: cs.id, minUnits: 6, maxUnits: 9 })).id;
  for (const [key, level, termNumber, compulsory] of [["csc101", "100L", 1, true], ["mth101", "100L", 1, true], ["gst101", "100L", 1, false], ["csc102", "100L", 2, true], ["csc201", "200L", 1, true]]) await p.planCourse(vc, S, ids.bsc, { courseId: ids[key], level, termNumber, compulsory });
  const { students } = await core.addStudents(vc, S, { students: [{ admissionNo: "U/1", fullName: "Ada Obi" }, { admissionNo: "U/2", fullName: "Bola Ade" }, { admissionNo: "U/3", fullName: "Chidi Eze" }] });
  [ids.ada, ids.bola, ids.chidi] = ["Ada Obi", "Bola Ade", "Chidi Eze"].map(n => students.find(s => s.fullName === n).id);
  for (const [user, id] of [[ada, ids.ada], [bola, ids.bola]]) await f.portal.linkStudent(user, { code: (await f.portal.issueCode(vc, S, id)).code });
  await p.place(registrar, S, ids.bsc, { studentIds: [ids.ada, ids.bola, ids.chidi], level: "100L" });
});

test("CGPA arithmetic: units, repeats, carried courses and award classes", () => {
  const r = (courseId, termId, units, points) => ({ courseId, termId, units, points });
  const list = [r("a", "t1", 3, 5), r("b", "t1", 4, 0), r("c", "t2", 2, 4), r("b", "t2", 4, 3)];
  const all = transcript(list);
  assert.deepEqual(all.terms.map(t => [t.gpa, t.cgpa, t.units, t.passedUnits]), [[2.14, 2.14, 7, 3], [3.33, 2.69, 6, 6]]);
  assert.equal(all.cgpa, 2.69); assert.equal(all.passedUnits, 9); assert.deepEqual(all.passed.sort(), ["a", "b", "c"]);
  assert.equal(transcript(list, "latest").cgpa, 3.89, "the failed attempt no longer counts");
  assert.equal(transcript([...list, r("a", "t3", 3, 1)], "latest").cgpa, 2.56); assert.equal(transcript([...list, r("a", "t3", 3, 1)], "best").cgpa, 3.89);
  assert.equal(transcript([]).cgpa, null); assert.equal(transcript([r("z", "t1", 0, 5)]).cgpa, null, "a course with no units has no average");
  for (const kind of ["university", "polytechnic", "college_of_education"]) { assert.deepEqual(checkBands(defaultBands(kind)), []); assert.ok(defaultBands(kind).every(b => b.points >= 0)); }
  assert.equal(awardFor(4.5, defaultAwards("university")), "First class"); assert.equal(awardFor(4.49, defaultAwards("university")), "Second class upper"); assert.equal(awardFor(0.5, defaultAwards("university")), ""); assert.equal(awardFor(3.5, defaultAwards("polytechnic")), "Distinction");
  assert.equal(defaultBands("secondary")[0].grade, "A1", "schools keep the WAEC-style grades");
});

test("a university: courses opened, students register, marks, publishing, GPA, a carry-over and the CGPA", async () => {
  const S = uni.id, info = await core.overview(vc, S);
  assert.equal(info.currentTerm.name, "First semester"); assert.deepEqual(info.termNames, ["First semester", "Second semester", "Third semester"]); assert.ok(!info.modulesOff.includes("programmes"));
  assert.equal((await p.openOffering(vc, S, { planned: true })).opened, 4, "every first-semester course on a programme");
  assert.equal((await p.openOffering(vc, S, { planned: true })).opened, 0, "and only once");
  const running = Object.fromEntries((await p.offerings(vc, S)).offerings.map(o => [o.code, o.id]));
  ids.o = running;
  await p.setLecturer(vc, S, running["CSC 101"], { lecturerId: lecturer.id });

  // The window is shut, then open. A student sees only their level, and can't go over the limit.
  assert.equal((await f.portal.selfCourses(ada, ids.ada)).registration.open, false);
  await assert.rejects(f.portal.chooseCourses(ada, ids.ada, { offeringIds: [running["CSC 101"]] }), status(409));
  await assert.rejects(raw(ada, sql`INSERT INTO gradepath.course_registrations(school_id, offering_id, student_id, registered_at) VALUES (${S}, ${running["CSC 101"]}, ${ids.ada}, 0)`, S, { portal: true }), blocked, "the database refuses too");
  await p.saveWindow(registrar, S, { opensOn: "2020-01-01", closesOn: "2099-12-31" });
  const mine = await f.portal.selfCourses(ada, ids.ada);
  assert.deepEqual(mine.registration.courses.map(c => c.code), ["CSC 101", "GST 101", "MTH 101"], "not the 200 level course");
  await assert.rejects(f.portal.chooseCourses(ada, ids.ada, { offeringIds: [running["CSC 201"]] }), status(400));
  assert.deepEqual(await f.portal.chooseCourses(ada, ids.ada, { offeringIds: [running["GST 101"]] }), { units: 1, belowMinimum: 6 });
  assert.deepEqual(await f.portal.chooseCourses(ada, ids.ada, { offeringIds: [running["CSC 101"], running["MTH 101"]] }), { units: 7, belowMinimum: null });
  assert.deepEqual((await f.portal.selfCourses(ada, ids.ada)).registration.courses.filter(c => c.registered).map(c => c.code), ["CSC 101", "MTH 101"], "GST 101 was dropped");
  await assert.rejects(p.registerFor(vc, S, running["CSC 201"], { studentIds: [ids.ada] }), error => status(409)(error) && /10 units.*at most 9/.test(error.message));
  assert.deepEqual(await p.registerLevel(registrar, S, ids.bsc, { level: "100L" }), { students: 3, registered: 4 }, "Ada already had both");

  // Marks: the course's own lecturer, or someone with results.enter.
  await enter(lecturer, running["CSC 101"], { [ids.ada]: [25, 50], [ids.bola]: [10, 20], [ids.chidi]: [20, 42.5] });
  await enter(vc, running["MTH 101"], { [ids.ada]: [20, 41], [ids.bola]: [20, 30] });
  await assert.rejects(enter(lecturer, running["CSC 101"], { [ids.ada]: [31, 0] }), status(400));
  await assert.rejects(enter(other, running["CSC 101"], { [ids.ada]: [1, 1] }), status(403)); await assert.rejects(p.sheet(other, S, running["CSC 101"]), status(403));
  assert.equal((await f.portal.selfCourses(ada, ids.ada)).cgpa, null, "nothing shows before publishing");
  assert.deepEqual(await raw(ada, sql`SELECT * FROM gradepath.course_scores`, S, { portal: true }), []);

  await assert.rejects(p.setStatus(lecturer, S, running["CSC 101"], { status: "published" }), status(403), "a lecturer can't publish");
  assert.equal((await p.setStatus(vc, S, running["CSC 101"], { status: "published" })).students, 3);
  await assert.rejects(p.setStatus(vc, S, running["MTH 101"], { status: "published" }), error => status(409)(error) && /1 student has no marks/.test(error.message));
  assert.equal((await p.offerings(vc, S)).offerings.find(o => o.code === "MTH 101").status, "open", "a refused publish changes nothing");
  await p.setStatus(vc, S, running["MTH 101"], { status: "published", missing: "fail" });

  const a = await f.portal.selfCourses(ada, ids.ada); // CSC 101: 75 A 5 x 3 units; MTH 101: 61 B 4 x 4 units
  assert.equal(a.cgpa, 4.43); assert.equal(a.award, "Second class upper"); assert.equal(a.scale, 5); assert.equal(a.passedUnits, 7);
  const b = await f.portal.selfCourses(bola, ids.bola); // CSC 101: 30 F; MTH 101: 50 C 3 x 4
  assert.equal(b.cgpa, 1.71); assert.deepEqual(b.outstanding.map(c => c.code), ["CSC 101"], "a failed compulsory course is owed");
  const notices = await tenancy.withContext({ userId: ada.id }, async tx => (await tx.execute(sql`SELECT title FROM gradepath.notifications WHERE kind = 'results' ORDER BY title`)).rows);
  assert.deepEqual(notices.map(n => n.title), ["CSC 101 results are ready", "MTH 101 results are ready"]);

  // Next year: the failed course comes back as a carry-over, and the CGPA follows the school's rule for repeats.
  const next = await core.addSession(vc, S, { name: "2027/2028" }), term = await core.addTerm(vc, S, { sessionId: next.id, number: 1 });
  await core.setCurrentTerm(vc, S, term.id);
  await p.advance(registrar, S, ids.bsc, { studentIds: [ids.ada, ids.bola], level: "200L" });
  await p.openOffering(vc, S, { planned: true }); await p.saveWindow(registrar, S, { opensOn: "2020-01-01", closesOn: "2099-12-31" });
  const again = (await f.portal.selfCourses(bola, ids.bola)).registration.courses;
  assert.deepEqual(again.filter(c => c.compulsory).map(c => [c.code, c.carryOver]), [["CSC 101", true], ["CSC 201", false]]);
  assert.ok(!(await f.portal.selfCourses(ada, ids.ada)).registration.courses.some(c => c.code === "CSC 101"), "a course already passed isn't offered again");
  await f.portal.chooseCourses(bola, ids.bola, { offeringIds: [again[0].offeringId] });
  await enter(vc, again[0].offeringId, { [ids.bola]: [30, 40] }); await p.setStatus(vc, S, again[0].offeringId, { status: "published" });
  assert.equal((await p.studentRecord(vc, S, ids.bola)).cgpa, 2.7, "every attempt counts by default: 27 points over 10 units");
  await p.saveSettings(vc, S, { repeatRule: "latest" });
  const record = await p.studentRecord(vc, S, ids.bola);
  assert.equal(record.cgpa, 3.86); assert.deepEqual(record.outstanding.map(c => c.code), ["CSC 102"], "never taken at 100 level"); assert.deepEqual(record.terms.map(t => t.name), ["First semester, 2026/2027", "First semester, 2027/2028"]);
  await p.saveSettings(vc, S, {}); await core.setCurrentTerm(vc, S, ids.first);
});

test("published results stand still: a new grading scale, new units and late marks don't change them", async () => {
  const S = uni.id, id = ids.o["CSC 101"], before = (await p.studentRecord(vc, S, ids.ada)).terms;
  await academics.setBands(vc, S, { bands: [{ grade: "A", minScore: 90, points: 5, remark: "" }, { grade: "F", minScore: 0, points: 0, remark: "" }] });
  await p.saveCourse(vc, S, ids.csc101, { code: "CSC 101", title: "Introduction", units: 6, departmentId: ids.cs });
  assert.deepEqual((await p.studentRecord(vc, S, ids.ada)).terms.map(t => t.gpa), before.map(t => t.gpa));
  await assert.rejects(enter(lecturer, id, { [ids.ada]: [1, 1] }), status(409)); await assert.rejects(p.registerFor(vc, S, id, { studentIds: [ids.ada], remove: true }), status(409));
  for (const query of [sql`UPDATE gradepath.course_scores SET score = 1 WHERE offering_id = ${id}`, sql`DELETE FROM gradepath.course_scores WHERE offering_id = ${id}`, sql`UPDATE gradepath.course_registrations SET dropped_at = 1 WHERE offering_id = ${id}`, sql`DELETE FROM gradepath.course_results WHERE offering_id = ${id}`])
    await assert.rejects(raw(vc, query), error => (error.code ?? error.cause?.code) === "55000", "even the owner, in SQL");
  await assert.rejects(raw(vc, sql`UPDATE gradepath.course_results SET total = 100`), blocked, "a result is never edited");
  await assert.rejects(p.setStatus(vc, S, id, { status: "locked" }), status(409));

  await p.setStatus(vc, S, id, { status: "open" });
  assert.equal((await f.portal.selfCourses(ada, ids.ada)).terms[0].results.some(r => r.code === "CSC 101"), false, "reopening withdraws them");
  await academics.setBands(vc, S, { bands: [{ grade: "P", minScore: 0, remark: "" }] });
  await assert.rejects(p.setStatus(vc, S, id, { status: "published" }), error => status(400)(error) && /points/.test(error.message));
  await academics.setBands(vc, S, { bands: [] }); await p.saveCourse(vc, S, ids.csc101, { code: "CSC 101", title: "Introduction", units: 3, departmentId: ids.cs });
  await p.setStatus(vc, S, id, { status: "published" });
  assert.equal((await p.studentRecord(vc, S, ids.ada)).cgpa, 4.43);
});

test("who may do what: departments, lecturers, finance staff, students, parents and other schools", async () => {
  const S = uni.id;
  const refuse = async (work, message) => assert.rejects(work, error => { assert.equal(error.status, 403, message + ": " + error.message); return true; }, message);
  for (const user of [lecturer, bursar, csHead, registrar]) await refuse(p.saveCourse(user, S, "", { code: "XXX 1", title: "No", units: 1 }), "adding a course");
  for (const user of [lecturer, bursar, csHead]) { await refuse(p.place(user, S, ids.bsc, { studentIds: [ids.ada], level: "200L" }), "placing"); await refuse(p.saveSettings(user, S, {}), "settings"); }
  for (const user of [lecturer, bursar, registrar]) await refuse(p.studentRecord(user, S, ids.ada), "transcript");
  await refuse(p.saveCourse(rector, S, "", { code: "XXX 1", title: "No", units: 1 }), "another school's owner");
  // A head of department sees whole transcripts of their own programme's students, including courses other departments teach.
  assert.equal((await p.studentRecord(csHead, S, ids.ada)).cgpa, 4.43);
  await refuse(p.sheet(csHead, S, ids.o["MTH 101"]), "another department's marks");
  assert.equal((await p.sheet(csHead, S, ids.o["CSC 101"])).canEdit, false);
  // A registrar for one department works only with that department's courses.
  await refuse(p.registerFor(csRegistrar, S, ids.o["MTH 101"], { studentIds: [ids.chidi] }), "registering for another department's course");
  assert.equal((await p.registerFor(csRegistrar, S, ids.o["CSC 201"], { studentIds: [ids.chidi] })).changed, 1); await p.registerFor(csRegistrar, S, ids.o["CSC 201"], { studentIds: [ids.chidi], remove: true });

  // Straight SQL, as if the server had missed a check.
  for (const [user, query, name] of [
    [lecturer, sql`INSERT INTO gradepath.courses(id, school_id, code, title, units, created_at, updated_at) VALUES ('x', ${S}, 'XX', 'XX', 1, 0, 0)`, "course"],
    [lecturer, sql`INSERT INTO gradepath.course_scores(school_id, offering_id, student_id, component_id, score, updated_at) VALUES (${S}, ${ids.o["CSC 201"]}, ${ids.chidi}, ${ids.ca}, 1, 0)`, "another course's marks"],
    [registrar, sql`INSERT INTO gradepath.course_results(school_id, offering_id, student_id, total, grade, points, units, published_at) VALUES (${S}, ${ids.o["CSC 101"]}, ${ids.chidi}, 100, 'A', 5, 3, 0)`, "results"],
    [ada, sql`INSERT INTO gradepath.course_scores(school_id, offering_id, student_id, component_id, score, updated_at) VALUES (${S}, ${ids.o["CSC 201"]}, ${ids.ada}, ${ids.ca}, 30, 0)`, "a student's own marks"],
    [ada, sql`INSERT INTO gradepath.course_registrations(school_id, offering_id, student_id, registered_at) VALUES (${S}, ${ids.o["GST 101"]}, ${ids.bola}, 0)`, "someone else's registration"],
    [ada, sql`INSERT INTO gradepath.student_programmes(id, school_id, student_id, programme_id, level, started_at, updated_at) VALUES ('x', ${S}, ${ids.ada}, ${ids.bsc}, '400L', 0, 0)`, "a student's own level"]
  ]) await assert.rejects(raw(user, query), blocked, name);
  assert.deepEqual(await raw(registrar, sql`UPDATE gradepath.course_offerings SET status = 'published' RETURNING id`), [], "publishing");
  assert.deepEqual(await raw(ada, sql`UPDATE gradepath.student_programmes SET level = '400L' RETURNING id`, S, { portal: true }), []);
  assert.deepEqual((await raw(ada, sql`SELECT DISTINCT student_id FROM gradepath.course_results`, S, { portal: true })).map(r => r.student_id), [ids.ada], "a student reads only their own results");
  for (const table of ["programmes", "courses", "programme_courses", "student_programmes", "registration_windows", "course_offerings", "course_registrations", "course_scores", "course_results", "academic_settings"])
    assert.deepEqual(await raw(rector, sql`SELECT 1 FROM ${sql.raw("gradepath." + table)}`, "no-such-school"), [], table);
  assert.deepEqual(await raw(bursar, sql`SELECT 1 FROM gradepath.course_scores`), []); assert.deepEqual(await raw(bursar, sql`SELECT 1 FROM gradepath.course_results`), []);

  const { token } = await guardians.addGuardian(vc, S, { fullName: "Mrs Obi", email: mum.email, children: [{ studentId: ids.ada, relationship: "mother" }] });
  await guardians.acceptInvite(mum, { token, consent: true, consentVersion: CONSENT_VERSION });
  const child = await f.portal.childCourses(mum, ids.ada);
  assert.equal(child.cgpa, 4.43); assert.equal(child.registration.open, false, "a parent looks but doesn't choose");
  await assert.rejects(f.portal.childCourses(mum, ids.bola), error => [403, 404].includes(error.status));
  await f.access.setModule(vc, S, "programmes", { enabled: false });
  await refuse(p.catalogue(vc, S), "switched off"); await refuse(p.setStatus(vc, S, ids.o["CSC 101"], { status: "open" }), "switched off"); await refuse(f.portal.selfCourses(ada, ids.ada), "switched off");
  await f.access.setModule(vc, S, "programmes", { enabled: true });
  assert.equal((await f.portal.selfCourses(ada, ids.ada)).cgpa, 4.43, "back as it was");
});

test("programme and course details are checked", async () => {
  const S = uni.id, good = { name: "Physics", code: "PHY", levels: ["100L"] };
  for (const bad of [{ ...good, name: "" }, { ...good, code: "!" }, { ...good, levels: [] }, { ...good, minUnits: 9, maxUnits: 3 }, { ...good, departmentId: "nope" }]) await assert.rejects(p.saveProgramme(vc, S, "", bad), status(400));
  await assert.rejects(p.saveProgramme(vc, S, "", { ...good, code: "CSC" }), status(409)); await assert.rejects(course("CSC 101", 3), status(409)); await assert.rejects(course("AAA 1", 31), status(400)); await assert.rejects(course("AAA 1", ""), status(400));
  await assert.rejects(p.saveProgramme(vc, S, ids.bsc, { name: "Computer Science", code: "CSC", levels: ["200L"], departmentId: ids.cs }), error => status(409)(error) && /100L still has/.test(error.message));
  await assert.rejects(p.planCourse(vc, S, ids.bsc, { courseId: ids.csc101, level: "900L", termNumber: 1 }), status(400)); await assert.rejects(p.openOffering(vc, S, { courseId: ids.csc101 }), status(409));
  await assert.rejects(p.setLecturer(vc, S, ids.o["CSC 101"], { lecturerId: ada.id }), status(400), "a student can't be a lecturer");
  for (const bad of [{ termNames: ["Harmattan"] }, { termNames: ["A", "a", "B"] }, { repeatRule: "none" }, { awards: [{ name: "First", min: 11 }] }, { awards: [{ name: "A", min: 1 }, { name: "B", min: 1 }] }]) await assert.rejects(p.saveSettings(vc, S, bad), status(400));
  await assert.rejects(academics.setBands(vc, S, { bands: [{ grade: "A", minScore: 50, points: 5 }, { grade: "F", minScore: 0 }] }), status(400));
});

test("a polytechnic: its own 4-point grades, levels, awards and names", async () => {
  const poly = await institution(rector, "Riverside Polytechnic", "riverside", "polytechnic"), S = poly.id;
  await p.saveSettings(rector, S, { termNames: ["Harmattan", "Rain", "Summer"], headTitle: "Rector" });
  const info = await core.overview(rector, S);
  assert.equal(info.headTitle, "Rector"); assert.equal(info.currentTerm.name, "Harmattan"); assert.equal((await f.portal.dashboard(rector, S)).term, "Harmattan, 2026/2027");
  await academics.setComponents(rector, S, { components: [{ name: "Total", maxScore: 100 }] });
  const [{ id: total }] = (await academics.scheme(rector, S)).components, bands = (await academics.scheme(rector, S)).bands;
  assert.equal(bands[0].points, 4);
  const nd = await p.saveProgramme(rector, S, "", { name: "Accountancy", code: "ACC", award: "ND", levels: ["ND1", "ND2"] }), acc = await p.saveCourse(rector, S, "", { code: "ACC 111", title: "Accounting I", units: 4 });
  await p.planCourse(rector, S, nd.id, { courseId: acc.id, level: "ND1", termNumber: 1 });
  const { students: [s] } = await core.addStudents(rector, S, { admissionNo: "P/1", fullName: "Emeka Udo" });
  await p.place(rector, S, nd.id, { studentIds: [s.id], level: "ND1" }); const o = await p.openOffering(rector, S, { courseId: acc.id, lecturerId: rector.id });
  await p.registerLevel(rector, S, nd.id, { level: "ND1" }); await p.saveScores(rector, S, o.id, { entries: [{ studentId: s.id, componentId: total, score: 72 }] }); await p.setStatus(rector, S, o.id, { status: "published" });
  const record = await p.studentRecord(rector, S, s.id);
  assert.equal(record.cgpa, 3.5); assert.equal(record.award, "Distinction"); assert.equal(record.scale, 4); assert.equal(record.terms[0].name, "Harmattan, 2026/2027");
  await p.advance(rector, S, nd.id, { studentIds: [s.id], outcome: "completed" });
  assert.equal((await p.studentRecord(rector, S, s.id)).programme.completed, true);
});

test("a primary school: classes, subjects and report cards as before, with programmes out of the way", async () => {
  const school = await institution(head, "Hilltop Primary", "hilltop", "primary"), S = school.id;
  const info = await core.overview(head, S);
  assert.ok(info.modulesOff.includes("programmes")); assert.ok(!info.permissions.includes("programmes.manage")); assert.equal(info.currentTerm.name, "First term");
  await assert.rejects(p.catalogue(head, S), status(403));
  await p.saveSettings(head, S, { headTitle: "Head teacher" }); await academics.setComponents(head, S, { components: [{ name: "Exam", maxScore: 100 }] });
  const klass = await core.addClass(head, S, { name: "Primary 1", level: "PRY1" }), english = await core.addSubject(head, S, { name: "English" });
  await core.setClassSubjects(head, S, klass.id, { subjects: [{ subjectId: english.id }] });
  const { students: [s] } = await core.addStudents(head, S, { admissionNo: "K/1", fullName: "Zainab Musa", classId: klass.id }), [c] = (await academics.scheme(head, S)).components;
  await academics.saveScores(head, S, { classId: klass.id, subjectId: english.id, entries: [{ studentId: s.id, componentId: c.id, score: 76 }] });
  const card = await academics.reportCard(head, S, { studentId: s.id });
  assert.equal(card.subjects[0].grade, "A1"); assert.equal(card.term.name, "First term, 2026/2027"); assert.equal(card.headTitle, "Head teacher");
  // Any school can switch it on, for example for vocational courses.
  await f.access.setModule(head, S, "programmes", { enabled: true });
  assert.equal((await p.saveProgramme(head, S, "", { name: "Tailoring", code: "TLR", levels: ["Stage 1"] })).levels[0], "Stage 1");
});

test("someone who entered marks or payments can still close their account after they are frozen", async () => {
  const S = uni.id, klass = await core.addClass(vc, S, { name: "Prelim", level: "OTHER" }), subject = await core.addSubject(vc, S, { name: "Use of English" });
  await core.setClassSubjects(vc, S, klass.id, { subjects: [{ subjectId: subject.id, teacherId: lecturer.id }] });
  const { students: [s] } = await core.addStudents(vc, S, { admissionNo: "U/9", fullName: "Dayo Bello", classId: klass.id });
  await academics.saveScores(lecturer, S, { classId: klass.id, subjectId: subject.id, entries: [{ studentId: s.id, componentId: ids.ca, score: 20 }] });
  await academics.setLock(vc, S, { classId: klass.id, status: "published" });
  await f.finance.addItem(vc, S, { name: "Tuition", amount: "1000" }); await f.finance.issue(vc, S, { classId: klass.id });
  const [invoice] = (await f.finance.invoices(vc, S, {})).invoices, { payment } = await f.finance.pay(bursar, S, invoice.id, { amount: "50", method: "cash", requestKey: "gone-0001" });
  const { request } = await f.office.request(vc, S, { kind: "reversal", paymentId: payment.id, reason: "Typed twice" }); await f.office.decide(bursar, S, request.id, { decision: "approve" });
  await assert.rejects(raw(vc, sql`UPDATE gradepath.scores SET updated_by = NULL WHERE student_id = ${s.id}`), error => (error.code ?? error.cause?.code) === "55000", "but nobody can blank a name while the account exists");
  await assert.rejects(raw(vc, sql`UPDATE gradepath.fee_payments SET reversed_by = NULL WHERE id = ${payment.id}`), error => (error.code ?? error.cause?.code) === "23514");
  await pg.query("DELETE FROM gradepath.users WHERE id = $1", [bursar.id]);
  assert.deepEqual(await raw(vc, sql`SELECT reversed_by, reverse_reason FROM gradepath.fee_payments`), [{ reversed_by: null, reverse_reason: "Typed twice" }]);
  await pg.query("DELETE FROM gradepath.users WHERE id = $1", [lecturer.id]);
  assert.deepEqual(await raw(vc, sql`SELECT score::float AS score, updated_by FROM gradepath.scores WHERE student_id = ${s.id}`), [{ score: 20, updated_by: null }]);
  assert.equal((await p.studentRecord(vc, S, ids.ada)).cgpa, 4.43);
  assert.equal((await p.offerings(vc, S, { termId: ids.first })).offerings.find(o => o.code === "CSC 101").lecturerId, null);
});
