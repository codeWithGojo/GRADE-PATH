// How a school is doing from term to term: students, attendance, published results and fees, and fees by programme.
// Read only, no tables of its own. Each part needs its own permission and stays inside the campuses and departments it was given for.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { rows, num, inList } from "./school-kit.mjs";

export const MOST_TERMS = 12;
const round1 = n => Math.round(n * 10) / 10;
const share = (part, whole) => whole ? round1(part / whole * 100) : null;

/* The programme a student was on when the invoice was sent: the last one started by then, or else the first one after.
   PLACED goes in front of the query and reads every placement once; looking each invoice's up took 8 s for 12,000 of them. */
export const PLACED = sql`WITH placed AS MATERIALIZED (SELECT student_id, programme_id, started_at, row_number() OVER one = 1 AS first, lead(started_at) OVER one AS until FROM gradepath.student_programmes WINDOW one AS (PARTITION BY student_id ORDER BY started_at, id))`;
export const PROGRAMME_THEN = sql`LEFT JOIN placed pl ON pl.student_id = i.student_id AND (pl.first OR pl.started_at <= i.issued_at) AND (pl.until IS NULL OR pl.until > i.issued_at) LEFT JOIN gradepath.programmes pg ON pg.id = pl.programme_id`;

/* What was kept from one invoice's payments, with approved refunds taken off. */
export const KEPT = sql`LEFT JOIN LATERAL (SELECT sum(gradepath.payment_kept(p.id, p.amount_kobo)) AS kept FROM gradepath.fee_payments p WHERE p.invoice_id = i.id AND p.reversed_at IS NULL) paid ON true`;

export function createTrends(kit) {
  /* SQL: the row's campus and department are ones this permission was given for. */
  function within(access, permission, campus, department, places) {
    if (access.wide(permission)) return sql`true`;
    const mine = places.filter(p => access.covers(permission, p.campus, p.department));
    return mine.length ? sql`(${campus}, coalesce(${department}, '')) IN (${sql.join(mine.map(p => sql`(${p.campus}, ${p.department ?? ""})`), sql`, `)})` : sql`false`;
  }

  const overTime = (user, schoolId, query = {}) => kit.withPermission(user, schoolId, ["students.view", "results.view", "finance.report"], async (tx, _roles, access) => {
    const campusId = clean(query.campusId, 64), keys = ["students.view", "results.view", "finance.report"];
    const campuses = await rows(tx, sql`SELECT id, name FROM gradepath.campuses WHERE school_id = ${schoolId} ORDER BY is_default DESC, name`);
    const departments = [null, ...(await rows(tx, sql`SELECT id FROM gradepath.departments WHERE school_id = ${schoolId}`)).map(d => d.id)];
    const mine = campuses.filter(c => keys.some(key => access.can(key) && departments.some(d => access.covers(key, c.id, d))));
    if (campusId && !mine.some(c => c.id === campusId)) throw new AppError(403, "You can only see your own campus.");
    const places = campuses.flatMap(c => departments.map(department => ({ campus: c.id, department })));
    const here = column => campusId ? sql`${column} = ${campusId}` : sql`true`;
    const at = (permission, column) => sql`${kit.atCampus(column, access.campuses(permission))} AND ${here(column)}`;
    const { off } = (await rows(tx, sql`SELECT gradepath.tenant_modules_off() AS off`))[0];

    // Up to the current term; a term set up for later has nothing to show yet. No current term: every term there is.
    const every = await rows(tx, sql`SELECT t.id, t.number, t.is_current, t.session_id, s.name AS session, gradepath.term_name(t.school_id, t.number) AS name
      FROM gradepath.terms t JOIN gradepath.academic_sessions s ON s.id = t.session_id WHERE t.school_id = ${schoolId} ORDER BY s.name, t.number`);
    const now = every.findIndex(t => t.is_current), terms = every.slice(0, now < 0 ? every.length : now + 1).slice(-MOST_TERMS);
    // A role limited to one department covers no whole campus, so it sees results only.
    const sees = { students: access.can("students.view") && access.campuses("students.view")?.length !== 0, results: access.can("results.view"), fees: access.can("finance.report") && access.campuses("finance.report")?.length !== 0 };
    sees.attendance = sees.students && !off.includes("attendance");
    const out = { campuses: mine.length > 1 ? mine : [], campusId, sees, terms: terms.map(t => ({ id: t.id, number: t.number, name: t.name, session: t.session, current: t.is_current })), years: [], programmes: [] };
    if (!terms.length) return out;
    const ids = inList(terms.map(t => t.id)), byTerm = new Map(out.terms.map(t => [t.id, t]));

    if (sees.students) {
      const years = [...new Map(terms.map(t => [t.session_id, t.session]))];
      // In a class that year, or registered for a course in it.
      const found = new Map((await rows(tx, sql`SELECT x.session_id, count(DISTINCT x.student_id)::int AS n FROM (
          SELECT e.session_id, e.student_id FROM gradepath.enrolments e JOIN gradepath.classes c ON c.id = e.class_id WHERE e.session_id IN (${inList(years.map(([id]) => id))}) AND ${at("students.view", sql`c.campus_id`)}
          UNION SELECT t.session_id, r.student_id FROM gradepath.course_registrations r JOIN gradepath.course_offerings o ON o.id = r.offering_id JOIN gradepath.terms t ON t.id = o.term_id
            WHERE r.dropped_at IS NULL AND t.session_id IN (${inList(years.map(([id]) => id))}) AND ${at("students.view", sql`o.campus_id`)}) x GROUP BY x.session_id`)).map(r => [r.session_id, r.n]));
      out.years = years.map(([id, name]) => ({ name, students: found.get(id) || 0 }));
    }

    if (sees.attendance) for (const r of await rows(tx, sql`SELECT r.term_id, count(*)::int AS marks, count(*) FILTER (WHERE m.status IN ('present', 'late'))::int AS present
        FROM gradepath.attendance_registers r JOIN gradepath.classes c ON c.id = r.class_id JOIN gradepath.attendance_marks m ON m.register_id = r.id
        WHERE r.term_id IN (${ids}) AND ${at("students.view", sql`c.campus_id`)} GROUP BY r.term_id`)) byTerm.get(r.term_id).attendance = share(r.present, r.marks);

    if (sees.results) {
      /* Only published results. A subject's total counts when the student has every assessment that class used, and those
         assessments add up to 100; that keeps old terms right after a school changes its assessments. Each student's average
         first, then the average of those, so a student with many subjects doesn't count for more. */
      const found = await rows(tx, sql`WITH published AS MATERIALIZED (SELECT l.term_id, l.class_id FROM gradepath.result_locks l JOIN gradepath.classes c ON c.id = l.class_id
          WHERE l.status = 'published' AND l.term_id IN (${ids}) AND ${within(access, "results.view", sql`c.campus_id`, sql`c.department_id`, places)} AND ${here(sql`c.campus_id`)}),
        marks AS MATERIALIZED (SELECT s.term_id, s.class_id, s.subject_id, s.student_id, s.component_id, s.score FROM published p JOIN gradepath.scores s ON s.term_id = p.term_id AND s.class_id = p.class_id),
        used AS (SELECT u.term_id, u.class_id, u.subject_id, a.id, a.max_score, a.status = 'active' AS active FROM (SELECT DISTINCT term_id, class_id, subject_id, component_id FROM marks) u JOIN gradepath.assessment_components a ON a.id = u.component_id),
        scheme AS (SELECT term_id, class_id, subject_id, CASE WHEN sum(max_score) = 100 THEN array_agg(id) WHEN sum(max_score) FILTER (WHERE active) = 100 THEN array_agg(id) FILTER (WHERE active) END AS parts FROM used GROUP BY 1, 2, 3),
        totals AS (SELECT m.term_id, m.class_id, m.student_id, sum(m.score) AS total FROM marks m JOIN scheme h ON h.term_id = m.term_id AND h.class_id = m.class_id AND h.subject_id = m.subject_id AND m.component_id = ANY (h.parts)
          GROUP BY m.term_id, m.class_id, m.subject_id, m.student_id, h.parts HAVING count(*) = cardinality(h.parts)),
        courses AS (SELECT o.term_id, r.student_id, r.total FROM gradepath.course_offerings o JOIN gradepath.courses k ON k.id = o.course_id JOIN gradepath.course_results r ON r.offering_id = o.id
          WHERE o.status = 'published' AND o.term_id IN (${ids}) AND ${within(access, "results.view", sql`o.campus_id`, sql`k.department_id`, places)} AND ${here(sql`o.campus_id`)}),
        each AS (SELECT term_id, student_id, avg(total) AS average FROM (SELECT term_id, student_id, total FROM totals UNION ALL SELECT term_id, student_id, total FROM courses) x GROUP BY 1, 2)
        SELECT t.id, (SELECT avg(average) FROM each e WHERE e.term_id = t.id)::float AS average, (SELECT count(*)::int FROM each e WHERE e.term_id = t.id) AS students,
          (SELECT count(*)::int FROM published p WHERE p.term_id = t.id) AS classes, (SELECT count(DISTINCT class_id)::int FROM totals x WHERE x.term_id = t.id) AS counted
        FROM gradepath.terms t WHERE t.id IN (${ids})`);
      for (const r of found) Object.assign(byTerm.get(r.id), { average: r.average === null ? null : round1(r.average), assessed: r.students, leftOut: r.classes - r.counted });
    }

    if (sees.fees) {
      const split = !off.includes("programmes") && Boolean((await rows(tx, sql`SELECT 1 AS ok FROM gradepath.programmes WHERE school_id = ${schoolId} LIMIT 1`))[0]);
      const found = await rows(tx, sql`${split ? PLACED : sql``} SELECT i.term_id, ${split ? sql`pg.id` : sql`NULL::text`} AS programme, ${split ? sql`max(pg.name)` : sql`NULL::text`} AS name, count(*)::int AS invoices, sum(i.total_kobo)::bigint AS billed, coalesce(sum(paid.kept), 0)::bigint AS paid
        FROM gradepath.invoices i ${KEPT} ${split ? PROGRAMME_THEN : sql``} WHERE i.school_id = ${schoolId} AND i.status = 'open' AND i.term_id IN (${ids}) AND ${at("finance.report", sql`i.campus_id`)} GROUP BY 1, 2`);
      for (const t of out.terms) {
        const list = found.filter(r => r.term_id === t.id), billed = list.reduce((n, r) => n + num(r.billed), 0), paid = list.reduce((n, r) => n + num(r.paid), 0);
        t.fees = list.length ? { billed, paid, outstanding: billed - paid, collected: share(paid, billed) } : null;
      }
      if (split) out.programmes = found.map(r => ({ termId: r.term_id, name: r.name || "No programme", none: !r.programme, invoices: r.invoices, billed: num(r.billed), paid: num(r.paid), outstanding: num(r.billed) - num(r.paid), collected: share(num(r.paid), num(r.billed)) }))
        .sort((a, b) => a.none - b.none || a.name.localeCompare(b.name));
    }
    for (const t of out.terms) for (const key of ["attendance", "average"]) t[key] ??= null;
    return out;
  });
  return { overTime };
}
