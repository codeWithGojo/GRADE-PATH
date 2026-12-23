// Organisations with several campuses. A campus is an ordinary school that agreed to join. Organisation staff see totals
// for the campuses they may see. They get no access to a campus's student records; that still needs a role in the school.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { rows, one, num, text, hash, inList, EMAIL, guarded, secretCode, normalCode, textArray } from "./school-kit.mjs";

const SLUG = /^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$/;
const WEEK = 7 * 86_400_000;
const ANY = ["owner", "admin", "viewer"];

export function createOrganisations(kit, { limits = null } = {}) {
  const { tenancy, now, newId } = kit;
  const noAccess = () => new AppError(403, "You don't have access to this organisation.");

  async function inOrg(user, orgId, allowed, work) {
    return tenancy.withContext({ userId: user.id, orgId }, async tx => {
      const held = await one(tx, sql`SELECT m.role, m.all_campuses, o.status FROM gradepath.organisation_members m JOIN gradepath.organisations o ON o.id = m.organisation_id WHERE m.organisation_id = ${orgId} AND m.user_id = ${user.id} AND m.status = 'active'`);
      if (!held || !allowed.includes(held.role)) throw noAccess();
      if (held.status === "suspended") throw new AppError(403, "GradePath has suspended this organisation. Contact support.");
      return work(tx, held);
    });
  }
  const audit = (tx, orgId, user, action, target = "", detail = {}) => tx.execute(sql`INSERT INTO gradepath.audit_log(id, organisation_id, actor_id, action, target, detail, at) VALUES (${newId()}, ${orgId}, ${user.id}, ${action}, ${target}, ${JSON.stringify(detail)}, ${now()})`);

  async function create(user, input = {}) {
    const name = text(input.name, 120), slug = clean(input.slug, 40).toLowerCase(), id = newId();
    if (name.length < 2) throw new AppError(400, "Enter the organisation's name.");
    if (!SLUG.test(slug)) throw new AppError(400, "Use 3 to 40 lowercase letters, numbers or hyphens for the address.");
    return guarded(() => tenancy.withContext({ userId: user.id, orgId: id }, async tx => {
      await tx.execute(sql`INSERT INTO gradepath.organisations(id, name, slug, created_by, created_at, updated_at) VALUES (${id}, ${name}, ${slug}, ${user.id}, ${now()}, ${now()})`);
      await tx.execute(sql`INSERT INTO gradepath.organisation_members(organisation_id, user_id, role, created_at, updated_at) VALUES (${id}, ${user.id}, 'owner', ${now()}, ${now()})`);
      await audit(tx, id, user, "organisation.create", id, { name });
      return { organisation: { id, name, slug, role: "owner" } };
    }), { duplicate: "That address is taken. Try another." });
  }

  const mine = user => tenancy.withContext({ userId: user.id }, async tx => ({ organisations: await rows(tx, sql`SELECT o.id, o.name, o.slug, o.status, m.role FROM gradepath.organisation_members m JOIN gradepath.organisations o ON o.id = m.organisation_id WHERE m.user_id = ${user.id} AND m.status = 'active' ORDER BY o.name`) }));

  /* Campuses this person may see. */
  const visible = (tx, orgId, user, held) => rows(tx, sql`SELECT l.id AS link_id, l.school_id, l.campus_name, l.joined_at FROM gradepath.organisation_schools l WHERE l.organisation_id = ${orgId} AND l.status = 'active'
    AND (${held.all_campuses} OR EXISTS (SELECT 1 FROM gradepath.organisation_campus_access a WHERE a.organisation_id = l.organisation_id AND a.user_id = ${user.id} AND a.school_id = l.school_id)) ORDER BY l.campus_name, l.joined_at`);

  /* Cross-campus totals. The campus list is checked under the member's own rights first; then only counts and sums are
     read, for exactly those schools. No student's name or record is returned. Money totals are for
     the organisation's owner and admins; a viewer gets everything else. */
  async function dashboard(user, orgId) {
    const { list, role } = await inOrg(user, orgId, ANY, async (tx, held) => ({ list: await visible(tx, orgId, user, held), role: held.role }));
    const money = role !== "viewer", seen = ({ billed, paid, outstanding, ...rest }) => money ? { ...rest, billed, paid, outstanding } : rest;
    if (!list.length) return { role, campuses: [], totals: seen({ students: 0, staff: 0, billed: 0, paid: 0, outstanding: 0, attendance: null }) };
    const ids = list.map(l => l.school_id), since = new Date(now() - 30 * 86_400_000).toISOString().slice(0, 10);
    const found = await tenancy.withContext({ platform: true }, tx => rows(tx, sql`SELECT s.id, s.name, s.status,
        (SELECT count(*)::int FROM gradepath.students x WHERE x.school_id = s.id AND x.status = 'active') AS students,
        (SELECT count(DISTINCT m.user_id)::int FROM gradepath.school_memberships m WHERE m.school_id = s.id AND m.status = 'active' AND m.role IN ('owner', 'admin', 'teacher')) AS staff,
        (SELECT count(*)::int FROM gradepath.attendance_marks a JOIN gradepath.attendance_registers r ON r.id = a.register_id WHERE a.school_id = s.id AND r.day >= ${since}::date) AS marks,
        (SELECT count(*)::int FROM gradepath.attendance_marks a JOIN gradepath.attendance_registers r ON r.id = a.register_id WHERE a.school_id = s.id AND r.day >= ${since}::date AND a.status IN ('present', 'late')) AS present,
        (SELECT coalesce(sum(i.total_kobo), 0)::bigint FROM gradepath.invoices i WHERE i.school_id = s.id AND i.status <> 'void') AS billed,
        (SELECT coalesce(sum(gradepath.payment_kept(p.id, p.amount_kobo)), 0)::bigint FROM gradepath.fee_payments p WHERE p.school_id = s.id AND p.reversed_at IS NULL) AS paid
      FROM gradepath.schools s WHERE s.id IN (${inList(ids)})`));
    const campuses = list.map(l => { const s = found.find(x => x.id === l.school_id); return { linkId: l.link_id, schoolId: s.id, name: l.campus_name || s.name, school: s.name, status: s.status, students: s.students, staff: s.staff,
      attendance: s.marks ? Math.round(s.present / s.marks * 1000) / 10 : null, billed: num(s.billed), paid: num(s.paid), outstanding: num(s.billed) - num(s.paid), marks: s.marks, present: s.present }; });
    const sum = key => campuses.reduce((n, c) => n + c[key], 0), marks = sum("marks");
    return { role, campuses: campuses.map(({ marks: _m, present: _p, ...c }) => seen(c)), totals: seen({ students: sum("students"), staff: sum("staff"), billed: sum("billed"), paid: sum("paid"), outstanding: sum("outstanding"), attendance: marks ? Math.round(sum("present") / marks * 1000) / 10 : null }) };
  }

  /* ---------- joining and leaving ---------- */

  async function joinCode(user, orgId, input = {}) {
    const code = secretCode(), expiresAt = now() + WEEK, campus = text(input.campusName, 80);
    return inOrg(user, orgId, ["owner", "admin"], async tx => {
      await limits?.checkOrganisation(tx, orgId, "campuses", 1);
      const id = newId();
      await tx.execute(sql`INSERT INTO gradepath.organisation_join_codes(id, organisation_id, campus_name, code_hash, expires_at, created_by, created_at) VALUES (${id}, ${orgId}, ${campus}, ${hash(code)}, ${expiresAt}, ${user.id}, ${now()})`);
      await audit(tx, orgId, user, "campus.code", id, { campus });
      return { code, campusName: campus, expiresAt };
    });
  }

  /* Only the school's owner can join it, and they must confirm the organisation's name they were shown. */
  async function join(user, schoolId, input = {}) {
    const digest = hash(normalCode(input.code)), bad = () => new AppError(400, "This code is wrong, used or expired. Ask the organisation for a new one.");
    await tenancy.inSchool(user.id, schoolId, ["owner"], () => true);
    const found = await tenancy.withContext({ userId: user.id, credentialHash: digest }, tx => one(tx, sql`SELECT * FROM gradepath.organisation_join_codes WHERE code_hash = ${digest}`));
    if (!found || found.used_at || !(num(found.expires_at) > now())) throw bad();
    return guarded(() => tenancy.withContext({ userId: user.id, orgId: found.organisation_id, platform: true }, async tx => {
      const org = await one(tx, sql`SELECT id, name, status FROM gradepath.organisations WHERE id = ${found.organisation_id}`);
      if (org.status !== "active") throw bad();
      if (input.confirm !== true) return { organisation: org.name, sees: "Totals only: students, staff, attendance rate and school fees. Not student records.", confirm: false };
      if (!await one(tx, sql`UPDATE gradepath.organisation_join_codes SET used_at = ${now()} WHERE id = ${found.id} AND used_at IS NULL RETURNING id`)) throw bad();
      await limits?.checkOrganisation(tx, org.id, "campuses", 1);
      const id = newId();
      await tx.execute(sql`INSERT INTO gradepath.organisation_schools(id, organisation_id, school_id, campus_name, joined_by, joined_at) VALUES (${id}, ${org.id}, ${schoolId}, ${found.campus_name}, ${user.id}, ${now()})`);
      await audit(tx, org.id, user, "campus.join", schoolId);
      await tenancy.audit(tx, { schoolId, actorId: user.id, action: "organisation.join", target: org.id, detail: { name: org.name } });
      return { organisation: org.name, confirm: true };
    }), { duplicate: "This school already belongs to an organisation. Leave it first." });
  }

  const forSchool = (user, schoolId) => tenancy.may(user.id, schoolId, "settings.manage", async tx => {
    const link = await one(tx, sql`SELECT organisation_id, campus_name, joined_at FROM gradepath.organisation_schools WHERE school_id = ${schoolId} AND status = 'active'`);
    return link;
  }).then(async link => ({ link: link ? { campusName: link.campus_name, joinedAt: num(link.joined_at), organisation: (await tenancy.withContext({ platform: true }, tx => one(tx, sql`SELECT name FROM gradepath.organisations WHERE id = ${link.organisation_id}`))).name } : null }));

  const leave = (user, schoolId) => tenancy.inSchool(user.id, schoolId, ["owner"], async tx => {
    if (!await one(tx, sql`UPDATE gradepath.organisation_schools SET status = 'ended', ended_at = ${now()} WHERE school_id = ${schoolId} AND status = 'active' RETURNING id`)) throw new AppError(404, "This school isn't in an organisation.");
    await tenancy.audit(tx, { schoolId, actorId: user.id, action: "organisation.leave" });
    return { left: true };
  });
  const removeCampus = (user, orgId, linkId) => inOrg(user, orgId, ["owner"], async tx => {
    const row = await one(tx, sql`UPDATE gradepath.organisation_schools SET status = 'ended', ended_at = ${now()} WHERE id = ${String(linkId)} AND organisation_id = ${orgId} AND status = 'active' RETURNING school_id`);
    if (!row) throw new AppError(404, "Campus not found.");
    await audit(tx, orgId, user, "campus.remove", row.school_id);
    return { removed: true };
  });

  /* ---------- people ---------- */

  const people = (user, orgId) => inOrg(user, orgId, ["owner", "admin"], async tx => ({
    members: (await rows(tx, sql`SELECT m.user_id, m.role, m.all_campuses, u.email, ARRAY(SELECT a.school_id FROM gradepath.organisation_campus_access a WHERE a.organisation_id = m.organisation_id AND a.user_id = m.user_id) AS campuses
      FROM gradepath.organisation_members m JOIN gradepath.users u ON u.id = m.user_id WHERE m.organisation_id = ${orgId} AND m.status = 'active' ORDER BY m.created_at`)).map(m => ({ userId: m.user_id, email: m.email, role: m.role, allCampuses: m.all_campuses, campuses: m.campuses }))
  }));

  async function invite(user, orgId, input = {}) {
    const email = clean(input.email, 120).toLowerCase(), role = input.role === "admin" ? "admin" : "viewer", campuses = role === "viewer" && Array.isArray(input.campuses) ? [...new Set(input.campuses.map(String))].slice(0, 100) : [];
    if (!EMAIL.test(email)) throw new AppError(400, "Enter their email address.");
    const code = secretCode(), expiresAt = now() + WEEK;
    return inOrg(user, orgId, ["owner"], async (tx, held) => {
      const known = new Set((await visible(tx, orgId, user, held)).map(c => c.school_id));
      if (campuses.some(id => !known.has(id))) throw new AppError(400, "Choose campuses of this organisation.");
      const id = newId();
      await tx.execute(sql`INSERT INTO gradepath.organisation_invites(id, organisation_id, email, role, campus_ids, token_hash, expires_at, created_by, created_at) VALUES (${id}, ${orgId}, ${email}, ${role}, ${textArray(campuses)}, ${hash(code)}, ${expiresAt}, ${user.id}, ${now()})`);
      await audit(tx, orgId, user, "invite.create", id, { email, role });
      return { code, email, role, expiresAt };
    });
  }

  async function acceptInvite(user, input = {}) {
    const digest = hash(normalCode(input.code)), bad = () => new AppError(400, "This invite code is wrong, used or expired. Ask for a new one.");
    const found = await tenancy.withContext({ userId: user.id, credentialHash: digest }, tx => one(tx, sql`SELECT * FROM gradepath.organisation_invites WHERE token_hash = ${digest}`));
    if (!found || found.accepted_at || found.revoked_at || !(num(found.expires_at) > now())) throw bad();
    if (found.email !== String(user.email || "").toLowerCase()) throw new AppError(403, "This invite is for " + found.email + ". Sign in with that email to accept it.");
    return tenancy.withContext({ userId: user.id, orgId: found.organisation_id, platform: true }, async tx => {
      if (!await one(tx, sql`UPDATE gradepath.organisation_invites SET accepted_at = ${now()} WHERE id = ${found.id} AND accepted_at IS NULL RETURNING id`)) throw bad();
      const all = found.role !== "viewer" || !found.campus_ids.length;
      const row = await one(tx, sql`INSERT INTO gradepath.organisation_members(organisation_id, user_id, role, all_campuses, created_at, updated_at) VALUES (${found.organisation_id}, ${user.id}, ${found.role}, ${all}, ${now()}, ${now()})
        ON CONFLICT (organisation_id, user_id) DO UPDATE SET role = excluded.role, all_campuses = excluded.all_campuses, status = 'active', updated_at = excluded.updated_at WHERE organisation_members.role <> 'owner' RETURNING role`);
      if (!row) throw new AppError(409, "You already own this organisation.");
      await tx.execute(sql`DELETE FROM gradepath.organisation_campus_access WHERE organisation_id = ${found.organisation_id} AND user_id = ${user.id}`);
      if (!all) for (const id of found.campus_ids) await tx.execute(sql`INSERT INTO gradepath.organisation_campus_access(organisation_id, user_id, school_id) VALUES (${found.organisation_id}, ${user.id}, ${id})`);
      await audit(tx, found.organisation_id, user, "invite.accept", found.id, { role: found.role });
      return { organisationId: found.organisation_id, role: found.role };
    });
  }

  const removeMember = (user, orgId, userId) => inOrg(user, orgId, ["owner"], async tx => {
    const row = await one(tx, sql`UPDATE gradepath.organisation_members SET status = 'removed', updated_at = ${now()} WHERE organisation_id = ${orgId} AND user_id = ${String(userId)} AND role <> 'owner' AND status = 'active' RETURNING user_id`);
    if (!row) throw new AppError(404, "Person not found, or they own the organisation.");
    await audit(tx, orgId, user, "member.remove", String(userId));
    return { removed: true };
  });

  return { create, mine, dashboard, joinCode, join, forSchool, leave, removeCampus, people, invite, acceptInvite, removeMember };
}
