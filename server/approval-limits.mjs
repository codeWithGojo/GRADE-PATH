// How much each role may approve (migration 030). A limit is set for one kind of money request, or all of them, at one campus or the whole
// school: amounts going up, and for each the roles that approve in turn. The database chooses the limit when a request is sent and checks
// every approval against it; this file only sets and shows them.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { guarded, inList, kobo, num, one, rows } from "./school-kit.mjs";

export const LIMIT_KINDS = { expense: "Expenses", refund: "Refunds", reversal: "Reversals", discount: "Discounts", scholarship: "Scholarships" };
const NEEDS = "finance.limits", MOST_BANDS = 6, MOST_STEPS = 4;
const RULES = { approval_limits_bands: "Put the amounts in order, smallest first, and leave only the last one without an end.", approval_limits_roles: "Choose roles that can approve money." };
const naira = n => "₦" + (n / 100).toLocaleString("en-NG", { maximumFractionDigits: 2 });

export function createApprovalLimits(kit) {
  const { tenancy, now, newId } = kit;
  const LIMITS = sql`SELECT l.id, l.kind, l.campus_id, c.name AS campus, l.bands, l.together_days, l.updated_at FROM gradepath.approval_limits l LEFT JOIN gradepath.campuses c ON c.id = l.campus_id`;
  /* Every role that can approve money, and how many people hold it now. */
  const approvers = tx => rows(tx, sql`SELECT r.id, r.name, CASE r.id WHEN 'owner' THEN (SELECT count(DISTINCT m.user_id)::int FROM gradepath.school_memberships m WHERE m.school_id = gradepath.tenant_school() AND m.role = 'owner' AND m.status = 'active')
      ELSE (SELECT count(DISTINCT a.user_id)::int FROM gradepath.role_assignments a JOIN gradepath.school_memberships m ON m.school_id = a.school_id AND m.user_id = a.user_id AND m.status = 'active' AND m.role IN ('owner', 'admin', 'teacher')
        WHERE a.school_id = gradepath.tenant_school() AND a.role_id = r.id AND a.revoked_at IS NULL AND a.department_id IS NULL) END AS holders
    FROM gradepath.roles r JOIN gradepath.role_permissions p ON p.role_id = r.id AND p.permission = 'finance.approve' WHERE r.status = 'active' ORDER BY (r.id = 'owner'), r.position, r.name`);
  const about = l => (l.kind ? LIMIT_KINDS[l.kind] : "Every kind of request") + ", " + (l.campus || "whole school");
  const describe = (bands, names, days) => bands.map((b, i) => (b.upTo === null ? i ? "above that" : "any amount" : "up to " + naira(b.upTo)) + ": " + b.roles.map(id => names.get(id) || "a removed role").join(", then ")).join("; ") + (days ? "; requests within " + days + (days === 1 ? " day" : " days") + " count together" : "");
  const shape = (l, names) => ({ id: l.id, kind: l.kind || "", campusId: l.campus_id || "", campus: l.campus || "", about: about(l), days: l.together_days, updatedAt: num(l.updated_at),
    bands: l.bands.map(b => ({ upTo: b.upTo, roles: b.roles.map(id => ({ id, name: names.get(id)?.name || "A removed role", holders: names.get(id)?.holders ?? 0 })) })) });

  const list = (user, schoolId) => tenancy.mayWide(user.id, schoolId, NEEDS, async tx => {
    const roles = await approvers(tx), names = new Map(roles.map(r => [r.id, r]));
    const found = await rows(tx, sql`${LIMITS} ORDER BY (l.campus_id IS NOT NULL), c.name, (l.kind IS NOT NULL), l.kind`);
    const { n } = await one(tx, sql`SELECT count(*)::int AS n FROM gradepath.finance_requests WHERE status = 'pending'`);
    return { limits: found.map(l => shape(l, names)), roles, kinds: Object.entries(LIMIT_KINDS).map(([id, name]) => ({ id, name })), waiting: n };
  });

  /* { kind, campusId, days, bands: [{ upTo: "100000" (naira, or "" on the last), roles: [ids in order] }] }. Replaces the limit for the same kind and campus. */
  async function save(user, schoolId, input = {}) {
    const kind = clean(input.kind, 20) || null, campusId = clean(input.campusId, 64) || null, days = input.days === undefined || input.days === "" ? 7 : Number(input.days);
    if (kind && !Object.hasOwn(LIMIT_KINDS, kind)) throw new AppError(400, "Choose the kind of request.");
    if (!Number.isInteger(days) || days < 0 || days > 90) throw new AppError(400, "Count requests together over 0 to 90 days.");
    const sent = Array.isArray(input.bands) ? input.bands : [];
    if (!sent.length || sent.length > MOST_BANDS) throw new AppError(400, "Set one to six amounts.");
    const bands = sent.map((b, i) => {
      const open = b?.upTo === undefined || b.upTo === null || String(b.upTo).trim() === "", roles = (Array.isArray(b?.roles) ? b.roles : []).map(r => clean(r, 64)).filter(Boolean);
      if (open !== (i === sent.length - 1)) throw new AppError(400, open ? "Give every amount but the last an end." : "Leave the last amount without an end, so nothing is left out.");
      if (!roles.length || roles.length > MOST_STEPS) throw new AppError(400, "Choose who approves each amount, in one to four steps.");
      return { upTo: open ? null : kobo(b.upTo, "amount"), roles };
    });
    if (bands.some((b, i) => i && b.upTo !== null && b.upTo <= bands[i - 1].upTo)) throw new AppError(400, "Put the amounts in order, smallest first.");
    return tenancy.mayWide(user.id, schoolId, NEEDS, tx => guarded(async () => {
      const ids = [...new Set(bands.flatMap(b => b.roles))], names = new Map((await rows(tx, sql`SELECT id, name FROM gradepath.roles WHERE id IN (${inList(ids)})`)).map(r => [r.id, r.name]));
      const same = sql`l.school_id = ${schoolId} AND coalesce(l.kind, '') = ${kind || ""} AND coalesce(l.campus_id, '') = ${campusId || ""}`;
      const before = await one(tx, sql`SELECT l.id, l.bands, l.together_days FROM gradepath.approval_limits l WHERE ${same} FOR UPDATE`), id = before?.id || newId();
      if (before) await tx.execute(sql`UPDATE gradepath.approval_limits SET bands = ${JSON.stringify(bands)}::jsonb, together_days = ${days}, updated_by = ${user.id}, updated_at = ${now()} WHERE id = ${id}`);
      else await tx.execute(sql`INSERT INTO gradepath.approval_limits(id, school_id, kind, campus_id, bands, together_days, updated_by, updated_at) VALUES (${id}, ${schoolId}, ${kind}, ${campusId}, ${JSON.stringify(bands)}::jsonb, ${days}, ${user.id}, ${now()})`);
      const old = before?.bands.flatMap(b => b.roles).filter(r => !names.has(r)) || [];
      if (old.length) for (const r of await rows(tx, sql`SELECT id, name FROM gradepath.roles WHERE id IN (${inList(old)})`)) names.set(r.id, r.name);
      const saved = await one(tx, sql`${LIMITS} WHERE l.id = ${id}`);
      // Kept as a change, in full: the school reads what the rule was and is, and Super Admin only that it changed.
      await kit.audit(tx, schoolId, user, "approval.limits", id, { limit: about(saved), changed: { rule: { from: before ? describe(before.bands, names, before.together_days) : "no limit", to: describe(bands, names, days) } } });
      return { limit: shape(saved, new Map((await approvers(tx)).map(r => [r.id, r]))) };
    }, { rules: RULES, missing: "Choose a campus of this school.", duplicate: "Someone has just set this limit. Refresh." }));
  }

  const remove = (user, schoolId, id) => tenancy.mayWide(user.id, schoolId, NEEDS, async tx => {
    const old = await one(tx, sql`${LIMITS} WHERE l.id = ${String(id)}`);
    if (!old) throw new AppError(404, "That limit was already removed.");
    const names = new Map((await rows(tx, sql`SELECT id, name FROM gradepath.roles`)).map(r => [r.id, r.name]));
    await tx.execute(sql`DELETE FROM gradepath.approval_limits WHERE id = ${old.id}`);
    await kit.audit(tx, schoolId, user, "approval.limits_remove", old.id, { limit: about(old), changed: { rule: { from: describe(old.bands, names, old.together_days), to: "no limit" } } });
    return { removed: true };
  });

  return { list, save, remove };
}
