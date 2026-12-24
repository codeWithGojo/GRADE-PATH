// Search across one school (Ctrl+K in School Box online). It has no rules of its own: each kind of record needs the same permission as the
// page it opens on, row security applies underneath, and nothing is returned beyond what tells two records apart. docs/SEARCH.md.
import { sql } from "drizzle-orm";
import { STAFF, rows, num, text, staffName } from "./school-kit.mjs";

const MOST = 6, SHOWN = 40;

export function createSearch({ tenancy, atCampus }, { documents }) {
  /* Every word must be somewhere in the record. The best match first: the whole number, then a name that starts with it. */
  const escaped = value => value.replace(/[\\%_]/g, "\\$&");
  const has = (words, ...columns) => sql.join(words.map(w => sql`(${sql.join(columns.map(c => sql`${c} ILIKE ${"%" + escaped(w) + "%"}`), sql` OR `)})`), sql` AND `);
  const best = (q, number, name) => sql`CASE WHEN lower(${number}) = ${q.toLowerCase()} THEN 0 WHEN ${name} ILIKE ${escaped(q) + "%"} THEN 1 ELSE 2 END`;
  const line = (...parts) => parts.filter(Boolean).join(" · ");

  /* kind: [who may look, what to find]. page is the School Box page that opens the record. */
  const KINDS = {
    student: async (tx, { q, words, user, access }) => {
      const all = access.campuses("students.view"), opens = access.can("students.view") && access.can("students.edit", "students.move");
      const near = all === null ? sql`true` : sql`(${atCampus(sql`s.campus_id`, all)} OR c.form_teacher_id = ${user.id} OR EXISTS (SELECT 1 FROM gradepath.class_subjects cs WHERE cs.class_id = c.id AND cs.teacher_id = ${user.id}))`;
      const list = await rows(tx, sql`SELECT s.id, s.full_name, s.admission_no, s.status, c.name AS class_name FROM gradepath.students s
        LEFT JOIN gradepath.enrolments e ON e.student_id = s.id AND e.session_id = (SELECT t.session_id FROM gradepath.terms t WHERE t.school_id = gradepath.tenant_school() AND t.is_current)
        LEFT JOIN gradepath.classes c ON c.id = e.class_id WHERE s.school_id = gradepath.tenant_school() AND ${near} ${opens ? sql`` : sql`AND s.status = 'active'`} AND ${has(words, sql`s.full_name`, sql`s.admission_no`)}
        ORDER BY s.status <> 'active', ${best(q, sql`s.admission_no`, sql`s.full_name`)}, s.full_name, s.id LIMIT ${MOST + 1}`);
      return list.map(s => ({ id: s.id, page: opens ? "students" : "roll", find: s.admission_no, title: s.full_name, about: line(s.admission_no, s.class_name, s.status !== "active" && s.status) }));
    },
    staff: async (tx, { q, words, user, access }) => {
      const list = await rows(tx, sql`SELECT * FROM (SELECT m.user_id AS id, ${staffName(sql`m.user_id`)} AS name, coalesce(p.job_title, '') AS job_title, bool_and(m.status = 'suspended') AS locked, p.campus_id, p.department_id
          FROM gradepath.school_memberships m LEFT JOIN gradepath.staff_profiles p ON p.user_id = m.user_id AND p.school_id = m.school_id
          WHERE m.school_id = gradepath.tenant_school() AND m.status IN ('active', 'suspended') AND m.role IN ('owner', 'admin', 'teacher') GROUP BY m.user_id, p.job_title, p.campus_id, p.department_id) x
        WHERE ${has(words, sql`x.name`, sql`x.job_title`)} ORDER BY x.locked, ${best(q, sql`x.name`, sql`x.name`)}, x.name, x.id LIMIT 60`);
      return list.filter(p => !p.locked || p.id === user.id || access.covers("staff.view", p.campus_id, p.department_id)).map(p => ({ id: p.id, page: "staff", title: p.name, about: line(p.job_title, p.locked && "locked out") }));
    },
    guardian: async (tx, { q, words, access }) => {
      if (!access.can("guardians.manage")) return [];
      const mine = access.campuses("guardians.manage"), child = sql`SELECT 1 FROM gradepath.guardian_links l JOIN gradepath.students s ON s.id = l.student_id WHERE l.guardian_id = g.id`;
      const list = await rows(tx, sql`SELECT g.id, g.full_name, g.email, (SELECT string_agg(s.full_name, ', ' ORDER BY s.full_name) FROM gradepath.guardian_links l JOIN gradepath.students s ON s.id = l.student_id WHERE l.guardian_id = g.id AND ${atCampus(sql`s.campus_id`, mine)}) AS children
        FROM gradepath.guardians g WHERE g.school_id = gradepath.tenant_school() AND ${mine === null ? sql`true` : sql`EXISTS (${child} AND ${atCampus(sql`s.campus_id`, mine)})`} AND ${has(words, sql`g.full_name`, sql`g.email`, sql`g.phone`)}
        ORDER BY ${best(q, sql`g.email`, sql`g.full_name`)}, g.full_name, g.id LIMIT ${MOST + 1}`);
      return list.map(g => ({ id: g.id, page: "guardians", title: g.full_name, about: g.children ? "for " + g.children : g.email }));
    },
    application: async (tx, { q, words, access }) => {
      if (!access.can("admissions.manage")) return [];
      const list = await rows(tx, sql`SELECT id, full_name, reference, status, level FROM gradepath.applications WHERE school_id = gradepath.tenant_school() AND ${has(words, sql`full_name`, sql`reference`)}
        ORDER BY ${best(q, sql`reference`, sql`full_name`)}, created_at DESC, id LIMIT ${MOST + 1}`);
      return list.map(a => ({ id: a.id, page: "admissions", find: a.reference, title: a.full_name, about: line(a.reference, a.level, a.status) }));
    },
    class: async (tx, { q, words, user, access }) => {
      const reach = access.reach(), mine = reach === null ? sql`true` : sql`(${atCampus(sql`c.campus_id`, reach)} OR c.form_teacher_id = ${user.id} OR EXISTS (SELECT 1 FROM gradepath.class_subjects cs WHERE cs.class_id = c.id AND cs.teacher_id = ${user.id}))`;
      const list = await rows(tx, sql`SELECT c.id, c.name, c.level, c.status, k.name AS campus, (SELECT count(*) FROM gradepath.campuses)::int AS campuses FROM gradepath.classes c JOIN gradepath.campuses k ON k.id = c.campus_id
        WHERE c.school_id = gradepath.tenant_school() AND ${mine} AND ${has(words, sql`c.name`, sql`c.level`)} ORDER BY c.status, ${best(q, sql`c.name`, sql`c.name`)}, c.name, c.id LIMIT ${MOST + 1}`);
      return list.map(c => ({ id: c.id, page: "classes", title: c.name, about: line(c.campuses > 1 && c.campus, c.status === "archived" && "archived") }));
    },
    programme: async (tx, { q, words, access, on }) => {
      if (!on("programmes") || !access.can("programmes.manage", "courses.register", "results.view")) return [];
      const list = await rows(tx, sql`SELECT id, name, code, award FROM gradepath.programmes WHERE school_id = gradepath.tenant_school() AND status = 'active' AND ${has(words, sql`name`, sql`code`, sql`award`)} ORDER BY ${best(q, sql`code`, sql`name`)}, name, id LIMIT ${MOST + 1}`);
      return list.map(p => ({ id: p.id, page: "programmes", title: p.name, about: line(p.code, p.award) }));
    },
    course: async (tx, { q, words, on }) => {
      if (!on("programmes")) return [];
      const list = await rows(tx, sql`SELECT id, code, title, units FROM gradepath.courses WHERE school_id = gradepath.tenant_school() AND status = 'active' AND ${has(words, sql`code`, sql`title`)} ORDER BY ${best(q, sql`code`, sql`title`)}, code, id LIMIT ${MOST + 1}`);
      return list.map(c => ({ id: c.id, page: "courses", title: c.code + " " + c.title, about: num(c.units) + (num(c.units) === 1 ? " unit" : " units") }));
    },
    invoice: async (tx, { q, words, access, on }) => {
      if (!on("finance") || !access.can("finance.view")) return [];
      const list = await rows(tx, sql`SELECT i.id, i.number, i.status, s.full_name, gradepath.term_name(t.school_id, t.number) AS term, a.name AS session FROM gradepath.invoices i JOIN gradepath.students s ON s.id = i.student_id
          JOIN gradepath.terms t ON t.id = i.term_id JOIN gradepath.academic_sessions a ON a.id = t.session_id
        WHERE i.school_id = gradepath.tenant_school() AND (${has(words, sql`i.number`, sql`s.full_name`, sql`s.admission_no`)} OR EXISTS (SELECT 1 FROM gradepath.fee_payments f WHERE f.invoice_id = i.id AND lower(f.receipt_number) = ${q.toLowerCase()}))
        ORDER BY ${best(q, sql`i.number`, sql`s.full_name`)}, i.issued_at DESC, i.id LIMIT ${MOST + 1}`);
      return list.map(i => ({ id: i.id, page: "fees", title: i.number, about: line(i.full_name, i.term + ", " + i.session, i.status === "void" && "cancelled") }));
    },
    document: async (tx, { words, access, schoolId }) => (await documents.find(tx, schoolId, access, { words, limit: MOST + 1 })).map(d => ({ id: d.id, page: "documents", title: d.title, about: line(d.recipient, d.number, d.status !== "issued" && d.status) }))
  };

  /* POST, so what someone types never ends up in an address or a server log. */
  const search = (user, schoolId, input = {}) => tenancy.inSchool(user.id, schoolId, STAFF, async (tx, _roles, access) => {
    const q = text(input.q, 60), words = q.split(" ").filter(Boolean).slice(0, 6);
    if (q.length < 2) return { q, groups: [] };
    const { off } = (await rows(tx, sql`SELECT gradepath.tenant_modules_off() AS off`))[0], context = { q, words, user, access, schoolId, on: module => !off.includes(module) }, groups = [];
    let left = SHOWN;
    for (const [kind, find] of Object.entries(KINDS)) {
      const found = left > 0 ? await find(tx, context) : [], results = found.slice(0, Math.min(MOST, left)); left -= results.length;
      if (results.length) groups.push({ kind, results, more: found.length > results.length });
    }
    return { q, groups };
  });
  return { search };
}
