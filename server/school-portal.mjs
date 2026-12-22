// Staff directory and duties, dashboards for each role, student accounts, and what a student or parent may see and do.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { rows, one, num, text, hash, textArray, ADMINS, STAFF, DUTIES, TERM_NAMES, guarded, day, lagosDay, secretCode, normalCode, isAdmin } from "./school-kit.mjs";

const EMPLOYMENT = ["active", "on_leave", "suspended", "left"];
const CODE_DAYS = 14;

export function createPortal(kit, { guardians, academics, attendance, timetable, coursework, finance }) {
  const { tenancy, now, newId } = kit;

  /* ---------- staff records ---------- */

  const PEOPLE = sql`SELECT m.user_id, array_agg(m.role ORDER BY m.role) AS roles, u.email, u.display_name, p.staff_no, p.full_name, p.job_title, p.phone, p.qualification,
      p.employment_status, p.started_on::text AS started_on, p.duties
    FROM gradepath.school_memberships m JOIN gradepath.users u ON u.id = m.user_id LEFT JOIN gradepath.staff_profiles p ON p.user_id = m.user_id AND p.school_id = m.school_id
    WHERE m.school_id = gradepath.tenant_school() AND m.status = 'active' AND m.role IN ('owner', 'admin', 'teacher')`;
  const GROUP = sql`GROUP BY m.user_id, u.email, u.display_name, p.staff_no, p.full_name, p.job_title, p.phone, p.qualification, p.employment_status, p.started_on, p.duties`;

  /* Admins see full records. Other staff see a directory: names, job titles and what people teach. */
  const directory = (user, schoolId) => tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles) => {
    const people = await rows(tx, sql`${PEOPLE} ${GROUP} ORDER BY coalesce(nullif(p.full_name, ''), nullif(u.display_name, ''), u.email)`);
    const teaching = await rows(tx, sql`SELECT cs.teacher_id, c.name AS class_name, s.name AS subject_name FROM gradepath.class_subjects cs JOIN gradepath.classes c ON c.id = cs.class_id
      JOIN gradepath.subjects s ON s.id = cs.subject_id WHERE cs.school_id = ${schoolId} AND cs.teacher_id IS NOT NULL ORDER BY c.name, s.name`);
    const forms = await rows(tx, sql`SELECT form_teacher_id, name FROM gradepath.classes WHERE school_id = ${schoolId} AND form_teacher_id IS NOT NULL AND status = 'active' ORDER BY name`);
    const full = isAdmin(roles);
    return { canEdit: full, duties: DUTIES, staff: people.map(p => ({
      userId: p.user_id, name: p.full_name || p.display_name || (full ? p.email : p.email.split("@")[0]), roles: p.roles, jobTitle: p.job_title || "",
      teaches: teaching.filter(t => t.teacher_id === p.user_id).map(t => t.subject_name + ", " + t.class_name), formClasses: forms.filter(f => f.form_teacher_id === p.user_id).map(f => f.name),
      ...(full ? { email: p.email, staffNo: p.staff_no || "", fullName: p.full_name || "", phone: p.phone || "", qualification: p.qualification || "", employmentStatus: p.employment_status || "active", startedOn: p.started_on, duties: p.duties || [] } : {})
    })) };
  });

  async function saveStaff(user, schoolId, userId, input = {}) {
    const duties = [...new Set(Array.isArray(input.duties) ? input.duties : [])];
    const phone = clean(input.phone, 20), status = input.employmentStatus || "active";
    if (duties.some(d => !DUTIES.includes(d))) throw new AppError(400, "Choose duties from the list.");
    if (!EMPLOYMENT.includes(status)) throw new AppError(400, "Choose an employment status.");
    if (!/^[0-9+ ]{0,20}$/.test(phone)) throw new AppError(400, "Phone numbers use digits, spaces and +.");
    const started = day(input.startedOn, { name: "start date" });
    return tenancy.inSchool(user.id, schoolId, ADMINS, tx => guarded(async () => {
      if (!await one(tx, sql`SELECT 1 AS ok FROM gradepath.school_memberships WHERE school_id = ${schoolId} AND user_id = ${String(userId)} AND status = 'active' AND role IN ('owner', 'admin', 'teacher')`)) throw new AppError(404, "That person isn't staff here.");
      await tx.execute(sql`INSERT INTO gradepath.staff_profiles(school_id, user_id, staff_no, full_name, job_title, phone, qualification, employment_status, started_on, duties, created_at, updated_at)
        VALUES (${schoolId}, ${String(userId)}, ${clean(input.staffNo, 20).toUpperCase()}, ${text(input.fullName, 80)}, ${text(input.jobTitle, 60)}, ${phone}, ${text(input.qualification, 120)}, ${status}, ${started}, ${textArray(duties)}, ${now()}, ${now()})
        ON CONFLICT (school_id, user_id) DO UPDATE SET staff_no = excluded.staff_no, full_name = excluded.full_name, job_title = excluded.job_title, phone = excluded.phone, qualification = excluded.qualification,
          employment_status = excluded.employment_status, started_on = excluded.started_on, duties = excluded.duties, updated_at = excluded.updated_at`);
      await kit.audit(tx, schoolId, user, "staff.update", String(userId), { duties, status });
      return { userId: String(userId), duties, employmentStatus: status };
    }, { duplicate: "Another staff member already has that staff number." }));
  }

  /* ---------- dashboards ---------- */

  const dashboard = (user, schoolId) => tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles) => {
    const today = lagosDay(now()), term = await kit.currentTerm(tx), admin = isAdmin(roles);
    const duties = admin ? DUTIES : (await one(tx, sql`SELECT duties FROM gradepath.staff_profiles WHERE school_id = ${schoolId} AND user_id = ${user.id} AND employment_status = 'active'`))?.duties || [];
    const has = duty => duties.includes(duty);
    const out = { roles, duties, today, term: term ? TERM_NAMES[term.number] + ", " + term.session_name : "", events: (await timetable.upcoming(tx, today)).slice(0, 5) };
    if (admin) out.school = await one(tx, sql`SELECT (SELECT count(*)::int FROM gradepath.students WHERE school_id = ${schoolId} AND status = 'active') AS students,
      (SELECT count(*)::int FROM gradepath.classes WHERE school_id = ${schoolId} AND status = 'active') AS classes,
      (SELECT count(DISTINCT user_id)::int FROM gradepath.school_memberships WHERE school_id = ${schoolId} AND status = 'active' AND role IN ('owner', 'admin', 'teacher')) AS staff`);
    if (has("admissions")) out.admissions = await one(tx, sql`SELECT count(*) FILTER (WHERE status IN ('submitted', 'reviewing'))::int AS waiting, count(*) FILTER (WHERE status = 'approved')::int AS approved FROM gradepath.applications`);
    if (has("attendance") && term) out.attendance = await one(tx, sql`SELECT count(DISTINCT r.id)::int AS registers, count(m.student_id)::int AS marked, count(*) FILTER (WHERE m.status IN ('present', 'late'))::int AS present
      FROM gradepath.attendance_registers r LEFT JOIN gradepath.attendance_marks m ON m.register_id = r.id WHERE r.school_id = ${schoolId} AND r.day = ${today}`);
    if (has("finance") && term) {
      const money = await one(tx, sql`SELECT coalesce(sum(i.total_kobo), 0)::bigint AS billed, coalesce(sum((SELECT sum(p.amount_kobo) FROM gradepath.fee_payments p WHERE p.invoice_id = i.id AND p.reversed_at IS NULL)), 0)::bigint AS paid
        FROM gradepath.invoices i WHERE i.term_id = ${term.id} AND i.status = 'open'`);
      out.fees = { billed: num(money.billed), paid: num(money.paid), outstanding: num(money.billed) - num(money.paid) };
    }
    if (term) {
      const weekday = ((new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7) + 1;
      out.lessons = (await rows(tx, sql`SELECT to_char(p.starts_at, 'HH24:MI') AS starts, to_char(p.ends_at, 'HH24:MI') AS ends, c.name AS class_name, s.name AS subject, r.name AS room FROM gradepath.timetable_lessons l
        JOIN gradepath.timetables t ON t.id = l.timetable_id AND t.term_id = ${term.id} AND t.status = 'published' JOIN gradepath.timetable_periods p ON p.id = l.period_id JOIN gradepath.classes c ON c.id = l.class_id
        JOIN gradepath.subjects s ON s.id = l.subject_id LEFT JOIN gradepath.rooms r ON r.id = l.room_id WHERE l.teacher_id = ${user.id} AND l.weekday = ${weekday} ORDER BY p.position`))
        .map(l => ({ starts: l.starts, ends: l.ends, className: l.class_name, subject: l.subject, room: l.room || "" }));
      out.toMark = (await one(tx, sql`SELECT count(*)::int AS n FROM gradepath.submissions x JOIN gradepath.assignments a ON a.id = x.assignment_id AND a.term_id = ${term.id}
        JOIN gradepath.class_subjects cs ON cs.class_id = a.class_id AND cs.subject_id = a.subject_id AND cs.teacher_id = ${user.id} WHERE x.score IS NULL`)).n;
      out.registersDue = (await rows(tx, sql`SELECT c.id, c.name FROM gradepath.classes c WHERE c.school_id = ${schoolId} AND c.form_teacher_id = ${user.id} AND c.status = 'active'
        AND NOT EXISTS (SELECT 1 FROM gradepath.attendance_registers r WHERE r.class_id = c.id AND r.day = ${today}) ORDER BY c.name`)).map(c => ({ classId: c.id, className: c.name }));
    }
    return out;
  });

  /* ---------- student accounts ---------- */

  /* A one-time code the school hands to the student. Making a new one cancels the last. */
  const issueCode = (user, schoolId, studentId) => kit.withDuty(user, schoolId, "admissions", async tx => {
    const student = await one(tx, sql`SELECT id, full_name, user_id FROM gradepath.students WHERE id = ${String(studentId)} AND school_id = ${schoolId} AND status = 'active'`);
    if (!student) throw new AppError(404, "Student not found.");
    if (student.user_id) throw new AppError(409, "This student already has an account linked.");
    const code = secretCode(), expiresAt = now() + CODE_DAYS * 86_400_000;
    await tx.execute(sql`UPDATE gradepath.student_link_codes SET revoked_at = ${now()} WHERE student_id = ${student.id} AND used_at IS NULL AND revoked_at IS NULL`);
    await tx.execute(sql`INSERT INTO gradepath.student_link_codes(id, school_id, student_id, token_hash, expires_at, created_by, created_at)
      VALUES (${newId()}, ${schoolId}, ${student.id}, ${hash(code)}, ${expiresAt}, ${user.id}, ${now()})`);
    await kit.audit(tx, schoolId, user, "student.code", student.id);
    return { studentId: student.id, fullName: student.full_name, code, expiresAt };
  });

  const unlink = (user, schoolId, studentId) => kit.withDuty(user, schoolId, "admissions", async tx => {
    const row = await one(tx, sql`UPDATE gradepath.students SET user_id = NULL, updated_at = ${now()} WHERE id = ${String(studentId)} AND school_id = ${schoolId} AND user_id IS NOT NULL RETURNING id`);
    if (!row) throw new AppError(404, "No account is linked to this student.");
    await kit.audit(tx, schoolId, user, "student.unlink", row.id);
    return { studentId: row.id, linked: false };
  });

  async function linkStudent(user, input = {}) {
    const digest = hash(normalCode(input.code));
    const bad = () => new AppError(400, "This code is wrong, used or expired. Ask your school for a new one.");
    const found = await tenancy.withContext({ userId: user.id, credentialHash: digest }, tx => one(tx, sql`SELECT id, school_id, student_id, expires_at, used_at, revoked_at FROM gradepath.student_link_codes WHERE token_hash = ${digest}`));
    if (!found || found.used_at || found.revoked_at || !(num(found.expires_at) > now())) throw bad();
    // The student holds no staff role, so the two writes use the platform context. Every id comes from the code's own row.
    return tenancy.withContext({ userId: user.id, schoolId: found.school_id, platform: true }, async tx => {
      const school = await one(tx, sql`SELECT name, status FROM gradepath.schools WHERE id = ${found.school_id}`);
      if (school?.status !== "active") throw new AppError(403, "This school's GradePath account is not active.");
      if (await one(tx, sql`SELECT 1 AS ok FROM gradepath.students WHERE school_id = ${found.school_id} AND user_id = ${user.id}`)) throw new AppError(409, "Your account is already linked to a student at this school.");
      const claimed = await one(tx, sql`UPDATE gradepath.student_link_codes SET used_at = ${now()}, used_by = ${user.id} WHERE id = ${found.id} AND used_at IS NULL AND revoked_at IS NULL RETURNING student_id`);
      if (!claimed) throw bad();
      const student = await one(tx, sql`UPDATE gradepath.students SET user_id = ${user.id}, updated_at = ${now()} WHERE id = ${claimed.student_id} AND user_id IS NULL AND status = 'active' RETURNING id, full_name`);
      if (!student) throw bad();
      await kit.audit(tx, found.school_id, user, "student.link", student.id);
      return { studentId: student.id, fullName: student.full_name, school: school.name };
    });
  }

  const myStudents = user => tenancy.withContext({ userId: user.id }, tx => rows(tx, sql`SELECT id, school_id, full_name, status FROM gradepath.students WHERE user_id = ${user.id}`));

  async function withSelf(user, studentId, work) {
    const mine = (await myStudents(user)).find(s => s.id === String(studentId));
    if (!mine || mine.status !== "active") throw new AppError(404, "Student record not found.");
    return tenancy.withContext({ userId: user.id, schoolId: mine.school_id }, async tx => {
      const school = await one(tx, sql`SELECT name, status FROM gradepath.schools WHERE id = ${mine.school_id}`);
      if (school?.status !== "active") throw new AppError(403, "This school's GradePath account is not active.");
      return work(tx, { id: mine.id, fullName: mine.full_name, schoolId: mine.school_id, school: school.name });
    });
  }

  async function place(tx, studentId) {
    return one(tx, sql`SELECT c.id AS class_id, c.name AS class_name, t.number, s.name AS session_name FROM gradepath.terms t JOIN gradepath.academic_sessions s ON s.id = t.session_id
      LEFT JOIN gradepath.enrolments e ON e.session_id = t.session_id AND e.student_id = ${studentId} LEFT JOIN gradepath.classes c ON c.id = e.class_id WHERE t.is_current AND t.school_id = gradepath.tenant_school()`);
  }

  /* Everything the school shares about one student. The same view serves the student and an authorised guardian. */
  async function record(tx, studentId) {
    const at = await place(tx, studentId);
    const work = await coursework.forStudent(tx, studentId, at?.class_id);
    return {
      className: at?.class_name || "", term: at ? TERM_NAMES[at.number] + ", " + at.session_name : "",
      attendance: await attendance.forStudent(tx, studentId), timetable: await timetable.forClass(tx, at?.class_id), ...work,
      calendar: await timetable.upcoming(tx, lagosDay(now())), fees: await finance.forStudent(tx, studentId)
    };
  }

  async function publishedTerms(tx, studentId, schoolId) {
    const terms = await rows(tx, sql`SELECT t.id FROM gradepath.result_locks l JOIN gradepath.terms t ON t.id = l.term_id JOIN gradepath.academic_sessions s ON s.id = t.session_id
      JOIN gradepath.enrolments e ON e.session_id = t.session_id AND e.class_id = l.class_id AND e.student_id = ${studentId} WHERE l.status = 'published' ORDER BY s.name, t.number`);
    const out = [];
    for (const term of terms) {
      const card = await academics.publishedCardIn(tx, schoolId, studentId, term.id).catch(error => { if (error instanceof AppError) return null; throw error; });
      if (card) out.push({ termId: term.id, name: card.term.name, className: card.class.name, average: card.overall.average, positionText: card.overall.positionText, classSize: card.classSize });
    }
    return out;
  }

  async function mine(user) {
    const list = [];
    for (const s of (await myStudents(user)).filter(x => x.status === "active")) {
      const row = await withSelf(user, s.id, async (tx, self) => { const at = await place(tx, s.id); return { studentId: s.id, fullName: self.fullName, school: self.school, className: at?.class_name || "" }; }).catch(error => { if (error instanceof AppError) return null; throw error; });
      if (row) list.push(row);
    }
    return { students: list };
  }
  const self = (user, studentId) => withSelf(user, studentId, async (tx, s) => ({ student: { id: s.id, fullName: s.fullName }, school: s.school, ...await record(tx, s.id), terms: await publishedTerms(tx, s.id, s.schoolId) }));
  const selfCard = (user, studentId, termId) => withSelf(user, studentId, async (tx, s) => {
    const card = await academics.publishedCardIn(tx, s.schoolId, s.id, String(termId || ""));
    if (!card) throw new AppError(404, "This report card isn't published yet.");
    return { ...card, subjects: card.subjects.map(({ highest, lowest, ...subject }) => subject) };
  });
  const submit = (user, studentId, assignmentId, input) => withSelf(user, studentId, async (tx, s) => coursework.submit(tx, s.schoolId, user.id, s.id, (await place(tx, s.id))?.class_id, assignmentId, input));
  const selfFile = (user, studentId, fileId) => withSelf(user, studentId, tx => kit.fileContent(tx, fileId));

  /* ---------- guardians ---------- */

  const childRecord = (user, studentId) => guardians.withChild(user, studentId, tx => record(tx, String(studentId)));
  const childFile = (user, studentId, fileId) => guardians.withChild(user, studentId, tx => kit.fileContent(tx, fileId));

  const message = m => ({ id: m.id, fromSchool: m.from_school, sender: m.from_school ? m.staff_name || "School" : m.guardian_name, body: m.body, createdAt: num(m.created_at), read: Boolean(m.read_at) });
  const MESSAGES = sql`SELECT m.id, m.from_school, m.body, m.created_at, m.read_at, m.guardian_id, g.full_name AS guardian_name, coalesce(nullif(p.full_name, ''), nullif(u.display_name, '')) AS staff_name
    FROM gradepath.guardian_messages m JOIN gradepath.guardians g ON g.id = m.guardian_id LEFT JOIN gradepath.users u ON u.id = m.sender_id LEFT JOIN gradepath.staff_profiles p ON p.user_id = m.sender_id AND p.school_id = m.school_id`;
  function body(input) {
    const words = clean(input.body, 2000);
    if (!words) throw new AppError(400, "Write a message.");
    return words;
  }

  const childMessages = (user, studentId) => guardians.withChild(user, studentId, async (tx, who) => {
    const list = await rows(tx, sql`${MESSAGES} WHERE m.student_id = ${String(studentId)} AND m.guardian_id = ${who.guardian_id} ORDER BY m.created_at DESC LIMIT 100`);
    await tx.execute(sql`UPDATE gradepath.guardian_messages SET read_at = ${now()} WHERE student_id = ${String(studentId)} AND guardian_id = ${who.guardian_id} AND from_school AND read_at IS NULL`);
    return { messages: list.reverse().map(message) };
  });
  const childSend = (user, studentId, input = {}) => {
    const words = body(input);
    return guardians.withChild(user, studentId, async (tx, who, schoolId) => {
      const id = newId();
      await tx.execute(sql`INSERT INTO gradepath.guardian_messages(id, school_id, student_id, guardian_id, sender_id, from_school, body, created_at) VALUES (${id}, ${schoolId}, ${String(studentId)}, ${who.guardian_id}, ${user.id}, false, ${words}, ${now()})`);
      // Tell the form teacher, if there is one.
      const teacher = await one(tx, sql`SELECT c.form_teacher_id AS id FROM gradepath.enrolments e JOIN gradepath.terms t ON t.session_id = e.session_id AND t.is_current JOIN gradepath.classes c ON c.id = e.class_id WHERE e.student_id = ${String(studentId)}`);
      if (teacher?.id) await tx.execute(sql`INSERT INTO gradepath.notifications(id, school_id, user_id, kind, title, student_id, created_at, email_status) VALUES (${newId()}, ${schoolId}, ${teacher.id}, 'message', ${"Message about " + who.full_name}, ${String(studentId)}, ${now()}, 'off')`);
      return { sent: true, id };
    });
  };

  /* Staff side: one row per child and guardian, unread first. RLS limits a teacher to their own form class. */
  const inbox = (user, schoolId) => tenancy.inSchool(user.id, schoolId, STAFF, async tx => ({
    threads: (await rows(tx, sql`SELECT m.student_id, m.guardian_id, s.full_name, g.full_name AS guardian_name, max(m.created_at) AS last_at, count(*) FILTER (WHERE NOT m.from_school AND m.read_at IS NULL)::int AS unread
      FROM gradepath.guardian_messages m JOIN gradepath.students s ON s.id = m.student_id JOIN gradepath.guardians g ON g.id = m.guardian_id WHERE m.school_id = ${schoolId}
      GROUP BY m.student_id, m.guardian_id, s.full_name, g.full_name ORDER BY unread DESC, last_at DESC LIMIT 200`))
      .map(t => ({ studentId: t.student_id, guardianId: t.guardian_id, student: t.full_name, guardian: t.guardian_name, lastAt: num(t.last_at), unread: t.unread }))
  }));
  const thread = (user, schoolId, studentId, guardianId) => tenancy.inSchool(user.id, schoolId, STAFF, async tx => {
    const list = await rows(tx, sql`${MESSAGES} WHERE m.school_id = ${schoolId} AND m.student_id = ${String(studentId)} AND m.guardian_id = ${String(guardianId)} ORDER BY m.created_at DESC LIMIT 100`);
    if (list.length) await tx.execute(sql`UPDATE gradepath.guardian_messages SET read_at = ${now()} WHERE student_id = ${String(studentId)} AND guardian_id = ${String(guardianId)} AND NOT from_school AND read_at IS NULL`);
    return { messages: list.reverse().map(message) };
  });
  async function reply(user, schoolId, studentId, input = {}) {
    const words = body(input), guardianId = clean(input.guardianId, 64);
    const result = await tenancy.inSchool(user.id, schoolId, STAFF, tx => guarded(async () => {
      if (!await one(tx, sql`SELECT 1 AS ok FROM gradepath.guardian_links WHERE student_id = ${String(studentId)} AND guardian_id = ${guardianId} AND status = 'active'`)) throw new AppError(404, "That guardian isn't linked to this student.");
      if (!(await one(tx, sql`SELECT gradepath.is_message_staff(${String(studentId)}) AS ok`)).ok) throw new AppError(403, "Only this student's form teacher or a school admin can send this.");
      const id = newId();
      await tx.execute(sql`INSERT INTO gradepath.guardian_messages(id, school_id, student_id, guardian_id, sender_id, from_school, body, created_at) VALUES (${id}, ${schoolId}, ${String(studentId)}, ${guardianId}, ${user.id}, true, ${words}, ${now()})`);
      const to = await one(tx, sql`SELECT g.user_id, g.email_notices, s.name FROM gradepath.guardians g JOIN gradepath.schools s ON s.id = g.school_id WHERE g.id = ${guardianId}`);
      if (to.user_id) await tx.execute(sql`INSERT INTO gradepath.notifications(id, school_id, user_id, kind, title, student_id, created_at, email_status) VALUES (${newId()}, ${schoolId}, ${to.user_id}, 'message', ${"New message from " + to.name}, ${String(studentId)}, ${now()}, ${to.email_notices ? "pending" : "off"})`);
      await kit.audit(tx, schoolId, user, "message.send", String(studentId));
      return { sent: true, id };
    }));
    await guardians.deliverPending({ limit: 20 });
    return result;
  }

  return { directory, saveStaff, dashboard, issueCode, unlink, linkStudent, mine, self, selfCard, submit, selfFile, childRecord, childFile, childMessages, childSend, inbox, thread, reply };
}
