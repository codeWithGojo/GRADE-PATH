// The Trends page: figures from term to term, who may see which, and fees by programme.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createAcademics } from "../server/academics.mjs";
import { createGuardians } from "../server/guardians.mjs";
import { createSchoolFeatures } from "../server/school-routes.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const who = id => ({ id: "u-" + id, email: "u-" + id + "@example.com" });
const owner = who("owner"), bursar = who("bursar"), marker = who("marker"), north = who("north"), science = who("science"), teacher = who("teacher"), stranger = who("stranger");
let pg, core, academics, f, S, ids;
const direct = async (text, params = []) => { await pg.exec("RESET ROLE"); try { return (await pg.query(text, params)).rows; } finally { await pg.exec("SET ROLE gradepath_app"); } };
const see = (user, query) => f.trends.overTime(user, S, query);
const refused = code => error => { assert.equal(error.status, code, error.message); return true; };
/* Older terms are written straight in: the app only publishes after the approval steps, which have their own tests. */
const mark = (term, klass, student, component, score, subject = ids.maths) => direct("INSERT INTO gradepath.scores(school_id, term_id, class_id, subject_id, student_id, component_id, score, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, 0)", [S, term, klass, subject, student, component, score]);
const bill = (id, term, student, klass, campus, naira, at = 1000) => direct("INSERT INTO gradepath.invoices(id, school_id, number, term_id, student_id, class_id, campus_id, total_kobo, issued_at) VALUES ($1, $2, $1, $3, $4, $5, $6, $7, $8)", [id, S, term, student, klass, campus, naira * 100, at]);
const pay = (id, invoice, student, naira) => direct("INSERT INTO gradepath.fee_payments(id, school_id, invoice_id, student_id, receipt_number, amount_kobo, method, paid_on, request_key, recorded_at) VALUES ($1, $2, $3, $4, $1, $5, 'cash', '2026-01-01', 'request-' || $1, 0)", [id, S, invoice, student, naira * 100]);

before(async () => {
  let db; ({ db, pg } = await migratedDatabase({ users: [owner, bursar, marker, north, science, teacher, stranger].map(u => u.id) }));
  const tenancy = createTenancy(db); core = createSchoolCore(tenancy); academics = createAcademics(tenancy);
  f = createSchoolFeatures(tenancy, { guardians: createGuardians(tenancy, academics), academics }).services;
  S = (await tenancy.createSchool(owner, { name: "Unity College", slug: "unity" })).id;
  assert.deepEqual((await see(owner)).terms, [], "a new school has nothing to show, and no error");
  ids = { terms: {} };
  for (const name of ["2025/2026", "2026/2027"]) { const { id } = await core.addSession(owner, S, { name }); for (const number of [1, 2]) ids.terms[name.slice(2, 4) + "." + number] = (await core.addTerm(owner, S, { sessionId: id, number })).id; }
  await core.setCurrentTerm(owner, S, ids.terms["25.1"]);
  ids.main = (await direct("SELECT id FROM gradepath.campuses WHERE is_default"))[0].id; ids.north = (await f.access.saveCampus(owner, S, "", { name: "North" })).id; ids.dept = (await f.access.saveDepartment(owner, S, "", { name: "Science" })).id;
  ids.maths = (await core.addSubject(owner, S, { name: "Mathematics" })).id;
  for (const [key, name, campusId, departmentId] of [["gold", "SS1 Gold", ids.main, ids.dept], ["blue", "SS1 Blue", ids.north, null]]) { ids[key] = (await core.addClass(owner, S, { name, level: "SS1", campusId, departmentId })).id; await core.setClassSubjects(owner, S, ids[key], { subjects: [{ subjectId: ids.maths }] }); }
  for (const [key, classId] of [["ada", ids.gold], ["bola", ids.gold], ["chi", ids.blue]]) ids[key] = (await core.addStudents(owner, S, { admissionNo: key, fullName: key + " Obi", classId })).students[0].id;
  const join = async (user, input) => { const { token } = await core.invite(owner, S, { email: user.email, role: "teacher", ...input }); await core.acceptInvite(user, { token }); };
  await join(bursar, { roleId: "bursar" }); await join(teacher, {});
  const reader = (await f.access.saveRole(owner, S, "", { name: "Results reader", permissions: ["results.view"] })).id; await join(marker, { roleId: reader }); await join(science, { roleId: reader, departmentId: ids.dept });
  await join(north, { roleId: (await f.access.saveRole(owner, S, "", { name: "Campus lead", permissions: ["students.view", "results.view", "finance.report"] })).id, campusId: ids.north });

  // Last year: Test 40 and Exam 60. This year the school changed to Work 50 and Paper 50.
  const [oldTest, oldExam] = await academics.setComponents(owner, S, { components: [{ name: "Test", maxScore: 40 }, { name: "Exam", maxScore: 60 }] });
  const T = ids.terms; for (const [student, klass, a, b] of [[ids.ada, ids.gold, 30, 50], [ids.bola, ids.gold, 20, 20], [ids.chi, ids.blue, 10, 20]]) { await mark(T["25.1"], klass, student, oldTest.id, a); await mark(T["25.1"], klass, student, oldExam.id, b); }
  await core.setCurrentTerm(owner, S, T["26.1"]);
  const [work, paper] = await academics.setComponents(owner, S, { components: [{ name: "Work", maxScore: 50 }, { name: "Paper", maxScore: 50 }] });
  for (const id of [ids.ada, ids.bola, ids.chi]) await core.updateStudent(owner, S, id, { classId: id === ids.chi ? ids.blue : ids.gold });
  await mark(T["26.1"], ids.gold, ids.ada, work.id, 45); await mark(T["26.1"], ids.gold, ids.ada, paper.id, 45); await mark(T["26.1"], ids.gold, ids.bola, work.id, 50); // Bola has no Paper mark
  await mark(T["26.1"], ids.blue, ids.chi, work.id, 1); await mark(T["26.1"], ids.blue, ids.chi, paper.id, 1); // entered, not published
  for (const [term, klass, status] of [["25.1", ids.gold, "published"], ["25.1", ids.blue, "published"], ["26.1", ids.gold, "published"], ["26.1", ids.blue, "locked"]])
    await direct("INSERT INTO gradepath.result_locks(school_id, term_id, class_id, status, locked_at, published_at) VALUES ($1, $2, $3, $4, 1, $5)", [S, T[term], klass, status, status === "published" ? 1 : null]);

  for (const [n, term, day, klass, marks] of [[1, "25.1", "2025-10-01", ids.gold, { ada: "present", bola: "absent" }], [2, "25.1", "2025-10-01", ids.blue, { chi: "late" }], [3, "26.1", "2026-10-01", ids.gold, { ada: "present", bola: "present" }]]) {
    await direct("INSERT INTO gradepath.attendance_registers(id, school_id, class_id, term_id, day, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, 0, 0)", ["r" + n, S, klass, T[term], day]);
    for (const [name, status] of Object.entries(marks)) await direct("INSERT INTO gradepath.attendance_marks(school_id, register_id, student_id, status) VALUES ($1, $2, $3, $4)", [S, "r" + n, ids[name], status]);
  }
  await pg.exec("RESET ROLE; SET session_replication_role = replica"); // invoices without their lines, for these figures only
  await bill("i1", T["25.1"], ids.ada, ids.gold, ids.main, 1000); await bill("i2", T["25.1"], ids.chi, ids.blue, ids.north, 500); await bill("i3", T["26.1"], ids.ada, ids.gold, ids.main, 2000, 5000); await bill("i4", T["26.1"], ids.bola, ids.gold, ids.main, 700, 5000);
  await pay("p1", "i1", ids.ada, 1000); await pay("p2", "i3", ids.ada, 500); await pay("p3", "i3", ids.ada, 300);
  await direct("UPDATE gradepath.fee_payments SET reversed_at = 1, reverse_reason = 'Wrong student' WHERE id = 'p3'");
  await direct("INSERT INTO gradepath.finance_requests(id, school_id, campus_id, number, kind, title, reason, amount_kobo, payment_id, paid_on, method, requested_at, status, decided_at) VALUES ('q1', $1, $2, 'Q1', 'refund', 'Refund', 'Paid twice', 10000, 'p2', '2026-01-02', 'cash', 0, 'approved', 1)", [S, ids.main]);
  await pg.exec("RESET ROLE; SET session_replication_role = origin; SET ROLE gradepath_app");
});

const term = (d, key) => d.terms.find(t => t.id === ids.terms[key]);

test("each term adds up: attendance, published averages and fees", async () => {
  const d = await see(owner);
  assert.deepEqual(d.terms.map(t => t.session + "." + t.number), ["2025/2026.1", "2025/2026.2", "2026/2027.1"], "oldest first, and nothing after the current term");
  assert.equal(term(d, "25.1").attendance, 66.7); assert.equal(term(d, "26.1").attendance, 100); assert.equal(term(d, "25.2").attendance, null);
  assert.equal(term(d, "25.1").average, 50, "80, 40 and 30, under last year's assessments"); assert.equal(term(d, "25.1").assessed, 3); assert.equal(term(d, "25.1").leftOut, 0);
  assert.equal(term(d, "26.1").average, 90, "without the unfinished student and the unpublished class"); assert.equal(term(d, "26.1").assessed, 1);
  assert.deepEqual(term(d, "25.1").fees, { billed: 150_000, paid: 100_000, outstanding: 50_000, collected: 66.7 });
  assert.deepEqual(term(d, "26.1").fees, { billed: 270_000, paid: 40_000, outstanding: 230_000, collected: 14.8 }, "a reversed payment and a refund don't count");
  assert.equal(term(d, "25.2").fees, null); assert.deepEqual(d.years, [{ name: "2025/2026", students: 3 }, { name: "2026/2027", students: 3 }]); assert.deepEqual(d.programmes, []);
});

test("a class whose marks no longer add up is left out and counted as left out", async () => {
  const [{ id, max_score: max }] = await direct("SELECT a.id, a.max_score FROM gradepath.assessment_components a WHERE a.name = 'Exam'");
  await direct("UPDATE gradepath.assessment_components SET max_score = 70 WHERE id = $1", [id]);
  try { const t = term(await see(owner), "25.1"); assert.equal(t.average, null); assert.equal(t.leftOut, 2); }
  finally { await direct("UPDATE gradepath.assessment_components SET max_score = $2 WHERE id = $1", [id, max]); }
});

test("people see only the parts and places their role covers", async () => {
  const b = await see(bursar); assert.equal(b.sees.fees, true); assert.equal(b.sees.results, false); assert.ok(b.terms.every(t => t.average === null)); assert.equal(term(b, "26.1").fees.billed, 270_000);
  const m = await see(marker); assert.deepEqual(m.sees, { students: false, results: true, fees: false, attendance: false }); assert.equal(term(m, "25.1").average, 50); assert.equal(term(m, "25.1").fees, undefined); assert.equal(term(m, "25.1").attendance, null); assert.deepEqual(m.years, []);
  const n = await see(north); assert.deepEqual([term(n, "25.1").attendance, term(n, "25.1").average, term(n, "25.1").fees.billed, n.years[0].students], [100, 30, 50_000, 1]); assert.equal(term(n, "26.1").average, null, "locked isn't published");
  assert.deepEqual(n.campuses, []); await assert.rejects(see(north, { campusId: ids.main }), refused(403));
  const s = await see(science); assert.equal(term(s, "25.1").average, 60, "its own department's classes only"); assert.equal(s.sees.students, false);
  await assert.rejects(see(teacher), refused(403)); await assert.rejects(see(stranger), e => [403, 404].includes(e.status));
});

test("one campus at a time, and a switched-off part disappears", async () => {
  const d = await see(owner, { campusId: ids.north }); assert.equal(d.campuses.length, 2); assert.deepEqual([term(d, "25.1").average, term(d, "25.1").fees.billed, d.years[1].students], [30, 50_000, 1]);
  await assert.rejects(see(owner, { campusId: "made-up" }), refused(403));
  await f.access.setModule(owner, S, "attendance", { enabled: false }); const off = await see(owner); assert.equal(off.sees.attendance, false); assert.equal(term(off, "25.1").attendance, null); await f.access.setModule(owner, S, "attendance", { enabled: true });
});

test("fees count under the programme a student was on when billed", async () => {
  await f.access.setModule(owner, S, "programmes", { enabled: true });
  for (const [id, code] of [["law", "LAW"], ["med", "MED"]]) await direct("INSERT INTO gradepath.programmes(id, school_id, name, code, levels, created_at, updated_at) VALUES ($1, $2, $3, $3, ARRAY['100L'], 0, 0)", [id, S, code]);
  // Ada moved from Law to Medicine between the two bills, and back to Law after both. Bola has never been on one.
  await direct("INSERT INTO gradepath.student_programmes(id, school_id, student_id, programme_id, level, status, started_at, updated_at) VALUES ('a', $1, $2, 'law', '100L', 'withdrawn', 500, 3000), ('b', $1, $2, 'med', '100L', 'withdrawn', 3000, 9000), ('c', $1, $2, 'law', '100L', 'active', 9000, 9000)", [S, ids.ada]);
  const d = await see(owner), of = key => d.programmes.filter(p => p.termId === ids.terms[key]).map(p => [p.name, p.billed, p.paid]);
  assert.deepEqual(of("25.1"), [["LAW", 100_000, 100_000], ["No programme", 50_000, 0]]); assert.deepEqual(of("26.1"), [["MED", 200_000, 40_000], ["No programme", 70_000, 0]]);
  assert.deepEqual(term(d, "26.1").fees.billed, 270_000, "splitting doesn't change the total");
  const r = await f.finance.report(bursar, S, {}); assert.deepEqual(r.programmes, [{ name: "MED", invoices: 1, billed: 200_000, paid: 40_000, outstanding: 160_000 }, { name: "No programme", invoices: 1, billed: 70_000, paid: 0, outstanding: 70_000 }]); assert.equal(r.programmes.reduce((n, p) => n + p.paid, 0), r.paid);
});

test("published course results count beside class results, one average for each student", async () => {
  await direct("INSERT INTO gradepath.courses(id, school_id, code, title, units, created_at, updated_at) VALUES ('c1', $1, 'LAW 101', 'Law', 3, 0, 0), ('c2', $1, 'LAW 102', 'More law', 3, 0, 0)", [S]);
  await direct("SET session_replication_role = replica"); // publishing has its own rules and tests
  for (const [id, status] of [["c1", "published"], ["c2", "locked"]]) {
    await direct("INSERT INTO gradepath.course_offerings(id, school_id, course_id, term_id, campus_id, status, created_at, updated_at) VALUES ($1, $2, $1, $3, $4, 'open', 0, 0)", [id, S, ids.terms["26.1"], ids.main]);
    await direct("INSERT INTO gradepath.course_registrations(school_id, offering_id, student_id, registered_at) VALUES ($1, $2, $3, 0)", [S, id, ids.ada]);
    await direct("UPDATE gradepath.course_offerings SET status = $2 WHERE id = $1", [id, status]);
    if (status === "published") await direct("INSERT INTO gradepath.course_results(school_id, offering_id, student_id, total, grade, points, units, published_at) VALUES ($1, $2, $3, $4, 'A', 5, 3, 1)", [S, id, ids.ada, 70]);
  }
  await direct("SET session_replication_role = origin");
  const t = term(await see(owner), "26.1"); assert.equal(t.average, 80, "90 in class and 70 in the course; the unpublished course has no results yet"); assert.equal(t.assessed, 1);
  assert.equal((await see(owner)).years[1].students, 3, "a student in a class and a course is one student");
});
