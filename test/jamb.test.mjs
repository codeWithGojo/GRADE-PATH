// JAMB preparation run by a school (migration 022): candidates, scheduled mocks, sitting one, and class comparison.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createAcademics } from "../server/academics.mjs";
import { createGuardians } from "../server/guardians.mjs";
import { createSchoolFeatures } from "../server/school-routes.mjs";
import { pickPaper } from "../server/jamb.mjs";
import { questionsIn, siteQuestions, jambSubjects } from "../server/question-pool.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const who = id => ({ id: "u-" + id, email: "u-" + id + "@example.com" });
const head = who("head"), rival = who("rival"), form = who("form"), other = who("other"), yaba = who("yaba"), bursar = who("bursar"), ada = who("ada"), bola = who("bola"), chidi = who("chidi"), mum = who("mum");
const YEAR = new Date().getUTCFullYear() + 1, HOUR = 3_600_000, SCIENCE = ["Physics", "Chemistry", "Biology"];
let pg, db, tenancy, core, f, jamb, A, B, ids;
const raw = (user, query, schoolId = A.id) => tenancy.withContext({ userId: user.id, schoolId }, async tx => (await tx.execute(query)).rows);
const asAdmin = async (text, values) => { await pg.exec("RESET ROLE"); try { return await pg.query(text, values); } finally { await pg.exec("SET ROLE gradepath_app"); } };
const status = code => error => { assert.equal(error.status, code, error.message); return true; };
const blocked = error => /row-level security|permission denied|violates|handed in/.test(error.cause?.message ?? error.message);
const mock = (extra = {}) => ({ title: "First mock", examYear: YEAR, opensAt: Date.now() - 60_000, closesAt: Date.now() + 2 * HOUR, ...extra });
const sit = (user, id, mockId, input) => f.portal.sitMock(user, id, mockId, input);
const overview = (user = head, school = A.id) => jamb.overview(user, school);

before(async () => {
  ({ db, pg } = await migratedDatabase({ users: [head, rival, form, other, yaba, bursar, ada, bola, chidi, mum].map(u => u.id) }));
  tenancy = createTenancy(db); core = createSchoolCore(tenancy); const academics = createAcademics(tenancy), guardians = createGuardians(tenancy, academics);
  f = createSchoolFeatures(tenancy, { guardians, academics }).services; jamb = f.jamb;
  A = await tenancy.createSchool(head, { name: "Alpha College", slug: "alpha-college" }); B = await tenancy.createSchool(rival, { name: "Beta College", slug: "beta-college" });
  const session = await core.addSession(head, A.id, { name: "2026/2027" }), term = await core.addTerm(head, A.id, { sessionId: session.id, number: 1 }); await core.setCurrentTerm(head, A.id, term.id);
  const campus = await f.access.saveCampus(head, A.id, "", { name: "Yaba" });
  const join = async (user, input = {}) => { const { token } = await core.invite(head, A.id, { email: user.email, role: "teacher", ...input }); await core.acceptInvite(user, { token }); };
  await join(form); await join(other); await join(yaba, { roleId: "vice_principal", campusId: campus.id }); await join(bursar, { roleId: "bursar" });
  const one = await core.addClass(head, A.id, { name: "SS3 Gold", level: "SS3", formTeacherId: form.id }), two = await core.addClass(head, A.id, { name: "SS3 Blue", level: "SS3", campusId: campus.id });
  const { students } = await core.addStudents(head, A.id, { students: [{ admissionNo: "A/1", fullName: "Ada Obi", classId: one.id }, { admissionNo: "A/2", fullName: "Bola Ade", classId: one.id }, { admissionNo: "A/3", fullName: "Chidi Eze", classId: two.id }] });
  const at = n => students.find(s => s.fullName === n).id;
  ids = { gold: one.id, blue: two.id, yaba: campus.id, ada: at("Ada Obi"), bola: at("Bola Ade"), chidi: at("Chidi Eze") };
  for (const [user, id] of [[ada, ids.ada], [bola, ids.bola], [chidi, ids.chidi]]) await f.portal.linkStudent(user, { code: (await f.portal.issueCode(head, A.id, id)).code });
  const { token } = await guardians.addGuardian(head, A.id, { fullName: "Ngozi Obi", email: mum.email, children: [{ studentId: ids.ada, relationship: "mother" }] });
  await guardians.acceptInvite(mum, { token, consent: true });
});

test("the question pool is real, labelled practice, and a paper brings out what the school has met least", async () => {
  assert.ok(siteQuestions().length > 100); assert.ok((await jambSubjects()).includes("Use of English"));
  assert.ok(siteQuestions().every(q => ["sample", "original"].includes(q.source.kind)), "nothing claims to be an official past question");
  const pool = Array.from({ length: 20 }, (_, i) => ({ id: "q" + i, passageId: i < 4 ? "p" : undefined }));
  const first = pickPaper(pool, 10, 7), used = new Map(first.map(q => [q.id, 1])), second = pickPaper(pool, 10, 8, used);
  assert.equal(new Set([...first, ...second].map(q => q.id)).size, 20, "the second paper is the other ten"); assert.deepEqual(pickPaper(pool, 10, 7), first);
  assert.equal(pickPaper(pool, 60, 1).length, 20, "short, never padded");
});

test("enrolling: four real subjects, the right people, and another school's students never", async () => {
  await assert.rejects(jamb.enrol(head, A.id, { studentIds: [ids.ada], subjects: ["Physics", "Chemistry"], examYear: YEAR }), status(400));
  await assert.rejects(jamb.enrol(head, A.id, { studentIds: [ids.ada], subjects: ["Physics", "Chemistry", "Alchemy"], examYear: YEAR }), status(400));
  await assert.rejects(jamb.enrol(head, A.id, { studentIds: [ids.ada], subjects: SCIENCE, examYear: 2001 }), status(400));
  await assert.rejects(jamb.enrol(form, A.id, { studentIds: [ids.ada], subjects: SCIENCE, examYear: YEAR }), status(403), "a teacher can't");
  await assert.rejects(jamb.enrol(bursar, A.id, { studentIds: [ids.ada], subjects: SCIENCE, examYear: YEAR }), status(403));
  await assert.rejects(jamb.enrol(rival, B.id, { studentIds: [ids.ada], subjects: SCIENCE, examYear: YEAR }), status(400), "another school's student");
  await assert.rejects(jamb.enrol(yaba, A.id, { studentIds: [ids.ada], subjects: SCIENCE, examYear: YEAR }), status(400), "another campus's student");
  assert.equal((await jamb.enrol(yaba, A.id, { studentIds: [ids.chidi], subjects: ["Mathematics", "Physics", "Chemistry"], examYear: YEAR })).enrolled, 1);
  assert.equal((await jamb.enrol(head, A.id, { studentIds: [ids.ada, ids.bola], subjects: ["Use of English", ...SCIENCE], examYear: YEAR, target: 250 })).enrolled, 2);
  const all = await overview(); assert.deepEqual(all.candidates.map(c => c.name).sort(), ["Ada Obi", "Bola Ade", "Chidi Eze"]); assert.equal(all.full, 180); assert.equal(all.needs["Use of English"], 60); assert.equal(all.needs.Physics, 40);
  assert.deepEqual((await overview(form)).candidates.map(c => c.name), ["Ada Obi", "Bola Ade"], "a form teacher sees their class"); assert.equal((await overview(form)).canManage, false);
  assert.deepEqual((await overview(other)).candidates, [], "a teacher with no link sees nobody"); assert.deepEqual((await overview(bursar)).candidates, []);
  assert.deepEqual((await overview(yaba)).candidates.map(c => c.name), ["Chidi Eze"], "a vice principal at one campus sees that campus"); assert.deepEqual((await overview(rival, B.id)).candidates, []);
  await assert.rejects(overview(rival), status(403));
});

test("a mock: scheduled, sat on the server's clock, marked by the server, final, and private", async () => {
  await assert.rejects(jamb.schedule(form, A.id, mock()), status(403)); await assert.rejects(jamb.schedule(yaba, A.id, mock()), status(403), "one campus can't set a mock for the whole school");
  for (const bad of [{ closesAt: Date.now() - 1 }, { closesAt: Date.now() + 40 * 24 * HOUR }, { title: "" }, { opensAt: "soon" }, { classId: "nope" }]) await assert.rejects(jamb.schedule(head, A.id, mock(bad)), status(400), JSON.stringify(bad));
  const { id, invited, told, missing } = await jamb.schedule(head, A.id, mock({ classId: ids.gold })); assert.equal(invited, 2); assert.equal(told, 2); assert.deepEqual(missing, []);
  const later = await jamb.schedule(head, A.id, mock({ title: "Later", opensAt: Date.now() + HOUR, closesAt: Date.now() + 2 * HOUR }));
  const mine = (await f.portal.self(ada, ids.ada)).jamb; assert.deepEqual(mine.subjects, ["Use of English", ...SCIENCE]); assert.deepEqual(mine.mocks.map(m => [m.title, m.phase, m.started]), [["Later", "coming", false], ["First mock", "open", false]]);
  assert.deepEqual((await f.portal.self(chidi, ids.chidi)).jamb.mocks.map(m => m.title), ["Later"], "not in that class");
  await assert.rejects(sit(chidi, ids.chidi, id, { start: true }), error => [403, 404].includes(error.status)); await assert.rejects(sit(ada, ids.ada, later.id, { start: true }), status(409), "not open yet");
  await assert.rejects(sit(bola, ids.ada, id, { start: true }), status(404), "someone else's record"); await assert.rejects(sit(ada, ids.ada, id, { answers: {} }), status(409));

  const paper = await sit(ada, ids.ada, id, { start: true }); assert.equal(paper.phase, "writing"); assert.deepEqual(paper.subjects.map(s => s.name), ["Use of English", ...SCIENCE]); assert.ok(paper.leftMs <= 120 * 60_000 && paper.leftMs > 119 * 60_000);
  const questions = paper.subjects.flatMap(s => s.questions); assert.ok(questions.length > 40); assert.ok(!/"(answer|explanation|source)"/.test(JSON.stringify(paper)), "no answers are sent");
  for (const s of paper.subjects) { const seen = s.questions.map(q => q.passage || ""); seen.forEach((p, i) => { if (p && seen.indexOf(p) !== i) assert.equal(seen[i - 1], p, "questions on one passage stay together"); }); }
  const key = new Map(); for (const s of paper.subjects) for (const q of await questionsIn(s.name)) key.set(q.id, q.answer);
  const right = Object.fromEntries(questions.map(q => [q.id, key.get(q.id)])), half = Object.fromEntries(Object.entries(right).slice(0, 10));
  assert.equal((await sit(ada, ids.ada, id, { answers: { ...half, nonsense: 1, [questions[20].id]: 99 }, score: 400 })).saved, 10, "unknown questions and choices are ignored");
  const again = await sit(ada, ids.ada, id, { start: true }); assert.deepEqual(again.answers, half, "a refresh goes on with the same attempt"); assert.deepEqual(again.subjects, paper.subjects);
  const other2 = await sit(bola, ids.bola, id, { start: true }); assert.deepEqual(other2.subjects.map(s => s.questions.map(q => q.id).sort()), paper.subjects.map(s => s.questions.map(q => q.id).sort()), "everyone gets the same questions");
  await assert.rejects(jamb.change(head, A.id, id, { cancel: true }), status(409), "someone has started");
  const end = await sit(ada, ids.ada, id, { answers: right, submit: true }); assert.equal(end.finished, true); assert.equal(end.score, 400); assert.equal(end.maxScore, 400); assert.equal(end.review, null, "answers stay hidden while others may be writing");
  assert.equal((await sit(ada, ids.ada, id, { answers: Object.fromEntries(questions.map(q => [q.id, null])), submit: true })).score, 400, "handed in is final");
  await assert.rejects(raw(ada, sql`UPDATE gradepath.jamb_attempts SET score = 1 WHERE mock_id = ${id} RETURNING id`), blocked);
  assert.equal((await raw(ada, sql`UPDATE gradepath.jamb_attempts SET state = '{}' WHERE student_id = ${ids.bola} RETURNING id`)).length, 0, "not someone else's");
  await assert.rejects(raw(ada, sql`UPDATE gradepath.jamb_attempts SET student_id = ${ids.bola}`), blocked); await assert.rejects(raw(ada, sql`DELETE FROM gradepath.jamb_attempts`), blocked);

  // Bola's time runs out without handing in: the server marks what was saved.
  await sit(bola, ids.bola, id, { answers: half }); await asAdmin(`UPDATE gradepath.jamb_attempts SET state = jsonb_set(jsonb_set(state, '{updatedAt}', to_jsonb(1)), '{lastTick}', to_jsonb(1)) WHERE student_id = $1`, [ids.bola]);
  const report = await jamb.report(head, A.id, id); assert.equal(report.sat, 2, "counted for staff before the student comes back"); assert.equal(report.students[0].name, "Ada Obi"); assert.ok(report.students[1].score > 0 && report.students[1].score < 400); assert.deepEqual(report.missed, []);
  const late = await sit(bola, ids.bola, id, { answers: right, submit: true }); assert.equal(late.finished, true); assert.equal(late.score, report.students[1].score, "answers after time don't count");
  await asAdmin("UPDATE gradepath.jamb_mocks SET opens_at = opens_at - 86400000, closes_at = closes_at - 86400000 WHERE id = $1", [id]);
  const review = (await f.portal.selfMock(ada, ids.ada, id)).review; assert.equal(review.length, 4); assert.ok(review[0].questions.every(q => Number.isInteger(q.answer) && q.given === q.answer));
  assert.equal((await f.portal.self(ada, ids.ada)).jamb.mocks.find(m => m.id === id).answersOut, true);
  ids.mock = id; ids.later = later.id;
});

test("who can see a mock's papers and scores, in raw SQL", async () => {
  const papers = user => raw(user, sql`SELECT count(*)::int AS n FROM gradepath.jamb_papers WHERE mock_id = ${ids.later}`).then(r => r[0].n), scores = user => raw(user, sql`SELECT student_id FROM gradepath.jamb_attempts`).then(r => r.length);
  assert.ok(await papers(head) > 3); for (const user of [ada, form, other, bursar, yaba, mum, rival]) assert.equal(await papers(user), 0, user.id + " can't read a paper before it opens");
  assert.equal(await scores(head), 2); assert.equal(await scores(form), 2); assert.equal(await scores(ada), 1); assert.equal(await scores(mum), 1); for (const user of [other, bursar, yaba, rival]) assert.equal(await scores(user), 0, user.id);
  await assert.rejects(raw(form, sql`INSERT INTO gradepath.jamb_mocks(id, school_id, title, exam_year, opens_at, closes_at, created_at, updated_at) VALUES ('x', ${A.id}, 'Mine', ${YEAR}, 1, 2, 1, 1)`), blocked);
  await assert.rejects(raw(chidi, sql`INSERT INTO gradepath.jamb_attempts(id, school_id, mock_id, student_id, state, started_at) VALUES ('x', ${A.id}, ${ids.mock}, ${ids.chidi}, '{}', 1)`), blocked, "not invited");
  await assert.rejects(raw(ada, sql`INSERT INTO gradepath.jamb_candidates(student_id, school_id, exam_year, subjects, created_at, updated_at) VALUES (${ids.ada}, ${A.id}, ${YEAR}, ARRAY['A','B','C'], 1, 1)`), blocked);
  const child = (await f.portal.childRecord(mum, ids.ada)).jamb; assert.equal(child.mocks.find(m => m.id === ids.mock).score, 400, "an authorised guardian sees the score");
});

test("comparison: classes, subjects, weak topics and School Box mocks, each to the right people", async () => {
  // As School Box's upload leaves it; test/devices.test.mjs covers the upload itself.
  const RESULT = "0123456789ABCDEFGHJKMNPQRS", detail = JSON.stringify({ subjects: [{ name: "Physics", score: 50, correct: 5, total: 10, topics: { Heat: { correct: 2, total: 12 } } }] });
  await asAdmin("INSERT INTO gradepath.school_devices(id, school_id, name, status, created_at) VALUES ('box-1', $1, 'Lab', 'active', 1)", [A.id]);
  await pg.exec("RESET ROLE; SET session_replication_role = replica");
  await pg.query(`INSERT INTO gradepath.exam_results(id, school_id, device_id, batch_id, exam_id, exam_title, template, student_ref, student_login_id, student_name, class_name, student_id, score, max_score, submitted_at, payload_hash, received_at, detail)
    VALUES ($3, $1, 'box-1', 'b1', 'e1', 'Lab mock', 'jamb', 'x', 'x', 'Chidi Eze', 'SS3 Blue', $2, 200, 400, 5, 'h', 5, $4)`, [A.id, ids.chidi, RESULT, detail]);
  await pg.exec("SET session_replication_role = origin; SET ROLE gradepath_app");
  const { history, candidates } = await overview(); assert.deepEqual(history.map(h => [h.title, h.where]).sort(), [["First mock", "online"], ["Lab mock", "School Box"]]);
  assert.equal(candidates.find(c => c.name === "Ada Obi").latest.score, 400); assert.equal(candidates.find(c => c.name === "Chidi Eze").latest.score, 200);
  const box = await jamb.report(head, A.id, "box-e1"); assert.equal(box.average, 200); assert.deepEqual(box.weakTopics, [{ subject: "Physics", topic: "Heat", percent: 17, answers: 12 }]); assert.deepEqual(box.classes.map(c => c.className), ["SS3 Blue"]);
  assert.deepEqual((await overview(form)).history.map(h => h.title), ["First mock"], "a form teacher doesn't see the other class's lab mock"); assert.deepEqual((await overview(yaba)).history.map(h => [h.title, h.sat]).filter(h => h[1]), [["Lab mock", 1]]);
  await assert.rejects(jamb.report(form, A.id, "box-e1"), status(404)); await assert.rejects(jamb.report(rival, B.id, ids.mock), status(404)); assert.equal((await jamb.report(other, A.id, ids.mock)).students.length, 0);
});

test("changing and withdrawing; a student's own practice is never read here", async () => {
  await assert.rejects(jamb.change(form, A.id, ids.later, { cancel: true }), status(403)); await assert.rejects(jamb.change(yaba, A.id, ids.later, { cancel: true }), error => [403, 404].includes(error.status));
  assert.equal((await jamb.change(head, A.id, ids.later, { title: "Moved", opensAt: Date.now() + 2 * HOUR, closesAt: Date.now() + 3 * HOUR })).mock.title, "Moved");
  assert.equal((await jamb.change(head, A.id, ids.later, { cancel: true })).mock.phase, "cancelled"); await assert.rejects(jamb.change(head, A.id, ids.later, { cancel: true }), status(409));
  await jamb.withdraw(head, A.id, ids.bola); assert.equal((await f.portal.self(bola, ids.bola)).jamb, null); assert.equal((await overview()).candidates.length, 2);
  await assert.rejects(jamb.withdraw(form, A.id, ids.ada), status(403));
  const { readFileSync } = await import("node:fs"); assert.ok(!/practice_/.test(readFileSync(new URL("../server/jamb.mjs", import.meta.url), "utf8")));
  const log = await f.access.activity(head, A.id, {}); for (const action of ["jamb.enrol", "jamb.schedule", "jamb.cancel", "jamb.withdraw"]) assert.ok(JSON.stringify(log).includes(action), action);
});
