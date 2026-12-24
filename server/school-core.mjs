// Phase 2: a school's records. Academic sessions and terms, classes, subjects, students (no GradePath account needed),
// enrolment in a class for a session, staff and their invites. Every call runs inside tenancy.inSchool, so the
// membership and role are checked in Postgres and row-level security limits the rows to that school.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import {
  schools, schoolMemberships, academicSessions, terms, classes, subjects, classSubjects, students, enrolments,
  schoolInvites, CLASS_LEVELS
} from "./tenancy-schema.mjs";
import { STAFF, guarded, needAuthority } from "./school-kit.mjs";
import { changes } from "./history.mjs";

const hash = value => createHash("sha256").update(value).digest("hex");
export const INVITE_LIFETIME = 7 * 86_400_000;
const MAX_IMPORT = 2000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/* Admission numbers: upper case letters, digits, "/" and "-", 2–20 characters (e.g. "GSS/2025/014"). */
export const normalAdmission = value => clean(value, 40).toUpperCase().replace(/\s+/g, "");
const validDate = value => {
  if (value == null || value === "") return null;
  if (!DATE.test(value) || Number.isNaN(Date.parse(value))) throw new AppError(400, "Use dates like 2026-09-14.");
  return value;
};

export function studentInput(input, index = null) {
  const where = index === null ? "" : "Row " + (index + 1) + ": ";
  const admissionNo = normalAdmission(input.admissionNo);
  const fullName = clean(input.fullName, 80).replace(/\s+/g, " ");
  const gender = String(input.gender || "").toUpperCase().slice(0, 1);
  if (!/^[A-Z0-9/-]{2,20}$/.test(admissionNo)) throw new AppError(400, where + "admission numbers use 2–20 letters, digits, / or -.");
  if (fullName.length < 2) throw new AppError(400, where + "enter the student's full name.");
  if (!["", "F", "M"].includes(gender)) throw new AppError(400, where + "gender is F, M or blank.");
  let dateOfBirth = null;
  try { dateOfBirth = validDate(input.dateOfBirth); } catch { throw new AppError(400, where + "use dates like 2011-03-25."); }
  return { admissionNo, fullName, gender, dateOfBirth };
}

/* For the activity log: which subjects a class gained or lost, and whose teacher changed. Both lists are [{ name, teacher_id }]. */
function subjectChanges(before, after) {
  const was = new Map(before.map(s => [s.name, s.teacher_id])), both = after.filter(s => was.has(s.name)), names = list => list.map(s => s.name);
  return changes({ subjects: names(before), ...Object.fromEntries(both.map(s => [s.name + " teacherId", was.get(s.name)])) }, { subjects: names(after), ...Object.fromEntries(both.map(s => [s.name + " teacherId", s.teacher_id])) });
}

export function createSchoolCore(tenancy, { now = () => Date.now(), newId = () => randomUUID(), token = () => randomBytes(24).toString("base64url"), limits = null } = {}) {
  async function currentTerm(tx) {
    const [row] = await tx.select({ id: terms.id, number: terms.number, sessionId: terms.sessionId, sessionName: academicSessions.name })
      .from(terms).innerJoin(academicSessions, eq(academicSessions.id, terms.sessionId)).where(eq(terms.isCurrent, true));
    return row || null;
  }

  /* A user id given for a teacher must be active staff of this school. */
  async function checkStaff(tx, schoolId, userId) {
    if (!userId) return null;
    const [row] = await tx.select({ userId: schoolMemberships.userId }).from(schoolMemberships)
      .where(and(eq(schoolMemberships.schoolId, schoolId), eq(schoolMemberships.userId, String(userId)),
        eq(schoolMemberships.status, "active"), inArray(schoolMemberships.role, STAFF)));
    if (!row) throw new AppError(400, "Choose a teacher who is staff at this school.");
    return row.userId;
  }

  /* Class ids this person may see: classes they lead or teach, plus every class at the campuses where they hold any role. */
  async function visibleClassIds(tx, userId, access) {
    const reach = access.reach();
    if (reach === null) return null;
    const placed = reach.length ? await tx.select({ id: classes.id }).from(classes).where(inArray(classes.campusId, reach)) : [];
    const form = await tx.select({ id: classes.id }).from(classes).where(eq(classes.formTeacherId, userId));
    const taught = await tx.select({ id: classSubjects.classId }).from(classSubjects).where(eq(classSubjects.teacherId, userId));
    return [...new Set([...placed, ...form, ...taught].map(row => row.id))];
  }

  /* ---------- Overview ---------- */

  async function overview(user, schoolId) {
    return tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => {
      const visible = await visibleClassIds(tx, user.id, access);
      const [school] = (await tx.execute(sql`SELECT kind, gradepath.tenant_modules_off() AS off, (SELECT head_title FROM gradepath.academic_settings WHERE school_id = ${schoolId}) AS head_title,
        array(SELECT gradepath.term_name(${schoolId}, n) FROM generate_series(1, 3) n) AS term_names FROM gradepath.schools WHERE id = ${schoolId}`)).rows;
      const campuses = (await tx.execute(sql`SELECT id, name, is_default, status FROM gradepath.campuses WHERE school_id = ${schoolId} ORDER BY is_default DESC, name`)).rows;
      const departments = (await tx.execute(sql`SELECT id, name, kind, parent_id FROM gradepath.departments WHERE school_id = ${schoolId} AND status = 'active' ORDER BY name`)).rows;
      const sessions = await tx.select().from(academicSessions).orderBy(asc(academicSessions.name));
      const termRows = await tx.select().from(terms).orderBy(asc(terms.number));
      const current = await currentTerm(tx);
      let classRows = await tx.select().from(classes).orderBy(asc(classes.level), asc(classes.name));
      if (visible) classRows = classRows.filter(row => visible.includes(row.id));
      const subjectRows = await tx.select().from(subjects).orderBy(asc(subjects.name));
      const links = await tx.select().from(classSubjects);
      const counts = current ? await tx.select({ classId: enrolments.classId, n: sql`count(*)::int` }).from(enrolments)
        .innerJoin(students, eq(students.id, enrolments.studentId))
        .where(and(eq(enrolments.sessionId, current.sessionId), eq(students.status, "active"))).groupBy(enrolments.classId) : [];
      const staff = await tx.execute(sql`SELECT m.user_id, m.role, u.email, coalesce(nullif(p.full_name, ''), u.display_name) AS display_name FROM gradepath.school_memberships m
        JOIN gradepath.users u ON u.id = m.user_id LEFT JOIN gradepath.staff_profiles p ON p.user_id = m.user_id AND p.school_id = m.school_id WHERE m.school_id = ${schoolId} AND m.status = 'active' AND m.role IN ('owner','admin','teacher')
        ORDER BY u.email`);
      const approvals = (await tx.execute(sql`SELECT (SELECT count(*)::int FROM gradepath.approval_stages) AS steps,
        EXISTS (SELECT 1 FROM gradepath.result_submissions r JOIN gradepath.terms t ON t.id = r.term_id AND t.is_current WHERE r.status IN ('submitted', 'approved')) AS live`)).rows[0];
      const people = new Map();
      for (const row of staff.rows) {
        if (!people.has(row.user_id)) people.set(row.user_id, { userId: row.user_id, email: access.can("staff.view") ? row.email : "", name: row.display_name || "", roles: [] });
        people.get(row.user_id).roles.push(row.role);
      }
      return {
        roles, permissions: access.keys, wide: access.keys.filter(key => access.wide(key)), kind: school.kind, modulesOff: school.off, termNames: school.term_names, approvals: approvals.steps > 0 || approvals.live, approvalSteps: approvals.steps, headTitle: school.head_title || "Principal",
        campuses: campuses.map(c => ({ id: c.id, name: c.name, isDefault: c.is_default, status: c.status })),
        departments: departments.map(d => ({ id: d.id, name: d.name, kind: d.kind, parentId: d.parent_id })),
        currentTerm: current && { ...current, name: school.term_names[current.number - 1] },
        sessions: sessions.map(s => ({ id: s.id, name: s.name, terms: termRows.filter(t => t.sessionId === s.id)
          .map(t => ({ id: t.id, number: t.number, name: school.term_names[t.number - 1], startsOn: t.startsOn, endsOn: t.endsOn, isCurrent: t.isCurrent })) })),
        classes: classRows.map(c => ({
          id: c.id, name: c.name, level: c.level, status: c.status, formTeacherId: c.formTeacherId, campusId: c.campusId, departmentId: c.departmentId,
          students: counts.find(row => row.classId === c.id)?.n ?? 0,
          subjects: links.filter(link => link.classId === c.id).map(link => ({ subjectId: link.subjectId, teacherId: link.teacherId }))
        })),
        subjects: subjectRows.map(s => ({ id: s.id, name: s.name, code: s.code, status: s.status, departmentId: s.departmentId })),
        staff: [...people.values()]
      };
    });
  }

  /* ---------- Sessions and terms ---------- */

  async function addSession(user, schoolId, input = {}) {
    const name = clean(input.name, 9);
    const match = /^(\d{4})\/(\d{4})$/.exec(name);
    if (!match || Number(match[2]) !== Number(match[1]) + 1) throw new AppError(400, "Name the session like 2026/2027.");
    return tenancy.may(user.id, schoolId, "academics.manage", (tx, roles, access) => guarded(async () => {
      access.needWide("academics.manage"); // shared by every campus
      const row = { id: newId(), schoolId, name, createdAt: now() };
      await tx.insert(academicSessions).values(row);
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "session.create", target: row.id, detail: { name } });
      return { id: row.id, name };
    }, { duplicate: "That session already exists." }));
  }

  async function addTerm(user, schoolId, input = {}) {
    const number = Number(input.number);
    if (![1, 2, 3].includes(number)) throw new AppError(400, "Choose first, second or third term.");
    const startsOn = validDate(input.startsOn), endsOn = validDate(input.endsOn);
    if (startsOn && endsOn && endsOn < startsOn) throw new AppError(400, "The term must end after it starts.");
    return tenancy.may(user.id, schoolId, "academics.manage", (tx, roles, access) => guarded(async () => {
      access.needWide("academics.manage"); // shared by every campus
      const row = { id: newId(), schoolId, sessionId: clean(input.sessionId, 64), number, startsOn, endsOn, createdAt: now() };
      await tx.insert(terms).values(row);
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "term.create", target: row.id, detail: { number, sessionId: row.sessionId } });
      return { id: row.id, number, startsOn, endsOn, isCurrent: false };
    }, { duplicate: "That term already exists in this session.", missing: "Choose a session of this school." }));
  }

  /* Exactly one current term; its session is the one new students are enrolled into. */
  async function setCurrentTerm(user, schoolId, termId) {
    return tenancy.may(user.id, schoolId, "academics.manage", async (tx, roles, access) => {
      access.needWide("academics.manage");
      const [term] = await tx.select().from(terms).where(eq(terms.id, String(termId)));
      if (!term) throw new AppError(404, "Term not found.");
      const called = async () => (await tx.execute(sql`SELECT gradepath.term_name(t.school_id, t.number) || ', ' || s.name AS term FROM gradepath.terms t JOIN gradepath.academic_sessions s ON s.id = t.session_id WHERE t.is_current`)).rows[0], before = await called();
      await tx.update(terms).set({ isCurrent: false }).where(eq(terms.isCurrent, true));
      await tx.update(terms).set({ isCurrent: true }).where(eq(terms.id, term.id));
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "term.current", target: term.id, detail: { ...await called(), ...changes(before, await called()) } });
      return currentTerm(tx);
    });
  }

  /* ---------- Classes and subjects ---------- */

  function classInput(input) {
    const name = clean(input.name, 40).replace(/\s+/g, " ");
    const level = String(input.level || "").toUpperCase();
    if (!name) throw new AppError(400, "Name the class, for example SS2 Gold.");
    if (!CLASS_LEVELS.includes(level)) throw new AppError(400, "Choose the class level.");
    return { name, level };
  }

  async function addClass(user, schoolId, input = {}) {
    const { name, level } = classInput(input);
    return tenancy.may(user.id, schoolId, "academics.manage", (tx, roles, access) => guarded(async () => {
      const at = now();
      const campusId = access.campusFor("academics.manage", clean(input.campusId, 64));
      const row = { id: newId(), schoolId, name, level, ...(campusId && { campusId }), departmentId: clean(input.departmentId, 64) || null, formTeacherId: await checkStaff(tx, schoolId, input.formTeacherId), createdAt: at, updatedAt: at };
      await tx.insert(classes).values(row);
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "class.create", target: row.id, detail: { name, level } });
      return { id: row.id, name, level, status: "active", formTeacherId: row.formTeacherId };
    }, { duplicate: "A class with that name already exists at this campus.", missing: "Choose a campus and department of this school." }));
  }

  async function updateClass(user, schoolId, classId, input = {}) {
    return tenancy.may(user.id, schoolId, "academics.manage", (tx, roles, access) => guarded(async () => {
      const set = { updatedAt: now() };
      if (input.name !== undefined || input.level !== undefined) Object.assign(set, classInput(input));
      if (input.formTeacherId !== undefined) set.formTeacherId = await checkStaff(tx, schoolId, input.formTeacherId);
      if (input.status !== undefined) {
        if (!["active", "archived"].includes(input.status)) throw new AppError(400, "Unknown class status.");
        set.status = input.status;
      }
      if (input.campusId) { access.needAt("academics.manage", input.campusId); set.campusId = clean(input.campusId, 64); }
      if (input.departmentId !== undefined) set.departmentId = clean(input.departmentId, 64) || null;
      const [before] = await tx.select().from(classes).where(eq(classes.id, String(classId))).for("update");
      const [row] = await tx.update(classes).set(set).where(eq(classes.id, String(classId))).returning();
      if (!row) throw new AppError(404, "Class not found.");
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "class.update", target: row.id, detail: { name: row.name, ...changes(before, (({ updatedAt, ...rest }) => rest)(set)) } });
      return { id: row.id, name: row.name, level: row.level, status: row.status, formTeacherId: row.formTeacherId };
    }, { duplicate: "A class with that name already exists at this campus.", missing: "Choose a campus and department of this school." }));
  }

  async function addSubject(user, schoolId, input = {}) {
    const name = clean(input.name, 60).replace(/\s+/g, " ");
    const code = clean(input.code, 12).toUpperCase();
    if (name.length < 2) throw new AppError(400, "Name the subject.");
    return tenancy.may(user.id, schoolId, "academics.manage", (tx, roles, access) => guarded(async () => {
      access.needWide("academics.manage"); // shared by every campus
      const row = { id: newId(), schoolId, name, code, departmentId: clean(input.departmentId, 64) || null, createdAt: now() };
      await tx.insert(subjects).values(row);
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "subject.create", target: row.id, detail: { name } });
      return { id: row.id, name, code, status: "active" };
    }, { duplicate: "That subject already exists.", missing: "Choose a department of this school." }));
  }

  /* Replaces the subjects a class takes: [{ subjectId, teacherId? }]. */
  async function setClassSubjects(user, schoolId, classId, input = {}) {
    const list = Array.isArray(input.subjects) ? input.subjects.slice(0, 40) : null;
    if (!list) throw new AppError(400, "Send the list of subjects.");
    return tenancy.may(user.id, schoolId, "academics.manage", (tx, roles, access) => guarded(async () => {
      const [klass] = await tx.select({ id: classes.id, campusId: classes.campusId }).from(classes).where(eq(classes.id, String(classId)));
      if (!klass) throw new AppError(404, "Class not found.");
      access.needAt("academics.manage", klass.campusId);
      const rows = [];
      for (const item of list) {
        rows.push({ schoolId, classId: klass.id, subjectId: clean(item?.subjectId, 64), teacherId: await checkStaff(tx, schoolId, item?.teacherId), createdAt: now() });
      }
      const taught = async () => (await tx.execute(sql`SELECT s.name, cs.teacher_id FROM gradepath.class_subjects cs JOIN gradepath.subjects s ON s.id = cs.subject_id WHERE cs.class_id = ${klass.id} ORDER BY s.name`)).rows, before = await taught();
      await tx.delete(classSubjects).where(eq(classSubjects.classId, klass.id));
      if (rows.length) await tx.insert(classSubjects).values(rows);
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "class.subjects", target: klass.id, detail: { count: rows.length, ...subjectChanges(before, await taught()) } });
      return rows.map(({ subjectId, teacherId }) => ({ subjectId, teacherId }));
    }, { duplicate: "A subject is listed twice.", missing: "Choose subjects of this school." }));
  }

  /* ---------- Students and enrolment ---------- */

  /* Adds students and enrols them in the current session. rows: [{ admissionNo, fullName, gender?, dateOfBirth?,
     classId? | className? }]. All-or-nothing, so a sheet with a mistake changes nothing. */
  async function addStudents(user, schoolId, input = {}) {
    const rows = Array.isArray(input.students) ? input.students : [input];
    if (!rows.length) throw new AppError(400, "No students to add.");
    if (rows.length > MAX_IMPORT) throw new AppError(400, "Add at most " + MAX_IMPORT + " students at a time.");
    const parsed = rows.map((row, index) => ({ ...studentInput(row, rows.length > 1 ? index : null), classId: clean(row.classId, 64), className: clean(row.className, 40) }));
    const seen = new Set();
    for (const [index, row] of parsed.entries()) {
      if (seen.has(row.admissionNo)) throw new AppError(400, "Row " + (index + 1) + ": admission number " + row.admissionNo + " appears twice.");
      seen.add(row.admissionNo);
    }
    return tenancy.may(user.id, schoolId, "students.create", async (tx, roles, access) => {
      await limits?.check(tx, schoolId, "students", parsed.length);
      const term = await currentTerm(tx);
      const mine = access.campuses("students.create"), chosen = clean(input.campusId, 64);
      if (chosen) access.needAt("students.create", chosen);
      const classRows = (await tx.select({ id: classes.id, name: classes.name, campusId: classes.campusId }).from(classes).where(eq(classes.status, "active")))
        .filter(c => (mine === null || mine.includes(c.campusId)) && (!chosen || c.campusId === chosen));
      const byId = new Map(classRows.map(c => [c.id, c]));
      const named = name => {
        const same = classRows.filter(c => c.name.toLowerCase() === name.toLowerCase());
        if (same.length > 1) throw new AppError(400, "More than one campus has a class called " + name + ". Choose the campus first.");
        return same[0]?.id;
      };
      const at = now();
      const created = [];
      for (const [index, row] of parsed.entries()) {
        const classId = row.classId || (row.className ? named(row.className) : "");
        if ((row.classId || row.className) && !byId.has(classId)) throw new AppError(400, (parsed.length > 1 ? "Row " + (index + 1) + ": " : "") + "class " + (row.className || row.classId) + " isn't a class of this school.");
        if (classId && !term) throw new AppError(400, "Set the current term before putting students in classes.");
        const campusId = byId.get(classId)?.campusId ?? access.campusFor("students.create", chosen);
        created.push({ student: { id: newId(), schoolId, ...(campusId && { campusId }), admissionNo: row.admissionNo, fullName: row.fullName, gender: row.gender, dateOfBirth: row.dateOfBirth, createdAt: at, updatedAt: at }, classId });
      }
      await guarded(async () => {
        await tx.insert(students).values(created.map(item => item.student));
        const placed = created.filter(item => item.classId);
        if (placed.length) await tx.insert(enrolments).values(placed.map(item => ({ schoolId, studentId: item.student.id, sessionId: term.sessionId, classId: item.classId, createdAt: at, updatedAt: at })));
      }, { duplicate: "An admission number is already used in this school." });
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "student.add", detail: { count: created.length } });
      return { added: created.length, students: created.map(({ student, classId }) => ({ id: student.id, admissionNo: student.admissionNo, fullName: student.fullName, classId: classId || null })) };
    });
  }

  /* Students in the current session (or all, for admins, with classId "none" = not in a class). Teachers: their classes. "See every student" adds the rest, by campus. */
  async function listStudents(user, schoolId, { classId = "", status = "active" } = {}) {
    return tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => {
      const everyone = access.campuses("students.view"), own = await visibleClassIds(tx, user.id, { reach: () => [] });
      const full = row => everyone === null || everyone.includes(row.campusId);
      const term = await currentTerm(tx);
      const rows = (await tx.execute(sql`SELECT s.id, s.admission_no, s.full_name, s.gender, s.date_of_birth, s.status, s.campus_id, e.class_id, c.name AS class_name
        FROM gradepath.students s
        LEFT JOIN gradepath.enrolments e ON e.student_id = s.id AND e.session_id = ${term?.sessionId ?? ""}
        LEFT JOIN gradepath.classes c ON c.id = e.class_id
        WHERE (${status} = 'all' OR s.status = ${status})
        ORDER BY c.name NULLS FIRST, s.full_name LIMIT 5000`)).rows
        .map(row => ({ id: row.id, admissionNo: row.admission_no, fullName: row.full_name, gender: row.gender,
          dateOfBirth: row.date_of_birth ? String(row.date_of_birth instanceof Date ? row.date_of_birth.toISOString().slice(0, 10) : row.date_of_birth).slice(0, 10) : null,
          status: row.status, campusId: row.campus_id, classId: row.class_id, className: row.class_name }));
      return rows.filter(row => (full(row) || own.includes(row.classId)) && (!classId || (classId === "none" ? !row.classId : row.classId === classId)))
        .map(row => full(row) ? row : { ...row, dateOfBirth: null }); // teachers don't need dates of birth
    });
  }

  /* Edit details, change status (left / graduated), or move class for the current session (classId "" = none). */
  async function updateStudent(user, schoolId, studentId, input = {}) {
    return tenancy.may(user.id, schoolId, "students.edit", (tx, roles, access) => guarded(async () => {
      const [existing] = await tx.select().from(students).where(eq(students.id, String(studentId)));
      if (!existing) throw new AppError(404, "Student not found.");
      access.needAt("students.edit", existing.campusId);
      const merged = studentInput({ ...existing, ...input });
      const set = { ...merged, updatedAt: now() };
      if (input.status !== undefined) {
        if (!["active", "left", "graduated"].includes(input.status)) throw new AppError(400, "Unknown student status.");
        set.status = input.status;
      }
      const classNow = async () => (await tx.execute(sql`SELECT e.class_id FROM gradepath.enrolments e JOIN gradepath.terms t ON t.session_id = e.session_id AND t.is_current WHERE e.student_id = ${existing.id}`)).rows[0]?.class_id ?? null, wasIn = await classNow();
      await tx.update(students).set(set).where(eq(students.id, existing.id));
      if (input.classId !== undefined) {
        const term = await currentTerm(tx);
        if (!term) throw new AppError(400, "Set the current term before putting students in classes.");
        await tx.delete(enrolments).where(and(eq(enrolments.studentId, existing.id), eq(enrolments.sessionId, term.sessionId)));
        if (input.classId) await tx.insert(enrolments).values({ schoolId, studentId: existing.id, sessionId: term.sessionId, classId: clean(input.classId, 64), createdAt: now(), updatedAt: now() });
      }
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "student.update", target: existing.id, detail: changes({ ...existing, classId: wasIn }, { ...merged, status: set.status ?? existing.status, classId: await classNow() }, { quiet: ["fullName", "gender", "dateOfBirth"] }) });
      return { id: existing.id, ...merged, status: set.status ?? existing.status };
    }, { duplicate: "That admission number is already used.", missing: "Choose a class of this school." }));
  }

  /* ---------- Staff and invites ---------- */

  async function invite(user, schoolId, input = {}) {
    const email = clean(input.email, 120).toLowerCase();
    const role = input.role === "admin" ? "admin" : input.role === "teacher" ? "teacher" : "";
    if (!/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(email)) throw new AppError(400, "Enter the staff member's email address.");
    if (!role) throw new AppError(400, "Choose teacher or admin.");
    const plain = token();
    const at = now();
    const campusId = clean(input.campusId, 64) || null, departmentId = clean(input.departmentId, 64) || null;
    // Someone invited to one campus without a named role still starts limited to it.
    const roleId = clean(input.roleId, 64) || (campusId || departmentId ? "teacher" : null);
    if (role === "admin" && (roleId || campusId || departmentId)) throw new AppError(400, "A school-wide administrator doesn't need another role. To limit them to a campus, invite them as staff with the School Administrator role.");
    return tenancy.may(user.id, schoolId, "staff.manage", (tx, roles, access) => guarded(async () => {
      if (role === "admin" && !roles.includes("owner")) throw new AppError(403, "Only the school owner can invite admins.");
      if (!access.covers("staff.manage", campusId, departmentId)) throw new AppError(403, "You can only invite people to your own campus.");
      if (roleId && !(await tx.execute(sql`SELECT gradepath.may_grant(${roleId}, ${campusId}, ${departmentId}) AS ok`)).rows[0].ok) throw new AppError(403, "You can't give a role that can do more than you can.");
      await limits?.check(tx, schoolId, "staff", 1);
      const row = { id: newId(), schoolId, email, role, roleId, campusId, departmentId, tokenHash: hash(plain), expiresAt: at + INVITE_LIFETIME, createdBy: user.id, createdAt: at };
      await tx.insert(schoolInvites).values(row);
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "invite.create", target: row.id, detail: { email, role, roleId, campusId, departmentId } });
      return { invite: { id: row.id, email, role, roleId, campusId, departmentId, expiresAt: row.expiresAt }, token: plain };
    }, { missing: "Choose a role, campus and department of this school." }));
  }

  async function listInvites(user, schoolId) {
    return tenancy.may(user.id, schoolId, "staff.manage", tx => tx.select({
      id: schoolInvites.id, email: schoolInvites.email, role: schoolInvites.role, roleId: schoolInvites.roleId, campusId: schoolInvites.campusId, expiresAt: schoolInvites.expiresAt,
      name: sql`coalesce(${schoolInvites.details} ->> 'full_name', '')`, createdAt: schoolInvites.createdAt, acceptedAt: schoolInvites.acceptedAt, revokedAt: schoolInvites.revokedAt
    }).from(schoolInvites).orderBy(asc(schoolInvites.createdAt)));
  }

  async function revokeInvite(user, schoolId, inviteId) {
    return tenancy.may(user.id, schoolId, "staff.manage", async tx => {
      const [row] = await tx.update(schoolInvites).set({ revokedAt: now() })
        .where(and(eq(schoolInvites.id, String(inviteId)), isNull(schoolInvites.acceptedAt), isNull(schoolInvites.revokedAt))).returning({ id: schoolInvites.id });
      if (!row) throw new AppError(404, "No open invite with that id.");
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "invite.revoke", target: row.id });
      return { id: row.id, revoked: true };
    });
  }

  /* The invited person, signed in with the invited email, joins the school. The school comes from the token. */
  async function acceptInvite(user, input = {}) {
    const digest = hash(clean(input.token, 100));
    const bad = () => new AppError(400, "This invite link is wrong, used or expired. Ask your school for a new one.");
    const found = await tenancy.withContext({ userId: user.id, credentialHash: digest }, tx => tx.select().from(schoolInvites).where(eq(schoolInvites.tokenHash, digest)));
    const inviteRow = found[0];
    if (!inviteRow || inviteRow.acceptedAt || inviteRow.revokedAt || !(inviteRow.expiresAt > now())) throw bad();
    if (inviteRow.email !== String(user.email || "").toLowerCase()) throw new AppError(403, "This invite is for " + inviteRow.email + ". Sign in with that email to accept it.");
    // The credential stays in context: the policies on memberships and roles accept only what this invite offers.
    return tenancy.withContext({ userId: user.id, schoolId: inviteRow.schoolId, credentialHash: digest }, tx => guarded(async () => {
      const [school] = await tx.select().from(schools).where(eq(schools.id, inviteRow.schoolId));
      if (school?.status !== "active") throw new AppError(403, "This school's GradePath account is not active.");
      const [claimed] = await tx.update(schoolInvites).set({ acceptedAt: now(), acceptedBy: user.id })
        .where(and(eq(schoolInvites.id, inviteRow.id), isNull(schoolInvites.acceptedAt), isNull(schoolInvites.revokedAt))).returning({ id: schoolInvites.id });
      if (!claimed) throw bad();
      const at = now();
      await tx.insert(schoolMemberships).values({ schoolId: school.id, userId: user.id, role: inviteRow.role, createdAt: at, updatedAt: at })
        .onConflictDoUpdate({ target: [schoolMemberships.schoolId, schoolMemberships.userId, schoolMemberships.role], set: { status: "active", updatedAt: at } });
      if (inviteRow.roleId) await tx.execute(sql`INSERT INTO gradepath.role_assignments(id, school_id, user_id, role_id, campus_id, department_id, granted_by, created_at)
        VALUES (${newId()}, ${school.id}, ${user.id}, ${inviteRow.roleId}, ${inviteRow.campusId}, ${inviteRow.departmentId}, ${inviteRow.createdBy}, ${at}) ON CONFLICT DO NOTHING`);
      // The staff record that came with the invite (migration 027). A record from an earlier stay is kept, and a staff number someone else now has is left out.
      const d = inviteRow.details ?? {};
      if (Object.keys(d).length) for (const staffNo of new Set([d.staff_no ?? "", ""])) await tx.execute(sql`INSERT INTO gradepath.staff_profiles(school_id, user_id, full_name, staff_no, job_title, phone, qualification, started_on, campus_id, department_id, created_at, updated_at)
        VALUES (${school.id}, ${user.id}, ${d.full_name ?? ""}, ${staffNo}, ${d.job_title ?? ""}, ${d.phone ?? ""}, ${d.qualification ?? ""}, ${d.started_on ?? null}, ${inviteRow.campusId}, ${inviteRow.departmentId}, ${at}, ${at}) ON CONFLICT DO NOTHING`);
      await tenancy.audit(tx, { schoolId: school.id, actorId: user.id, action: "invite.accept", target: inviteRow.id, detail: { role: inviteRow.role } });
      return { school: { id: school.id, name: school.name }, role: inviteRow.role };
    }));
  }

  /* Removes one staff role. Owners can't be removed here; admins can only be removed by the owner. */
  async function removeStaff(user, schoolId, userId, input = {}) {
    const role = input.role === "admin" ? "admin" : "teacher";
    return tenancy.may(user.id, schoolId, "staff.manage", async (tx, roles, access) => {
      if (role === "admin" && !roles.includes("owner")) throw new AppError(403, "Only the school owner can remove admins.");
      await needAuthority(tx, schoolId, user, roles, access, String(userId));
      const [row] = await tx.update(schoolMemberships).set({ status: "removed", updatedAt: now() })
        .where(and(eq(schoolMemberships.schoolId, schoolId), eq(schoolMemberships.userId, String(userId)), eq(schoolMemberships.role, role), inArray(schoolMemberships.status, ["active", "suspended"])))
        .returning({ userId: schoolMemberships.userId });
      if (!row) throw new AppError(404, "That person doesn't hold this role here.");
      if (role === "teacher") {
        await tx.update(classSubjects).set({ teacherId: null }).where(eq(classSubjects.teacherId, row.userId));
        await tx.update(classes).set({ formTeacherId: null }).where(eq(classes.formTeacherId, row.userId));
      }
      // With no way in left, their extra roles end too, so a later invite starts clean.
      await tx.execute(sql`UPDATE gradepath.role_assignments a SET revoked_at = ${now()}, revoked_by = ${user.id} WHERE a.school_id = ${schoolId} AND a.user_id = ${row.userId} AND a.revoked_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM gradepath.school_memberships m WHERE m.school_id = a.school_id AND m.user_id = a.user_id AND m.role IN ('owner', 'admin', 'teacher') AND m.status IN ('active', 'suspended'))`);
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "staff.remove", target: row.userId, detail: { role } });
      return { userId: row.userId, role, removed: true };
    });
  }

  return {
    overview, addSession, addTerm, setCurrentTerm, addClass, updateClass, addSubject, setClassSubjects,
    addStudents, listStudents, updateStudent, invite, listInvites, revokeInvite, acceptInvite, removeStaff, currentTerm
  };
}
