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

const hash = value => createHash("sha256").update(value).digest("hex");
const ADMINS = ["owner", "admin"];
const STAFF = ["owner", "admin", "teacher"];
const INVITE_LIFETIME = 7 * 86_400_000;
const MAX_IMPORT = 2000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const errorCode = error => error?.code ?? error?.cause?.code;
const isAdmin = roles => roles.some(role => ADMINS.includes(role));

/* Admission numbers: upper case letters, digits, "/" and "-", 2–20 characters (e.g. "GSS/2025/014"). */
export const normalAdmission = value => clean(value, 40).toUpperCase().replace(/\s+/g, "");
const validDate = value => {
  if (value == null || value === "") return null;
  if (!DATE.test(value) || Number.isNaN(Date.parse(value))) throw new AppError(400, "Use dates like 2026-09-14.");
  return value;
};

export function createSchoolCore(tenancy, { now = () => Date.now(), newId = () => randomUUID(), token = () => randomBytes(24).toString("base64url"), limits = null } = {}) {
  /* Turns database rule violations into messages a school admin can act on. */
  async function guarded(work, messages = {}) {
    try { return await work(); }
    catch (error) {
      if (errorCode(error) === "23505") throw new AppError(409, messages.duplicate || "That already exists.");
      if (errorCode(error) === "23503") throw new AppError(400, messages.missing || "Something it refers to doesn't exist in this school.");
      if (errorCode(error) === "23514") throw new AppError(400, messages.invalid || "Some details aren't valid.");
      throw error;
    }
  }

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

  /* Class ids this teacher may see: form classes and classes where they teach a subject. Admins: all (null). */
  async function visibleClassIds(tx, userId, roles) {
    if (isAdmin(roles)) return null;
    const form = await tx.select({ id: classes.id }).from(classes).where(eq(classes.formTeacherId, userId));
    const taught = await tx.select({ id: classSubjects.classId }).from(classSubjects).where(eq(classSubjects.teacherId, userId));
    return [...new Set([...form, ...taught].map(row => row.id))];
  }

  /* ---------- Overview ---------- */

  async function overview(user, schoolId) {
    return tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles) => {
      const visible = await visibleClassIds(tx, user.id, roles);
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
      const staff = await tx.execute(sql`SELECT m.user_id, m.role, u.email, u.display_name FROM gradepath.school_memberships m
        JOIN gradepath.users u ON u.id = m.user_id WHERE m.school_id = ${schoolId} AND m.status = 'active' AND m.role IN ('owner','admin','teacher')
        ORDER BY u.email`);
      const people = new Map();
      for (const row of staff.rows) {
        if (!people.has(row.user_id)) people.set(row.user_id, { userId: row.user_id, email: isAdmin(roles) ? row.email : "", name: row.display_name || "", roles: [] });
        people.get(row.user_id).roles.push(row.role);
      }
      return {
        roles,
        currentTerm: current,
        sessions: sessions.map(s => ({ id: s.id, name: s.name, terms: termRows.filter(t => t.sessionId === s.id)
          .map(t => ({ id: t.id, number: t.number, startsOn: t.startsOn, endsOn: t.endsOn, isCurrent: t.isCurrent })) })),
        classes: classRows.map(c => ({
          id: c.id, name: c.name, level: c.level, status: c.status, formTeacherId: c.formTeacherId,
          students: counts.find(row => row.classId === c.id)?.n ?? 0,
          subjects: links.filter(link => link.classId === c.id).map(link => ({ subjectId: link.subjectId, teacherId: link.teacherId }))
        })),
        subjects: subjectRows.map(s => ({ id: s.id, name: s.name, code: s.code, status: s.status })),
        staff: [...people.values()]
      };
    });
  }

  /* ---------- Sessions and terms ---------- */

  async function addSession(user, schoolId, input = {}) {
    const name = clean(input.name, 9);
    const match = /^(\d{4})\/(\d{4})$/.exec(name);
    if (!match || Number(match[2]) !== Number(match[1]) + 1) throw new AppError(400, "Name the session like 2026/2027.");
    return tenancy.inSchool(user.id, schoolId, ADMINS, tx => guarded(async () => {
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
    return tenancy.inSchool(user.id, schoolId, ADMINS, tx => guarded(async () => {
      const row = { id: newId(), schoolId, sessionId: clean(input.sessionId, 64), number, startsOn, endsOn, createdAt: now() };
      await tx.insert(terms).values(row);
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "term.create", target: row.id, detail: { number, sessionId: row.sessionId } });
      return { id: row.id, number, startsOn, endsOn, isCurrent: false };
    }, { duplicate: "That term already exists in this session.", missing: "Choose a session of this school." }));
  }

  /* Exactly one current term; its session is the one new students are enrolled into. */
  async function setCurrentTerm(user, schoolId, termId) {
    return tenancy.inSchool(user.id, schoolId, ADMINS, async tx => {
      const [term] = await tx.select().from(terms).where(eq(terms.id, String(termId)));
      if (!term) throw new AppError(404, "Term not found.");
      await tx.update(terms).set({ isCurrent: false }).where(eq(terms.isCurrent, true));
      await tx.update(terms).set({ isCurrent: true }).where(eq(terms.id, term.id));
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "term.current", target: term.id });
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
    return tenancy.inSchool(user.id, schoolId, ADMINS, tx => guarded(async () => {
      const at = now();
      const row = { id: newId(), schoolId, name, level, formTeacherId: await checkStaff(tx, schoolId, input.formTeacherId), createdAt: at, updatedAt: at };
      await tx.insert(classes).values(row);
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "class.create", target: row.id, detail: { name, level } });
      return { id: row.id, name, level, status: "active", formTeacherId: row.formTeacherId };
    }, { duplicate: "A class with that name already exists." }));
  }

  async function updateClass(user, schoolId, classId, input = {}) {
    return tenancy.inSchool(user.id, schoolId, ADMINS, tx => guarded(async () => {
      const set = { updatedAt: now() };
      if (input.name !== undefined || input.level !== undefined) Object.assign(set, classInput(input));
      if (input.formTeacherId !== undefined) set.formTeacherId = await checkStaff(tx, schoolId, input.formTeacherId);
      if (input.status !== undefined) {
        if (!["active", "archived"].includes(input.status)) throw new AppError(400, "Unknown class status.");
        set.status = input.status;
      }
      const [row] = await tx.update(classes).set(set).where(eq(classes.id, String(classId))).returning();
      if (!row) throw new AppError(404, "Class not found.");
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "class.update", target: row.id, detail: { ...set, updatedAt: undefined } });
      return { id: row.id, name: row.name, level: row.level, status: row.status, formTeacherId: row.formTeacherId };
    }, { duplicate: "A class with that name already exists." }));
  }

  async function addSubject(user, schoolId, input = {}) {
    const name = clean(input.name, 60).replace(/\s+/g, " ");
    const code = clean(input.code, 12).toUpperCase();
    if (name.length < 2) throw new AppError(400, "Name the subject.");
    return tenancy.inSchool(user.id, schoolId, ADMINS, tx => guarded(async () => {
      const row = { id: newId(), schoolId, name, code, createdAt: now() };
      await tx.insert(subjects).values(row);
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "subject.create", target: row.id, detail: { name } });
      return { id: row.id, name, code, status: "active" };
    }, { duplicate: "That subject already exists." }));
  }

  /* Replaces the subjects a class takes: [{ subjectId, teacherId? }]. */
  async function setClassSubjects(user, schoolId, classId, input = {}) {
    const list = Array.isArray(input.subjects) ? input.subjects.slice(0, 40) : null;
    if (!list) throw new AppError(400, "Send the list of subjects.");
    return tenancy.inSchool(user.id, schoolId, ADMINS, tx => guarded(async () => {
      const [klass] = await tx.select({ id: classes.id }).from(classes).where(eq(classes.id, String(classId)));
      if (!klass) throw new AppError(404, "Class not found.");
      const rows = [];
      for (const item of list) {
        rows.push({ schoolId, classId: klass.id, subjectId: clean(item?.subjectId, 64), teacherId: await checkStaff(tx, schoolId, item?.teacherId), createdAt: now() });
      }
      await tx.delete(classSubjects).where(eq(classSubjects.classId, klass.id));
      if (rows.length) await tx.insert(classSubjects).values(rows);
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "class.subjects", target: klass.id, detail: { count: rows.length } });
      return rows.map(({ subjectId, teacherId }) => ({ subjectId, teacherId }));
    }, { duplicate: "A subject is listed twice.", missing: "Choose subjects of this school." }));
  }

  /* ---------- Students and enrolment ---------- */

  function studentInput(input, index = null) {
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
    return tenancy.inSchool(user.id, schoolId, ADMINS, async tx => {
      await limits?.check(tx, schoolId, "students", parsed.length);
      const term = await currentTerm(tx);
      const classRows = await tx.select({ id: classes.id, name: classes.name }).from(classes).where(eq(classes.status, "active"));
      const byName = new Map(classRows.map(c => [c.name.toLowerCase(), c.id]));
      const ids = new Set(classRows.map(c => c.id));
      const at = now();
      const created = [];
      for (const [index, row] of parsed.entries()) {
        const classId = row.classId || (row.className ? byName.get(row.className.toLowerCase()) : "");
        if ((row.classId || row.className) && !ids.has(classId)) throw new AppError(400, (parsed.length > 1 ? "Row " + (index + 1) + ": " : "") + "class " + (row.className || row.classId) + " isn't a class of this school.");
        if (classId && !term) throw new AppError(400, "Set the current term before putting students in classes.");
        created.push({ student: { id: newId(), schoolId, admissionNo: row.admissionNo, fullName: row.fullName, gender: row.gender, dateOfBirth: row.dateOfBirth, createdAt: at, updatedAt: at }, classId });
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

  /* Students in the current session (or all, for admins, with classId "none" = not in a class). Teachers: their classes. */
  async function listStudents(user, schoolId, { classId = "", status = "active" } = {}) {
    return tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles) => {
      const visible = await visibleClassIds(tx, user.id, roles);
      const term = await currentTerm(tx);
      const rows = (await tx.execute(sql`SELECT s.id, s.admission_no, s.full_name, s.gender, s.date_of_birth, s.status, e.class_id, c.name AS class_name
        FROM gradepath.students s
        LEFT JOIN gradepath.enrolments e ON e.student_id = s.id AND e.session_id = ${term?.sessionId ?? ""}
        LEFT JOIN gradepath.classes c ON c.id = e.class_id
        WHERE (${status} = 'all' OR s.status = ${status})
        ORDER BY c.name NULLS FIRST, s.full_name LIMIT 5000`)).rows
        .map(row => ({ id: row.id, admissionNo: row.admission_no, fullName: row.full_name, gender: row.gender,
          dateOfBirth: row.date_of_birth ? String(row.date_of_birth instanceof Date ? row.date_of_birth.toISOString().slice(0, 10) : row.date_of_birth).slice(0, 10) : null,
          status: row.status, classId: row.class_id, className: row.class_name }));
      return rows.filter(row => (!visible || visible.includes(row.classId)) && (!classId || (classId === "none" ? !row.classId : row.classId === classId)))
        .map(row => visible ? { ...row, dateOfBirth: null } : row); // teachers don't need dates of birth
    });
  }

  /* Edit details, change status (left / graduated), or move class for the current session (classId "" = none). */
  async function updateStudent(user, schoolId, studentId, input = {}) {
    return tenancy.inSchool(user.id, schoolId, ADMINS, tx => guarded(async () => {
      const [existing] = await tx.select().from(students).where(eq(students.id, String(studentId)));
      if (!existing) throw new AppError(404, "Student not found.");
      const merged = studentInput({ ...existing, ...input });
      const set = { ...merged, updatedAt: now() };
      if (input.status !== undefined) {
        if (!["active", "left", "graduated"].includes(input.status)) throw new AppError(400, "Unknown student status.");
        set.status = input.status;
      }
      await tx.update(students).set(set).where(eq(students.id, existing.id));
      if (input.classId !== undefined) {
        const term = await currentTerm(tx);
        if (!term) throw new AppError(400, "Set the current term before putting students in classes.");
        await tx.delete(enrolments).where(and(eq(enrolments.studentId, existing.id), eq(enrolments.sessionId, term.sessionId)));
        if (input.classId) await tx.insert(enrolments).values({ schoolId, studentId: existing.id, sessionId: term.sessionId, classId: clean(input.classId, 64), createdAt: now(), updatedAt: now() });
      }
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "student.update", target: existing.id, detail: { fields: Object.keys(input) } });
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
    return tenancy.inSchool(user.id, schoolId, ADMINS, async (tx, roles) => {
      if (role === "admin" && !roles.includes("owner")) throw new AppError(403, "Only the school owner can invite admins.");
      await limits?.check(tx, schoolId, "staff", 1);
      const row = { id: newId(), schoolId, email, role, tokenHash: hash(plain), expiresAt: at + INVITE_LIFETIME, createdBy: user.id, createdAt: at };
      await tx.insert(schoolInvites).values(row);
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "invite.create", target: row.id, detail: { email, role } });
      return { invite: { id: row.id, email, role, expiresAt: row.expiresAt }, token: plain };
    });
  }

  async function listInvites(user, schoolId) {
    return tenancy.inSchool(user.id, schoolId, ADMINS, tx => tx.select({
      id: schoolInvites.id, email: schoolInvites.email, role: schoolInvites.role, expiresAt: schoolInvites.expiresAt,
      createdAt: schoolInvites.createdAt, acceptedAt: schoolInvites.acceptedAt, revokedAt: schoolInvites.revokedAt
    }).from(schoolInvites).orderBy(asc(schoolInvites.createdAt)));
  }

  async function revokeInvite(user, schoolId, inviteId) {
    return tenancy.inSchool(user.id, schoolId, ADMINS, async tx => {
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
    return tenancy.withContext({ userId: user.id, schoolId: inviteRow.schoolId }, async tx => {
      const [school] = await tx.select().from(schools).where(eq(schools.id, inviteRow.schoolId));
      if (school?.status !== "active") throw new AppError(403, "This school's GradePath account is not active.");
      const [claimed] = await tx.update(schoolInvites).set({ acceptedAt: now(), acceptedBy: user.id })
        .where(and(eq(schoolInvites.id, inviteRow.id), isNull(schoolInvites.acceptedAt), isNull(schoolInvites.revokedAt))).returning({ id: schoolInvites.id });
      if (!claimed) throw bad();
      const at = now();
      await tx.insert(schoolMemberships).values({ schoolId: school.id, userId: user.id, role: inviteRow.role, createdAt: at, updatedAt: at })
        .onConflictDoUpdate({ target: [schoolMemberships.schoolId, schoolMemberships.userId, schoolMemberships.role], set: { status: "active", updatedAt: at } });
      await tenancy.audit(tx, { schoolId: school.id, actorId: user.id, action: "invite.accept", target: inviteRow.id, detail: { role: inviteRow.role } });
      return { school: { id: school.id, name: school.name }, role: inviteRow.role };
    });
  }

  /* Removes one staff role. Owners can't be removed here; admins can only be removed by the owner. */
  async function removeStaff(user, schoolId, userId, input = {}) {
    const role = input.role === "admin" ? "admin" : "teacher";
    return tenancy.inSchool(user.id, schoolId, ADMINS, async (tx, roles) => {
      if (role === "admin" && !roles.includes("owner")) throw new AppError(403, "Only the school owner can remove admins.");
      const [row] = await tx.update(schoolMemberships).set({ status: "removed", updatedAt: now() })
        .where(and(eq(schoolMemberships.schoolId, schoolId), eq(schoolMemberships.userId, String(userId)), eq(schoolMemberships.role, role), eq(schoolMemberships.status, "active")))
        .returning({ userId: schoolMemberships.userId });
      if (!row) throw new AppError(404, "That person doesn't hold this role here.");
      if (role === "teacher") {
        await tx.update(classSubjects).set({ teacherId: null }).where(eq(classSubjects.teacherId, row.userId));
        await tx.update(classes).set({ formTeacherId: null }).where(eq(classes.formTeacherId, row.userId));
      }
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "staff.remove", target: row.userId, detail: { role } });
      return { userId: row.userId, role, removed: true };
    });
  }

  return {
    overview, addSession, addTerm, setCurrentTerm, addClass, updateClass, addSubject, setClassSubjects,
    addStudents, listStudents, updateStudent, invite, listInvites, revokeInvite, acceptInvite, removeStaff, currentTerm
  };
}
