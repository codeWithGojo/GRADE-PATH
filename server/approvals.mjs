// Results approval (migration 017). The school sets up to four stages. A teacher or lecturer submits one subject or course,
// each stage is approved by someone holding its permission, and only then can the results be published. Marks are frozen
// from submitting until they are sent back. With no stages set, publishing works as it did before.
// The database refuses the same things again: approving your own work, approving twice, publishing without approval.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { guarded, inList, num, one, rows, STAFF, text } from "./school-kit.mjs";
import { changes } from "./history.mjs";
import { gradeFor, round2 } from "./results-calc.mjs";

export const APPROVAL_RULES = {
  results_no_stages: "Your school has no approval steps, so results don't need submitting.",
  results_already_decided: "Someone has already decided on these results. Open them again to see.",
  results_own_work: "You submitted or entered these marks, so someone else has to approve them.",
  results_same_person: "You approved an earlier step, so someone else has to approve this one.",
  results_not_approved: "These results haven't been approved yet.",
  result_submissions_one_subject: "These results are already submitted.",
  result_submissions_one_course: "These results are already submitted.",
  result_decisions_once: "Someone has just approved this step.",
  result_decisions_reason: "Say what needs correcting."
};
const LIVE = sql`('submitted', 'approved')`;
export const stagesIn = async tx => (await rows(tx, sql`SELECT name, permission FROM gradepath.approval_stages ORDER BY position`)).map(s => ({ name: s.name, permission: s.permission }));
const progress = r => ({ id: r.id, status: r.status, step: r.step, steps: r.stages.length, waitingFor: r.status === "submitted" ? r.stages[r.step].name : null });
/* The live submission of one subject or course, or null. Its marks can't change. */
export async function submissionFor(tx, { termId, classId, subjectId, offeringId }) {
  const row = await one(tx, sql`SELECT id, status, step, stages FROM gradepath.result_submissions WHERE status IN ${LIVE}
    AND ${offeringId ? sql`offering_id = ${offeringId}` : sql`term_id = ${termId} AND class_id = ${classId} AND subject_id = ${subjectId}`}`);
  return row ? progress(row) : null;
}
/* Subjects of a class that have scores but no approval, when the school uses approval. */
export const unapproved = async (tx, termId, classId) => (await rows(tx, sql`SELECT s.name FROM gradepath.class_subjects cs JOIN gradepath.subjects s ON s.id = cs.subject_id
  WHERE cs.class_id = ${classId} AND EXISTS (SELECT 1 FROM gradepath.approval_stages) AND EXISTS (SELECT 1 FROM gradepath.scores x WHERE x.term_id = ${termId} AND x.class_id = cs.class_id AND x.subject_id = cs.subject_id)
    AND NOT EXISTS (SELECT 1 FROM gradepath.result_submissions r WHERE r.term_id = ${termId} AND r.class_id = cs.class_id AND r.subject_id = cs.subject_id AND r.status = 'approved') ORDER BY s.name`)).map(r => r.name);

export function createApprovals(kit, academics) {
  const { tenancy, now, newId } = kit;
  const inStaff = (user, schoolId, work) => tenancy.inSchool(user.id, schoolId, STAFF, (tx, roles, access) => work(tx, access));
  const kept = work => guarded(work, { rules: APPROVAL_RULES }).catch(error => {
    if ((error?.code ?? error?.cause?.code) === "55000") throw new AppError(409, "These results are locked or published. Reopen them first.");
    if (error instanceof AppError && error.status === 400 && Object.values(APPROVAL_RULES).includes(error.message) && error.message !== APPROVAL_RULES.result_decisions_reason) error.status = 409;
    throw error;
  });

  /* stages: [{ name, permission }] in order; an empty list switches approval off. What is already submitted keeps the steps it was submitted with. */
  async function saveStages(user, schoolId, input = {}) {
    const stages = (Array.isArray(input.stages) ? input.stages : []).map(s => ({ name: text(s?.name, 40), permission: String(s?.permission || "") }));
    if (stages.length > 4) throw new AppError(400, "Use at most four approval steps.");
    if (stages.some(s => s.name.length < 2 || !["results.review", "results.approve"].includes(s.permission))) throw new AppError(400, "Give every step a name and choose who can approve it.");
    if (new Set(stages.map(s => s.name.toLowerCase())).size !== stages.length) throw new AppError(400, "Two steps have the same name.");
    return tenancy.mayWide(user.id, schoolId, "assessment.manage", async tx => {
      const before = (await rows(tx, sql`SELECT name FROM gradepath.approval_stages WHERE school_id = ${schoolId} ORDER BY position`)).map(s => s.name);
      await tx.execute(sql`DELETE FROM gradepath.approval_stages WHERE school_id = ${schoolId}`);
      for (const [i, s] of stages.entries()) await tx.execute(sql`INSERT INTO gradepath.approval_stages(school_id, position, name, permission) VALUES (${schoolId}, ${i + 1}, ${s.name}, ${s.permission})`);
      await kit.audit(tx, schoolId, user, "approval.stages", schoolId, changes({ steps: before }, { steps: stages.map(s => s.name) }));
      return { stages };
    });
  }
  const getStages = (user, schoolId) => inStaff(user, schoolId, async tx => ({ stages: await stagesIn(tx) }));

  const PERSON = id => sql`(SELECT coalesce(nullif(p.full_name, ''), nullif(u.display_name, ''), 'Staff member') FROM gradepath.users u LEFT JOIN gradepath.staff_profiles p ON p.user_id = u.id AND p.school_id = gradepath.tenant_school() WHERE u.id = ${id})`;
  const LIST = user => sql`SELECT r.id, r.term_id, r.class_id, r.subject_id, r.offering_id, r.stages, r.step, r.status, r.submitted_by, r.submitted_at, r.updated_at, ${PERSON(sql`r.submitted_by`)} AS submitter,
      coalesce(co.code, s.name) AS name, coalesce(co.title, '') AS title, coalesce(c.name, '') AS class_name, coalesce(c.campus_id, o.campus_id) AS campus_id, coalesce(co.department_id, s.department_id, c.department_id) AS department_id,
      CASE WHEN r.offering_id IS NULL THEN coalesce((SELECT l.status FROM gradepath.result_locks l WHERE l.term_id = r.term_id AND l.class_id = r.class_id), 'open') ELSE o.status END AS results,
      (r.submitted_by = ${user.id} OR EXISTS (SELECT 1 FROM gradepath.scores x WHERE r.offering_id IS NULL AND x.term_id = r.term_id AND x.class_id = r.class_id AND x.subject_id = r.subject_id AND x.updated_by = ${user.id})
        OR EXISTS (SELECT 1 FROM gradepath.course_scores x WHERE x.offering_id = r.offering_id AND x.updated_by = ${user.id})) IS TRUE AS own,
      EXISTS (SELECT 1 FROM gradepath.result_decisions d WHERE d.submission_id = r.id AND d.decision = 'approve' AND d.decided_by = ${user.id}) AS approved_before,
      (SELECT d.note FROM gradepath.result_decisions d WHERE d.submission_id = r.id AND d.decision = 'return') AS returned_note
    FROM gradepath.result_submissions r LEFT JOIN gradepath.classes c ON c.id = r.class_id LEFT JOIN gradepath.subjects s ON s.id = r.subject_id
      LEFT JOIN gradepath.course_offerings o ON o.id = r.offering_id LEFT JOIN gradepath.courses co ON co.id = o.course_id`;
  function shape(r, user, access) {
    const has = key => access.covers(key, r.campus_id, r.department_id), stage = r.status === "submitted" ? r.stages[r.step] : null, turn = Boolean(stage && has(stage.permission));
    return {
      ...progress(r), kind: r.offering_id ? "course" : "subject", name: r.name, title: r.title, className: r.class_name, submittedBy: r.submitter || "A former member of staff", submittedAt: num(r.submitted_at), updatedAt: num(r.updated_at), results: r.results, note: r.returned_note || "",
      can: {
        approve: turn && !r.own && !r.approved_before, why: turn && r.own ? APPROVAL_RULES.results_own_work : turn && r.approved_before ? APPROVAL_RULES.results_same_person : "",
        sendBack: ["submitted", "approved"].includes(r.status) && r.results === "open" && (turn || has("results.approve") || has("results.publish")),
        withdraw: r.status === "submitted" && r.step === 0 && r.submitted_by === user.id
      }
    };
  }

  /* This term's submissions this person may see, and what they could submit now. */
  const list = (user, schoolId, { termId } = {}) => inStaff(user, schoolId, async (tx, access) => {
    const term = await kit.needTerm(tx, termId), stages = await stagesIn(tx);
    // A closed one is left out once the same subject or course has been submitted again.
    const items = (await rows(tx, sql`${LIST(user)} WHERE r.term_id = ${term.id} AND r.status <> 'withdrawn' AND (r.status <> 'returned' OR NOT EXISTS (SELECT 1 FROM gradepath.result_submissions n
        WHERE n.term_id = r.term_id AND n.class_id IS NOT DISTINCT FROM r.class_id AND n.subject_id IS NOT DISTINCT FROM r.subject_id AND n.offering_id IS NOT DISTINCT FROM r.offering_id AND n.status <> 'withdrawn' AND (n.submitted_at, n.id) > (r.submitted_at, r.id)))
      ORDER BY r.updated_at DESC, r.id LIMIT 500`)).map(r => shape(r, user, access));
    // Read once and kept: the row rules on submissions cost too much to check again for every class and subject.
    const live = sql`WITH live AS MATERIALIZED (SELECT class_id, subject_id, offering_id FROM gradepath.result_submissions WHERE term_id = ${term.id} AND status IN ${LIVE})`;
    const ready = !stages.length ? [] : [
      ...(await rows(tx, sql`${live} SELECT c.id AS class_id, c.name AS class_name, c.campus_id, s.id AS subject_id, s.name, cs.teacher_id FROM gradepath.class_subjects cs JOIN gradepath.classes c ON c.id = cs.class_id AND c.status = 'active' JOIN gradepath.subjects s ON s.id = cs.subject_id
        WHERE EXISTS (SELECT 1 FROM gradepath.scores x WHERE x.term_id = ${term.id} AND x.class_id = c.id AND x.subject_id = s.id) AND NOT EXISTS (SELECT 1 FROM gradepath.result_locks l WHERE l.term_id = ${term.id} AND l.class_id = c.id)
          AND NOT EXISTS (SELECT 1 FROM live r WHERE r.class_id = c.id AND r.subject_id = s.id) ORDER BY c.name, s.name`))
        .filter(r => r.teacher_id === user.id || access.covers("results.enter", r.campus_id)).map(r => ({ kind: "subject", classId: r.class_id, subjectId: r.subject_id, name: r.name, className: r.class_name })),
      ...(await rows(tx, sql`${live} SELECT o.id, o.campus_id, o.lecturer_id, c.code, c.title, c.department_id FROM gradepath.course_offerings o JOIN gradepath.courses c ON c.id = o.course_id WHERE o.term_id = ${term.id} AND o.status = 'open' AND gradepath.tenant_module('programmes')
          AND EXISTS (SELECT 1 FROM gradepath.course_scores x WHERE x.offering_id = o.id) AND NOT EXISTS (SELECT 1 FROM live r WHERE r.offering_id = o.id) ORDER BY c.code`))
        .filter(o => o.lecturer_id === user.id || access.covers("results.enter", o.campus_id, o.department_id)).map(o => ({ kind: "course", offeringId: o.id, name: o.code, title: o.title, className: "" }))
    ];
    return { term: { id: term.id, name: term.name + ", " + term.session_name }, stages, items, ready };
  });

  /* Submissions of any term that this person can approve now, or sent in and still wait for someone. */
  async function pending(tx, user, access) {
    const held = ["results.review", "results.approve"].filter(key => access.can(key));
    return (await rows(tx, sql`SELECT y.*, gradepath.term_name(t.school_id, t.number) || ', ' || n.name AS term FROM (${LIST(user)} WHERE r.status = 'submitted' AND (r.submitted_by = ${user.id}${held.length ? sql` OR r.stages -> r.step ->> 'permission' IN (${inList(held)})` : sql``})) y
        JOIN gradepath.terms t ON t.id = y.term_id JOIN gradepath.academic_sessions n ON n.id = t.session_id ORDER BY y.submitted_at, y.id LIMIT 500`)).map(r => {
      const { id, step, steps, waitingFor, name, title, className, submittedBy, submittedAt, can } = shape(r, user, access);
      return { id, title: name + (className ? ", " + className : title ? " " + title : ""), about: r.term, stage: waitingFor, step, steps, askedBy: submittedBy, askedAt: submittedAt, mine: r.submitted_by === user.id, can };
    }).filter(i => i.mine || i.can.approve);
  }

  /* Everyone's marks for one submission's subject or course: [{ id, fullName, admissionNo, scores, total }]. */
  async function marksOf(tx, r, components) {
    const people = r.offering_id
      ? await rows(tx, sql`SELECT s.id, s.full_name, s.admission_no FROM gradepath.course_registrations g JOIN gradepath.students s ON s.id = g.student_id WHERE g.offering_id = ${r.offering_id} AND g.dropped_at IS NULL ORDER BY s.full_name`)
      : await rows(tx, sql`SELECT s.id, s.full_name, s.admission_no FROM gradepath.enrolments e JOIN gradepath.terms t ON t.id = ${r.term_id} AND t.session_id = e.session_id JOIN gradepath.students s ON s.id = e.student_id AND s.status = 'active' WHERE e.class_id = ${r.class_id} ORDER BY s.full_name`);
    const marks = components.length ? await rows(tx, sql`SELECT student_id, component_id, score FROM ${r.offering_id ? sql`gradepath.course_scores WHERE offering_id = ${r.offering_id}` : sql`gradepath.scores WHERE term_id = ${r.term_id} AND class_id = ${r.class_id} AND subject_id = ${r.subject_id}`}
      AND component_id IN (${inList(components.map(c => c.id))})`) : [];
    const byStudent = new Map();
    for (const m of marks) (byStudent.get(m.student_id) ?? byStudent.set(m.student_id, {}).get(m.student_id))[m.component_id] = Number(m.score);
    return people.map(p => { const scores = byStudent.get(p.id) || {}, list = Object.values(scores); return { id: p.id, fullName: p.full_name, admissionNo: p.admission_no, scores, total: list.length ? round2(list.reduce((a, b) => a + b, 0)) : null }; });
  }
  async function needSubmission(tx, user, id) {
    const row = await one(tx, sql`${LIST(user)} WHERE r.id = ${String(id)}`);
    if (!row) throw new AppError(404, "Submission not found.");
    return row;
  }
  const detail = (user, schoolId, id) => inStaff(user, schoolId, async (tx, access) => {
    const r = await needSubmission(tx, user, id), components = await academics.activeComponents(tx), { bands } = await academics.bandsFor(tx);
    const has = key => access.covers(key, r.campus_id, r.department_id);
    const mayRead = r.submitted_by === user.id || r.own || ["results.view", "results.enter", "results.publish", "results.review", "results.approve"].some(has);
    if (!mayRead) throw new AppError(403, "You can't open these marks.");
    const decisions = await rows(tx, sql`SELECT d.step, d.stage, d.decision, d.note, d.decided_at, ${PERSON(sql`d.decided_by`)} AS person FROM gradepath.result_decisions d WHERE d.submission_id = ${r.id} ORDER BY d.decided_at, d.step`);
    return {
      ...shape(r, user, access), stages: r.stages.map(s => s.name), components: components.map(c => ({ id: c.id, name: c.name, maxScore: c.maxScore })),
      students: (await marksOf(tx, r, components)).map(s => ({ ...s, grade: s.total === null ? "" : gradeFor(s.total, bands).grade })),
      history: decisions.map(d => ({ stage: d.stage, decision: d.decision, note: d.note, by: d.person || "A former member of staff", at: num(d.decided_at) }))
    };
  });

  /* { offeringId } or { classId, subjectId, termId }. Asks once when some students have no marks (confirmed: true goes on). */
  const submit = (user, schoolId, input = {}) => inStaff(user, schoolId, (tx, access) => kept(async () => {
    if (!(await stagesIn(tx)).length) throw new AppError(409, APPROVAL_RULES.results_no_stages);
    const target = { offering_id: null, class_id: null, subject_id: null, term_id: null }; let name;
    if (input.offeringId) {
      await tenancy.needModule(tx, "programmes");
      const o = await one(tx, sql`SELECT o.id, o.term_id, o.campus_id, o.lecturer_id, c.code, c.department_id FROM gradepath.course_offerings o JOIN gradepath.courses c ON c.id = o.course_id WHERE o.id = ${String(input.offeringId)}`);
      if (!o) throw new AppError(404, "Course not found this term.");
      if (o.lecturer_id !== user.id && !access.covers("results.enter", o.campus_id, o.department_id)) throw new AppError(403, "Only this course's lecturer can submit its results.");
      target.offering_id = o.id; target.term_id = o.term_id; name = o.code;
    } else {
      const term = await kit.needTerm(tx, input.termId), c = await one(tx, sql`SELECT c.id, c.name, c.campus_id, s.id AS subject_id, s.name AS subject, cs.teacher_id FROM gradepath.class_subjects cs JOIN gradepath.classes c ON c.id = cs.class_id JOIN gradepath.subjects s ON s.id = cs.subject_id
        WHERE cs.class_id = ${String(input.classId || "")} AND cs.subject_id = ${String(input.subjectId || "")}`);
      if (!c) throw new AppError(404, "This class doesn't take that subject.");
      if (c.teacher_id !== user.id && !access.covers("results.enter", c.campus_id)) throw new AppError(403, "Only this subject's teacher can submit its results.");
      Object.assign(target, { class_id: c.id, subject_id: c.subject_id, term_id: term.id }); name = c.subject + ", " + c.name;
    }
    const components = await academics.activeComponents(tx);
    if (components.reduce((sum, c) => sum + c.maxScore, 0) !== 100) throw new AppError(400, "The assessments must add up to 100 before results can be submitted.");
    // The submission comes first: from here on nobody can change the marks being counted.
    const id = newId(), at = now();
    await tx.execute(sql`INSERT INTO gradepath.result_submissions(id, school_id, term_id, class_id, subject_id, offering_id, submitted_by, submitted_at, updated_at)
      VALUES (${id}, ${schoolId}, ${target.term_id}, ${target.class_id}, ${target.subject_id}, ${target.offering_id}, ${user.id}, ${at}, ${at})`);
    const marks = await marksOf(tx, target, components), blank = marks.filter(m => m.total === null).length;
    if (blank === marks.length) throw new AppError(409, "There are no marks to submit yet.");
    if (blank && input.confirmed !== true) throw new AppError(409, blank + (blank === 1 ? " student has" : " students have") + " no marks yet.");
    await kit.audit(tx, schoolId, user, "approval.submit", id, { results: name, students: marks.length - blank });
    return { id };
  }));

  const decide = (user, schoolId, id, input = {}) => inStaff(user, schoolId, (tx, access) => kept(async () => {
    const decision = ["approve", "return"].includes(input.decision) ? input.decision : "", note = clean(input.note, 400);
    if (!decision) throw new AppError(400, "Choose approve or send back.");
    const r = await needSubmission(tx, user, id), { can } = shape(r, user, access);
    if (!["submitted", "approved"].includes(r.status) || (r.status === "approved" && decision === "approve")) throw new AppError(409, APPROVAL_RULES.results_already_decided);
    if (decision === "return" && r.results !== "open") throw new AppError(409, "These results are locked or published. Reopen them first.");
    if (decision === "approve" ? !can.approve : !can.sendBack) throw new AppError(403, can.why || "This step is for someone else to decide.");
    if (decision === "return" && !note) throw new AppError(400, APPROVAL_RULES.result_decisions_reason);
    // Someone may have decided since the page was opened: approving always means the step that was on the screen.
    if (decision === "approve" && input.step !== undefined && Number(input.step) !== r.step) throw new AppError(409, APPROVAL_RULES.results_already_decided);
    await tx.execute(sql`INSERT INTO gradepath.result_decisions(id, school_id, submission_id, decision, note, decided_by, decided_at) VALUES (${newId()}, ${schoolId}, ${r.id}, ${decision}, ${note}, ${user.id}, ${now()})`);
    await kit.audit(tx, schoolId, user, "approval." + decision, r.id, { results: r.name + (r.class_name ? ", " + r.class_name : ""), step: r.stages[r.step]?.name || "" });
    const after = await one(tx, sql`SELECT id, status, step, stages FROM gradepath.result_submissions WHERE id = ${r.id}`);
    return progress(after);
  }));

  const withdraw = (user, schoolId, id) => inStaff(user, schoolId, (tx, access) => kept(async () => {
    const r = await needSubmission(tx, user, id);
    if (!shape(r, user, access).can.withdraw) throw new AppError(409, "Only the person who submitted these results can take them back, and only before anyone approves them.");
    await tx.execute(sql`UPDATE gradepath.result_submissions SET status = 'withdrawn', updated_at = ${now()} WHERE id = ${r.id}`);
    await kit.audit(tx, schoolId, user, "approval.withdraw", r.id, { results: r.name });
    return { ok: true };
  }));

  return { getStages, saveStages, list, pending, detail, submit, decide, withdraw };
}
