// The Document Centre: what is printed comes from the school's records and never changes afterwards, each role issues and reads only what it
// should, nobody writes a document about themselves, and the database refuses the same things when the app is not asked.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createAcademics } from "../server/academics.mjs";
import { createGuardians, CONSENT_VERSION } from "../server/guardians.mjs";
import { createSchoolFeatures } from "../server/school-routes.mjs";
import { STARTERS, FIELDS } from "../server/documents.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const who = id => ({ id: "u-" + id, email: "u-" + id + "@example.com" });
const owner = who("owner"), registrar = who("registrar"), northRegistrar = who("north-registrar"), principal = who("principal"), bursar = who("bursar"), accountant = who("accountant"), teacher = who("teacher"), rival = who("rival"), pupil = who("pupil"), mum = who("mum"), other = who("other");
const STAFF = [owner, registrar, northRegistrar, principal, bursar, accountant, teacher];
let tenancy, core, f, D, guardians, north, S, R, ada, ben, cal, dan, term, klass, exam, maths, templates, clock = Date.UTC(2026, 9, 5, 9);
const status = (code, words) => error => { assert.equal(error.status, code, error.message); if (words) assert.match(error.message, words); return true; };
const issue = (user, kind, person, more = {}) => D.issue(user, S, { kind, personIds: [person].flat(), templateId: templates[kind]?.id, ...more });
const raw = (user, query, school = S) => tenancy.withContext({ userId: user.id, schoolId: school }, async tx => (await tx.execute(query)).rows);
const docs = async (user, q) => (await D.overview(user, S, q)).documents;
const refused = error => { assert.match(String(error.cause?.message || error.message), /row-level security|permission denied|wrong template/); return true; };

before(async () => {
  const { db } = await migratedDatabase({ users: [...STAFF, rival, pupil, mum, other].map(u => u.id) }), now = () => (clock += 1000);
  tenancy = createTenancy(db, { now }); core = createSchoolCore(tenancy, { now });
  const academics = createAcademics(tenancy, { now });
  guardians = createGuardians(tenancy, academics, { now });
  f = createSchoolFeatures(tenancy, { guardians, academics, now }).services; D = f.documents;
  S = (await tenancy.createSchool(owner, { name: "Unity College", slug: "unity" })).id; R = (await tenancy.createSchool(rival, { name: "Rival", slug: "rival" })).id;
  const session = await core.addSession(owner, S, { name: "2026/2027" }); term = await core.addTerm(owner, S, { sessionId: session.id, number: 1 }); await core.setCurrentTerm(owner, S, term.id);
  north = await f.access.saveCampus(owner, S, "", { name: "North" });
  for (const [user, input] of [[registrar, { roleId: "registrar" }], [northRegistrar, { roleId: "registrar", campusId: north.id }], [principal, { roleId: "principal" }], [bursar, { roleId: "bursar" }], [accountant, { roleId: "accountant" }], [teacher, {}]]) {
    const { token } = await core.invite(owner, S, { email: user.email, role: "teacher", ...input }); await core.acceptInvite(user, { token });
  }
  await f.portal.saveStaff(owner, S, teacher.id, { fullName: "Tolu Ade", jobTitle: "Biology teacher", startedOn: "2024-09-02" }); await f.portal.saveStaff(owner, S, registrar.id, { fullName: "Rita Eze" });
  klass = await core.addClass(owner, S, { name: "SS3 Gold", level: "SS3" }); maths = await core.addSubject(owner, S, { name: "Mathematics" });
  await core.setClassSubjects(owner, S, klass.id, { subjects: [{ subjectId: maths.id, teacherId: teacher.id }] });
  [exam] = await academics.setComponents(owner, S, { components: [{ name: "Exam", maxScore: 100 }] });
  ({ students: [ada, ben, cal, dan] } = await core.addStudents(owner, S, { students: [{ admissionNo: "A/1", fullName: "Ada Obi", dateOfBirth: "2009-04-12", classId: klass.id }, { admissionNo: "A/2", fullName: "Ben Musa", classId: klass.id }, { admissionNo: "A/3", fullName: "Cal {class} Ojo", classId: klass.id }, { admissionNo: "A/4", fullName: "Dan Bello", classId: klass.id }] }));
  await f.portal.linkStudent(pupil, { code: (await f.portal.issueCode(owner, S, ada.id)).code });
  templates = {}; for (const [k, name] of [["letter", "Confirmation of enrolment"], ["certificate", "Certificate of completion"], ["staff", "Confirmation of employment"]]) templates[k] = await D.saveTemplate(owner, S, "", STARTERS.find(s => s.name === name));
});

test("every starting template uses only details GradePath can fill in, and wording is checked", async () => {
  for (const s of STARTERS) for (const [, name] of (s.title + s.body).matchAll(/\{([^}]+)\}/g)) assert.ok(Object.hasOwn(FIELDS[s.about], name), s.name + ": " + name);
  const bad = input => D.saveTemplate(owner, S, "", { about: "student", kind: "letter", name: "Odd", title: "Odd one", body: "About {student name}.", ...input });
  await assert.rejects(bad({ body: "Paid {salary} a month" }), status(400, /can't fill in \{salary\}/)); await assert.rejects(bad({ body: "About {student name" }), status(400, /isn't closed/)); await assert.rejects(bad({ name: "confirmation of ENROLMENT" }), status(409, /already exists/));
  await assert.rejects(bad({ about: "staff", body: "About {staff name}", forWhom: "graduated" }), status(400));
  await assert.rejects(D.saveTemplate(registrar, S, "", STARTERS[1]), status(403)); assert.ok(!(await D.overview(owner, S)).starters.some(s => s.name === "Confirmation of enrolment"));
});

test("a letter is filled in from the records, numbered, and stays as it was when the records and the template change", async () => {
  const { issued: [doc] } = await issue(registrar, "letter", ada.id); assert.equal(doc.number, "DOC-2026-00001");
  const first = await D.get(registrar, S, doc.id); assert.match(first.content.body, /Ada Obi, admission number A\/1, is a student of Unity College, in SS3 Gold, for the 2026\/2027 session/); assert.equal(first.issuedBy, "Rita Eze"); assert.ok(first.canChange);
  await core.updateStudent(owner, S, ada.id, { fullName: "Ada Obi-Cole" });
  const t = await D.saveTemplate(owner, S, templates.letter.id, { ...templates.letter, body: templates.letter.body + "\n\nPlease help them." }); assert.equal(t.version, 2); assert.equal((await D.saveTemplate(owner, S, t.id, { ...t, name: "Enrolment letter" })).version, 2, "a new name is not a new wording");
  assert.deepEqual((await D.get(registrar, S, doc.id)).content, first.content); assert.deepEqual((await D.templateHistory(owner, S, t.id)).versions.map(v => v.version), [2, 1]);

  const next = await D.replace(registrar, S, doc.id, { reason: "Name corrected" }); assert.equal(next.number, "DOC-2026-00001 v2");
  const second = await D.get(registrar, S, next.id); assert.match(second.content.body, /Ada Obi-Cole[\s\S]*Please help them/); assert.deepEqual(second.versions.map(v => [v.version, v.status, v.endedReason]), [[2, "issued", ""], [1, "replaced", "Name corrected"]]);
  assert.match((await D.get(registrar, S, doc.id)).content.body, /Ada Obi,/); await assert.rejects(D.replace(registrar, S, doc.id, { reason: "Again" }), status(409)); await assert.rejects(D.withdraw(registrar, S, doc.id, { reason: "Again" }), status(409));
  await core.updateStudent(owner, S, ada.id, { fullName: "Ada Obi" });
});

test("a name can't smuggle in another detail, and missing or untrue details stop the whole batch", async () => {
  const { preview } = await issue(registrar, "letter", cal.id, { preview: true }); assert.match(preview.content.body, /Cal \{class\} Ojo/); const before = (await docs(owner)).length;
  const born = await D.saveTemplate(owner, S, "", { about: "student", kind: "letter", name: "Age letter", title: "Date of birth", body: "{student name} was born on {date of birth}. {details}" });
  await assert.rejects(D.issue(registrar, S, { kind: "letter", templateId: born.id, personIds: [ada.id, ben.id], details: "x y" }), status(409, /Ben Musa has no date of birth/)); await assert.rejects(D.issue(registrar, S, { kind: "letter", templateId: born.id, personIds: [ada.id] }), status(409, /Type the details/));
  await assert.rejects(issue(registrar, "certificate", ada.id), status(409, /only for someone who has graduated/)); await assert.rejects(issue(registrar, "letter", [ada.id, "nobody"]), status(404)); await assert.rejects(issue(registrar, "letter", []), status(400));
  assert.equal((await docs(owner)).length, before, "nothing was written");
  await core.updateStudent(owner, S, dan.id, { status: "graduated" }); const { issued } = await issue(registrar, "certificate", dan.id); assert.match((await D.get(owner, S, issued[0].id)).content.body, /Dan Bello\n\ncompleted SS3 Gold at Unity College in the 2026\/2027 session/);
  await D.setTemplate(owner, S, born.id, "archived"); await assert.rejects(D.issue(registrar, S, { kind: "letter", templateId: born.id, personIds: [ada.id], details: "x" }), status(404));
});

test("a transcript holds published results only, needs permission to see results, and keeps them if results reopen", async () => {
  const A = createAcademics(tenancy, { now: () => (clock += 1000) });
  await A.saveScores(teacher, S, { classId: klass.id, subjectId: maths.id, entries: [{ studentId: ada.id, componentId: exam.id, score: 71 }, { studentId: ben.id, componentId: exam.id, score: 40 }] });
  await assert.rejects(issue(principal, "transcript", ada.id), status(409, /no published results/));
  await A.setLock(owner, S, { classId: klass.id, termId: term.id, status: "published" });
  await assert.rejects(issue(registrar, "transcript", ada.id), status(403)); await assert.rejects(issue(bursar, "transcript", ada.id), status(403));
  const { issued: [t] } = await issue(principal, "transcript", ada.id), kept = (await D.get(principal, S, t.id)).content; assert.equal(kept.classes.length, 1); assert.deepEqual(kept.classes[0].subjects.map(s => [s.name, s.total]), [["Mathematics", 71]]); assert.equal(kept.to.born, "12 April 2009"); assert.ok(kept.grades.length);
  await A.setLock(owner, S, { classId: klass.id, termId: term.id, status: "open" }); await assert.rejects(issue(principal, "transcript", ada.id), status(409)); assert.deepEqual((await D.get(principal, S, t.id)).content, kept);
  assert.ok(!(await docs(registrar)).some(d => d.kind === "transcript")); await assert.rejects(D.get(registrar, S, t.id), status(404));
});

test("a fee statement follows the money permissions and adds up", async () => {
  await f.finance.addItem(owner, S, { name: "Tuition", amount: "50000" }); await f.finance.issue(owner, S, { classId: klass.id }); const { invoices } = await f.finance.invoices(owner, S), bill = invoices.find(i => i.studentId === ada.id);
  await f.finance.pay(owner, S, bill.id, { amount: "20000", method: "cash", paidOn: "2026-10-05", requestKey: "k-1234567890123456" });
  for (const u of [principal, registrar, accountant]) await assert.rejects(issue(u, "statement", ada.id), status(403), u.id);
  const { issued: [s] } = await issue(bursar, "statement", ada.id), { content } = await D.get(accountant, S, s.id);
  assert.deepEqual([content.billed, content.balance, content.invoices[0].payments[0].amount, content.only], [5_000_000, 3_000_000, 2_000_000, []]); assert.equal((await D.get(accountant, S, s.id)).canChange, false, "an accountant reads it but can't change it");
  await assert.rejects(D.withdraw(accountant, S, s.id, { reason: "Not needed" }), status(403)); assert.deepEqual([...new Set((await docs(bursar)).map(d => d.kind))], ["statement"]); assert.ok(!(await docs(principal)).some(d => d.kind === "statement"));
});

test("staff letters need the staff permission, and nobody writes about themselves", async () => {
  const letter = (user, id) => D.issue(user, S, { kind: "letter", templateId: templates.staff.id, personIds: [id] });
  await assert.rejects(letter(registrar, teacher.id), status(403)); await assert.rejects(letter(owner, owner.id), status(403, /yourself/)); await assert.rejects(letter(principal, principal.id), status(403, /yourself/)); await assert.rejects(letter(owner, registrar.id), status(409, /no job title or start date/)); await assert.rejects(letter(owner, rival.id), status(404));
  const { issued: [d] } = await letter(principal, teacher.id); assert.match((await D.get(principal, S, d.id)).content.body, /Tolu Ade works at Unity College as Biology teacher, and started on 2 September 2024/);
  assert.deepEqual((await D.own(teacher, S)).documents, []); await assert.rejects(D.own(teacher, S, d.id), status(404)); await D.share(principal, S, d.id, { shared: true });
  assert.equal((await D.own(teacher, S)).documents.length, 1); const seen = await D.own(teacher, S, d.id); assert.match(seen.content.body, /Tolu Ade/); assert.equal(seen.issuedBy, undefined); assert.deepEqual((await D.own(registrar, S)).documents, []); await assert.rejects(D.overview(teacher, S), status(403));
  await D.withdraw(owner, S, d.id, { reason: "Wrong date" }); assert.deepEqual((await D.own(teacher, S)).documents, []); await assert.rejects(D.share(owner, S, d.id, { shared: true }), status(409));
});

test("a student and a linked parent open only what was shared with them", async () => {
  const { issued: [quiet] } = await issue(registrar, "letter", ada.id), { issued: [open] } = await issue(registrar, "letter", ada.id, { shared: true }), { issued: [bens] } = await issue(registrar, "letter", ben.id, { shared: true });
  assert.deepEqual((await f.portal.selfDocuments(pupil, ada.id)).documents.map(d => d.id), [open.id]); assert.match((await f.portal.selfDocuments(pupil, ada.id, open.id)).content.body, /Ada Obi/);
  for (const id of [quiet.id, bens.id]) await assert.rejects(f.portal.selfDocuments(pupil, ada.id, id), status(404)); await assert.rejects(f.portal.selfDocuments(pupil, ben.id), status(404)); await assert.rejects(f.portal.selfDocuments(other, ada.id), status(404)); await assert.rejects(f.portal.childDocuments(mum, ada.id), status(404));
  assert.deepEqual((await raw(pupil, sql`SELECT id FROM gradepath.documents`)).map(d => d.id), [open.id]); const notes = await tenancy.withContext({ userId: pupil.id, schoolId: S, portal: true }, async tx => (await tx.execute(sql`SELECT title FROM gradepath.notifications WHERE user_id = ${pupil.id}`)).rows); assert.ok(notes.some(n => n.title === "Confirmation of enrolment is ready"));
  const added = await guardians.addGuardian(owner, S, { fullName: "Mrs Obi", email: mum.email, children: [{ studentId: ada.id, relationship: "mother" }] }); await guardians.acceptInvite(mum, { token: added.token, consent: true, consentVersion: CONSENT_VERSION });
  assert.deepEqual((await f.portal.childDocuments(mum, ada.id)).documents.map(d => d.id), [open.id]); await assert.rejects(f.portal.childDocuments(mum, ada.id, quiet.id), status(404)); await assert.rejects(f.portal.childDocuments(mum, ben.id), status(404));
  // Sharing tells the parent once, by name and without what the document says; not when the school doesn't use the Parent Portal.
  const heard = async () => (await guardians.notifications(mum)).notifications.filter(n => /is ready/.test(n.title)).map(n => n.title), extra = async () => D.withdraw(owner, S, (await issue(registrar, "letter", ada.id, { shared: true })).issued[0].id, { reason: "Test" });
  assert.deepEqual(await heard(), []); await extra(); assert.deepEqual(await heard(), ["Confirmation of enrolment is ready for Ada Obi"]);
  await f.access.setModule(owner, S, "parents", { enabled: false }); await extra(); await f.access.setModule(owner, S, "parents", { enabled: true }); assert.equal((await heard()).length, 1);
  await D.share(registrar, S, open.id, { shared: false }); assert.deepEqual((await f.portal.childDocuments(mum, ada.id)).documents, []); assert.deepEqual((await f.portal.selfDocuments(pupil, ada.id)).documents, []);
});

test("someone who sees one campus's bills says so on the statement", async () => {
  const block = await core.addClass(owner, S, { name: "SS1 North", level: "SS1", campusId: north.id }), { students: [eno] } = await core.addStudents(owner, S, { students: [{ admissionNo: "N/1", fullName: "Eno Udo", classId: block.id }] });
  await f.finance.issue(owner, S, { classId: block.id }); const { token } = await core.invite(owner, S, { email: other.email, role: "teacher", roleId: "bursar", campusId: north.id }); await core.acceptInvite(other, { token });
  const { issued: [d] } = await issue(other, "statement", eno.id); assert.deepEqual((await D.get(other, S, d.id)).content.only, ["North"]); await assert.rejects(issue(other, "statement", ada.id), status(404)); assert.equal((await docs(other)).length, 1);
});

test("a course transcript carries units, grades and the average, and an award only once finished", async () => {
  const p = f.programmes; await createAcademics(tenancy).setBands(owner, S, { bands: [{ grade: "A", minScore: 70, points: 5, remark: "Excellent" }, { grade: "C", minScore: 40, points: 2, remark: "Pass" }, { grade: "F", minScore: 0, points: 0, remark: "Fail" }] }); await f.access.setModule(owner, S, "programmes", { enabled: true });
  const bsc = await p.saveProgramme(owner, S, "", { name: "Computer Science", code: "csc", award: "B.Sc.", levels: ["100L", "200L"] }), course = await p.saveCourse(owner, S, "", { code: "CSC 101", title: "Computing", units: 3 });
  await p.planCourse(owner, S, bsc.id, { courseId: course.id, level: "100L", termNumber: 1, compulsory: true }); await p.place(owner, S, bsc.id, { studentIds: [cal.id], level: "100L" }); await p.openOffering(owner, S, { planned: true });
  const o = (await p.offerings(owner, S)).offerings[0]; await p.registerFor(owner, S, o.id, { studentIds: [cal.id] }); await p.saveScores(owner, S, o.id, { entries: [{ studentId: cal.id, componentId: exam.id, score: 72 }] }); await p.setStatus(owner, S, o.id, { status: "published" });
  const read = async () => { const { issued: [d] } = await issue(principal, "transcript", cal.id); return (await D.get(principal, S, d.id)).content; }, c = (await read()).courses;
  assert.deepEqual([c.programme.name, c.units, c.terms[0].results[0].code, c.terms[0].results[0].total, c.award], ["Computer Science", 3, "CSC 101", 72, null]); assert.ok(c.cgpa > 0);
  await p.advance(owner, S, bsc.id, { studentIds: [cal.id], outcome: "completed" }); assert.ok((await read()).courses.award);
});

test("another campus and another school are out of reach", async () => {
  await assert.rejects(issue(northRegistrar, "letter", ada.id), status(404)); assert.deepEqual(await docs(northRegistrar), []); assert.deepEqual((await D.people(northRegistrar, S)).people.map(p => p.name), ["Eno Udo"]);
  const [one] = await docs(owner); await assert.rejects(D.get(northRegistrar, S, one.id), status(404)); await assert.rejects(D.get(rival, S, one.id), status(403)); await assert.rejects(D.get(rival, R, one.id), status(404)); await assert.rejects(D.issue(rival, R, { kind: "letter", templateId: templates.letter.id, personIds: [ada.id] }), status(404));
  assert.deepEqual(await raw(rival, sql`SELECT id FROM gradepath.documents`), []); assert.deepEqual(await raw(rival, sql`SELECT id FROM gradepath.documents`, R), []);
  const { people } = await D.people(registrar, S, { q: "ada" }); assert.deepEqual(people, [{ id: ada.id, name: "Ada Obi", about: "A/1, SS3 Gold" }]); await assert.rejects(D.people(registrar, S, { about: "staff" }), status(403)); assert.ok(!(await D.people(owner, S, { about: "staff" })).people.some(p => p.id === owner.id));
});

test("the database itself refuses edits, deletes, skipped rules and documents about yourself", async () => {
  const [d] = await docs(owner, { kind: "letter" }), insert = (user, more = {}) => { const v = { kind: "letter", student: ada.id, person: null, t: templates.letter.id, by: user.id, number: "X-" + Math.random(), version: 1, replaces: null, ...more };
    return raw(user, sql`INSERT INTO gradepath.documents(id, school_id, number, version, kind, about, student_id, user_id, recipient, title, template_id, template_version, content, replaces, issued_by, issued_at) VALUES (${"x" + Math.random()}, ${S}, ${v.number}, ${v.version}, ${v.kind}, ${v.student ? "student" : "staff"}, ${v.student}, ${v.person}, 'X', 'Title', ${v.t}, ${v.t ? 1 : null}, '{}', ${v.replaces}, ${v.by}, 1)`); };
  for (const change of [sql`UPDATE gradepath.documents SET content = '{}' WHERE id = ${d.id}`, sql`UPDATE gradepath.documents SET recipient = 'X' WHERE id = ${d.id}`, sql`DELETE FROM gradepath.documents WHERE id = ${d.id}`, sql`UPDATE gradepath.document_template_versions SET body = 'Something else entirely'`, sql`DELETE FROM gradepath.document_templates`]) await assert.rejects(raw(owner, change), refused);
  await insert(registrar); await assert.rejects(insert(registrar, { kind: "transcript", t: null }), refused); await assert.rejects(insert(registrar, { kind: "statement", t: null }), refused); await assert.rejects(insert(registrar, { by: owner.id }), refused); await assert.rejects(insert(teacher), refused); await assert.rejects(insert(northRegistrar), refused);
  await assert.rejects(insert(owner, { student: null, person: owner.id, t: templates.staff.id }), refused); await assert.rejects(insert(owner, { t: templates.staff.id }), e => /documents_template|wrong template/.test(String(e.cause?.message || e.message)));
  await assert.rejects(insert(registrar, { number: d.number.split(" ")[0], version: 3, replaces: d.id }), e => /next version/.test(String(e.cause?.message || e.message)));
  const [gone] = await raw(owner, sql`SELECT id FROM gradepath.documents WHERE status = 'withdrawn' LIMIT 1`); await assert.rejects(raw(owner, sql`UPDATE gradepath.documents SET shared = true, status = 'issued', ended_at = NULL, ended_reason = '' WHERE id = ${gone.id}`), e => /has ended/.test(String(e.cause?.message || e.message)));
  assert.deepEqual(await raw(principal, sql`UPDATE gradepath.documents SET shared = true WHERE kind = 'statement' RETURNING id`), []);
  assert.deepEqual(await tenancy.withContext({ userId: owner.id, schoolId: S, platform: true }, async tx => (await tx.execute(sql`SELECT id FROM gradepath.documents`)).rows), [], "GradePath's own staff read none");
});

test("the list searches, pages and counts numbers without gaps or repeats when many are issued at once", async () => {
  await Promise.all(Array.from({ length: 6 }, () => issue(registrar, "letter", [ada.id, ben.id]))); const all = [];
  for (let offset = 0; offset !== null;) { const page = await D.overview(owner, S, { limit: 5, offset }); all.push(...page.documents); offset = page.next; }
  assert.equal(new Set(all.map(d => d.id)).size, all.length); const numbers = [...new Set(all.map(d => d.number.split(" ")[0]).filter(n => n.startsWith("DOC-")))].sort(); assert.deepEqual(numbers, numbers.map((_, i) => "DOC-2026-" + String(i + 1).padStart(5, "0")));
  assert.ok((await docs(owner, { q: "ben" })).every(d => d.recipient === "Ben Musa")); assert.equal((await docs(owner, { q: "00001" })).length, 2); assert.deepEqual(await docs(owner, { q: "100%" }), []); assert.ok((await docs(owner, { personId: ben.id })).length);
});
