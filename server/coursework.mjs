// Assignments, submissions, grading and learning resources. Only the teacher of that class and subject (or an admin)
// may set or grade work; students hand in from their own account.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { rows, one, num, text, STAFF, guarded, page } from "./school-kit.mjs";

const MAX_FILES = 3;

export function createCoursework(kit, guardians) {
  const { tenancy, now, newId } = kit;
  const inSchool = (user, schoolId, work) => tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => {
    await tenancy.needModule(tx, "coursework");
    return work(tx, roles, access);
  });
  /* Every class where this person manages coursework, plus the subjects they teach. */
  const reachable = (access, a, user) => sql`(${kit.atCampus(sql`c.campus_id`, access.campuses("coursework.manage"))} OR EXISTS (SELECT 1 FROM gradepath.class_subjects cs
    WHERE cs.class_id = ${a}.class_id AND cs.subject_id = ${a}.subject_id AND cs.teacher_id = ${user.id}))`;

  const assignment = a => ({ id: a.id, classId: a.class_id, className: a.class_name, subjectId: a.subject_id, subject: a.subject_name, title: a.title, instructions: a.instructions,
    dueAt: num(a.due_at), maxScore: num(a.max_score), allowLate: a.allow_late, status: a.status, submitted: a.submitted, graded: a.graded, classSize: a.class_size });
  const ASSIGNMENTS = sql`SELECT a.*, c.name AS class_name, s.name AS subject_name,
      (SELECT count(*)::int FROM gradepath.submissions x WHERE x.assignment_id = a.id) AS submitted,
      (SELECT count(*)::int FROM gradepath.submissions x WHERE x.assignment_id = a.id AND x.score IS NOT NULL) AS graded,
      (SELECT count(*)::int FROM gradepath.enrolments e JOIN gradepath.terms t ON t.id = a.term_id JOIN gradepath.students st ON st.id = e.student_id AND st.status = 'active'
        WHERE e.class_id = a.class_id AND e.session_id = t.session_id) AS class_size
    FROM gradepath.assignments a JOIN gradepath.classes c ON c.id = a.class_id JOIN gradepath.subjects s ON s.id = a.subject_id`;

  async function needTeaching(tx, classId, subjectId) {
    if (!(await one(tx, sql`SELECT gradepath.may_teach(${classId}, ${subjectId}) AS ok`)).ok) throw new AppError(403, "Only the teacher of that class and subject can do this.");
  }
  async function needAssignment(tx, id) {
    const row = await one(tx, sql`${ASSIGNMENTS} WHERE a.id = ${String(id)} AND a.school_id = gradepath.tenant_school()`);
    if (!row) throw new AppError(404, "Assignment not found.");
    await needTeaching(tx, row.class_id, row.subject_id);
    return row;
  }

  const list = (user, schoolId, query = {}) => inSchool(user, schoolId, async (tx, roles, access) => {
    const { limit, offset } = page(query);
    const classId = clean(query.classId, 64);
    const found = await rows(tx, sql`${ASSIGNMENTS} JOIN gradepath.terms t ON t.id = a.term_id AND t.is_current
      WHERE a.school_id = ${schoolId} AND (${classId} = '' OR a.class_id = ${classId})
        AND ${reachable(access, sql`a`, user)}
      ORDER BY a.due_at DESC, a.id LIMIT ${limit} OFFSET ${offset}`);
    const files = await kit.filesFor(tx, "assignment", found.map(a => a.id));
    return { assignments: found.map(a => ({ ...assignment(a), files: files.filter(f => f.owner === a.id) })) };
  });

  function details(input) {
    const title = text(input.title, 120), dueAt = Number(input.dueAt), maxScore = Number(input.maxScore ?? 10);
    if (title.length < 2) throw new AppError(400, "Name the assignment.");
    if (!Number.isSafeInteger(dueAt) || dueAt < now() - 60_000 || dueAt > now() + 370 * 86_400_000) throw new AppError(400, "Choose a deadline in the future.");
    if (!(maxScore > 0 && maxScore <= 1000)) throw new AppError(400, "The mark must be between 1 and 1,000.");
    return { title, instructions: clean(input.instructions, 5000), dueAt, maxScore: Math.round(maxScore * 100) / 100, allowLate: input.allowLate !== false };
  }

  async function announce(tx, schoolId, a) {
    const ids = (await rows(tx, sql`SELECT e.student_id FROM gradepath.enrolments e JOIN gradepath.terms t ON t.id = ${a.term_id} WHERE e.class_id = ${a.class_id} AND e.session_id = t.session_id`)).map(r => r.student_id);
    const title = "New " + a.subject_name + " assignment: " + a.title, ref = "assignment:" + a.id;
    await kit.notifyStudents(tx, schoolId, ids, { kind: "assignment", title, ref });
    return (await guardians.notifyGuardiansOf(tx, schoolId, ids, { kind: "assignment", title: () => title, body: t => "For " + t.full_name + ".", ref: t => ref + ":" + t.student_id })).created;
  }

  async function create(user, schoolId, input = {}) {
    const d = details(input), classId = clean(input.classId, 64), subjectId = clean(input.subjectId, 64);
    return inSchool(user, schoolId, tx => guarded(async () => {
      if (!await one(tx, sql`SELECT 1 AS ok FROM gradepath.class_subjects WHERE class_id = ${classId} AND subject_id = ${subjectId} AND school_id = ${schoolId}`)) throw new AppError(400, "That class doesn't take that subject.");
      await needTeaching(tx, classId, subjectId);
      const term = await kit.needTerm(tx), id = newId();
      await tx.execute(sql`INSERT INTO gradepath.assignments(id, school_id, term_id, class_id, subject_id, title, instructions, due_at, max_score, allow_late, created_by, created_at, updated_at)
        VALUES (${id}, ${schoolId}, ${term.id}, ${classId}, ${subjectId}, ${d.title}, ${d.instructions}, ${d.dueAt}, ${d.maxScore}, ${d.allowLate}, ${user.id}, ${now()}, ${now()})`);
      await kit.audit(tx, schoolId, user, "assignment.create", id, { title: d.title });
      return { assignment: { ...assignment(await needAssignment(tx, id)), files: [] } };
    }));
  }

  /* Draft → published → closed. A published assignment can be edited until the first mark is given. */
  async function update(user, schoolId, id, input = {}) {
    const result = await inSchool(user, schoolId, tx => guarded(async () => {
      const row = await needAssignment(tx, id);
      if (input.title !== undefined) {
        if (row.graded) throw new AppError(409, "Marks have been given, so the assignment can't change now.");
        const d = details(input);
        await tx.execute(sql`UPDATE gradepath.assignments SET title = ${d.title}, instructions = ${d.instructions}, due_at = ${d.dueAt}, max_score = ${d.maxScore}, allow_late = ${d.allowLate}, updated_at = ${now()} WHERE id = ${row.id}`);
      }
      let notified = 0;
      if (input.status !== undefined && input.status !== row.status) {
        const allowed = { draft: ["published"], published: ["closed"], closed: ["published"] }[row.status];
        if (!allowed.includes(input.status)) throw new AppError(409, "An assignment can't go from " + row.status + " to that.");
        await tx.execute(sql`UPDATE gradepath.assignments SET status = ${input.status}, published_at = coalesce(published_at, ${input.status === "published" ? now() : null}), updated_at = ${now()} WHERE id = ${row.id}`);
        if (input.status === "published") notified = await announce(tx, schoolId, row);
      }
      await kit.audit(tx, schoolId, user, "assignment.update", row.id, { status: input.status });
      return { assignment: assignment(await needAssignment(tx, id)), notified };
    }));
    if (result.notified) await guardians.deliverPending({ limit: 100 });
    return result;
  }

  const attach = (user, schoolId, id, input = {}) => inSchool(user, schoolId, async tx => {
    const row = await needAssignment(tx, id);
    if ((await kit.filesFor(tx, "assignment", [row.id])).length >= MAX_FILES) throw new AppError(409, "Attach up to " + MAX_FILES + " files.");
    await kit.limits?.check(tx, schoolId, "storage", 1);
    return { file: await kit.saveFile(tx, schoolId, user.id, { assignment: row.id }, input) };
  });

  const submissions = (user, schoolId, id) => inSchool(user, schoolId, async tx => {
    const row = await needAssignment(tx, id);
    const people = await rows(tx, sql`SELECT s.id AS student_id, s.full_name, s.admission_no, x.id, x.answer, x.submitted_at, x.is_late, x.score, x.feedback, x.graded_at
      FROM gradepath.enrolments e JOIN gradepath.terms t ON t.id = ${row.term_id} AND t.session_id = e.session_id JOIN gradepath.students s ON s.id = e.student_id
      LEFT JOIN gradepath.submissions x ON x.assignment_id = ${row.id} AND x.student_id = s.id
      WHERE e.class_id = ${row.class_id} AND (s.status = 'active' OR x.id IS NOT NULL) ORDER BY s.full_name, s.id`);
    const files = await kit.filesFor(tx, "submission", people.filter(p => p.id).map(p => p.id));
    return { assignment: assignment(row), students: people.map(p => ({ studentId: p.student_id, fullName: p.full_name, admissionNo: p.admission_no,
      submission: p.id ? { id: p.id, answer: p.answer, submittedAt: num(p.submitted_at), late: p.is_late, score: num(p.score), feedback: p.feedback, files: files.filter(f => f.owner === p.id) } : null })) };
  });

  /* Grades one student. Paper work can be marked too: a submission row is made when none was handed in online. */
  async function grade(user, schoolId, id, input = {}) {
    const score = Number(input.score);
    return inSchool(user, schoolId, tx => guarded(async () => {
      const row = await needAssignment(tx, id);
      if (row.status === "draft") throw new AppError(409, "Publish the assignment before marking it.");
      if (input.score === "" || input.score == null || !(score >= 0 && score <= num(row.max_score))) throw new AppError(400, "Enter a mark from 0 to " + num(row.max_score) + ".");
      const studentId = String(input.studentId || "");
      if (!await one(tx, sql`SELECT 1 AS ok FROM gradepath.enrolments e JOIN gradepath.terms t ON t.id = ${row.term_id} AND t.session_id = e.session_id WHERE e.student_id = ${studentId} AND e.class_id = ${row.class_id}`)) throw new AppError(404, "That student isn't in this class.");
      const mark = Math.round(score * 100) / 100, feedback = clean(input.feedback, 3000);
      await tx.execute(sql`INSERT INTO gradepath.submissions(id, school_id, assignment_id, student_id, submitted_by, submitted_at, score, feedback, graded_by, graded_at)
        VALUES (${newId()}, ${schoolId}, ${row.id}, ${studentId}, ${user.id}, ${now()}, ${mark}, ${feedback}, ${user.id}, ${now()})
        ON CONFLICT (assignment_id, student_id) DO UPDATE SET score = excluded.score, feedback = excluded.feedback, graded_by = excluded.graded_by, graded_at = excluded.graded_at`);
      await kit.notifyStudents(tx, schoolId, [studentId], { kind: "assignment", title: "Your " + row.subject_name + " work was marked: " + row.title, ref: "graded:" + row.id });
      await kit.audit(tx, schoolId, user, "assignment.grade", row.id, { studentId });
      return { studentId, score: mark, feedback };
    }));
  }

  /* ---------- resources ---------- */

  const RESOURCES = sql`SELECT r.id, r.class_id, r.subject_id, r.title, r.detail, r.url, r.created_at, c.name AS class_name, s.name AS subject_name
    FROM gradepath.learning_resources r JOIN gradepath.classes c ON c.id = r.class_id JOIN gradepath.subjects s ON s.id = r.subject_id WHERE r.archived_at IS NULL AND r.school_id = gradepath.tenant_school()`;
  async function withFiles(tx, found) {
    const files = await kit.filesFor(tx, "resource", found.map(r => r.id));
    return found.map(r => ({ id: r.id, classId: r.class_id, className: r.class_name, subject: r.subject_name, title: r.title, detail: r.detail, url: r.url, createdAt: num(r.created_at), files: files.filter(f => f.owner === r.id) }));
  }
  const resources = (user, schoolId, query = {}) => inSchool(user, schoolId, async (tx, roles, access) => {
    const { limit, offset } = page(query), classId = clean(query.classId, 64);
    return { resources: await withFiles(tx, await rows(tx, sql`${RESOURCES} AND (${classId} = '' OR r.class_id = ${classId})
      AND ${reachable(access, sql`r`, user)}
      ORDER BY r.created_at DESC, r.id LIMIT ${limit} OFFSET ${offset}`)) };
  });

  async function addResource(user, schoolId, input = {}) {
    const title = text(input.title, 120), url = clean(input.url, 500), classId = clean(input.classId, 64), subjectId = clean(input.subjectId, 64);
    if (title.length < 2) throw new AppError(400, "Name the resource.");
    if (url && !(URL.canParse(url) && url.startsWith("https://"))) throw new AppError(400, "Links must start with https://");
    if (!url && !input.file) throw new AppError(400, "Add a link or a file.");
    return inSchool(user, schoolId, tx => guarded(async () => {
      await needTeaching(tx, classId, subjectId);
      const id = newId();
      await tx.execute(sql`INSERT INTO gradepath.learning_resources(id, school_id, class_id, subject_id, title, detail, url, created_by, created_at)
        VALUES (${id}, ${schoolId}, ${classId}, ${subjectId}, ${title}, ${clean(input.detail, 2000)}, ${url}, ${user.id}, ${now()})`);
      if (input.file) { await kit.limits?.check(tx, schoolId, "storage", 1); await kit.saveFile(tx, schoolId, user.id, { resource: id }, input.file); }
      await kit.audit(tx, schoolId, user, "resource.create", id, { title });
      return { resource: (await withFiles(tx, await rows(tx, sql`${RESOURCES} AND r.id = ${id}`)))[0] };
    }, { missing: "Choose a class and subject of this school." }));
  }

  const archiveResource = (user, schoolId, id) => inSchool(user, schoolId, async tx => {
    const row = await one(tx, sql`UPDATE gradepath.learning_resources SET archived_at = ${now()} WHERE id = ${String(id)} AND archived_at IS NULL RETURNING id`);
    if (!row) throw new AppError(404, "Resource not found, or it belongs to another teacher's subject.");
    await kit.audit(tx, schoolId, user, "resource.archive", row.id);
    return { archived: true };
  });

  const file = (user, schoolId, id) => inSchool(user, schoolId, tx => kit.fileContent(tx, id));

  /* ---------- student and parent side: the caller has already checked who is asking ---------- */

  async function forStudent(tx, studentId, classId) {
    if (!classId) return { assignments: [], resources: [] };
    const found = await rows(tx, sql`SELECT a.id, a.title, a.instructions, a.due_at, a.max_score, a.allow_late, a.status, s.name AS subject_name,
        x.id AS submission_id, x.answer, x.submitted_at, x.is_late, x.score, x.feedback
      FROM gradepath.assignments a JOIN gradepath.terms t ON t.id = a.term_id AND t.is_current JOIN gradepath.subjects s ON s.id = a.subject_id
      LEFT JOIN gradepath.submissions x ON x.assignment_id = a.id AND x.student_id = ${studentId}
      WHERE a.class_id = ${classId} AND a.status <> 'draft' ORDER BY a.due_at DESC LIMIT 60`);
    const files = await kit.filesFor(tx, "assignment", found.map(a => a.id));
    const own = await kit.filesFor(tx, "submission", found.filter(a => a.submission_id).map(a => a.submission_id));
    return {
      assignments: found.map(a => ({ id: a.id, subject: a.subject_name, title: a.title, instructions: a.instructions, dueAt: num(a.due_at), maxScore: num(a.max_score),
        open: a.status === "published" && a.score === null && (a.allow_late || num(a.due_at) >= now()), files: files.filter(f => f.owner === a.id),
        submission: a.submission_id ? { id: a.submission_id, answer: a.answer, submittedAt: num(a.submitted_at), late: a.is_late, score: num(a.score), feedback: a.feedback, files: own.filter(f => f.owner === a.submission_id) } : null })),
      resources: await withFiles(tx, await rows(tx, sql`${RESOURCES} AND r.class_id = ${classId} ORDER BY r.created_at DESC LIMIT 60`))
    };
  }

  async function submit(tx, schoolId, userId, studentId, classId, assignmentId, input = {}) {
    const answer = clean(input.answer, 20_000);
    if (!answer && !input.file) throw new AppError(400, "Write an answer or attach a file.");
    const a = await one(tx, sql`SELECT id, due_at, allow_late, status FROM gradepath.assignments WHERE id = ${String(assignmentId)} AND class_id = ${classId || ""}`);
    if (!a || a.status === "draft") throw new AppError(404, "Assignment not found.");
    const late = now() > num(a.due_at);
    if (a.status !== "published" || (late && !a.allow_late)) throw new AppError(409, "This assignment is closed.");
    const prior = await one(tx, sql`SELECT id, score FROM gradepath.submissions WHERE assignment_id = ${a.id} AND student_id = ${studentId}`);
    if (prior && prior.score !== null) throw new AppError(409, "This work has been marked, so it can't change.");
    const id = prior?.id || newId();
    return guarded(async () => {
      if (prior) await tx.execute(sql`UPDATE gradepath.submissions SET answer = ${answer}, submitted_by = ${userId}, submitted_at = ${now()}, is_late = ${late} WHERE id = ${id}`);
      else await tx.execute(sql`INSERT INTO gradepath.submissions(id, school_id, assignment_id, student_id, answer, submitted_by, submitted_at, is_late)
        VALUES (${id}, ${schoolId}, ${a.id}, ${studentId}, ${answer}, ${userId}, ${now()}, ${late})`);
      if (input.file) {
        await tx.execute(sql`DELETE FROM gradepath.school_files WHERE submission_id = ${id}`); // a new file replaces the student's earlier one
        await kit.saveFile(tx, schoolId, userId, { submission: id }, input.file);
      }
      return { submission: { id, submittedAt: now(), late } };
    }, { duplicate: "Your work was already handed in. Refresh to see it." });
  }

  return { list, create, update, attach, submissions, grade, resources, addResource, archiveResource, file, forStudent, submit };
}
