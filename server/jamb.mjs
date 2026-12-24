// JAMB preparation run by a school (migration 022): candidates and their subjects, mocks on a schedule, and class comparison.
// Mocks use cbt.js, the same engine as a student's own practice, with the clock and the marking on the server.
// What a student practises on their own stays theirs: only the school's mocks appear here.
import { createRequire } from "node:module";
import { randomInt } from "node:crypto";
import { sql } from "drizzle-orm";
import { AppError } from "./store.mjs";
import { STAFF, rows, one, num, text, hash, inList, textArray, guarded } from "./school-kit.mjs";
import { changes } from "./history.mjs";
import { jambSubjects, questionsIn } from "./question-pool.mjs";

const require = createRequire(import.meta.url);
const CBT = require("../cbt.js"), Bank = require("../bank.js"), QB = require("../qbank.js");
const ENGLISH = QB.ENGLISH, FULL = QB.MOCK.english + 3 * QB.MOCK.other, DAY = 86_400_000;
const RULES = { jamb_attempt_final: "This mock was already handed in." };

/* Questions on one passage stay together, whatever order the groups come in. */
function inGroups(list, seed) {
  const groups = new Map();
  for (const q of list) { const key = q.passageId || q.id; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(q); }
  return Bank.shuffle([...groups.values()], seed).flat();
}
/* A paper for one subject. Questions this school has met least come first, so a small bank isn't the same mock every time. */
export function pickPaper(pool, size, seed, used = new Map()) {
  const order = new Map(pool.map((q, i) => [q.id, i]));
  return Bank.shuffle(pool, seed).sort((a, b) => (used.get(a.id) || 0) - (used.get(b.id) || 0)).slice(0, size).sort((a, b) => order.get(a.id) - order.get(b.id));
}

export function createJamb(kit) {
  const { tenancy, now, newId } = kit;
  const inStaff = (user, schoolId, work) => tenancy.inSchool(user.id, schoolId, STAFF, work);
  const own = (user, schoolId, work, options) => tenancy.may(user.id, schoolId, "jamb.manage", (tx, roles, access) => guarded(() => work(tx, access), { rules: RULES, ...options }));

  const year = value => { const n = Number(value), first = new Date(now()).getUTCFullYear(); if (!Number.isInteger(n) || n < first - 1 || n > first + 5) throw new AppError(400, "Choose the year of the exam."); return n; };
  async function electives(value) {
    const list = [...new Set((Array.isArray(value) ? value : []).map(String))].filter(s => s !== ENGLISH), problem = QB.checkCombination([ENGLISH, ...list], await jambSubjects());
    if (problem) throw new AppError(400, problem);
    return list;
  }
  const target = value => { if (value === undefined || value === null || value === "") return null; const n = Number(value); if (!Number.isInteger(n) || n < 100 || n > 400) throw new AppError(400, "A target score is between 100 and 400."); return n; };

  /* ---------- reading ---------- */

  const HERE = sql`(SELECT t.session_id FROM gradepath.terms t WHERE t.school_id = gradepath.tenant_school() AND t.is_current)`;
  const CANDIDATES = sql`SELECT c.student_id, c.exam_year, c.subjects, c.target, c.status, s.full_name, s.admission_no, s.campus_id, s.user_id IS NOT NULL AS linked, e.class_id, k.name AS class_name
    FROM gradepath.jamb_candidates c JOIN gradepath.students s ON s.id = c.student_id AND s.status = 'active' LEFT JOIN gradepath.enrolments e ON e.student_id = s.id AND e.session_id = ${HERE} LEFT JOIN gradepath.classes k ON k.id = e.class_id
    WHERE c.school_id = gradepath.tenant_school() AND c.status = 'active'`;
  const MOCKS = sql`SELECT m.*, k.name AS class_name, p.name AS campus_name FROM gradepath.jamb_mocks m LEFT JOIN gradepath.classes k ON k.id = m.class_id LEFT JOIN gradepath.campuses p ON p.id = m.campus_id WHERE m.school_id = gradepath.tenant_school()`;
  const mockView = m => ({ id: m.id, title: m.title, examYear: m.exam_year, campusId: m.campus_id, campus: m.campus_name || "", classId: m.class_id, className: m.class_name || "", opensAt: num(m.opens_at), closesAt: num(m.closes_at), minutes: m.minutes, status: m.status,
    phase: m.status === "cancelled" ? "cancelled" : now() < num(m.opens_at) ? "coming" : now() <= num(m.closes_at) ? "open" : "over" });
  /* The state a running attempt would have by now. Time that ran out counts as handed in, even before the student comes back. */
  const settled = a => a.submitted_at ? { done: true, score: a.score, max: a.max_score, detail: a.detail } : null;

  async function papersOf(tx, mockId, subjects = null) {
    const list = await rows(tx, sql`SELECT subject, questions FROM gradepath.jamb_papers WHERE mock_id = ${mockId}${subjects ? sql` AND subject IN (${inList(subjects)})` : sql``}`);
    return new Map(list.map(p => [p.subject, p.questions]));
  }
  const byId = papers => Object.fromEntries([...papers.values()].flat().map(q => [q.id, q]));

  /* Marks attempts whose time has gone, from the staff side, without writing: only the student's own session may change one. */
  async function sittings(tx, mockId) {
    const list = await rows(tx, sql`SELECT a.student_id, a.class_id, a.submitted_at, a.score, a.max_score, a.detail, CASE WHEN a.submitted_at IS NULL THEN a.state END AS state, s.full_name, s.admission_no, k.name AS class_name FROM gradepath.jamb_attempts a JOIN gradepath.students s ON s.id = a.student_id LEFT JOIN gradepath.classes k ON k.id = a.class_id WHERE a.mock_id = ${mockId} ORDER BY s.full_name`);
    const late = list.filter(a => !a.submitted_at && CBT.tick(a.state, now(), Infinity).submitted);
    const key = late.length ? byId(await papersOf(tx, mockId)) : {};
    return list.map(a => {
      const ran = late.includes(a) ? Object.keys(key).length ? CBT.score(a.state, key) : null : null, done = settled(a) || (ran && { done: true, score: ran.total, max: ran.max, detail: ran });
      return { studentId: a.student_id, name: a.full_name, admissionNo: a.admission_no, classId: a.class_id, className: a.class_name || "No class", ...(done || { done: false, timeUp: late.includes(a) }) };
    });
  }
  /* Mocks sat on the school's own computers and uploaded by School Box. Row security and the exams module decide who sees them. */
  async function boxSittings(tx, access, examId = "") {
    if (!(await one(tx, sql`SELECT gradepath.tenant_module('exams') AS on`)).on) return [];
    const all = access.can("exams.manage", "results.view") && access.reach() === null;
    return (await rows(tx, sql`SELECT r.exam_id, r.exam_title, r.student_id, r.student_name, r.class_name, r.score, r.max_score, r.submitted_at, r.detail FROM gradepath.exam_results r
      WHERE r.school_id = gradepath.tenant_school() AND r.template = 'jamb' AND (${examId} = '' OR r.exam_id = ${examId}) AND (${all} OR (r.student_id IS NOT NULL AND gradepath.jamb_sees(r.student_id))) ORDER BY r.submitted_at DESC LIMIT 5000`))
      .map(r => ({ examId: r.exam_id, title: r.exam_title, studentId: r.student_id, name: r.student_name, admissionNo: "", classId: null, className: r.class_name || "No class", done: true, score: r.score, max: r.max_score, at: num(r.submitted_at), detail: JSON.parse(r.detail || "{}") }));
  }

  const mean = list => list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length * 10) / 10 : null;
  /* Averages by class, subject and topic. Scores are out of 400 (100 a subject), so mocks of different lengths compare. */
  function compare(list) {
    const done = list.filter(s => s.done && s.max), classes = new Map(), subjects = new Map(), topics = new Map(), outOf400 = s => s.score / s.max * 400;
    for (const s of done) {
      const c = classes.get(s.className) || { className: s.className, scores: [], subjects: new Map() }; classes.set(s.className, c); c.scores.push(outOf400(s));
      for (const x of s.detail?.subjects || []) {
        if (!Number.isFinite(x.score)) continue;
        for (const place of [c.subjects, subjects]) place.set(x.name, [...(place.get(x.name) || []), x.score]);
        for (const [name, t] of Object.entries(x.topics || {})) { const k = x.name + "\n" + name, at = topics.get(k) || { subject: x.name, topic: name, correct: 0, total: 0 }; at.correct += Number(t.correct) || 0; at.total += Number(t.total) || 0; topics.set(k, at); }
      }
    }
    const averages = map => [...map].map(([name, scores]) => ({ name, average: mean(scores), sat: scores.length })).sort((a, b) => a.name.localeCompare(b.name));
    return {
      sat: done.length, average: mean(done.map(outOf400)), highest: done.length ? Math.round(Math.max(...done.map(outOf400))) : null, over200: done.filter(s => outOf400(s) >= 200).length,
      classes: [...classes.values()].map(c => ({ className: c.className, sat: c.scores.length, average: mean(c.scores), highest: Math.round(Math.max(...c.scores)), subjects: averages(c.subjects) })).sort((a, b) => b.average - a.average),
      subjects: averages(subjects), weakTopics: [...topics.values()].filter(t => t.total >= 10).map(t => ({ subject: t.subject, topic: t.topic, percent: Math.round(t.correct / t.total * 100), answers: t.total })).filter(t => t.percent < 60).sort((a, b) => a.percent - b.percent).slice(0, 10)
    };
  }

  const overview = (user, schoolId) => inStaff(user, schoolId, async (tx, roles, access) => {
    const names = await jambSubjects(), counts = {};
    for (const name of names) counts[name] = (await questionsIn(name)).length;
    const mocks = (await rows(tx, sql`${MOCKS} ORDER BY m.opens_at DESC LIMIT 60`)).map(mockView), latest = new Map(), history = [];
    for (const m of mocks.filter(x => x.status !== "cancelled" && x.phase !== "coming").slice(0, 8).reverse()) {
      const list = await sittings(tx, m.id), at = compare(list); m.sat = list.length; m.average = at.average;
      history.push({ id: m.id, title: m.title, at: m.opensAt, where: "online", ...at });
      for (const s of list.filter(x => x.done)) latest.set(s.studentId, { score: s.score, title: m.title, at: m.opensAt });
    }
    const boxes = new Map();
    for (const s of await boxSittings(tx, access)) boxes.set(s.examId, [...(boxes.get(s.examId) || []), s]);
    for (const [id, list] of boxes) {
      history.push({ id: "box-" + id, title: list[0].title, at: Math.min(...list.map(s => s.at)), where: "School Box", ...compare(list) });
      for (const s of list) if (s.studentId && s.at > (latest.get(s.studentId)?.at || 0)) latest.set(s.studentId, { score: Math.round(s.score / s.max * 400), title: s.title, at: s.at });
    }
    const candidates = (await rows(tx, sql`${CANDIDATES} ORDER BY k.name NULLS LAST, s.full_name LIMIT 5000`)).map(c => ({ studentId: c.student_id, name: c.full_name, admissionNo: c.admission_no, className: c.class_name || "", classId: c.class_id,
      examYear: c.exam_year, subjects: c.subjects, target: c.target, linked: c.linked, latest: latest.get(c.student_id) || null, canEdit: access.covers("jamb.manage", c.campus_id) }));
    return { canManage: access.can("jamb.manage"), wide: access.wide("jamb.manage"), full: FULL, year: new Date(now()).getUTCFullYear() + (new Date(now()).getUTCMonth() >= 4 ? 1 : 0), needs: Object.fromEntries(names.map(n => [n, QB.questionsFor(n)])), counts,
      candidates, mocks, history: history.sort((a, b) => b.at - a.at).slice(0, 20) };
  });

  const report = (user, schoolId, mockId) => inStaff(user, schoolId, async (tx, roles, access) => {
    const box = String(mockId).startsWith("box-");
    const m = box ? null : await one(tx, sql`${MOCKS} AND m.id = ${String(mockId)}`), list = box ? await boxSittings(tx, access, String(mockId).slice(4)) : m ? await sittings(tx, m.id) : [];
    if (box ? !list.length : !m) throw new AppError(404, "Mock not found.");
    const invited = m ? await rows(tx, sql`${CANDIDATES} AND c.exam_year = ${m.exam_year} AND (${m.campus_id}::text IS NULL OR s.campus_id = ${m.campus_id}) AND (${m.class_id}::text IS NULL OR e.class_id = ${m.class_id})`) : [], sat = new Set(list.map(s => s.studentId));
    return { mock: m ? { ...mockView(m), where: "online" } : { id: mockId, title: list[0].title, where: "School Box", opensAt: Math.min(...list.map(s => s.at)) }, ...compare(list),
      students: list.map(s => ({ studentId: s.studentId, name: s.name, admissionNo: s.admissionNo, className: s.className, done: s.done, timeUp: Boolean(s.timeUp), score: s.done ? s.score : null, max: s.done ? s.max : null,
        subjects: s.done ? (s.detail?.subjects || []).map(x => ({ name: x.name, score: x.score, correct: x.correct, total: x.total })) : [] })).sort((a, b) => (b.score ?? -1) - (a.score ?? -1)),
      missed: invited.filter(c => !sat.has(c.student_id)).map(c => ({ studentId: c.student_id, name: c.full_name, className: c.class_name || "", linked: c.linked })) };
  });

  /* ---------- changing ---------- */

  async function enrol(user, schoolId, input = {}) {
    const ids = [...new Set((Array.isArray(input.studentIds) ? input.studentIds : []).map(String))].slice(0, 500), subjects = await electives(input.subjects), exam = year(input.examYear), goal = target(input.target);
    if (!ids.length) throw new AppError(400, "Choose at least one student.");
    return own(user, schoolId, async (tx, access) => {
      const found = await rows(tx, sql`SELECT id, campus_id FROM gradepath.students WHERE school_id = ${schoolId} AND status = 'active' AND id IN (${inList(ids)})`);
      if (found.length !== ids.length || found.some(s => !access.covers("jamb.manage", s.campus_id))) throw new AppError(400, "Choose active students you may enrol.");
      await tx.execute(sql`INSERT INTO gradepath.jamb_candidates(student_id, school_id, exam_year, subjects, target, added_by, created_at, updated_at)
        VALUES ${sql.join(ids.map(id => sql`(${id}, ${schoolId}, ${exam}, ${textArray(subjects)}, ${goal}, ${user.id}, ${now()}, ${now()})`), sql`, `)}
        ON CONFLICT (student_id) DO UPDATE SET exam_year = excluded.exam_year, subjects = excluded.subjects, target = excluded.target, status = 'active', updated_at = excluded.updated_at`);
      await kit.audit(tx, schoolId, user, "jamb.enrol", ids.length === 1 ? ids[0] : "", { count: ids.length, year: exam });
      return { enrolled: ids.length };
    });
  }
  const withdraw = (user, schoolId, studentId) => own(user, schoolId, async tx => {
    if (!await one(tx, sql`UPDATE gradepath.jamb_candidates SET status = 'withdrawn', updated_at = ${now()} WHERE student_id = ${String(studentId)} AND status = 'active' RETURNING student_id`)) throw new AppError(404, "Candidate not found.");
    await kit.audit(tx, schoolId, user, "jamb.withdraw", String(studentId));
    return { withdrawn: true };
  });

  function times(input) {
    const opens = Number(input.opensAt), closes = Number(input.closesAt);
    if (!Number.isSafeInteger(opens) || !Number.isSafeInteger(closes)) throw new AppError(400, "Choose when the mock opens and the last time to start.");
    if (closes <= opens) throw new AppError(400, "The last time to start must be after it opens.");
    if (closes - opens > 14 * DAY) throw new AppError(400, "A mock can stay open for 14 days at most.");
    if (closes < now()) throw new AppError(400, "That time has passed.");
    if (opens > now() + 400 * DAY) throw new AppError(400, "Choose a date within a year.");
    return { opens, closes };
  }
  async function schedule(user, schoolId, input = {}) {
    const title = text(input.title, 80), exam = year(input.examYear), { opens, closes } = times(input), names = await jambSubjects();
    if (title.length < 2) throw new AppError(400, "Name the mock.");
    const pools = new Map(); for (const n of names) pools.set(n, await questionsIn(n));
    if (!pools.get(ENGLISH)?.length) throw new AppError(409, "There are no Use of English questions to set a mock from.");
    return own(user, schoolId, async (tx, access) => {
      const klass = input.classId ? await one(tx, sql`SELECT id, campus_id FROM gradepath.classes WHERE id = ${String(input.classId)} AND school_id = ${schoolId} AND status = 'active'`) : null;
      if (input.classId && !klass) throw new AppError(400, "Choose a class of this school.");
      const campus = klass?.campus_id ?? (input.campusId ? String(input.campusId) : null), id = newId(), seed = randomInt(1, 2 ** 31);
      if (!access.covers("jamb.manage", campus)) throw new AppError(403, "Choose a campus or class you run JAMB for.");
      await tx.execute(sql`INSERT INTO gradepath.jamb_mocks(id, school_id, title, exam_year, campus_id, class_id, opens_at, closes_at, created_by, created_at, updated_at)
        VALUES (${id}, ${schoolId}, ${title}, ${exam}, ${campus}, ${klass?.id ?? null}, ${opens}, ${closes}, ${user.id}, ${now()}, ${now()})`);
      const used = new Map((await rows(tx, sql`SELECT q ->> 'id' AS id, count(*)::int AS n FROM gradepath.jamb_papers p JOIN gradepath.jamb_mocks m ON m.id = p.mock_id AND m.status = 'scheduled', jsonb_array_elements(p.questions) q WHERE p.school_id = ${schoolId} GROUP BY 1`)).map(r => [r.id, r.n]));
      const sets = names.filter(n => pools.get(n).length).map((n, i) => [n, pickPaper(pools.get(n), QB.questionsFor(n), seed + i, used).map(q => ({ id: q.id, topic: q.topic, stem: q.stem, options: q.options, answer: q.answer, explanation: q.explanation, ...(q.passage && { passage: q.passage, passageId: q.passageId || "" }), ...(q.image && { image: q.image }) }))]);
      await tx.execute(sql`INSERT INTO gradepath.jamb_papers(mock_id, school_id, subject, questions) VALUES ${sql.join(sets.map(([n, list]) => sql`(${id}, ${schoolId}, ${n}, ${JSON.stringify(list)}::jsonb)`), sql`, `)}`);
      const invited = await rows(tx, sql`${CANDIDATES} AND c.exam_year = ${exam} AND (${campus}::text IS NULL OR s.campus_id = ${campus}) AND (${klass?.id ?? null}::text IS NULL OR e.class_id = ${klass?.id ?? null})`);
      const size = new Map(sets.map(([n, list]) => [n, list.length])), missing = [...new Set(invited.flatMap(c => c.subjects).filter(n => !size.has(n)))].sort();
      const told = await kit.notifyStudents(tx, schoolId, invited.map(c => c.student_id), { kind: "jamb", title: "JAMB mock: " + title, body: "Open My school, then JAMB, to see when it opens.", ref: "jamb:" + id });
      await kit.audit(tx, schoolId, user, "jamb.schedule", id, { title, invited: invited.length });
      return { id, invited: invited.length, told, missing };
    });
  }
  const change = (user, schoolId, mockId, input = {}) => own(user, schoolId, async (tx, access) => {
    const m = await one(tx, sql`SELECT * FROM gradepath.jamb_mocks WHERE id = ${String(mockId)} AND school_id = ${schoolId} FOR UPDATE`);
    if (!m) throw new AppError(404, "Mock not found.");
    if (!access.covers("jamb.manage", m.campus_id)) throw new AppError(403, "Someone who runs JAMB for the whole school has to change this mock.");
    if (m.status === "cancelled") throw new AppError(409, "This mock was cancelled.");
    const begun = (await one(tx, sql`SELECT EXISTS (SELECT 1 FROM gradepath.jamb_attempts WHERE mock_id = ${m.id}) AS yes`)).yes;
    let changed = {};
    if (input.cancel === true) {
      if (begun) throw new AppError(409, "Someone has started this mock, so it can't be cancelled.");
      await tx.execute(sql`UPDATE gradepath.jamb_mocks SET status = 'cancelled', updated_at = ${now()} WHERE id = ${m.id}`);
    } else {
      const { opens, closes } = times({ opensAt: begun ? num(m.opens_at) : input.opensAt, closesAt: input.closesAt }), title = text(input.title ?? m.title, 80);
      if (title.length < 2) throw new AppError(400, "Name the mock.");
      await tx.execute(sql`UPDATE gradepath.jamb_mocks SET title = ${title}, opens_at = ${opens}, closes_at = ${closes}, updated_at = ${now()} WHERE id = ${m.id}`);
      changed = changes({ title: m.title, opensAt: num(m.opens_at), closesAt: num(m.closes_at) }, { title, opensAt: opens, closesAt: closes });
    }
    await kit.audit(tx, schoolId, user, input.cancel === true ? "jamb.cancel" : "jamb.change", m.id, { title: m.title, ...changed });
    return { mock: mockView(await one(tx, sql`${MOCKS} AND m.id = ${m.id}`)) };
  });

  /* ---------- a student's side: tx is already in that student's own context ---------- */

  /* Everyone's paper is over once the last person to start has run out of time. Until then the answers stay hidden. */
  const answersOut = m => now() > num(m.closes_at) + m.minutes * 60_000;
  /* For the student and an authorised guardian. */
  async function forStudent(tx, studentId) {
    const c = await one(tx, sql`SELECT exam_year, subjects, target FROM gradepath.jamb_candidates WHERE student_id = ${studentId} AND status = 'active'`);
    if (!c) return null;
    const mocks = await rows(tx, sql`SELECT m.*, a.submitted_at, a.score, a.max_score, a.detail, a.state, a.started_at FROM gradepath.jamb_mocks m LEFT JOIN gradepath.jamb_attempts a ON a.mock_id = m.id AND a.student_id = ${studentId}
      WHERE m.school_id = gradepath.tenant_school() AND m.exam_year = ${c.exam_year} AND m.status = 'scheduled' AND (a.id IS NOT NULL OR gradepath.jamb_invited(${studentId}, m.exam_year, m.campus_id, m.class_id)) ORDER BY m.opens_at DESC LIMIT 40`);
    return { examYear: c.exam_year, subjects: [ENGLISH, ...c.subjects], target: c.target, mocks: mocks.map(m => ({ ...mockView(m), started: Boolean(m.started_at), done: Boolean(m.submitted_at), writing: Boolean(m.started_at) && !m.submitted_at, score: m.score, max: m.max_score,
      subjects: m.submitted_at ? m.detail.subjects.map(s => ({ name: s.name, score: s.score, correct: s.correct, total: s.total })) : [], answersOut: Boolean(m.submitted_at) && answersOut(m) })) };
  }
  const shown = q => ({ id: q.id, stem: q.stem, options: q.options, passage: q.passage, image: q.image });

  async function finish(tx, attempt, state, key) {
    const result = CBT.score(state, key);
    await tx.execute(sql`UPDATE gradepath.jamb_attempts SET state = ${JSON.stringify(state)}::jsonb, submitted_at = ${now()}, score = ${result.total}, max_score = ${result.max}, detail = ${JSON.stringify(result)}::jsonb WHERE id = ${attempt.id}`);
    return { ...attempt, state, submitted_at: now(), score: result.total, max_score: result.max, detail: result };
  }
  async function load(tx, studentId, mockId) {
    const m = await one(tx, sql`SELECT * FROM gradepath.jamb_mocks WHERE id = ${String(mockId)} AND school_id = gradepath.tenant_school()`);
    if (!m || m.status === "cancelled") throw new AppError(404, "Mock not found.");
    return { m, attempt: await one(tx, sql`SELECT * FROM gradepath.jamb_attempts WHERE mock_id = ${m.id} AND student_id = ${studentId} FOR UPDATE`) };
  }
  async function view(tx, m, attempt, name, { paper = true } = {}) {
    const base = { title: m.title, candidate: name, minutes: m.minutes }, papers = await papersOf(tx, m.id, attempt.state.subjects.map(s => s.name)), key = byId(papers);
    if (!attempt.submitted_at) { const state = CBT.tick(attempt.state, now(), Infinity); attempt = state.submitted ? await finish(tx, attempt, state, key) : { ...attempt, state }; }
    const { state } = attempt;
    if (!attempt.submitted_at) return { ...base, phase: "writing", leftMs: state.remainingMs, answers: state.answers, subjects: state.subjects.map(s => ({ name: s.name, questions: paper ? s.questionIds.map(id => shown(key[id])) : [] })) };
    const out = answersOut(m), detail = attempt.detail;
    return { ...base, phase: "finished", finished: true, score: attempt.score, maxScore: attempt.max_score, questions: detail.questions, answered: detail.answered, full: FULL,
      subjects: detail.subjects.map(s => ({ name: s.name, score: s.score, correct: s.correct, total: s.total, topics: s.topics })), answersFrom: num(m.closes_at) + m.minutes * 60_000,
      review: out && paper ? state.subjects.map(s => ({ name: s.name, questions: s.questionIds.map(id => ({ ...shown(key[id]), answer: key[id].answer, explanation: key[id].explanation, given: state.answers[id] ?? null })) })) : null };
  }
  const open = async (tx, s, mockId) => { const { m, attempt } = await load(tx, s.id, mockId); if (!attempt) throw new AppError(409, "You haven't started this mock."); return view(tx, m, attempt, s.fullName); };

  /* input.start begins it or goes on with it; otherwise { answers: { questionId: choice | null }, submit }. Safe to send twice. */
  async function sit(tx, s, user, mockId, input = {}) {
    const { m, attempt } = await load(tx, s.id, mockId);
    if (input.start === true) {
      if (attempt) return view(tx, m, attempt, s.fullName); // a refresh or a second device goes on with the same attempt
      if (now() < num(m.opens_at)) throw new AppError(409, "This mock hasn't opened yet.");
      if (now() > num(m.closes_at)) throw new AppError(409, "The time to start this mock has passed.");
      const c = await one(tx, sql`SELECT subjects FROM gradepath.jamb_candidates WHERE student_id = ${s.id} AND status = 'active' AND gradepath.jamb_open_now(${m.id}, ${s.id})`);
      if (!c) throw new AppError(403, "You're not on the list for this mock. Ask your school.");
      const names = [ENGLISH, ...c.subjects], papers = await papersOf(tx, m.id, names), without = names.filter(n => !papers.has(n));
      if (without.length) throw new AppError(409, "GradePath has no questions for " + without.join(" and ") + " yet, so you can't sit this mock online. Ask your school to run it on School Box.");
      const seed = parseInt(hash(m.id + s.id).slice(0, 7), 16);
      const state = CBT.createSession({ subjects: names.map((n, i) => ({ name: n, questionIds: inGroups(papers.get(n), seed + i).map(q => q.id) })), minutes: m.minutes, now: now(), mode: "jamb", label: m.title });
      const row = { id: newId(), state, submitted_at: null };
      const place = await one(tx, sql`SELECT e.class_id FROM gradepath.enrolments e WHERE e.student_id = ${s.id} AND e.session_id = ${HERE}`);
      await guarded(() => tx.execute(sql`INSERT INTO gradepath.jamb_attempts(id, school_id, mock_id, student_id, class_id, state, started_at) VALUES (${row.id}, ${m.school_id}, ${m.id}, ${s.id}, ${place?.class_id ?? null}, ${JSON.stringify(state)}::jsonb, ${now()})`), { duplicate: "This mock has just been started on another device. Refresh to go on with it." });
      return view(tx, m, row, s.fullName);
    }
    if (!attempt) throw new AppError(409, "Start the mock first.");
    if (attempt.submitted_at) return view(tx, m, attempt, s.fullName, { paper: false });
    let state = CBT.tick(attempt.state, now(), Infinity);
    const key = byId(await papersOf(tx, m.id, state.subjects.map(x => x.name)));
    if (!state.submitted) {
      const known = new Set(state.subjects.flatMap(x => x.questionIds));
      for (const [id, choice] of Object.entries(input.answers && typeof input.answers === "object" ? input.answers : {}).slice(0, 400)) {
        if (!known.has(id)) continue;
        if (choice === null) delete state.answers[id];
        else if (Number.isInteger(choice) && choice >= 0 && choice < key[id].options.length) state.answers[id] = choice;
      }
      state.updatedAt = now();
      if (input.submit === true) state = CBT.submit(state, now());
    }
    if (state.submitted) return view(tx, m, await finish(tx, attempt, state, key), s.fullName, { paper: false });
    await tx.execute(sql`UPDATE gradepath.jamb_attempts SET state = ${JSON.stringify(state)}::jsonb WHERE id = ${attempt.id}`);
    return { finished: false, saved: Object.keys(state.answers).length, leftMs: state.remainingMs };
  }

  return { overview, report, enrol, withdraw, schedule, change, forStudent, open, sit };
}
