// School tenancy on Postgres. Every school-scoped query runs inside withContext(), which sets transaction-local
// settings that the row-level security policies in 004_tenancy read. The school id always comes from the server
// (a membership check or a value the server created), never straight from a request body.
// What a member may then do comes from their permissions (migration 015): see may() and accessFrom(). docs/TENANCY.md.
import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { schools, schoolMemberships, auditLog, SCHOOL_ROLES } from "./tenancy-schema.mjs";

const SLUG = /^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$/;
const noAccess = () => new AppError(403, "You don't have access to this school.");
const code = error => error?.code ?? error?.cause?.code;
// Long enough for a broadsheet or a 500-result School Box batch, short enough that a stuck query frees its connection.
const STAFF = ["owner", "admin", "teacher"];
/* Parts a school can switch off (school_modules). Everything else is core. All start on, except programmes, which starts on only for tertiary
   institutions (gradepath.tenant_module decides). */
export const MODULES = {
  admissions: { name: "Admissions", about: "The public application form and registering new students." },
  attendance: { name: "Attendance", about: "Class and staff registers." },
  timetable: { name: "Timetable", about: "Rooms, periods and lessons." },
  calendar: { name: "Calendar", about: "Term dates, holidays and events." },
  coursework: { name: "Assignments", about: "Homework, marking and learning resources." },
  finance: { name: "Finance", about: "Fees, invoices, payments and money reports." },
  parents: { name: "Parent portal", about: "Parents see results and records, and get announcements and messages." },
  programmes: { name: "Programmes and courses", about: "Degree, diploma or course programmes, credit units, course registration and CGPA." },
  exams: { name: "School Box exams", about: "Exams on the school's own computers, and their results." },
  hr: { name: "Leave and workload", about: "Staff ask for leave, and see how much each person teaches." },
  payroll: { name: "Salaries and payroll", about: "Salaries, monthly payroll and payslips, seen only by people with a salary permission." },
  accounting: { name: "Accounting", about: "Double-entry books, financial statements and closed periods, written from the school's own money records." }
};

/* What a member of staff may do, from the rows of gradepath.tenant_grants(). A null campus or department means all.
   The policies in migration 015 enforce the same answer again, so a missed check here still can't change a record. */
export function accessFrom(grants) {
  const held = keys => grants.filter(g => keys.includes(g.permission));
  const refuse = () => { throw new AppError(403, "Your role here doesn't include this. Ask the school owner or an administrator."); };
  const access = {
    keys: [...new Set(grants.map(g => g.permission))].sort(),
    can: (...keys) => held(keys).length > 0,
    /* Campuses reached through any role at all, for lists of names. null = every campus. */
    reach: () => grants.some(g => !g.campus_id) ? null : [...new Set(grants.map(g => g.campus_id))],
    wide: (...keys) => held(keys).some(g => !g.campus_id && !g.department_id),
    /* Every campus (null), or the ones where the permission is held for all departments. */
    campuses: (...keys) => access.wide(...keys) ? null : [...new Set(held(keys).filter(g => g.campus_id && !g.department_id).map(g => g.campus_id))],
    covers: (key, campusId, departmentId = null) => held([key]).some(g => (!g.campus_id || g.campus_id === campusId) && (!g.department_id || g.department_id === departmentId)),
    need: (...keys) => access.can(...keys) || refuse(),
    needWide: (...keys) => access.wide(...keys) || refuse(),
    /* The campus for a new record: the one asked for, the only one this person has, or null for the school's default. */
    campusFor: (key, wanted) => {
      if (wanted) { access.needAt(key, wanted); return wanted; }
      const mine = access.campuses(key);
      if (mine === null) return null;
      if (mine.length !== 1) throw new AppError(mine.length ? 400 : 403, mine.length ? "Choose a campus." : "Your role here doesn't include this.");
      return mine[0];
    },
    needAt: (key, campusId, departmentId) => access.covers(key, campusId, departmentId) || refuse()
  };
  return access;
}
const STATEMENT_TIMEOUT = "15s";
const IDLE_TIMEOUT = "30s";

/* Who counts as GradePath staff on the student site. The Super Admin app passes its own check (server/admin-auth.mjs). */
async function siteAdmin(tx, userId) {
  return (await tx.execute(sql`SELECT role FROM gradepath.users WHERE id = ${userId}`)).rows[0]?.role === "admin";
}

/* db: a Drizzle Postgres database (node-postgres in production, PGlite in tests). */
export function createTenancy(db, { now = () => Date.now(), newId = () => randomUUID(), isPlatform = siteAdmin } = {}) {
  let roleChecked = false;

  /* RLS is silently skipped for superusers and BYPASSRLS roles, so refuse to run as one, or as a role that is a member
     of one (it could SET ROLE to it), or as the owner of a school table (an owner can turn RLS off). */
  async function checkRole(tx) {
    if (roleChecked) return;
    const { rows } = await tx.execute(sql`SELECT
        bool_or(r.rolsuper OR r.rolbypassrls) AS unsafe,
        EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'gradepath' AND pg_has_role(current_user, c.relowner, 'MEMBER')) AS owns_tables
      FROM pg_roles r WHERE pg_has_role(current_user, r.oid, 'MEMBER')`);
    if (!rows[0] || rows[0].unsafe !== false || rows[0].owns_tables) {
      throw new Error("Tenancy needs a database role without superuser or BYPASSRLS. See docs/TENANCY.md.");
    }
    roleChecked = true;
  }

  async function withContext({ userId = "", schoolId = "", platform = false, credentialHash = "", centreId = "", orgId = "", portal = false }, work) {
    return db.transaction(async tx => {
      await checkRole(tx);
      // Transaction-local only (is_local = true): nothing survives into the next request on a pooled connection.
      await tx.execute(sql`SELECT set_config('statement_timeout', ${STATEMENT_TIMEOUT}, true),
        set_config('idle_in_transaction_session_timeout', ${IDLE_TIMEOUT}, true),
        set_config('app.user_id', ${String(userId)}, true),
        set_config('app.school_id', ${String(schoolId)}, true), set_config('app.platform', ${platform ? "on" : ""}, true),
        set_config('app.credential_hash', ${String(credentialHash)}, true), set_config('app.centre_id', ${String(centreId)}, true),
        set_config('app.org_id', ${String(orgId)}, true), set_config('app.portal', ${portal ? "on" : ""}, true)`);
      return work(tx);
    });
  }

  async function audit(tx, { schoolId = null, actorId = null, action, target = "", detail = {} }) {
    await tx.insert(auditLog).values({ id: newId(), schoolId, actorId, action, target, detail: JSON.stringify(detail), at: now() });
  }

  /* Any signed-in user can ask for a school and becomes its owner. The database decides whether it opens now or waits for
     GradePath (guard_school_status, migration 019). */
  async function createSchool(user, input = {}) {
    const name = clean(input.name, 120).replace(/\s+/g, " ");
    const slug = clean(input.slug, 40).toLowerCase();
    if (name.length < 2) throw new AppError(400, "Enter the school's name.");
    if (!SLUG.test(slug)) throw new AppError(400, "Use 3 to 40 lowercase letters, numbers or hyphens for the school address.");
    const details = applicationDetails(input);
    const id = newId();
    const at = now();
    let status;
    try {
      await withContext({ userId: user.id, schoolId: id }, async tx => {
        await tx.insert(schools).values({ id, name, slug, createdBy: user.id, createdAt: at, updatedAt: at });
        await tx.insert(schoolMemberships).values({ schoolId: id, userId: user.id, role: "owner", createdAt: at, updatedAt: at });
        await tx.execute(sql`UPDATE gradepath.schools SET contact_phone = ${details.phone}, place = ${details.place}, about = ${details.about} WHERE id = ${id}`);
        ({ status } = (await tx.execute(sql`SELECT status FROM gradepath.schools WHERE id = ${id}`)).rows[0]);
        await audit(tx, { schoolId: id, actorId: user.id, action: "school.create", target: id, detail: { name, slug } });
      });
    } catch (error) {
      if (code(error) === "23505") throw new AppError(409, "That school address is taken. Try another.");
      throw error;
    }
    return { id, name, slug, status, roles: ["owner"] };
  }
  function applicationDetails(input) {
    const phone = clean(input.phone, 20);
    if (phone && !/^\+?[\d ()-]{7,20}$/.test(phone)) throw new AppError(400, "Enter a phone number GradePath can call.");
    return { phone, place: clean(input.place, 120), about: clean(input.about, 400) };
  }
  /* The owner of a refused school corrects the details and sends it again. */
  async function reapply(user, schoolId, input = {}) {
    const name = clean(input.name, 120).replace(/\s+/g, " "), details = applicationDetails(input);
    if (name.length < 2) throw new AppError(400, "Enter the school's name.");
    return withContext({ userId: user.id, schoolId: String(schoolId) }, async tx => {
      const { rows } = await tx.execute(sql`UPDATE gradepath.schools s SET name = ${name}, contact_phone = ${details.phone}, place = ${details.place}, about = ${details.about}, status = 'pending', submitted_at = ${now()}, updated_at = ${now()}
        WHERE s.id = ${String(schoolId)} AND s.status = 'rejected' AND EXISTS (SELECT 1 FROM gradepath.school_memberships m WHERE m.school_id = s.id AND m.user_id = ${user.id} AND m.role = 'owner' AND m.status = 'active') RETURNING id`);
      if (!rows.length) throw new AppError(409, "This school isn't waiting for new details from you.");
      await audit(tx, { schoolId: String(schoolId), actorId: user.id, action: "school.reapply", target: String(schoolId), detail: { name } });
      return { id: String(schoolId), status: "pending" };
    });
  }

  /* The schools this user actively belongs to, with their roles in each. */
  async function schoolsFor(userId) {
    const rows = await withContext({ userId }, tx => tx
      .select({ id: schools.id, name: schools.name, slug: schools.slug, status: schools.status, reviewNote: sql`gradepath.schools.review_note`, phone: sql`gradepath.schools.contact_phone`, place: sql`gradepath.schools.place`, about: sql`gradepath.schools.about`, role: schoolMemberships.role })
      .from(schoolMemberships).innerJoin(schools, eq(schools.id, schoolMemberships.schoolId))
      .where(and(eq(schoolMemberships.userId, userId), eq(schoolMemberships.status, "active"))));
    const byId = new Map();
    for (const { role, reviewNote, phone, place, about, ...found } of rows) {
      const school = found.status === "rejected" ? { ...found, reviewNote, phone, place, about } : found;
      if (!byId.has(school.id)) byId.set(school.id, { ...school, roles: [] });
      byId.get(school.id).roles.push(role);
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  /* Runs work(tx, roles, access) inside the school, only if the user holds one of `allowed` there.
     `roles` is the base membership; `access` is what they may do (accessFrom).
     A school that doesn't exist and one the user can't see give the same answer. */
  async function inSchool(userId, schoolId, allowed, work) {
    if (!userId || typeof schoolId !== "string" || !schoolId) throw noAccess();
    const wanted = allowed.filter(role => SCHOOL_ROLES.includes(role));
    return withContext({ userId, schoolId }, async tx => {
      const held = (await tx.select({ role: schoolMemberships.role }).from(schoolMemberships)
        .innerJoin(schools, eq(schools.id, schoolMemberships.schoolId))
        .where(and(eq(schoolMemberships.schoolId, schoolId), eq(schoolMemberships.userId, userId),
          eq(schoolMemberships.status, "active"), eq(schools.status, "active"), inArray(schoolMemberships.role, wanted))))
        .map(row => row.role);
      if (!held.length) throw noAccess();
      const grants = wanted.some(role => STAFF.includes(role)) ? (await tx.execute(sql`SELECT permission, campus_id, department_id FROM gradepath.tenant_grants()`)).rows : [];
      return work(tx, held, accessFrom(grants));
    }).catch(error => {
      // A row-level security refusal: the database said no to something the app let through.
      if (code(error) === "42501") throw Object.assign(new AppError(403, "Your role here doesn't include this. Ask the school owner or an administrator."), { cause: error.cause ?? error });
      throw error;
    });
  }

  /* Staff who hold at least one of these permissions somewhere in the school. */
  const may = (userId, schoolId, permission, work) => inSchool(userId, schoolId, STAFF, async (tx, roles, access) => {
    const wanted = [permission].flat();
    if (!access.can(...wanted)) {
      const { rows } = await tx.execute(sql`SELECT module FROM gradepath.permissions WHERE key = ${wanted[0]}`);
      await needModule(tx, rows[0]?.module ?? "core");
      access.need(...wanted);
    }
    return work(tx, roles, access);
  });

  /* The same, for things every campus shares: a role limited to one campus or department isn't enough. */
  const mayWide = (userId, schoolId, permission, work) => may(userId, schoolId, permission, (tx, roles, access) => {
    access.needWide(...[permission].flat());
    return work(tx, roles, access);
  });

  /* Refuses when the school has switched this module off. */
  async function needModule(tx, module) {
    const { rows } = await tx.execute(sql`SELECT gradepath.tenant_module(${module}) AS ok`);
    if (rows[0].ok) return;
    const plan = (await tx.execute(sql`SELECT gradepath.tenant_entitled(${module}) AS ok`)).rows[0];
    throw new AppError(403, MODULES[module].name + (plan.ok ? " is switched off for this school." : " isn't part of this school's GradePath plan."));
  }

  /* GradePath staff acting across schools. Checked in the database, every time. */
  async function asPlatform(userId, work) {
    return withContext({ userId, platform: true }, async tx => {
      if (!await isPlatform(tx, String(userId))) throw new AppError(403, "Administrator access required.");
      return work(tx);
    });
  }

  /* Schools, centres and organisations that would have nobody in charge if this account went. */
  const onlyOwnerOf = userId => withContext({ userId: String(userId), platform: true }, async tx => (await tx.execute(sql`
    SELECT x.name FROM gradepath.school_memberships m JOIN gradepath.schools x ON x.id = m.school_id WHERE m.user_id = ${String(userId)} AND m.role = 'owner' AND m.status = 'active'
      AND NOT EXISTS (SELECT 1 FROM gradepath.school_memberships o WHERE o.school_id = m.school_id AND o.role = 'owner' AND o.status = 'active' AND o.user_id <> m.user_id)
    UNION ALL SELECT 'GradePath Super Admin' FROM gradepath.platform_staff p WHERE p.user_id = ${String(userId)} AND p.level = 'super' AND p.status = 'active'
      AND NOT EXISTS (SELECT 1 FROM gradepath.platform_staff o WHERE o.level = 'super' AND o.status = 'active' AND o.user_id <> p.user_id)
    UNION ALL SELECT x.name FROM gradepath.centre_members m JOIN gradepath.centres x ON x.id = m.centre_id WHERE m.user_id = ${String(userId)} AND m.role = 'owner' AND m.status = 'active'
      AND NOT EXISTS (SELECT 1 FROM gradepath.centre_members o WHERE o.centre_id = m.centre_id AND o.role = 'owner' AND o.status = 'active' AND o.user_id <> m.user_id)
    UNION ALL SELECT x.name FROM gradepath.organisation_members m JOIN gradepath.organisations x ON x.id = m.organisation_id WHERE m.user_id = ${String(userId)} AND m.role = 'owner' AND m.status = 'active'
      AND NOT EXISTS (SELECT 1 FROM gradepath.organisation_members o WHERE o.organisation_id = m.organisation_id AND o.role = 'owner' AND o.status = 'active' AND o.user_id <> m.user_id)`)).rows.map(r => r.name));

  return { withContext, createSchool, reapply, schoolsFor, inSchool, may, mayWide, needModule, asPlatform, audit, onlyOwnerOf };
}
