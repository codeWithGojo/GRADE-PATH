// How a school is set up and who may do what: details, campuses, departments, optional modules, roles, the people who hold
// them, the activity log and per-campus totals. Checked here for a clear message and again by the policies in migration 015.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { MODULES } from "./tenancy.mjs";
import { rows, one, num, text, inList, guarded, needAuthority, needRank } from "./school-kit.mjs";
import { changes, isOwnAction, nameChanges, readChanges } from "./history.mjs";

export const KINDS = { primary: "Primary school", secondary: "Secondary school", combined: "Primary and secondary", university: "University", polytechnic: "Polytechnic", college_of_education: "College of education", other: "Other institution" };
const DEPARTMENT_KINDS = ["faculty", "department", "unit"];
const DAY = 86_400_000;

export function createAccess(kit) {
  const { tenancy, now, newId } = kit;
  const flag = async (tx, query) => Boolean((await one(tx, query))?.ok);

  /* ---------- the school itself ---------- */

  const settings = (user, schoolId) => tenancy.may(user.id, schoolId, ["settings.manage", "campuses.manage", "roles.assign", "roles.manage", "audit.view"], async (tx, _roles, access) => {
    const school = await one(tx, sql`SELECT name, kind FROM gradepath.schools WHERE id = ${schoolId}`);
    const { off } = await one(tx, sql`SELECT gradepath.tenant_modules_off() AS off`);
    const campuses = await rows(tx, sql`SELECT id, name, address, is_default, status FROM gradepath.campuses WHERE school_id = ${schoolId} ORDER BY is_default DESC, name`);
    const departments = await rows(tx, sql`SELECT id, name, kind, parent_id, status FROM gradepath.departments WHERE school_id = ${schoolId} ORDER BY name`);
    return {
      name: school.name, kind: school.kind, kinds: KINDS,
      can: { settings: access.wide("settings.manage"), campuses: access.wide("campuses.manage"), assign: access.can("roles.assign"), roles: access.wide("roles.manage"), activity: access.wide("audit.view") },
      modules: Object.entries(MODULES).map(([id, m]) => ({ id, name: m.name, about: m.about, enabled: !off.includes(id) })),
      campuses: campuses.map(c => ({ id: c.id, name: c.name, address: c.address, isDefault: c.is_default, status: c.status })),
      departments: departments.map(d => ({ id: d.id, name: d.name, kind: d.kind, parentId: d.parent_id, status: d.status }))
    };
  });

  async function saveSettings(user, schoolId, input = {}) {
    const name = text(input.name, 120);
    if (name.length < 2) throw new AppError(400, "Enter the school's name.");
    if (!Object.hasOwn(KINDS, input.kind)) throw new AppError(400, "Choose the kind of institution.");
    return tenancy.mayWide(user.id, schoolId, "settings.manage", async tx => {
      const before = await one(tx, sql`SELECT name, kind FROM gradepath.schools WHERE id = ${schoolId} FOR UPDATE`);
      await tx.execute(sql`UPDATE gradepath.schools SET name = ${name}, kind = ${input.kind}, updated_at = ${now()} WHERE id = ${schoolId}`);
      await kit.audit(tx, schoolId, user, "school.update", schoolId, { name, ...changes(before, { name, kind: input.kind }) });
      return { name, kind: input.kind };
    });
  }

  /* Switching a module off hides it and refuses its actions. Its records stay and come back when it's switched on. */
  async function setModule(user, schoolId, module, input = {}) {
    if (!Object.hasOwn(MODULES, module)) throw new AppError(404, "Module not found.");
    if (typeof input.enabled !== "boolean") throw new AppError(400, "Choose on or off.");
    return tenancy.mayWide(user.id, schoolId, "settings.manage", async tx => {
      await tx.execute(sql`INSERT INTO gradepath.school_modules(school_id, module, enabled, updated_by, updated_at) VALUES (${schoolId}, ${module}, ${input.enabled}, ${user.id}, ${now()})
        ON CONFLICT (school_id, module) DO UPDATE SET enabled = excluded.enabled, updated_by = excluded.updated_by, updated_at = excluded.updated_at`);
      await kit.audit(tx, schoolId, user, input.enabled ? "module.on" : "module.off", module);
      return { module, enabled: input.enabled };
    });
  }

  /* ---------- campuses and departments ---------- */

  async function saveCampus(user, schoolId, id, input = {}) {
    const name = text(input.name, 80), address = text(input.address, 200), status = input.status || "active";
    if (name.length < 2) throw new AppError(400, "Name the campus.");
    if (!["active", "closed"].includes(status)) throw new AppError(400, "Unknown campus status.");
    return tenancy.mayWide(user.id, schoolId, "campuses.manage", tx => guarded(async () => {
      if (!id) {
        const row = { id: newId(), name, address, isDefault: false, status: "active" };
        await tx.execute(sql`INSERT INTO gradepath.campuses(id, school_id, name, address, created_at, updated_at) VALUES (${row.id}, ${schoolId}, ${name}, ${address}, ${now()}, ${now()})`);
        await kit.audit(tx, schoolId, user, "campus.create", row.id, { name });
        return row;
      }
      const campus = await one(tx, sql`SELECT id, name, address, status, is_default FROM gradepath.campuses WHERE id = ${String(id)} AND school_id = ${schoolId} FOR UPDATE`);
      if (!campus) throw new AppError(404, "Campus not found.");
      if (status === "closed") {
        if (campus.is_default) throw new AppError(409, "The main campus can't be closed.");
        const left = await one(tx, sql`SELECT (SELECT count(*)::int FROM gradepath.students WHERE campus_id = ${campus.id} AND status = 'active') AS students, (SELECT count(*)::int FROM gradepath.classes WHERE campus_id = ${campus.id} AND status = 'active') AS classes`);
        if (left.students || left.classes) throw new AppError(409, "Move its " + left.students + " students and archive its " + left.classes + " classes before closing this campus.");
      }
      await tx.execute(sql`UPDATE gradepath.campuses SET name = ${name}, address = ${address}, status = ${status}, updated_at = ${now()} WHERE id = ${campus.id}`);
      await kit.audit(tx, schoolId, user, "campus.update", campus.id, { name, ...changes(campus, { name, address, status }) });
      return { id: campus.id, name, address, isDefault: campus.is_default, status };
    }, { duplicate: "Another campus already has that name." }));
  }

  async function saveDepartment(user, schoolId, id, input = {}) {
    const name = text(input.name, 80), kind = input.kind || "department", parentId = clean(input.parentId, 64) || null, status = input.status || "active";
    if (name.length < 2) throw new AppError(400, "Name the department.");
    if (!DEPARTMENT_KINDS.includes(kind) || !["active", "archived"].includes(status)) throw new AppError(400, "Choose faculty, department or unit.");
    if (kind === "faculty" && parentId) throw new AppError(400, "A faculty isn't part of another department.");
    return tenancy.mayWide(user.id, schoolId, "campuses.manage", tx => guarded(async () => {
      // Only a faculty can have departments under it, so the tree is never deeper than two and can't loop.
      if (parentId && !await one(tx, sql`SELECT 1 AS ok FROM gradepath.departments WHERE id = ${parentId} AND school_id = ${schoolId} AND kind = 'faculty' AND status = 'active'`)) throw new AppError(400, "Choose a faculty of this school.");
      const row = { id: id ? String(id) : newId(), name, kind, parentId, status };
      const before = id ? await one(tx, sql`SELECT name, kind, parent_id AS "parentId", status FROM gradepath.departments WHERE id = ${row.id} AND school_id = ${schoolId} FOR UPDATE`) : null;
      if (!id) await tx.execute(sql`INSERT INTO gradepath.departments(id, school_id, name, kind, parent_id, created_at, updated_at) VALUES (${row.id}, ${schoolId}, ${name}, ${kind}, ${parentId}, ${now()}, ${now()})`);
      else {
        if (kind !== "faculty" && await one(tx, sql`SELECT 1 AS ok FROM gradepath.departments WHERE parent_id = ${row.id} LIMIT 1`)) throw new AppError(409, "This faculty still has departments. Move them first.");
        if (!await one(tx, sql`UPDATE gradepath.departments SET name = ${name}, kind = ${kind}, parent_id = ${parentId}, status = ${status}, updated_at = ${now()} WHERE id = ${row.id} AND school_id = ${schoolId} RETURNING id`)) throw new AppError(404, "Department not found.");
      }
      await kit.audit(tx, schoolId, user, id ? "department.update" : "department.create", row.id, { name, kind, ...changes(before, { name, kind, parentId, status }) });
      return row;
    }, { duplicate: "Another department already has that name." }));
  }

  /* ---------- roles ---------- */

  /* Every role, what it includes, and whether this person could give it to someone for the whole school. */
  const roles = (user, schoolId) => tenancy.may(user.id, schoolId, ["roles.assign", "roles.manage", "staff.manage"], async (tx, _roles, access) => {
    const list = await rows(tx, sql`SELECT r.id, r.school_id, r.name, r.description, array(SELECT p.permission FROM gradepath.role_permissions p WHERE p.role_id = r.id ORDER BY p.permission) AS permissions,
        (SELECT count(DISTINCT a.user_id)::int FROM gradepath.role_assignments a WHERE a.school_id = ${schoolId} AND a.role_id = r.id AND a.revoked_at IS NULL) AS holders
      FROM gradepath.roles r WHERE r.status = 'active' ORDER BY (r.school_id IS NOT NULL), r.position, r.name`);
    const catalogue = await rows(tx, sql`SELECT key, module, area, label, sensitive FROM gradepath.permissions ORDER BY position`);
    const held = (await rows(tx, sql`SELECT DISTINCT permission, campus_id FROM gradepath.held_grants() WHERE department_id IS NULL`));
    const everywhere = held.filter(h => !h.campus_id).map(h => h.permission), somewhere = held.map(h => h.permission);
    return {
      canManage: access.wide("roles.manage"), canAssign: access.can("roles.assign"), held: everywhere,
      permissions: catalogue,
      roles: list.map(r => ({ id: r.id, name: r.name, description: r.description, builtIn: r.school_id === null, permissions: r.permissions, holders: r.holders,
        mayGive: r.id !== "owner" && somewhere.includes("roles.assign") && r.permissions.every(p => somewhere.includes(p)) }))
    };
  });

  /* { nowCan: "See the activity log", … } from permission keys, leaving out empty lists. */
  async function permissionNames(tx, lists) {
    const keys = Object.values(lists).flat(), label = new Map(keys.length ? (await rows(tx, sql`SELECT key, label FROM gradepath.permissions WHERE key IN (${inList(keys)})`)).map(p => [p.key, p.label]) : []);
    return Object.fromEntries(Object.entries(lists).filter(([, l]) => l.length).map(([name, l]) => [name, l.map(k => label.get(k) || k).join(", ")]));
  }

  async function saveRole(user, schoolId, id, input = {}) {
    const name = text(input.name, 40), description = text(input.description, 200), status = input.status || "active";
    const wanted = [...new Set((Array.isArray(input.permissions) ? input.permissions : []).map(String))];
    if (name.length < 2) throw new AppError(400, "Name the role.");
    if (!["active", "archived"].includes(status)) throw new AppError(400, "Unknown role status.");
    if (!wanted.length) throw new AppError(400, "Tick at least one thing this role can do.");
    return tenancy.mayWide(user.id, schoolId, "roles.manage", tx => guarded(async () => {
      const known = (await rows(tx, sql`SELECT key FROM gradepath.permissions WHERE key IN (${inList(wanted)})`)).map(r => r.key);
      if (known.length !== wanted.length) throw new AppError(400, "Choose permissions from the list.");
      const held = (await rows(tx, sql`SELECT permission FROM gradepath.held_grants() WHERE campus_id IS NULL AND department_id IS NULL`)).map(r => r.permission);
      const existing = id ? await one(tx, sql`SELECT id, school_id, name, description FROM gradepath.roles WHERE id = ${String(id)} AND status = 'active'`) : null;
      if (id && !existing) throw new AppError(404, "Role not found.");
      if (existing && existing.school_id === null) throw new AppError(409, "GradePath's ready-made roles can't be changed. Create your own role instead.");
      const before = existing ? (await rows(tx, sql`SELECT permission FROM gradepath.role_permissions WHERE role_id = ${existing.id}`)).map(r => r.permission) : [];
      if ([...before, ...wanted].some(p => !held.includes(p))) throw new AppError(403, "You can't build or change a role that can do more than you can.");
      if (await one(tx, sql`SELECT 1 AS ok FROM gradepath.roles WHERE school_id IS NULL AND lower(name) = ${name.toLowerCase()}`)) throw new AppError(409, "GradePath already has a role with that name.");
      const roleId = existing?.id || newId();
      if (existing) await tx.execute(sql`UPDATE gradepath.roles SET name = ${name}, description = ${description}, status = ${status}, updated_at = ${now()} WHERE id = ${roleId}`);
      else await tx.execute(sql`INSERT INTO gradepath.roles(id, school_id, name, description, created_by, created_at, updated_at) VALUES (${roleId}, ${schoolId}, ${name}, ${description}, ${user.id}, ${now()}, ${now()})`);
      for (const p of before.filter(p => !wanted.includes(p))) await tx.execute(sql`DELETE FROM gradepath.role_permissions WHERE role_id = ${roleId} AND permission = ${p}`);
      for (const p of wanted.filter(p => !before.includes(p))) await tx.execute(sql`INSERT INTO gradepath.role_permissions(role_id, school_id, permission) VALUES (${roleId}, ${schoolId}, ${p})`);
      await kit.audit(tx, schoolId, user, status === "archived" ? "role.archive" : existing ? "role.update" : "role.create", roleId, { name, ...(existing ? { ...await permissionNames(tx, { nowCan: wanted.filter(p => !before.includes(p)), nolongerCan: before.filter(p => !wanted.includes(p)) }), ...changes(existing, { name, description }) } : { permissions: wanted.sort() }) });
      return { id: roleId, name, description, status, permissions: wanted };
    }, { duplicate: "Another role already has that name." }));
  }

  /* ---------- who holds a role ---------- */

  async function assign(user, schoolId, input = {}) {
    const userId = clean(input.userId, 64), roleId = clean(input.roleId, 64), campusId = clean(input.campusId, 64) || null, departmentId = clean(input.departmentId, 64) || null;
    return tenancy.may(user.id, schoolId, "roles.assign", tx => guarded(async () => {
      const member = await one(tx, sql`SELECT bool_or(role = 'owner') AS owner FROM gradepath.school_memberships WHERE school_id = ${schoolId} AND user_id = ${userId} AND status = 'active' AND role IN ('owner', 'admin', 'teacher') HAVING count(*) > 0`);
      if (!member) throw new AppError(404, "That person isn't active staff here.");
      if (member.owner) throw new AppError(409, "The owner can already do everything.");
      const role = await one(tx, sql`SELECT id, name FROM gradepath.roles WHERE id = ${roleId} AND status = 'active'`);
      if (!role) throw new AppError(404, "Role not found.");
      if (!await flag(tx, sql`SELECT gradepath.may_grant(${roleId}, ${campusId}, ${departmentId}) AS ok`)) throw new AppError(403, "You can't give a role that can do more than you can, or for a campus you don't manage.");
      const term = input.thisSession === true ? await kit.needTerm(tx, "") : null;
      const row = { id: newId(), userId, roleId, role: role.name, campusId, departmentId, sessionId: term?.session_id ?? null };
      await tx.execute(sql`INSERT INTO gradepath.role_assignments(id, school_id, user_id, role_id, campus_id, department_id, session_id, granted_by, created_at)
        VALUES (${row.id}, ${schoolId}, ${userId}, ${roleId}, ${campusId}, ${departmentId}, ${row.sessionId}, ${user.id}, ${now()})`);
      await kit.audit(tx, schoolId, user, "role.give", userId, { role: role.name, campusId, departmentId, sessionId: row.sessionId });
      return row;
    }, { duplicate: "They already have that role there.", missing: "Choose a campus and department of this school." }));
  }

  const revoke = (user, schoolId, id) => tenancy.may(user.id, schoolId, ["roles.assign", "staff.manage"], async (tx, base, access) => {
    const row = await one(tx, sql`SELECT a.id, a.user_id, a.role_id, a.campus_id, a.department_id, r.name FROM gradepath.role_assignments a JOIN gradepath.roles r ON r.id = a.role_id WHERE a.id = ${String(id)} AND a.school_id = ${schoolId} AND a.revoked_at IS NULL`);
    if (!row) throw new AppError(404, "That role was already taken away.");
    await needRank(tx, schoolId, user, base, row.user_id);
    if (!access.covers("staff.manage", row.campus_id, row.department_id) && !await flag(tx, sql`SELECT gradepath.may_grant(${row.role_id}, ${row.campus_id}, ${row.department_id}) AS ok`)) throw new AppError(403, "You can't take away a role for a campus you don't manage.");
    await tx.execute(sql`UPDATE gradepath.role_assignments SET revoked_at = ${now()}, revoked_by = ${user.id} WHERE id = ${row.id}`);
    await kit.audit(tx, schoolId, user, "role.take", row.user_id, { role: row.name, campusId: row.campus_id, departmentId: row.department_id });
    return { revoked: true };
  });

  /* Moves someone's home campus, the roles they hold there, and ends their teaching at the campus they are leaving. */
  async function transferStaff(user, schoolId, userId, input = {}) {
    const target = String(userId), to = clean(input.campusId, 64);
    if (!to) throw new AppError(400, "Choose the campus they are moving to.");
    return tenancy.may(user.id, schoolId, "staff.manage", (tx, base, access) => guarded(async () => {
      await needAuthority(tx, schoolId, user, base, access, target);
      const profile = await one(tx, sql`SELECT campus_id, department_id FROM gradepath.staff_profiles WHERE school_id = ${schoolId} AND user_id = ${target}`);
      const from = profile?.campus_id || null;
      if (from === to) throw new AppError(400, "They are already at that campus.");
      if (!await one(tx, sql`SELECT 1 AS ok FROM gradepath.campuses WHERE id = ${to} AND school_id = ${schoolId} AND status = 'active'`)) throw new AppError(400, "Choose an open campus of this school.");
      access.needAt("staff.manage", to, profile?.department_id); if (from) { access.needAt("staff.manage", from, profile.department_id); access.needAt("academics.manage", from); }
      await tx.execute(sql`INSERT INTO gradepath.staff_profiles(school_id, user_id, campus_id, created_at, updated_at) VALUES (${schoolId}, ${target}, ${to}, ${now()}, ${now()})
        ON CONFLICT (school_id, user_id) DO UPDATE SET campus_id = excluded.campus_id, updated_at = excluded.updated_at`);
      let moved = 0;
      if (from) {
        const held = await rows(tx, sql`SELECT id, role_id, department_id, session_id FROM gradepath.role_assignments WHERE school_id = ${schoolId} AND user_id = ${target} AND campus_id = ${from} AND revoked_at IS NULL`);
        for (const a of held) {
          if (!await flag(tx, sql`SELECT gradepath.may_grant(${a.role_id}, ${to}, ${a.department_id}) AS ok`)) throw new AppError(403, "They hold a role you can't give at the new campus. Ask the school owner to move them.");
          await tx.execute(sql`UPDATE gradepath.role_assignments SET revoked_at = ${now()}, revoked_by = ${user.id} WHERE id = ${a.id}`);
          await tx.execute(sql`INSERT INTO gradepath.role_assignments(id, school_id, user_id, role_id, campus_id, department_id, session_id, granted_by, created_at)
            VALUES (${newId()}, ${schoolId}, ${target}, ${a.role_id}, ${to}, ${a.department_id}, ${a.session_id}, ${user.id}, ${now()}) ON CONFLICT DO NOTHING`);
          moved++;
        }
        await tx.execute(sql`UPDATE gradepath.classes SET form_teacher_id = NULL, updated_at = ${now()} WHERE school_id = ${schoolId} AND campus_id = ${from} AND form_teacher_id = ${target}`);
        await tx.execute(sql`UPDATE gradepath.class_subjects SET teacher_id = NULL WHERE school_id = ${schoolId} AND teacher_id = ${target} AND class_id IN (SELECT id FROM gradepath.classes WHERE school_id = ${schoolId} AND campus_id = ${from})`);
      }
      await kit.audit(tx, schoolId, user, "staff.campus_transfer", target, { from, to, roles: moved });
      return { userId: target, campusId: to, rolesMoved: moved };
    }));
  }

  /* ---------- the activity log ---------- */

  /* Newest first, 50 at a time. `before` is the `next` of the last page. */
  async function activity(user, schoolId, { before = "", area = "", person = "" } = {}) {
    const [, at, id] = /^(\d{1,16})_([\w-]{1,64})$/.exec(before) || [];
    const wanted = /^[a-z_]{2,20}$/.test(area) ? area : "";
    return tenancy.mayWide(user.id, schoolId, "audit.view", async (tx, _roles, access) => {
      const list = await rows(tx, sql`SELECT a.id, a.action, a.target, a.detail, a.at, a.actor_id, coalesce(nullif(p.full_name, ''), nullif(u.display_name, ''), u.email) AS actor,
          coalesce(nullif(tp.full_name, ''), nullif(tu.display_name, ''), s.full_name, k.name || coalesce(', ' || sb.name, ''), c.name, g.full_name, tu.email) AS target_name
        FROM gradepath.audit_log a LEFT JOIN gradepath.users u ON u.id = a.actor_id LEFT JOIN gradepath.staff_profiles p ON p.user_id = a.actor_id AND p.school_id = a.school_id
        LEFT JOIN gradepath.staff_profiles tp ON tp.user_id = a.target AND tp.school_id = a.school_id
        LEFT JOIN gradepath.school_memberships tm ON tm.user_id = a.target AND tm.school_id = a.school_id AND tm.role IN ('owner', 'admin', 'teacher') AND tm.status <> 'removed' LEFT JOIN gradepath.users tu ON tu.id = tm.user_id
        LEFT JOIN gradepath.students s ON s.id = a.target AND s.school_id = a.school_id LEFT JOIN gradepath.classes k ON k.id = split_part(a.target, '/', 1) AND k.school_id = a.school_id LEFT JOIN gradepath.subjects sb ON sb.id = split_part(a.target, '/', 2) AND sb.school_id = a.school_id
        LEFT JOIN gradepath.campuses c ON c.id = a.target AND c.school_id = a.school_id LEFT JOIN gradepath.guardians g ON g.id = a.target AND g.school_id = a.school_id
        WHERE a.school_id = ${schoolId} ${at ? sql`AND (a.at, a.id) < (${at}::bigint, ${id})` : sql``} ${wanted ? sql`AND split_part(a.action, '.', 1) = ${wanted}` : sql``} ${person ? sql`AND a.actor_id = ${clean(person, 64)}` : sql``}
        ORDER BY a.at DESC, a.id DESC LIMIT 101`);
      const seen = new Set(), entries = list.filter(r => !seen.has(r.id) && seen.add(r.id)); // someone can hold two memberships
      const page = entries.slice(0, 50), last = page.at(-1);
      // Old and new marks need the right to see results as well as the log.
      const read = (await nameChanges(tx, schoolId, page.map(r => { const e = readChanges(r.action, JSON.parse(r.detail || "{}")); return access.wide("results.view") ? e : { ...e, marks: [] }; })));
      // A school sees that GradePath acted, not which of its staff.
      return {
        entries: page.map((r, i) => ({ id: r.id, action: r.action, actor: isOwnAction(r.action) ? "GradePath" : r.actor || (r.actor_id ? "Deleted account" : "Public form or School Box"), target: r.target_name || (r.action.startsWith("module.") ? MODULES[r.target]?.name : "") || "", detail: read[i].facts, changed: read[i].changed, marks: read[i].marks, at: num(r.at) })),
        next: entries.length > 50 ? num(last.at) + "_" + last.id : ""
      };
    });
  }

  /* ---------- totals by campus ---------- */

  /* One row per campus this person may see, and the whole school's totals when they may see all of it. Money only with finance.report. */
  const campusReport = (user, schoolId) => tenancy.may(user.id, schoolId, "students.view", async (tx, _roles, access) => {
    const seen = kit.atCampus(sql`c.id`, access.campuses("students.view")), money = kit.atCampus(sql`c.id`, access.can("finance.report") ? access.campuses("finance.report") : []);
    const since = new Date(now() - 30 * DAY).toISOString().slice(0, 10);
    const list = await rows(tx, sql`SELECT c.id, c.name, c.status, ${money} AS money,
        (SELECT count(*)::int FROM gradepath.students s WHERE s.campus_id = c.id AND s.status = 'active') AS students,
        (SELECT count(*)::int FROM gradepath.classes k WHERE k.campus_id = c.id AND k.status = 'active') AS classes,
        (SELECT count(*)::int FROM gradepath.attendance_marks m JOIN gradepath.attendance_registers r ON r.id = m.register_id JOIN gradepath.classes k ON k.id = r.class_id WHERE k.campus_id = c.id AND r.day >= ${since}::date) AS marks,
        (SELECT count(*)::int FROM gradepath.attendance_marks m JOIN gradepath.attendance_registers r ON r.id = m.register_id JOIN gradepath.classes k ON k.id = r.class_id WHERE k.campus_id = c.id AND r.day >= ${since}::date AND m.status IN ('present', 'late')) AS present,
        CASE WHEN ${money} THEN (SELECT coalesce(sum(i.total_kobo), 0)::bigint FROM gradepath.invoices i JOIN gradepath.terms t ON t.id = i.term_id AND t.is_current WHERE i.campus_id = c.id AND i.status = 'open') END AS billed,
        CASE WHEN ${money} THEN (SELECT coalesce(sum(gradepath.payment_kept(p.id, p.amount_kobo)), 0)::bigint FROM gradepath.fee_payments p JOIN gradepath.invoices i ON i.id = p.invoice_id JOIN gradepath.terms t ON t.id = i.term_id AND t.is_current WHERE i.campus_id = c.id AND i.status = 'open' AND p.reversed_at IS NULL) END AS paid
      FROM gradepath.campuses c WHERE c.school_id = ${schoolId} AND ${seen} ORDER BY c.is_default DESC, c.name`);
    const rate = (present, marks) => marks ? Math.round(present / marks * 1000) / 10 : null;
    const fees = r => r.money ? { billed: num(r.billed), paid: num(r.paid), outstanding: num(r.billed) - num(r.paid) } : null;
    const sum = (key, from = list) => from.reduce((n, r) => n + (num(r[key]) || 0), 0);
    return {
      campuses: list.map(r => ({ id: r.id, name: r.name, status: r.status, students: r.students, classes: r.classes, attendance: rate(r.present, r.marks), fees: fees(r) })),
      totals: { students: sum("students"), classes: sum("classes"), attendance: rate(sum("present"), sum("marks")), fees: list.length && list.every(r => r.money) ? fees({ money: true, billed: sum("billed"), paid: sum("paid") }) : null }
    };
  });

  return { settings, saveSettings, setModule, saveCampus, saveDepartment, roles, saveRole, assign, revoke, transferStaff, activity, campusReport };
}
