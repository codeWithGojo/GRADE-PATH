// Phase 4: assessment scheme, score entry, computed results, locks and report cards for a school.
// Who may do what (checked here, inside the school's Postgres context):
//   owner/admin       everything
//   subject teacher   view and enter scores for the subjects they teach in a class (class_subjects.teacher_id)
//   form teacher      view their class's scores, broadsheet and report cards; write the form teacher's comment
// Locked or published classes can't change scores (also enforced by a trigger in 007_academics).
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { inList } from "./school-kit.mjs";
import { changes, markChanges } from "./history.mjs";
import { APPROVAL_RULES, submissionFor, unapproved } from "./approvals.mjs";
import { computeResults, checkBands, defaultBands, DEFAULT_COMPONENTS, ordinal, round2 } from "./results-calc.mjs";

const STAFF = ["owner", "admin", "teacher"];
const errorCode = error => error?.code ?? error?.cause?.code;
const rows = async (tx, query) => (await tx.execute(query)).rows;
const one = async (tx, query) => (await tx.execute(query)).rows[0] || null;

export function createAcademics(tenancy, { now = () => Date.now(), newId = () => randomUUID() } = {}) {
  /* ---------- shared lookups ---------- */

  const TERM = sql`SELECT t.id, t.number, gradepath.term_name(t.school_id, t.number) AS name, t.session_id, s.name AS session_name FROM gradepath.terms t JOIN gradepath.academic_sessions s ON s.id = t.session_id`;

  async function termFor(tx, termId) {
    const term = termId
      ? await one(tx, sql`${TERM} WHERE t.id = ${String(termId)}`)
      : await one(tx, sql`${TERM} WHERE t.is_current`);
    if (!term) throw new AppError(400, termId ? "Term not found." : "Set the current term first (Year and terms).");
    return { id: term.id, number: term.number, sessionId: term.session_id, sessionName: term.session_name, name: term.name + ", " + term.session_name };
  }

  async function classFor(tx, classId) {
    const row = await one(tx, sql`SELECT id, name, level, form_teacher_id, campus_id, department_id FROM gradepath.classes WHERE id = ${String(classId)}`);
    if (!row) throw new AppError(404, "Class not found.");
    return { id: row.id, name: row.name, level: row.level, formTeacherId: row.form_teacher_id, campusId: row.campus_id, departmentId: row.department_id };
  }

  async function activeComponents(tx) {
    return (await rows(tx, sql`SELECT id, name, max_score FROM gradepath.assessment_components WHERE status = 'active' ORDER BY position, created_at`))
      .map(row => ({ id: row.id, name: row.name, maxScore: Number(row.max_score) }));
  }

  async function bandsFor(tx) {
    const list = (await rows(tx, sql`SELECT grade, min_score, points, remark FROM gradepath.grading_bands ORDER BY min_score DESC`))
      .map(row => ({ grade: row.grade, minScore: Number(row.min_score), points: row.points === null ? null : Number(row.points), remark: row.remark }));
    const kind = (await one(tx, sql`SELECT kind FROM gradepath.schools WHERE id = gradepath.tenant_school()`))?.kind;
    return { bands: list.length ? list : defaultBands(kind), custom: list.length > 0 };
  }

  async function classStudents(tx, classId, sessionId) {
    return (await rows(tx, sql`SELECT s.id, s.admission_no, s.full_name, s.gender FROM gradepath.students s
      JOIN gradepath.enrolments e ON e.student_id = s.id AND e.session_id = ${sessionId} AND e.class_id = ${classId}
      WHERE s.status = 'active' ORDER BY s.full_name`)).map(row => ({ id: row.id, admissionNo: row.admission_no, fullName: row.full_name, gender: row.gender }));
  }

  async function classSubjects(tx, classId) {
    return (await rows(tx, sql`SELECT sub.id, sub.name, cs.teacher_id FROM gradepath.class_subjects cs
      JOIN gradepath.subjects sub ON sub.id = cs.subject_id WHERE cs.class_id = ${classId} ORDER BY sub.name`))
      .map(row => ({ id: row.id, name: row.name, teacherId: row.teacher_id }));
  }

  async function lockFor(tx, termId, classId) {
    const row = await one(tx, sql`SELECT status, locked_at, published_at FROM gradepath.result_locks WHERE term_id = ${termId} AND class_id = ${classId}`);
    return row ? { status: row.status, lockedAt: Number(row.locked_at), publishedAt: row.published_at ? Number(row.published_at) : null } : { status: "open" };
  }

  /* What this user may do with a class (and optionally one subject in it). */
  async function rights(tx, userId, access, klass, subjectId = "") {
    const form = klass.formTeacherId === userId;
    const subject = subjectId ? await one(tx, sql`SELECT cs.teacher_id, s.department_id FROM gradepath.class_subjects cs JOIN gradepath.subjects s ON s.id = cs.subject_id
      WHERE cs.class_id = ${klass.id} AND cs.subject_id = ${subjectId}`) : null;
    const teaches = Boolean(subject) && subject.teacher_id === userId;
    const enter = access.covers("results.enter", klass.campusId), principal = access.covers("results.comment", klass.campusId);
    const whole = form || access.covers("results.view", klass.campusId, klass.departmentId); // every subject in the class
    return {
      view: whole || teaches || enter || access.covers("results.view", klass.campusId, subject?.department_id || klass.departmentId),
      edit: teaches || enter, whole, comment: form || principal, principal
    };
  }

  /* ---------- assessment scheme ---------- */

  async function scheme(user, schoolId) {
    return tenancy.inSchool(user.id, schoolId, STAFF, async tx => {
      const components = await activeComponents(tx);
      const { bands, custom } = await bandsFor(tx);
      return { components, totalMax: components.reduce((sum, c) => sum + c.maxScore, 0), bands, customBands: custom, defaultComponents: DEFAULT_COMPONENTS };
    });
  }

  /* Replaces the active components: [{ id?, name, maxScore }] adding up to 100. Unlisted ones are archived (their scores
     stay but stop counting). A component's maximum can't drop below a score already entered for it. */
  async function setComponents(user, schoolId, input = {}) {
    const list = Array.isArray(input.components) ? input.components.slice(0, 10) : [];
    const parsed = list.map(item => ({ id: clean(item?.id, 64), name: clean(item?.name, 30).replace(/\s+/g, " "), maxScore: Number(item?.maxScore) }));
    if (!parsed.length) throw new AppError(400, "Add at least one assessment, for example Exam 100.");
    if (parsed.some(c => !c.name)) throw new AppError(400, "Name every assessment.");
    if (parsed.some(c => !Number.isInteger(c.maxScore) || c.maxScore < 1 || c.maxScore > 100)) throw new AppError(400, "Each assessment is marked out of a whole number from 1 to 100.");
    if (new Set(parsed.map(c => c.name.toLowerCase())).size !== parsed.length) throw new AppError(400, "Two assessments have the same name.");
    const total = parsed.reduce((sum, c) => sum + c.maxScore, 0);
    if (total !== 100) throw new AppError(400, "The assessments must add up to 100 (now " + total + ").");
    return tenancy.may(user.id, schoolId, "assessment.manage", async (tx, roles, access) => {
      access.needWide("assessment.manage");
      if (await one(tx, sql`SELECT 1 AS ok FROM gradepath.result_submissions r JOIN gradepath.terms t ON t.id = r.term_id AND t.is_current WHERE r.status IN ('submitted', 'approved') LIMIT 1`))
        throw new AppError(409, "Results were already submitted for approval this term, so the assessments can't change until next term or until they are sent back.");
      const listed = list => list.map(c => c.name + " " + c.maxScore), before = listed(await activeComponents(tx));
      const existing = new Map((await rows(tx, sql`SELECT id FROM gradepath.assessment_components WHERE status = 'active'`)).map(r => [r.id, r]));
      const keep = new Set(parsed.filter(c => existing.has(c.id)).map(c => c.id));
      for (const id of existing.keys()) if (!keep.has(id)) await tx.execute(sql`UPDATE gradepath.assessment_components SET status = 'archived' WHERE id = ${id}`);
      for (const [position, c] of parsed.entries()) {
        if (keep.has(c.id)) {
          const top = await one(tx, sql`SELECT greatest((SELECT max(score) FROM gradepath.scores WHERE component_id = ${c.id}), (SELECT max(score) FROM gradepath.course_scores WHERE component_id = ${c.id})) AS top`);
          if (top?.top !== null && top?.top !== undefined && Number(top.top) > c.maxScore) throw new AppError(400, c.name + " already has a score of " + Number(top.top) + "; its maximum can't be lower.");
          await tx.execute(sql`UPDATE gradepath.assessment_components SET name = ${c.name}, max_score = ${c.maxScore}, position = ${position} WHERE id = ${c.id}`);
        } else {
          await tx.execute(sql`INSERT INTO gradepath.assessment_components(id, school_id, name, max_score, position, created_at)
            VALUES (${newId()}, ${schoolId}, ${c.name}, ${c.maxScore}, ${position}, ${now()})`);
        }
      }
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "assessment.set", detail: changes({ assessments: before }, { assessments: listed(parsed) }) });
      return activeComponents(tx);
    }).catch(error => { if (errorCode(error) === "23505") throw new AppError(409, "Two assessments have the same name."); throw error; });
  }

  /* bands: [{ grade, minScore, remark }]; an empty list goes back to GradePath's default. */
  async function setBands(user, schoolId, input = {}) {
    const list = (Array.isArray(input.bands) ? input.bands.slice(0, 15) : []).map(b => ({
      grade: clean(b?.grade, 4).toUpperCase(), minScore: Number(b?.minScore), points: b?.points === undefined || b?.points === null || b?.points === "" ? null : Number(b.points), remark: clean(b?.remark, 30)
    }));
    if (list.some(b => !b.grade)) throw new AppError(400, "Every row needs a grade.");
    const problems = list.length ? checkBands(list) : [];
    if (list.some(b => b.points !== null && !(b.points >= 0 && b.points <= 10 && round2(b.points) === b.points))) problems.push("Grade points are from 0 to 10.");
    if (list.some(b => b.points !== null) && list.some(b => b.points === null)) problems.push("Give every grade its points, or none of them.");
    if (problems.length) throw new AppError(400, problems.join(" "));
    return tenancy.may(user.id, schoolId, "assessment.manage", async (tx, roles, access) => {
      access.needWide("assessment.manage");
      const listed = rows => rows.map(b => b.grade + " from " + Number(b.minScore)), before = listed((await bandsFor(tx)).bands);
      await tx.execute(sql`DELETE FROM gradepath.grading_bands`);
      for (const b of list) await tx.execute(sql`INSERT INTO gradepath.grading_bands(school_id, grade, min_score, points, remark) VALUES (${schoolId}, ${b.grade}, ${b.minScore}, ${b.points}, ${b.remark})`);
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "grading.set", detail: changes({ grades: before }, { grades: listed((await bandsFor(tx)).bands) }) });
      return bandsFor(tx);
    });
  }

  /* ---------- score entry ---------- */

  async function scoreSheet(user, schoolId, { classId, subjectId, termId } = {}) {
    return tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => {
      const klass = await classFor(tx, classId);
      const can = await rights(tx, user.id, access, klass, String(subjectId || ""));
      if (!can.view) throw new AppError(403, "You don't teach this subject in this class.");
      const subject = (await classSubjects(tx, klass.id)).find(s => s.id === subjectId);
      if (!subject) throw new AppError(404, "This class doesn't take that subject. Add it under Classes and subjects.");
      const term = await termFor(tx, termId);
      const components = await activeComponents(tx);
      const students = await classStudents(tx, klass.id, term.sessionId);
      const entered = await rows(tx, sql`SELECT student_id, component_id, score, source FROM gradepath.scores WHERE term_id = ${term.id} AND subject_id = ${subject.id}`);
      const lock = await lockFor(tx, term.id, klass.id), approval = await submissionFor(tx, { termId: term.id, classId: klass.id, subjectId: subject.id });
      return {
        term, class: { id: klass.id, name: klass.name }, subject: { id: subject.id, name: subject.name }, components, lock, approval,
        canEdit: can.edit && !approval && lock.status === "open" && components.reduce((s, c) => s + c.maxScore, 0) === 100,
        students: students.map(student => ({
          ...student,
          scores: Object.fromEntries(entered.filter(r => r.student_id === student.id).map(r => [r.component_id, Number(r.score)])),
          fromBox: entered.filter(r => r.student_id === student.id && r.source === "box").map(r => r.component_id)
        }))
      };
    });
  }

  /* The marks these students already have in a subject this term, held until the save ends so the log can't miss a change. */
  const marksNow = async (tx, termId, subjectId, students) => new Map(students.length ? (await rows(tx, sql`SELECT student_id, component_id, score FROM gradepath.scores WHERE term_id = ${termId} AND subject_id = ${subjectId}
    AND student_id IN (${inList(students)}) ORDER BY student_id, component_id FOR UPDATE`)).map(s => [s.student_id + "/" + s.component_id, Number(s.score)]) : []);

  /* entries: [{ studentId, componentId, score }] where score null/"" clears it. All-or-nothing. */
  async function saveScores(user, schoolId, input = {}) {
    const entries = Array.isArray(input.entries) ? input.entries : [];
    if (!entries.length) throw new AppError(400, "No scores to save.");
    if (entries.length > 3000) throw new AppError(400, "Save at most 3,000 scores at a time.");
    return tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => {
      const klass = await classFor(tx, input.classId);
      const subjectId = String(input.subjectId || "");
      const can = await rights(tx, user.id, access, klass, subjectId);
      if (!can.edit) throw new AppError(403, "Only this subject's teacher or a school admin can enter these scores.");
      if (!(await classSubjects(tx, klass.id)).some(s => s.id === subjectId)) throw new AppError(404, "This class doesn't take that subject.");
      const term = await termFor(tx, input.termId);
      if ((await lockFor(tx, term.id, klass.id)).status !== "open") throw new AppError(409, "Results for " + klass.name + " are locked. Ask an admin to unlock them.");
      if (await submissionFor(tx, { termId: term.id, classId: klass.id, subjectId })) throw new AppError(409, "These scores were submitted for approval, so they can't change unless they are sent back.");
      const components = new Map((await activeComponents(tx)).map(c => [c.id, c]));
      if ([...components.values()].reduce((s, c) => s + c.maxScore, 0) !== 100) throw new AppError(400, "Set up the assessments (adding up to 100) before entering scores.");
      const enrolled = new Set((await classStudents(tx, klass.id, term.sessionId)).map(s => s.id));
      const at = now(), before = await marksNow(tx, term.id, subjectId, [...new Set(entries.map(e => String(e?.studentId || "")))]), after = new Map();
      let saved = 0, cleared = 0;
      for (const [index, entry] of entries.entries()) {
        const studentId = String(entry?.studentId || ""), componentId = String(entry?.componentId || "");
        const component = components.get(componentId);
        if (!enrolled.has(studentId)) throw new AppError(400, "Entry " + (index + 1) + ": that student isn't in " + klass.name + " this session.");
        if (!component) throw new AppError(400, "Entry " + (index + 1) + ": unknown assessment.");
        if (entry.score === null || entry.score === "" || entry.score === undefined) {
          await tx.execute(sql`DELETE FROM gradepath.scores WHERE term_id = ${term.id} AND subject_id = ${subjectId} AND student_id = ${studentId} AND component_id = ${componentId}`);
          after.set(studentId + "/" + componentId, null);
          cleared++;
          continue;
        }
        const score = Number(entry.score);
        if (!Number.isFinite(score) || score < 0 || score > component.maxScore || round2(score) !== score) {
          throw new AppError(400, "Entry " + (index + 1) + ": " + component.name + " is a number from 0 to " + component.maxScore + " (up to 2 decimal places).");
        }
        await tx.execute(sql`INSERT INTO gradepath.scores(school_id, term_id, class_id, subject_id, student_id, component_id, score, source, source_ref, updated_by, updated_at)
          VALUES (${schoolId}, ${term.id}, ${klass.id}, ${subjectId}, ${studentId}, ${componentId}, ${score}, 'manual', '', ${user.id}, ${at})
          ON CONFLICT (term_id, subject_id, student_id, component_id) DO UPDATE SET score = EXCLUDED.score, class_id = EXCLUDED.class_id,
            source = 'manual', source_ref = '', updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`);
        after.set(studentId + "/" + componentId, score);
        saved++;
      }
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "scores.save", target: klass.id + "/" + subjectId, detail: { term: term.id, saved, cleared, ...markChanges(before, after, new Map([...components].map(([id, c]) => [id, c.name]))) } });
      return { saved, cleared };
    }).catch(error => { if (errorCode(error) === "55000") throw new AppError(409, "Results for this class are locked or waiting for approval."); throw error; });
  }

  /* ---------- School Box results into a component ---------- */

  /* Box exams with results from students in this class (linked to their GradePath record). */
  async function boxExams(user, schoolId, { classId, termId } = {}) {
    return tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => {
      await tenancy.needModule(tx, "exams");
      const klass = await classFor(tx, classId);
      const can = await rights(tx, user.id, access, klass);
      const teachesAny = can.edit || Boolean(await one(tx, sql`SELECT 1 AS ok FROM gradepath.class_subjects WHERE class_id = ${klass.id} AND teacher_id = ${user.id}`));
      if (!teachesAny && !can.whole) throw new AppError(403, "You don't teach in this class.");
      const term = await termFor(tx, termId);
      const list = await rows(tx, sql`SELECT r.exam_id, max(r.exam_title) AS title, max(r.template) AS template, count(*)::int AS results, max(r.submitted_at) AS latest,
          max(r.detail) AS sample
        FROM gradepath.exam_results r JOIN gradepath.enrolments e ON e.student_id = r.student_id AND e.session_id = ${term.sessionId} AND e.class_id = ${klass.id}
        GROUP BY r.exam_id ORDER BY max(r.submitted_at) DESC LIMIT 50`);
      return list.map(row => ({
        examId: row.exam_id, title: row.title, template: row.template, results: row.results, latest: Number(row.latest),
        subjects: (() => { try { return (JSON.parse(row.sample).subjects || []).map(s => String(s.name)); } catch { return []; } })()
      }));
    });
  }

  /* Copies each student's latest result for a box exam into one assessment, scaled to its maximum. With examSubject,
     only that subject's part of the paper counts (correct / questions). Manual scores are kept unless overwrite. */
  async function importBoxScores(user, schoolId, input = {}) {
    return tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => {
      await tenancy.needModule(tx, "exams");
      const klass = await classFor(tx, input.classId);
      const subjectId = String(input.subjectId || "");
      const can = await rights(tx, user.id, access, klass, subjectId);
      if (!can.edit) throw new AppError(403, "Only this subject's teacher or a school admin can bring in these scores.");
      if (!(await classSubjects(tx, klass.id)).some(s => s.id === subjectId)) throw new AppError(404, "This class doesn't take that subject.");
      const term = await termFor(tx, input.termId);
      if ((await lockFor(tx, term.id, klass.id)).status !== "open") throw new AppError(409, "Results for " + klass.name + " are locked.");
      const component = (await activeComponents(tx)).find(c => c.id === input.componentId);
      if (!component) throw new AppError(400, "Choose the assessment these marks count towards.");
      const examSubject = clean(input.examSubject, 60);
      const results = await rows(tx, sql`SELECT DISTINCT ON (r.student_id) r.id, r.student_id, r.score, r.max_score, r.detail
        FROM gradepath.exam_results r JOIN gradepath.enrolments e ON e.student_id = r.student_id AND e.session_id = ${term.sessionId} AND e.class_id = ${klass.id}
        WHERE r.exam_id = ${clean(input.examId, 64)} ORDER BY r.student_id, r.submitted_at DESC`);
      if (!results.length) throw new AppError(404, "No results from that exam for students in " + klass.name + ".");
      const manual = new Set((await rows(tx, sql`SELECT student_id FROM gradepath.scores WHERE term_id = ${term.id} AND subject_id = ${subjectId}
        AND component_id = ${component.id} AND source = 'manual'`)).map(r => r.student_id));
      const at = now(), before = await marksNow(tx, term.id, subjectId, results.map(r => r.student_id)), after = new Map();
      let imported = 0, kept = 0, missing = 0;
      for (const result of results) {
        if (manual.has(result.student_id) && !input.overwrite) { kept++; continue; }
        let fraction = Number(result.score) / Number(result.max_score);
        if (examSubject) {
          const part = (() => { try { return (JSON.parse(result.detail).subjects || []).find(s => s.name === examSubject); } catch { return null; } })();
          if (!part || !(part.total > 0)) { missing++; continue; }
          fraction = part.correct / part.total;
        }
        const score = round2(Math.min(1, Math.max(0, fraction)) * component.maxScore);
        await tx.execute(sql`INSERT INTO gradepath.scores(school_id, term_id, class_id, subject_id, student_id, component_id, score, source, source_ref, updated_by, updated_at)
          VALUES (${schoolId}, ${term.id}, ${klass.id}, ${subjectId}, ${result.student_id}, ${component.id}, ${score}, 'box', ${result.id}, ${user.id}, ${at})
          ON CONFLICT (term_id, subject_id, student_id, component_id) DO UPDATE SET score = EXCLUDED.score, class_id = EXCLUDED.class_id,
            source = 'box', source_ref = EXCLUDED.source_ref, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`);
        after.set(result.student_id + "/" + component.id, score);
        imported++;
      }
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "scores.import", target: klass.id + "/" + subjectId, detail: { examId: input.examId, imported, kept, missing, ...markChanges(before, after, new Map([[component.id, component.name]])) } });
      return { imported, kept, missing };
    }).catch(error => { if (errorCode(error) === "55000") throw new AppError(409, "Results for this class are locked or waiting for approval."); throw error; });
  }

  /* ---------- results, locks, report cards ---------- */

  async function classResults(tx, klass, term) {
    const components = await activeComponents(tx);
    const subjects = await classSubjects(tx, klass.id);
    const students = await classStudents(tx, klass.id, term.sessionId);
    const scores = (await rows(tx, sql`SELECT student_id, subject_id, component_id, score FROM gradepath.scores WHERE term_id = ${term.id} AND class_id = ${klass.id}`))
      .map(r => ({ studentId: r.student_id, subjectId: r.subject_id, componentId: r.component_id, score: Number(r.score) }));
    const { bands } = await bandsFor(tx);
    return { components, subjects, bands, ...computeResults({ components, subjects, students, scores, bands }) };
  }

  async function broadsheet(user, schoolId, { classId, termId } = {}) {
    return tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => {
      const klass = await classFor(tx, classId);
      const can = await rights(tx, user.id, access, klass);
      if (!can.whole) throw new AppError(403, "Only the form teacher or a school admin can see the whole class's results.");
      const term = await termFor(tx, termId);
      const results = await classResults(tx, klass, term);
      return {
        term, class: { id: klass.id, name: klass.name }, lock: await lockFor(tx, term.id, klass.id), unapproved: await unapproved(tx, term.id, klass.id), components: results.components,
        subjects: results.subjects, classSize: results.classSize,
        students: results.students.map(p => ({ ...p, positionText: p.position ? ordinal(p.position) : "" }))
      };
    });
  }

  /* admin: lock (no more changes), publish (locked + visible on report cards for parents later), open (unlock). */
  async function setLock(user, schoolId, input = {}) {
    const status = ["locked", "published", "open"].includes(input.status) ? input.status : "";
    if (!status) throw new AppError(400, "Choose lock, publish or unlock.");
    return tenancy.may(user.id, schoolId, "results.publish", async (tx, roles, access) => {
      const klass = await classFor(tx, input.classId);
      access.needAt("results.publish", klass.campusId);
      const term = await termFor(tx, input.termId);
      const waiting = status === "published" ? await unapproved(tx, term.id, klass.id) : [];
      if (waiting.length) throw new AppError(409, "Not approved yet: " + waiting.join(", ") + ".");
      const at = now();
      if (status === "open") await tx.execute(sql`DELETE FROM gradepath.result_locks WHERE term_id = ${term.id} AND class_id = ${klass.id}`);
      else await tx.execute(sql`INSERT INTO gradepath.result_locks(school_id, term_id, class_id, status, locked_by, locked_at, published_at)
        VALUES (${schoolId}, ${term.id}, ${klass.id}, ${status}, ${user.id}, ${at}, ${status === "published" ? at : null})
        ON CONFLICT (term_id, class_id) DO UPDATE SET status = EXCLUDED.status, locked_by = EXCLUDED.locked_by,
          published_at = CASE WHEN EXCLUDED.status = 'published' THEN coalesce(gradepath.result_locks.published_at, EXCLUDED.locked_at) ELSE NULL END`);
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "results." + status, target: klass.id, detail: { term: term.id } });
      return { ...(await lockFor(tx, term.id, klass.id)), termId: term.id, classId: klass.id };
    }).catch(error => { if ((error?.constraint ?? error?.cause?.constraint) === "results_not_approved") throw new AppError(409, APPROVAL_RULES.results_not_approved); throw error; });
  }

  async function studentClass(tx, studentId, sessionId) {
    const row = await one(tx, sql`SELECT s.id, s.admission_no, s.full_name, s.gender, e.class_id FROM gradepath.students s
      LEFT JOIN gradepath.enrolments e ON e.student_id = s.id AND e.session_id = ${sessionId} WHERE s.id = ${String(studentId)}`);
    if (!row) throw new AppError(404, "Student not found.");
    if (!row.class_id) throw new AppError(400, "This student isn't in a class this session.");
    return row;
  }

  async function reportCard(user, schoolId, { studentId, termId } = {}) {
    return tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => {
      const term = await termFor(tx, termId);
      const student = await studentClass(tx, studentId, term.sessionId);
      const klass = await classFor(tx, student.class_id);
      const can = await rights(tx, user.id, access, klass);
      if (!can.whole) throw new AppError(403, "Only the form teacher or a school admin can open report cards for this class.");
      return { ...(await cardData(tx, schoolId, student, klass, term)), canEditForm: can.comment, canEditPrincipal: can.principal };
    });
  }

  /* The report card itself; callers decide who may see it. Used by staff (above) and guardians (server/guardians.mjs). */
  async function cardData(tx, schoolId, student, klass, term) {
    const results = await classResults(tx, klass, term);
    const me = results.students.find(p => p.id === student.id);
    if (!me) throw new AppError(404, "This student has no report card for that term.");
    const school = await one(tx, sql`SELECT s.name, a.head_title FROM gradepath.schools s LEFT JOIN gradepath.academic_settings a ON a.school_id = s.id WHERE s.id = ${schoolId}`);
    const comment = await one(tx, sql`SELECT form_comment, principal_comment, days_open, days_present FROM gradepath.report_comments WHERE term_id = ${term.id} AND student_id = ${student.id}`);
    const formTeacher = klass.formTeacherId ? await one(tx, sql`SELECT display_name FROM gradepath.users WHERE id = ${klass.formTeacherId}`) : null;
    return {
      school: { name: school.name }, headTitle: school.head_title || "Principal", term, class: { id: klass.id, name: klass.name }, classSize: results.classSize,
      lock: await lockFor(tx, term.id, klass.id), components: results.components, bands: results.bands,
      student: { id: student.id, admissionNo: student.admission_no, fullName: student.full_name, gender: student.gender },
      subjects: results.subjects.filter(s => me.subjects[s.id]).map(s => ({
        id: s.id, name: s.name, ...me.subjects[s.id], positionText: ordinal(me.subjects[s.id].position), classAverage: s.average, highest: s.highest, lowest: s.lowest
      })),
      overall: { offered: me.offered, total: me.total, average: me.average, position: me.position, positionText: me.position ? ordinal(me.position) : "" },
      comments: { formComment: comment?.form_comment || "", principalComment: comment?.principal_comment || "",
        daysOpen: comment?.days_open ?? null, daysPresent: comment?.days_present ?? null },
      formTeacher: formTeacher?.display_name || ""
    };
  }

  /* For a caller that has already checked access inside tx: the card for one student and term, or null if that class's
     results aren't published (guardians only ever see published results). */
  async function publishedCardIn(tx, schoolId, studentId, termId) {
    const term = await termFor(tx, termId);
    const student = await studentClass(tx, studentId, term.sessionId);
    const klass = await classFor(tx, student.class_id);
    if ((await lockFor(tx, term.id, klass.id)).status !== "published") return null;
    return cardData(tx, schoolId, student, klass, term);
  }

  async function saveComments(user, schoolId, input = {}) {
    return tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => {
      const term = await termFor(tx, input.termId);
      const student = await studentClass(tx, input.studentId, term.sessionId);
      const klass = await classFor(tx, student.class_id);
      const can = await rights(tx, user.id, access, klass);
      if (!can.comment) throw new AppError(403, "Only the form teacher or a school admin can write these comments.");
      if (input.principalComment !== undefined && !can.principal) throw new AppError(403, "Only a school admin can write the principal's comment.");
      const days = value => {
        if (value === undefined) return undefined;
        if (value === null || value === "") return null;
        const n = Number(value);
        if (!Number.isInteger(n) || n < 0 || n > 200) throw new AppError(400, "Days are whole numbers from 0 to 200.");
        return n;
      };
      const current = await one(tx, sql`SELECT * FROM gradepath.report_comments WHERE term_id = ${term.id} AND student_id = ${student.id}`);
      const next = {
        form: input.formComment !== undefined ? clean(input.formComment, 400) : current?.form_comment ?? "",
        principal: input.principalComment !== undefined ? clean(input.principalComment, 400) : current?.principal_comment ?? "",
        open: days(input.daysOpen) !== undefined ? days(input.daysOpen) : current?.days_open ?? null,
        present: days(input.daysPresent) !== undefined ? days(input.daysPresent) : current?.days_present ?? null
      };
      if (next.open !== null && next.present !== null && next.present > next.open) throw new AppError(400, "Days present can't be more than days the school opened.");
      await tx.execute(sql`INSERT INTO gradepath.report_comments(school_id, term_id, student_id, form_comment, principal_comment, days_open, days_present, updated_by, updated_at)
        VALUES (${schoolId}, ${term.id}, ${student.id}, ${next.form}, ${next.principal}, ${next.open}, ${next.present}, ${user.id}, ${now()})
        ON CONFLICT (term_id, student_id) DO UPDATE SET form_comment = EXCLUDED.form_comment, principal_comment = EXCLUDED.principal_comment,
          days_open = EXCLUDED.days_open, days_present = EXCLUDED.days_present, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`);
      return { formComment: next.form, principalComment: next.principal, daysOpen: next.open, daysPresent: next.present };
    });
  }

  /* What score sheets this user can open in the current term: [{ classId, className, subjectId, subjectName, canEdit }]. */
  async function mySheets(user, schoolId) {
    return tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => {
      const list = await rows(tx, sql`SELECT c.id AS class_id, c.name AS class_name, c.form_teacher_id, c.campus_id, coalesce(s.department_id, c.department_id) AS department_id, s.id AS subject_id, s.name AS subject_name, cs.teacher_id
        FROM gradepath.class_subjects cs JOIN gradepath.classes c ON c.id = cs.class_id JOIN gradepath.subjects s ON s.id = cs.subject_id
        WHERE c.status = 'active' ORDER BY c.name, s.name`);
      const edits = r => r.teacher_id === user.id || access.covers("results.enter", r.campus_id);
      const sees = r => r.form_teacher_id === user.id || edits(r) || access.covers("results.view", r.campus_id, r.department_id);
      return list.filter(sees).map(r => ({
        classId: r.class_id, className: r.class_name, subjectId: r.subject_id, subjectName: r.subject_name,
        canEdit: edits(r), formTeacher: r.form_teacher_id === user.id || access.covers("results.view", r.campus_id)
      }));
    });
  }

  return { scheme, setComponents, setBands, scoreSheet, saveScores, boxExams, importBoxScores, broadsheet, setLock, reportCard, saveComments, mySheets, publishedCardIn, activeComponents, bandsFor };
}
