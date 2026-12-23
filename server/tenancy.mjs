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
  exams: { name: "School Box exams", about: "Exams on the school's own computers, and their results." }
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

/* db: a Drizzle Postgres database (node-postgres in production, PGlite in tests). */
export function createTenancy(db, { now = () => Date.now(), newId = () => randomUUID() } = {}) {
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

  /* Any signed-in user can create a school and becomes its owner. */
  async function createSchool(user, input = {}) {
    const name = clean(input.name, 120).replace(/\s+/g, " ");
    const slug = clean(input.slug, 40).toLowerCase();
    if (name.length < 2) throw new AppError(400, "Enter the school's name.");
    if (!SLUG.test(slug)) throw new AppError(400, "Use 3 to 40 lowercase letters, numbers or hyphens for the school address.");
    const id = newId();
    const at = now();
    try {
      await withContext({ userId: user.id, schoolId: id }, async tx => {
        await tx.insert(schools).values({ id, name, slug, createdBy: user.id, createdAt: at, updatedAt: at });
        await tx.insert(schoolMemberships).values({ schoolId: id, userId: user.id, role: "owner", createdAt: at, updatedAt: at });
        await audit(tx, { schoolId: id, actorId: user.id, action: "school.create", target: id, detail: { name, slug } });
      });
    } catch (error) {
      if (code(error) === "23505") throw new AppError(409, "That school address is taken. Try another.");
      throw error;
    }
    return { id, name, slug, status: "active", roles: ["owner"] };
  }

  /* The schools this user actively belongs to, with their roles in each. */
  async function schoolsFor(userId) {
    const rows = await withContext({ userId }, tx => tx
      .select({ id: schools.id, name: schools.name, slug: schools.slug, status: schools.status, role: schoolMemberships.role })
      .from(schoolMemberships).innerJoin(schools, eq(schools.id, schoolMemberships.schoolId))
      .where(and(eq(schoolMemberships.userId, userId), eq(schoolMemberships.status, "active"))));
    const byId = new Map();
    for (const { role, ...school } of rows) {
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
    if (!rows[0].ok) throw new AppError(403, MODULES[module].name + " is switched off for this school.");
  }

  /* GradePath staff (users.role = 'admin') acting across schools. Checked in the database, every time. */
  async function asPlatform(userId, work) {
    return withContext({ userId, platform: true }, async tx => {
      const { rows } = await tx.execute(sql`SELECT role FROM gradepath.users WHERE id = ${String(userId)}`);
      if (rows[0]?.role !== "admin") throw new AppError(403, "Administrator access required.");
      return work(tx);
    });
  }

  /* Schools, centres and organisations that would have nobody in charge if this account went. */
  const onlyOwnerOf = userId => withContext({ userId: String(userId), platform: true }, async tx => (await tx.execute(sql`
    SELECT x.name FROM gradepath.school_memberships m JOIN gradepath.schools x ON x.id = m.school_id WHERE m.user_id = ${String(userId)} AND m.role = 'owner' AND m.status = 'active'
      AND NOT EXISTS (SELECT 1 FROM gradepath.school_memberships o WHERE o.school_id = m.school_id AND o.role = 'owner' AND o.status = 'active' AND o.user_id <> m.user_id)
    UNION ALL SELECT x.name FROM gradepath.centre_members m JOIN gradepath.centres x ON x.id = m.centre_id WHERE m.user_id = ${String(userId)} AND m.role = 'owner' AND m.status = 'active'
      AND NOT EXISTS (SELECT 1 FROM gradepath.centre_members o WHERE o.centre_id = m.centre_id AND o.role = 'owner' AND o.status = 'active' AND o.user_id <> m.user_id)
    UNION ALL SELECT x.name FROM gradepath.organisation_members m JOIN gradepath.organisations x ON x.id = m.organisation_id WHERE m.user_id = ${String(userId)} AND m.role = 'owner' AND m.status = 'active'
      AND NOT EXISTS (SELECT 1 FROM gradepath.organisation_members o WHERE o.organisation_id = m.organisation_id AND o.role = 'owner' AND o.status = 'active' AND o.user_id <> m.user_id)`)).rows.map(r => r.name));

  return { withContext, createSchool, schoolsFor, inSchool, may, mayWide, needModule, asPlatform, audit, onlyOwnerOf };
}
