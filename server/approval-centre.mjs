// The Approval Centre: everything that waits for one person's decision, in one list. It has no rules of its own: each service says what
// is waiting and for whom, and a decision goes to that service's own route, where the permission, the second person and the database
// are checked again.
import { sql } from "drizzle-orm";
import { STAFF, num, one, rows, staffName } from "./school-kit.mjs";

/* Who may decide on each kind, and the module it belongs to. Salaries and journals are for the whole school only. */
const KINDS = {
  results: { may: access => access.can("results.review", "results.approve") },
  money: { module: "finance", may: access => access.can("finance.approve") },
  leave: { module: "hr", may: access => access.can("leave.manage") },
  payroll: { module: "payroll", may: access => access.wide("salary.approve") },
  journals: { module: "accounting", may: access => access.wide("ledger.approve") }
};

/* services: { results, money, leave, payroll, journals }, each with pending(tx, user, access) => [{ mine, can: { approve } , … }]. */
export function createApprovalCentre({ tenancy }, services) {
  const switchedOn = async tx => { const { off } = await one(tx, sql`SELECT gradepath.tenant_modules_off() AS off`); return kind => !off.includes(KINDS[kind]?.module ?? kind); };

  /* How many of each kind wait for this person. A kind they can't decide on isn't there at all. */
  async function counts(tx, user, access) {
    const on = await switchedOn(tx), out = {};
    for (const [kind, { may }] of Object.entries(KINDS)) if (on(kind) && may(access)) out[kind] = (await services[kind].pending(tx, user, access)).filter(i => i.can.approve).length;
    return out;
  }

  const DECIDED = user => ({
    results: sql`SELECT 'results' AS kind, d.id, coalesce(co.code, s.name || ', ' || c.name) AS title, d.stage AS about, d.decision AS outcome, d.note, d.decided_at AS at FROM gradepath.result_decisions d JOIN gradepath.result_submissions r ON r.id = d.submission_id
      LEFT JOIN gradepath.classes c ON c.id = r.class_id LEFT JOIN gradepath.subjects s ON s.id = r.subject_id LEFT JOIN gradepath.course_offerings o ON o.id = r.offering_id LEFT JOIN gradepath.courses co ON co.id = o.course_id
      WHERE d.school_id = gradepath.tenant_school() AND d.decided_by = ${user.id}`,
    money: sql`SELECT 'money' AS kind, r.id, r.title, r.number AS about, r.status AS outcome, r.decision_note AS note, r.decided_at AS at FROM gradepath.finance_requests r WHERE r.school_id = gradepath.tenant_school() AND r.decided_by = ${user.id}
      UNION ALL SELECT 'money', a.id, r.title, r.number || ', step ' || (a.step + 1) || ' of ' || jsonb_array_length(r.steps), 'approved', a.note, a.decided_at FROM gradepath.finance_approvals a JOIN gradepath.finance_requests r ON r.id = a.request_id WHERE a.school_id = gradepath.tenant_school() AND a.decided_by = ${user.id}`,
    leave: sql`SELECT 'leave' AS kind, r.id, ${staffName(sql`r.user_id`)} AS title, t.name || ', ' || to_char(r.starts_on, 'FMDD Mon YYYY') AS about, CASE r.status WHEN 'cancelled' THEN 'called_off' ELSE r.status END AS outcome, r.decision_note AS note, r.decided_at AS at
      FROM gradepath.leave_requests r JOIN gradepath.leave_types t ON t.id = r.type_id WHERE r.school_id = gradepath.tenant_school() AND r.decided_by = ${user.id}`,
    payroll: sql`SELECT 'payroll' AS kind, r.id, r.name AS title, '' AS about, 'approved' AS outcome, '' AS note, r.decided_at AS at FROM gradepath.payroll_runs r WHERE r.school_id = gradepath.tenant_school() AND r.decided_by = ${user.id}`,
    journals: sql`SELECT 'journals' AS kind, j.id, j.memo AS title, j.number AS about, j.status AS outcome, j.decision_note AS note, j.decided_at AS at FROM gradepath.ledger_journals j WHERE j.school_id = gradepath.tenant_school() AND j.decided_by = ${user.id}`
  });

  /* waiting: for this person to decide, longest wait first. mine: what they asked for and someone else must decide. */
  const overview = (user, schoolId) => tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => {
    const on = await switchedOn(tx), kinds = Object.keys(KINDS).filter(on), items = [];
    for (const kind of kinds) items.push(...(await services[kind].pending(tx, user, access)).map(item => ({ ...item, ...(item.kind && { what: item.kind }), kind })));
    items.sort((a, b) => a.askedAt - b.askedAt || (a.id < b.id ? -1 : 1));
    const parts = DECIDED(user);
    const decided = await rows(tx, sql`SELECT * FROM (${sql.join(kinds.map(k => parts[k]), sql` UNION ALL `)}) x WHERE x.at IS NOT NULL ORDER BY x.at DESC, x.id LIMIT 20`);
    const applications = on("admissions") && access.can("admissions.manage") ? (await one(tx, sql`SELECT count(*)::int AS n FROM gradepath.applications WHERE status IN ('submitted', 'reviewing')`)).n : 0;
    return { decides: kinds.filter(k => KINDS[k].may(access)), waiting: items.filter(i => i.can.approve), mine: items.filter(i => i.mine), applications, decided: decided.map(d => ({ ...d, at: num(d.at) })) };
  });

  return { overview, counts };
}
