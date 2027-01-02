// Stand-ins, deadlines and reports for money approvals (migration 031). The database decides whether a stand-in may take a turn and when a
// step is due; this file sets and shows them. Nothing here approves or rejects: a late request only waits, and is pointed out.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { day, guarded, lagosDay, num, one, rows, staffName as NAME } from "./school-kit.mjs";
import { LIMIT_KINDS } from "./approval-limits.mjs";

const SETS = "finance.limits", DAY = 86_400_000, GONE = "A former member of staff";
const RULES = {
  approval_standins_other: "Choose somebody else to stand in.",
  approval_standins_dates: "A stand-in starts today or later, ends on or after that day, and covers 90 days at most.",
  approval_standins_people: "Both people must be able to approve money. Give the stand-in a role that can first.",
  approval_standins_one: "There is already a stand-in for some of those days. End that one first.",
  approval_standins_over: "That stand-in has already ended."
};

export function createApprovalTiming(kit) {
  const { tenancy, now, newId } = kit;
  const STANDINS = sql`SELECT s.id, s.person_id, s.standin_id, ${NAME(sql`s.person_id`)} AS person, ${NAME(sql`s.standin_id`)} AS standin, s.starts_on::text AS starts_on, s.ends_on::text AS ends_on, s.ended_at, s.starts_on <= gradepath.school_today() AS started, s.ends_on < gradepath.school_today() AS over
    FROM gradepath.approval_standins s`;
  const shape = (s, user, sets) => ({ id: s.id, person: s.person || GONE, standin: s.standin || GONE, startsOn: s.starts_on, endsOn: s.ends_on, now: s.started && !s.over && !s.ended_at, mine: s.person_id === user.id, forMe: s.standin_id === user.id, canEnd: sets || s.person_id === user.id || s.standin_id === user.id });
  /* Everyone here who can approve money. Asked with the platform's sight, after the person asking was checked. */
  const approvers = schoolId => tenancy.withContext({ schoolId, platform: true }, tx => rows(tx, sql`SELECT x.user_id AS id, x.name, x.role = 'owner' AS owner FROM (SELECT m.user_id, m.role, ${NAME(sql`m.user_id`)} AS name FROM gradepath.school_memberships m
    WHERE m.school_id = ${schoolId} AND m.status = 'active' AND m.role IN ('owner', 'admin', 'teacher') AND gradepath.person_approves_money(m.user_id, NULL, NULL)) x ORDER BY lower(x.name), x.user_id LIMIT 200`));

  async function overview(user, schoolId) {
    const out = await tenancy.may(user.id, schoolId, ["finance.approve", SETS], async (tx, roles, access) => {
      const sets = access.wide(SETS), t = await one(tx, sql`SELECT due_days FROM gradepath.approval_timing WHERE school_id = ${schoolId}`);
      const found = await rows(tx, sql`${STANDINS} WHERE s.ended_at IS NULL AND s.ends_on >= gradepath.school_today() ORDER BY s.starts_on, s.id`);
      return { dueDays: t?.due_days ?? null, sets, approves: access.can("finance.approve"), today: lagosDay(now()), standins: found.map(s => shape(s, user, sets)) };
    });
    // Whoever sets limits may choose for anyone but an owner, who decides about their own turns.
    const people = await approvers(schoolId);
    return { ...out, me: user.id, people: people.map(p => ({ id: p.id, name: p.name })), persons: [...(out.approves ? [user.id] : []), ...(out.sets ? people.filter(p => !p.owner && p.id !== user.id).map(p => p.id) : [])] };
  }

  /* { dueDays: 1 to 30, or "" for none }. Requests already waiting keep what they were sent with. */
  const setDeadline = async (user, schoolId, input = {}) => {
    const none = input.dueDays === undefined || input.dueDays === null || String(input.dueDays).trim() === "", days = none ? null : Number(input.dueDays);
    if (!none && (!Number.isInteger(days) || days < 1 || days > 30)) throw new AppError(400, "Give each step 1 to 30 working days, or leave it empty for no deadline.");
    return tenancy.mayWide(user.id, schoolId, SETS, async tx => {
      const before = (await one(tx, sql`SELECT due_days FROM gradepath.approval_timing WHERE school_id = ${schoolId} FOR UPDATE`))?.due_days ?? null, said = n => n === null ? "no deadline" : n + (n === 1 ? " working day" : " working days") + " for each step";
      if (before === days) return { dueDays: days };
      await tx.execute(sql`INSERT INTO gradepath.approval_timing(school_id, due_days, updated_by, updated_at) VALUES (${schoolId}, ${days}, ${user.id}, ${now()}) ON CONFLICT (school_id) DO UPDATE SET due_days = excluded.due_days, updated_by = excluded.updated_by, updated_at = excluded.updated_at`);
      await kit.audit(tx, schoolId, user, "approval.deadline", "", { changed: { rule: { from: said(before), to: said(days) } } });
      return { dueDays: days };
    });
  };

  /* { personId (left out: yourself), standinId, startsOn, endsOn } */
  const addStandin = async (user, schoolId, input = {}) => {
    const personId = clean(input.personId, 64) || user.id, standinId = clean(input.standinId, 64), startsOn = day(input.startsOn, { name: "first day" }) || lagosDay(now()), endsOn = day(input.endsOn, { required: true, name: "last day" });
    if (!standinId) throw new AppError(400, "Choose who stands in.");
    if (standinId === personId) throw new AppError(400, RULES.approval_standins_other);
    if (endsOn < startsOn) throw new AppError(400, RULES.approval_standins_dates);
    return tenancy.may(user.id, schoolId, ["finance.approve", SETS], (tx, roles, access) => guarded(async () => {
      if (standinId === user.id) throw new AppError(403, "You can't make yourself the stand-in. Ask that person, or the owner.");
      if (personId !== user.id && !access.wide(SETS)) throw new AppError(403, "You can only choose who stands in for you.");
      const id = newId();
      try { await tx.execute(sql`INSERT INTO gradepath.approval_standins(id, school_id, person_id, standin_id, starts_on, ends_on, created_by, created_at) VALUES (${id}, ${schoolId}, ${personId}, ${standinId}, ${startsOn}, ${endsOn}, ${user.id}, ${now()})`); }
      catch (error) { if ((error.code ?? error.cause?.code) === "42501") throw new AppError(403, "The owner chooses their own stand-in."); throw error; }
      const s = await one(tx, sql`${STANDINS} WHERE s.id = ${id}`);
      await kit.audit(tx, schoolId, user, "approval.standin", id, { name: s.standin, standingFor: s.person, startsOn: s.starts_on, endsOn: s.ends_on });
      return { standin: shape(s, user, access.wide(SETS)) };
    }, { rules: RULES, missing: "Choose someone who works at this school." }));
  };
  const endStandin = (user, schoolId, id) => tenancy.may(user.id, schoolId, ["finance.approve", SETS], (tx, roles, access) => guarded(async () => {
    const s = await one(tx, sql`${STANDINS} WHERE s.id = ${String(id)}`);
    if (!s) throw new AppError(404, "Stand-in not found.");
    if (s.ended_at || s.over) throw new AppError(409, RULES.approval_standins_over);
    await tx.execute(sql`UPDATE gradepath.approval_standins SET ended_at = ${now()}, ended_by = ${user.id} WHERE id = ${s.id}`);
    await kit.audit(tx, schoolId, user, "approval.standin_end", s.id, { name: s.standin, standingFor: s.person });
    return { ended: true };
  }, { rules: RULES }));

  /* ---------- how long approvals take ---------- */
  /* Every turn that was taken: each earlier approval, and the decision that ended the request. A turn starts when the one before it ended. */
  const TURNS = sql`SELECT a.request_id, r.kind, r.campus_id, coalesce(r.steps -> a.step ->> 'name', '') AS role, a.decided_by AS by, a.standing_for AS for_id, 'approved' AS outcome, a.decided_at AS at, a.due_on, r.requested_at, false AS final,
        coalesce(lag(a.decided_at) OVER (PARTITION BY a.request_id ORDER BY a.step), r.requested_at) AS began FROM gradepath.finance_approvals a JOIN gradepath.finance_requests r ON r.id = a.request_id
      UNION ALL SELECT r.id, r.kind, r.campus_id, coalesce(r.steps -> r.step ->> 'name', ''), r.decided_by, r.decided_for, r.status, r.decided_at, r.due_on, r.requested_at, true,
        coalesce((SELECT max(a.decided_at) FROM gradepath.finance_approvals a WHERE a.request_id = r.id), r.requested_at) FROM gradepath.finance_requests r WHERE r.status IN ('approved', 'rejected')`;
  const middle = expression => sql`percentile_cont(0.5) WITHIN GROUP (ORDER BY ${expression})::float8`;
  const report = async (user, schoolId, query = {}) => {
    const to = day(query.to, { name: "last day" }) || lagosDay(now()), from = day(query.from, { name: "first day" }) || lagosDay(Date.parse(to) - 89 * DAY), span = (Date.parse(to) - Date.parse(from)) / DAY;
    if (span < 0 || span > 400) throw new AppError(400, "Choose dates in order, up to 400 days apart.");
    return tenancy.mayWide(user.id, schoolId, "finance.report", async tx => {
      const T = sql`(SELECT * FROM (${TURNS}) t WHERE t.at >= ${Date.parse(from) - 3_600_000} AND t.at < ${Date.parse(to) - 3_600_000 + DAY}) t`;
      const all = await one(tx, sql`SELECT count(*) FILTER (WHERE final)::int AS decided, count(*) FILTER (WHERE final AND outcome = 'approved')::int AS approved, count(*) FILTER (WHERE final AND outcome = 'rejected')::int AS rejected,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY at - requested_at) FILTER (WHERE final)::float8 AS typical, max(at - requested_at) FILTER (WHERE final) AS longest, count(*) FILTER (WHERE due_on IS NOT NULL)::int AS timed, count(*) FILTER (WHERE gradepath.day_of(at) <= due_on)::int AS met FROM ${T}`);
      const kinds = await rows(tx, sql`SELECT kind, count(*)::int AS n, ${middle(sql`at - requested_at`)} AS typical FROM ${T} WHERE final GROUP BY kind ORDER BY kind`);
      const steps = await rows(tx, sql`SELECT role, count(*)::int AS n, ${middle(sql`at - began`)} AS typical FROM ${T} GROUP BY role ORDER BY role`);
      const people = await rows(tx, sql`SELECT x.*, ${NAME(sql`x.by`)} AS name FROM (SELECT t.by, count(*) FILTER (WHERE outcome = 'approved')::int AS approved, count(*) FILTER (WHERE outcome = 'rejected')::int AS rejected, count(for_id)::int AS standing, ${middle(sql`at - began`)} AS typical FROM ${T} GROUP BY t.by) x`);
      const waiting = await rows(tx, sql`SELECT coalesce(r.steps -> r.step ->> 'name', '') AS role, count(*)::int AS n, count(*) FILTER (WHERE r.due_on < ${lagosDay(now())}::date)::int AS late, min(r.requested_at) AS oldest FROM gradepath.finance_requests r WHERE r.status = 'pending' GROUP BY 1 ORDER BY 1`);
      const role = name => name || "Anyone who can approve";
      return { from, to, decided: all.decided, approved: all.approved, rejected: all.rejected, typical: num(all.typical), longest: num(all.longest), onTime: all.timed ? { met: all.met, of: all.timed } : null,
        kinds: kinds.map(k => ({ name: LIMIT_KINDS[k.kind], n: k.n, typical: num(k.typical) })), steps: steps.map(s => ({ name: role(s.role), n: s.n, typical: num(s.typical) })),
        // In name order, not ranked: how long someone takes depends on what they were sent.
        people: people.map(p => ({ name: p.name || GONE, approved: p.approved, rejected: p.rejected, standing: p.standing, typical: num(p.typical) })).sort((a, b) => a.name.localeCompare(b.name)),
        waiting: waiting.map(w => ({ name: role(w.role), n: w.n, late: w.late, oldest: num(w.oldest) })) };
    });
  };

  return { overview, setDeadline, addStandin, endStandin, report };
}
