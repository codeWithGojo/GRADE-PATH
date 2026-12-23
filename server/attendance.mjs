// Daily registers for classes and staff, with history, reports and notices to guardians.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { rows, one, STAFF, guarded, day, lagosDay } from "./school-kit.mjs";

const STATUSES = ["present", "absent", "late", "excused"];
const rate = (present, days) => days ? Math.round(present / days * 1000) / 10 : null;

export function createAttendance(kit, guardians) {
  const { tenancy, now, newId } = kit;

  async function mayMark(tx, classId) {
    const klass = await one(tx, sql`SELECT id, name, gradepath.may_mark_class(id) AS ok FROM gradepath.classes WHERE id = ${clean(classId, 64)} AND school_id = gradepath.tenant_school()`);
    if (!klass) throw new AppError(404, "Class not found.");
    if (!klass.ok) throw new AppError(403, "Only this class's form teacher or attendance staff can use its register.");
    return klass;
  }

  /* The class list with any marks already saved for that day. */
  const register = (user, schoolId, { classId, date } = {}) => tenancy.inSchool(user.id, schoolId, STAFF, async tx => {
    const on = day(date, { name: "date" }) || lagosDay(now());
    const klass = await mayMark(tx, classId);
    const term = await kit.needTerm(tx);
    const taken = await one(tx, sql`SELECT id, updated_at FROM gradepath.attendance_registers WHERE class_id = ${klass.id} AND day = ${on}`);
    const list = await rows(tx, sql`SELECT s.id, s.full_name, s.admission_no, m.status, m.note FROM gradepath.enrolments e JOIN gradepath.students s ON s.id = e.student_id
      LEFT JOIN gradepath.attendance_marks m ON m.student_id = s.id AND m.register_id = ${taken?.id ?? ""}
      WHERE e.class_id = ${klass.id} AND e.session_id = ${term.session_id} AND (s.status = 'active' OR m.status IS NOT NULL) ORDER BY s.full_name, s.id`);
    return { classId: klass.id, className: klass.name, date: on, taken: Boolean(taken), savedAt: taken ? Number(taken.updated_at) : null,
      students: list.map(s => ({ studentId: s.id, fullName: s.full_name, admissionNo: s.admission_no, status: s.status || "", note: s.note || "" })) };
  });

  /* Saves a whole register. Saving the same day again corrects it. Guardians hear about each absence once a day. */
  async function save(user, schoolId, input = {}) {
    const on = day(input.date, { required: true, name: "date" });
    if (on > lagosDay(now())) throw new AppError(400, "You can't mark a register for a future day.");
    const marks = (Array.isArray(input.marks) ? input.marks : []).slice(0, 300).map(m => ({ studentId: String(m?.studentId || ""), status: m?.status, note: clean(m?.note, 200) }));
    if (!marks.length) throw new AppError(400, "Mark at least one student.");
    if (marks.some(m => !STATUSES.includes(m.status))) throw new AppError(400, "Mark each student present, absent, late or excused.");
    if (new Set(marks.map(m => m.studentId)).size !== marks.length) throw new AppError(400, "A student is listed twice.");
    const result = await tenancy.inSchool(user.id, schoolId, STAFF, tx => guarded(async () => {
      const klass = await mayMark(tx, input.classId);
      const term = await kit.needTerm(tx);
      if ((term.starts_on && on < term.starts_on) || (term.ends_on && on > term.ends_on)) throw new AppError(400, "That day is outside the current term.");
      const holiday = await one(tx, sql`SELECT title FROM gradepath.calendar_events WHERE kind = 'holiday' AND class_id IS NULL AND ${on}::date BETWEEN starts_on AND ends_on LIMIT 1`);
      if (holiday) throw new AppError(409, "That day is a holiday: " + holiday.title + ".");
      const members = new Set((await rows(tx, sql`SELECT student_id FROM gradepath.enrolments WHERE class_id = ${klass.id} AND session_id = ${term.session_id}`)).map(r => r.student_id));
      if (marks.some(m => !members.has(m.studentId))) throw new AppError(400, "Someone on this register isn't in the class. Refresh and try again.");
      const { id } = await one(tx, sql`INSERT INTO gradepath.attendance_registers(id, school_id, class_id, term_id, day, taken_by, created_at, updated_at)
        VALUES (${newId()}, ${schoolId}, ${klass.id}, ${term.id}, ${on}, ${user.id}, ${now()}, ${now()})
        ON CONFLICT (class_id, day) DO UPDATE SET taken_by = excluded.taken_by, updated_at = excluded.updated_at RETURNING id`);
      await tx.execute(sql`INSERT INTO gradepath.attendance_marks(school_id, register_id, student_id, status, note)
        VALUES ${sql.join(marks.map(m => sql`(${schoolId}, ${id}, ${m.studentId}, ${m.status}, ${m.note})`), sql`, `)}
        ON CONFLICT (register_id, student_id) DO UPDATE SET status = excluded.status, note = excluded.note`);
      const absent = marks.filter(m => m.status === "absent").map(m => m.studentId);
      const { created } = input.notify === false || on !== lagosDay(now()) ? { created: 0 } : await guardians.notifyGuardiansOf(tx, schoolId, absent, {
        kind: "attendance", title: t => t.full_name.split(/\s+/)[0] + " was marked absent today",
        body: () => klass.name + ", " + on + ". Contact the school if you didn't expect this.", ref: t => "absent:" + on + ":" + t.student_id
      });
      await kit.audit(tx, schoolId, user, "attendance.save", klass.id, { date: on, count: marks.length, absent: absent.length });
      return { date: on, saved: marks.length, absent: absent.length, notified: created };
    }));
    if (result.notified) await guardians.deliverPending({ limit: 100 });
    return result;
  }

  /* Term report for one class: totals per student, plus each day's turnout. */
  const report = (user, schoolId, { classId, termId } = {}) => tenancy.inSchool(user.id, schoolId, STAFF, async tx => {
    const klass = await mayMark(tx, classId);
    const term = await kit.needTerm(tx, termId);
    const people = await rows(tx, sql`SELECT s.id, s.full_name, s.admission_no, count(m.status)::int AS days,
        ${sql.join(STATUSES.map(status => sql`count(*) FILTER (WHERE m.status = ${status})::int AS ${sql.raw(status)}`), sql`, `)}
      FROM gradepath.enrolments e JOIN gradepath.students s ON s.id = e.student_id
      LEFT JOIN gradepath.attendance_registers r ON r.class_id = e.class_id AND r.term_id = ${term.id}
      LEFT JOIN gradepath.attendance_marks m ON m.register_id = r.id AND m.student_id = s.id
      WHERE e.class_id = ${klass.id} AND e.session_id = ${term.session_id} GROUP BY s.id, s.full_name, s.admission_no ORDER BY s.full_name, s.id`);
    const days = await rows(tx, sql`SELECT r.day::text AS day, count(*)::int AS marked, count(*) FILTER (WHERE m.status IN ('present', 'late'))::int AS present
      FROM gradepath.attendance_registers r JOIN gradepath.attendance_marks m ON m.register_id = r.id
      WHERE r.class_id = ${klass.id} AND r.term_id = ${term.id} GROUP BY r.day ORDER BY r.day DESC LIMIT 120`);
    return { className: klass.name, students: people.map(p => ({ studentId: p.id, fullName: p.full_name, admissionNo: p.admission_no, days: p.days,
      present: p.present, absent: p.absent, late: p.late, excused: p.excused, rate: rate(p.present + p.late, p.days) })),
    days: days.map(d => ({ date: d.day, marked: d.marked, present: d.present, rate: rate(d.present, d.marked) })) };
  });

  /* Whole school for one day: which registers are in, and turnout by class. */
  const summary = (user, schoolId, { date } = {}) => kit.withPermission(user, schoolId, "attendance.manage", async (tx, roles, access) => {
    const on = day(date) || lagosDay(now());
    const term = await kit.needTerm(tx);
    const list = await rows(tx, sql`SELECT c.id, c.name, r.id AS register_id, count(m.student_id)::int AS marked, count(*) FILTER (WHERE m.status IN ('present', 'late'))::int AS present,
        count(*) FILTER (WHERE m.status = 'absent')::int AS absent
      FROM gradepath.classes c LEFT JOIN gradepath.attendance_registers r ON r.class_id = c.id AND r.day = ${on} LEFT JOIN gradepath.attendance_marks m ON m.register_id = r.id
      WHERE c.status = 'active' AND ${kit.atCampus(sql`c.campus_id`, access.campuses("attendance.manage"))} AND EXISTS (SELECT 1 FROM gradepath.enrolments e WHERE e.class_id = c.id AND e.session_id = ${term.session_id})
      GROUP BY c.id, c.name, r.id ORDER BY c.name`);
    return { date: on, classes: list.map(c => ({ classId: c.id, className: c.name, taken: Boolean(c.register_id), marked: c.marked, present: c.present, absent: c.absent, rate: rate(c.present, c.marked) })) };
  });

  /* ---------- staff ---------- */

  const STAFF_LIST = sql`SELECT DISTINCT m.user_id, coalesce(nullif(p.full_name, ''), nullif(u.display_name, ''), u.email) AS name, coalesce(p.job_title, '') AS job_title
    FROM gradepath.school_memberships m JOIN gradepath.users u ON u.id = m.user_id LEFT JOIN gradepath.staff_profiles p ON p.user_id = m.user_id AND p.school_id = m.school_id
    WHERE m.school_id = gradepath.tenant_school() AND m.status = 'active' AND m.role IN ('owner', 'admin', 'teacher')`;

  const staffRegister = (user, schoolId, { date } = {}) => kit.withPermission(user, schoolId, "staff_attendance.manage", async (tx, roles, access) => {
    const on = day(date) || lagosDay(now());
    const list = await rows(tx, sql`SELECT s.user_id, s.name, s.job_title, a.status, a.note FROM (${STAFF_LIST}) s
      LEFT JOIN gradepath.staff_attendance a ON a.user_id = s.user_id AND a.day = ${on} AND a.school_id = gradepath.tenant_school() ORDER BY s.name`);
    // Emails are only for people who may see staff records; others see the part before the @ when someone has no name on record.
    const shown = name => access.can("staff.view") ? name : name.replace(/@.*/, "");
    return { date: on, staff: list.map(s => ({ userId: s.user_id, name: shown(s.name), jobTitle: s.job_title, status: s.status || "", note: s.note || "" })) };
  });

  async function saveStaff(user, schoolId, input = {}) {
    const on = day(input.date, { required: true, name: "date" });
    if (on > lagosDay(now())) throw new AppError(400, "You can't mark a register for a future day.");
    const marks = (Array.isArray(input.marks) ? input.marks : []).slice(0, 500);
    if (!marks.length || marks.some(m => !STATUSES.includes(m?.status))) throw new AppError(400, "Mark each person present, absent, late or excused.");
    return kit.withPermission(user, schoolId, "staff_attendance.manage", (tx, roles, access) => guarded(async () => {
      access.needWide("staff_attendance.manage");
      const ids = new Set((await rows(tx, STAFF_LIST)).map(s => s.user_id));
      if (marks.some(m => !ids.has(String(m.userId)))) throw new AppError(400, "Someone on this register isn't staff here.");
      for (const m of marks) await tx.execute(sql`INSERT INTO gradepath.staff_attendance(school_id, user_id, day, status, note, recorded_by, updated_at)
        VALUES (${schoolId}, ${String(m.userId)}, ${on}, ${m.status}, ${clean(m.note, 200)}, ${user.id}, ${now()})
        ON CONFLICT (school_id, day, user_id) DO UPDATE SET status = excluded.status, note = excluded.note, recorded_by = excluded.recorded_by, updated_at = excluded.updated_at`);
      await kit.audit(tx, schoolId, user, "staff-attendance.save", on, { count: marks.length });
      return { date: on, saved: marks.length };
    }));
  }

  const staffReport = (user, schoolId, { from, to } = {}) => kit.withPermission(user, schoolId, "staff_attendance.manage", async (tx, roles, access) => {
    const until = day(to) || lagosDay(now()), since = day(from) || lagosDay(now() - 29 * 86_400_000);
    const list = await rows(tx, sql`SELECT s.user_id, s.name, count(a.status)::int AS days, ${sql.join(STATUSES.map(x => sql`count(*) FILTER (WHERE a.status = ${x})::int AS ${sql.raw(x)}`), sql`, `)}
      FROM (${STAFF_LIST}) s LEFT JOIN gradepath.staff_attendance a ON a.user_id = s.user_id AND a.school_id = gradepath.tenant_school() AND a.day BETWEEN ${since} AND ${until}
      GROUP BY s.user_id, s.name ORDER BY s.name`);
    return { from: since, to: until, staff: list.map(s => ({ userId: s.user_id, name: access.can("staff.view") ? s.name : s.name.replace(/@.*/, ""), days: s.days, present: s.present, absent: s.absent, late: s.late, excused: s.excused, rate: rate(s.present + s.late, s.days) })) };
  });

  /* One student's own history (portal and parents). Called inside an already authorised context. */
  async function forStudent(tx, studentId) {
    const list = await rows(tx, sql`SELECT r.day::text AS day, m.status, m.note FROM gradepath.attendance_marks m JOIN gradepath.attendance_registers r ON r.id = m.register_id
      JOIN gradepath.terms t ON t.id = r.term_id AND t.is_current WHERE m.student_id = ${studentId} ORDER BY r.day DESC LIMIT 150`);
    const count = status => list.filter(x => x.status === status).length;
    return { days: list.length, present: count("present"), absent: count("absent"), late: count("late"), excused: count("excused"),
      rate: rate(count("present") + count("late"), list.length), recent: list.slice(0, 20).map(x => ({ date: x.day, status: x.status, note: x.note })) };
  }

  return { register, save, report, summary, staffRegister, saveStaff, staffReport, forStudent };
}
