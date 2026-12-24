// Search across a school. The heart of it: for everybody and every record, finding it by search and being able to open it on its own page
// are the same thing, so search can't become a way round a permission.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createAcademics } from "../server/academics.mjs";
import { createGuardians } from "../server/guardians.mjs";
import { createSchoolFeatures } from "../server/school-routes.mjs";
import { STARTERS } from "../server/documents.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const who = id => ({ id: "u-" + id, email: "u-" + id + "@example.com" });
const owner = who("owner"), registrar = who("registrar"), northRegistrar = who("north-registrar"), principal = who("principal"), bursar = who("bursar"), northBursar = who("north-bursar"), teacher = who("teacher"), idle = who("idle"), rival = who("rival"), pupil = who("pupil");
const STAFF = [owner, registrar, northRegistrar, principal, bursar, northBursar, teacher, idle];
let tenancy, core, f, guardians, S, R, north, main, block, clock = Date.UTC(2026, 9, 5, 9);
const status = code => error => { assert.equal(error.status, code, error.message); return true; };
const search = async (user, q, school = S) => (await f.finder.search(user, school, { q })).groups;
const found = async (user, q, kind) => (await search(user, q)).find(g => g.kind === kind)?.results ?? [];
const names = async (user, q, kind) => (await found(user, q, kind)).map(r => r.title).sort();
const tries = async work => { try { return await work(); } catch (error) { assert.ok([403, 404].includes(error.status), error.message); return null; } };

before(async () => {
  const { db } = await migratedDatabase({ users: [...STAFF, rival, pupil].map(u => u.id) }), now = () => (clock += 1000);
  tenancy = createTenancy(db, { now }); core = createSchoolCore(tenancy, { now }); const academics = createAcademics(tenancy, { now }); guardians = createGuardians(tenancy, academics, { now });
  f = createSchoolFeatures(tenancy, { guardians, academics, now }).services;
  S = (await tenancy.createSchool(owner, { name: "Unity", slug: "unity" })).id; R = (await tenancy.createSchool(rival, { name: "Rival", slug: "rival" })).id;
  const session = await core.addSession(owner, S, { name: "2026/2027" }), term = await core.addTerm(owner, S, { sessionId: session.id, number: 1 }); await core.setCurrentTerm(owner, S, term.id);
  north = await f.access.saveCampus(owner, S, "", { name: "North" });
  for (const [user, input] of [[registrar, { roleId: "registrar" }], [northRegistrar, { roleId: "registrar", campusId: north.id }], [principal, { roleId: "principal" }], [bursar, { roleId: "bursar" }], [northBursar, { roleId: "bursar", campusId: north.id }], [teacher, {}], [idle, {}]]) {
    const { token } = await core.invite(owner, S, { email: user.email, role: "teacher", ...input }); await core.acceptInvite(user, { token });
  }
  await f.portal.saveStaff(owner, S, teacher.id, { fullName: "Zed Teacher", jobTitle: "Zed keeper", startedOn: "2024-09-02" }); await f.portal.saveStaff(owner, S, idle.id, { fullName: "Zed Idle", startedOn: "2024-09-02", jobTitle: "Clerk", employmentStatus: "suspended" });
  main = await core.addClass(owner, S, { name: "Zed Main", level: "SS3" }); block = await core.addClass(owner, S, { name: "Zed North", level: "SS1", campusId: north.id });
  const maths = await core.addSubject(owner, S, { name: "Mathematics" }); await core.setClassSubjects(owner, S, main.id, { subjects: [{ subjectId: maths.id, teacherId: teacher.id }] });
  const { students } = await core.addStudents(owner, S, { students: [{ admissionNo: "Z/1", fullName: "Zed Ada", classId: main.id }, { admissionNo: "Z/2", fullName: "Zed Ben", classId: block.id }, { admissionNo: "Z/3", fullName: "Zed Gone", classId: main.id }] }); await core.updateStudent(owner, S, students[2].id, { status: "left" });
  for (const [i, s] of students.slice(0, 2).entries()) await guardians.addGuardian(owner, S, { fullName: "Zed Parent " + i, email: "zed" + i + "@example.com", children: [{ studentId: s.id, relationship: "mother" }] });
  await f.portal.linkStudent(pupil, { code: (await f.portal.issueCode(owner, S, students[0].id)).code });
  await f.finance.addItem(owner, S, { name: "Tuition", amount: "50000" }); for (const c of [main, block]) await f.finance.issue(owner, S, { classId: c.id });
  const letter = await f.documents.saveTemplate(owner, S, "", STARTERS.find(s => s.name === "Confirmation of enrolment")), staff = await f.documents.saveTemplate(owner, S, "", STARTERS.find(s => s.name === "Confirmation of employment"));
  for (const s of students.slice(0, 2)) { await f.documents.issue(owner, S, { kind: "letter", templateId: letter.id, personIds: [s.id] }); await f.documents.issue(owner, S, { kind: "statement", personIds: [s.id] }); }
  await f.documents.issue(owner, S, { kind: "letter", templateId: staff.id, personIds: [teacher.id] });
  await f.admissions.saveForm(owner, S, { isOpen: true, levels: ["SS1"], numberPrefix: "Z/", intro: "" });
  await f.admissions.apply("unity", { fullName: "Zed Applicant", gender: "M", dateOfBirth: "2012-03-04", level: "SS1", guardianName: "Mr Zed", guardianEmail: "a@example.com", guardianPhone: "0803 000 0000", relationship: "father", consent: true });
  await f.access.setModule(owner, S, "programmes", { enabled: true }); await f.programmes.saveProgramme(owner, S, "", { name: "Zed Science", code: "zsc", award: "B.Sc.", levels: ["100L"] }); await f.programmes.saveCourse(owner, S, "", { code: "ZED 101", title: "Zed Basics", units: 3 });
});

test("what a person finds is what they can open on its own page, for every person and every kind", async () => {
  const everything = await search(owner, "zed"); assert.deepEqual(everything.map(g => g.kind), ["student", "staff", "guardian", "application", "class", "programme", "course", "invoice", "document"]); assert.equal(everything.flatMap(g => g.results).length, 3 + 2 + 2 + 1 + 2 + 1 + 1 + 2 + 5);
  const open = {
    student: async (u, r) => (await core.listStudents(u, S, { status: "all" })).find(s => s.id === r.id && (s.status === "active" || r.page === "students")), staff: async (u, r) => (await f.portal.directory(u, S)).staff.find(p => p.userId === r.id && /zed/i.test(p.name + p.jobTitle)),
    guardian: async (u, r) => (await guardians.listGuardians(u, S)).find(g => g.id === r.id), application: async (u, r) => (await f.admissions.list(u, S, { q: r.find })).applications.find(a => a.id === r.id),
    class: async (u, r) => (await core.overview(u, S)).classes.find(c => c.id === r.id), programme: (u, r) => f.programmes.getProgramme(u, S, r.id), course: async (u, r) => (await f.programmes.catalogue(u, S)).courses.find(c => c.id === r.id),
    invoice: (u, r) => f.finance.getInvoice(u, S, r.id), document: (u, r) => f.documents.get(u, S, r.id)
  };
  let hidden = 0;
  for (const user of STAFF.filter(u => u !== idle)) {
    const mine = await search(user, "zed"), got = new Set(mine.flatMap(g => g.results.map(r => g.kind + r.id)));
    for (const { kind, results } of mine) for (const r of results) assert.ok(await open[kind](user, r), user.id + " finds a " + kind + " they can't open: " + r.title);
    // Staff files are private: without staff access a colleague is listed, and found, by their sign-in name (u-teacher), not the name on file.
    for (const { kind, results } of everything) for (const r of results) if (!got.has(kind + r.id)) { hidden++; const seen = await tries(() => open[kind](user, { ...r, page: kind === "student" ? "roll" : r.page })); if (kind !== "programme") assert.ok(!seen, user.id + " can open but not find a " + kind + ": " + r.title); }
  }
  assert.ok(hidden > 25, "roles hide something: " + hidden);
});

test("each role finds its own records only", async () => {
  assert.deepEqual(await names(teacher, "zed", "student"), ["Zed Ada"]); assert.equal((await found(teacher, "zed", "student"))[0].page, "roll"); assert.deepEqual((await search(teacher, "zed")).map(g => g.kind), ["student", "staff", "class", "course"]);
  assert.deepEqual(await names(northRegistrar, "zed", "student"), ["Zed Ben"]); assert.deepEqual(await names(northRegistrar, "zed", "class"), ["Zed North"]); assert.deepEqual((await found(northRegistrar, "zed", "guardian")).map(g => g.about), ["for Zed Ben"]);
  assert.equal((await found(bursar, "zed", "invoice")).length, 2); assert.equal((await found(northBursar, "zed", "invoice")).length, 1); assert.deepEqual(await found(registrar, "zed", "invoice"), []); assert.deepEqual(await found(teacher, "zed", "document"), []);
  assert.deepEqual([...new Set(await names(bursar, "zed", "document"))], ["Statement of account"]); assert.ok(!(await names(principal, "zed", "document")).includes("Statement of account"));
  assert.deepEqual(await names(teacher, "zed", "staff"), ["Zed Teacher"], "someone locked out isn't in a teacher's directory"); assert.equal((await found(owner, "zed idle", "staff"))[0].about, "Clerk · locked out");
});

test("outsiders, students and another school get nothing", async () => {
  await assert.rejects(search(rival, "zed"), status(403)); await assert.rejects(search(pupil, "zed"), status(403)); await assert.rejects(search(idle, "zed"), status(403), "suspended staff");
  assert.deepEqual(await search(rival, "zed", R), []);
});

test("a switched-off part of the school isn't searched", async () => {
  await f.access.setModule(owner, S, "finance", { enabled: false }); await f.access.setModule(owner, S, "programmes", { enabled: false }); await f.access.setModule(owner, S, "admissions", { enabled: false });
  const kinds = (await search(owner, "zed")).map(g => g.kind); for (const k of ["invoice", "programme", "course", "application"]) assert.ok(!kinds.includes(k), k); assert.ok(!(await names(owner, "zed", "document")).includes("Statement of account"));
  for (const m of ["finance", "programmes", "admissions"]) await f.access.setModule(owner, S, m, { enabled: true });
});

test("numbers, several words in any order, short words and odd characters", async () => {
  assert.equal((await found(owner, "z/1", "student"))[0].title, "Zed Ada"); assert.deepEqual(await names(owner, "ada zed", "student"), ["Zed Ada"]); assert.equal((await found(owner, "Z/3", "student"))[0].about, "Z/3 · Zed Main · left");
  const [bill] = await found(owner, "zed ada", "invoice"); const { payment } = await f.finance.pay(owner, S, bill.id, { amount: "2000", method: "cash", paidOn: "2026-10-05", requestKey: "k-1234567890123456" }); assert.deepEqual((await found(owner, payment.receipt.toLowerCase(), "invoice")).map(i => i.id), [bill.id]);
  for (const q of ["", "z", "%", "%%", "__", "\\\\", "' OR 1=1 --"]) assert.deepEqual(await search(owner, q), [], q); assert.deepEqual(await search(owner, { evil: 1 }), []);
});

test("long lists stop at six and say there is more", async () => {
  await core.addStudents(owner, S, { students: Array.from({ length: 9 }, (_, i) => ({ admissionNo: "Q/" + i, fullName: "Quin " + i, classId: main.id })) });
  const [group] = await search(owner, "quin"); assert.equal(group.results.length, 6); assert.equal(group.more, true); assert.equal((await search(owner, "quin 3"))[0].more, false);
});
