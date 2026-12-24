// Salaries and payroll (migration 020). Everything here needs a salary permission for the whole school, which no role but the owner
// and the payroll officer has. Whoever worked on a payroll can't approve it. Amounts never go into the activity log, because
// people without a salary permission read that log. GradePath doesn't work out tax or pension: the school enters those lines.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { STAFF, rows, one, num, text, guarded, day, lagosDay, kobo, staffName } from "./school-kit.mjs";
import { METHODS } from "./school-finance.mjs";

const SEE = ["salary.view", "salary.manage", "salary.approve"];
const RULES = {
  payroll_runs_two_people: "You worked on this payroll, so someone else has to approve it.",
  payroll_runs_month: "There is already a payroll for that month. Open it, or make an extra payment.",
  payroll_not_draft: "This payroll was already sent for approval. Send it back to change it.",
  payroll_empty: "Nobody is on this payroll yet.",
  payroll_moved_on: "This payroll has moved on. Refresh.",
  payslips_net: "Deductions can't be more than earnings, and there must be at least one earning.",
  payslips_lines_check: "Some pay lines aren't valid.",
  salary_structures_net: "Deductions can't be more than earnings, and there must be at least one earning.",
  salary_structures_name: "A salary structure with that name already exists.",
  staff_salaries_net: "Deductions can't be more than earnings."
};
const CONFLICTS = ["payroll_runs_two_people", "payroll_not_draft", "payroll_moved_on"].map(k => RULES[k]);
const kept = (work, options = {}) => guarded(work, { rules: RULES, missing: "That person isn't staff here.", ...options })
  .catch(error => { if (error instanceof AppError && error.status === 400 && CONFLICTS.includes(error.message)) error.status = 409; throw error; });
const total = (lines, kind) => lines.reduce((sum, l) => l.kind === kind ? sum + l.amount : sum, 0);
const sums = lines => ({ gross: total(lines, "earning"), deductions: total(lines, "deduction"), net: total(lines, "earning") - total(lines, "deduction") });
const month = period => new Date(period + "T12:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const lastDay = period => new Date(Date.UTC(+period.slice(0, 4), +period.slice(5, 7), 0)).toISOString().slice(0, 10);

/* Lines typed by a person: [{ kind, name, amount in naira }]. Rows left empty are skipped. */
function payLines(input, { empty = false } = {}) {
  const lines = (Array.isArray(input) ? input : []).slice(0, 60).filter(l => l && (String(l.name || "").trim() || String(l.amount ?? "").trim())).map(l => {
    const name = text(l.name, 60);
    if (!["earning", "deduction"].includes(l.kind)) throw new AppError(400, "Each line is an earning or a deduction.");
    if (name.length < 2) throw new AppError(400, "Name each pay line, like Basic or Transport.");
    return { kind: l.kind, name, amount: kobo(l.amount, name.toLowerCase() + " amount") };
  });
  if (lines.length > 30) throw new AppError(400, "Use up to 30 pay lines.");
  if (!empty && !total(lines, "earning")) throw new AppError(400, "Add at least one earning.");
  if (sums(lines).net < 0) throw new AppError(400, RULES.staff_salaries_net);
  return lines.sort((a, b) => (a.kind === "deduction") - (b.kind === "deduction"));
}

export function createPayroll(kit) {
  const { tenancy, now, newId } = kit;
  const run = (user, schoolId, permission, work) => tenancy.mayWide(user.id, schoolId, permission, work);
  const can = access => ({ manage: access.wide("salary.manage"), approve: access.wide("salary.approve") });

  /* Everyone who works here, with the salary that applies on a day. */
  const people = (tx, on) => rows(tx, sql`SELECT x.*, s.lines, s.starts_on::text AS starts_on, n.starts_on::text AS next_on FROM (
      SELECT m.user_id, ${staffName(sql`m.user_id`)} AS name, coalesce(p.staff_no, '') AS staff_no, coalesce(p.job_title, '') AS job_title, coalesce(p.employment_status, 'active') AS state
      FROM gradepath.school_memberships m LEFT JOIN gradepath.staff_profiles p ON p.school_id = m.school_id AND p.user_id = m.user_id
      WHERE m.school_id = gradepath.tenant_school() AND m.status IN ('active', 'suspended') AND m.role IN ('owner', 'admin', 'teacher') GROUP BY m.user_id, p.staff_no, p.job_title, p.employment_status) x
    LEFT JOIN LATERAL (SELECT lines, starts_on FROM gradepath.staff_salaries s WHERE s.school_id = gradepath.tenant_school() AND s.user_id = x.user_id AND s.starts_on <= ${on} ORDER BY s.starts_on DESC, s.position DESC LIMIT 1) s ON true
    LEFT JOIN LATERAL (SELECT starts_on FROM gradepath.staff_salaries s WHERE s.school_id = gradepath.tenant_school() AND s.user_id = x.user_id AND s.starts_on > ${on} ORDER BY s.starts_on LIMIT 1) n ON true ORDER BY x.name, x.user_id`);
  const RUNS = sql`SELECT r.id, r.kind, r.name, r.period::text AS period, r.status, r.created_by, r.submitted_by, r.submitted_at, r.decided_at, r.note, r.paid_on::text AS paid_on, r.method, r.reference, ${staffName(sql`r.created_by`)} AS maker, ${staffName(sql`r.submitted_by`)} AS sender,
      ${staffName(sql`r.decided_by`)} AS approver, t.people, t.gross, t.deductions, t.net FROM gradepath.payroll_runs r CROSS JOIN LATERAL (SELECT count(*)::int AS people, coalesce(sum(gross_kobo), 0)::bigint AS gross, coalesce(sum(deductions_kobo), 0)::bigint AS deductions,
      coalesce(sum(net_kobo), 0)::bigint AS net FROM gradepath.payslips p WHERE p.run_id = r.id) t`;
  const runRow = r => ({ id: r.id, kind: r.kind, name: r.name, period: r.period, status: r.status, people: r.people, gross: num(r.gross), deductions: num(r.deductions), net: num(r.net), madeBy: r.maker || "A former member of staff", sentBy: r.submitted_at ? r.sender || "A former member of staff" : "", sentAt: num(r.submitted_at),
    approvedBy: r.decided_at ? r.approver || "A former member of staff" : "", approvedAt: num(r.decided_at), note: r.note, paidOn: r.paid_on, method: r.method, reference: r.reference });

  /* Payrolls this person can approve now, or sent and still wait. Whoever changed a payslip on one can't approve it. */
  const pending = async (tx, user, access) => !access.wide(...SEE) ? [] : (await rows(tx, sql`SELECT y.*, EXISTS (SELECT 1 FROM gradepath.payslips p WHERE p.run_id = y.id AND p.updated_by = ${user.id}) AS edited FROM (${RUNS}) y WHERE y.status = 'submitted' ORDER BY y.submitted_at, y.id LIMIT 100`))
    .map(r => { const { id, name, kind, people, net, sentBy, sentAt } = runRow(r); return { id, title: name, extra: kind === "extra", people, amount: net, askedBy: sentBy, askedAt: sentAt, mine: r.submitted_by === user.id, can: { approve: can(access).approve && !r.edited && ![r.created_by, r.submitted_by].includes(user.id) } }; })
    .filter(r => r.mine || r.can.approve);

  const overview = (user, schoolId) => run(user, schoolId, SEE, async (tx, roles, access) => {
    const today = lagosDay(now()), staff = await people(tx, today);
    return { today, can: can(access), structures: (await rows(tx, sql`SELECT id, name, lines FROM gradepath.salary_structures WHERE status = 'active' ORDER BY name`)).map(s => ({ ...s, ...sums(s.lines) })),
      staff: staff.map(p => ({ userId: p.user_id, name: p.name, staffNo: p.staff_no, jobTitle: p.job_title, state: p.state, lines: p.lines || [], from: p.starts_on, nextFrom: p.next_on, ...sums(p.lines || []) })),
      runs: (await rows(tx, sql`${RUNS} ORDER BY r.period DESC, r.created_at DESC LIMIT 60`)).map(runRow) };
  });
  const saveStructure = async (user, schoolId, id, input = {}) => {
    const name = text(input.name, 60), lines = payLines(input.lines);
    if (name.length < 2) throw new AppError(400, "Name the structure, like Grade level 8.");
    return run(user, schoolId, "salary.manage", tx => kept(async () => {
      const key = id ? String(id) : newId(), json = JSON.stringify(lines);
      const row = id ? await one(tx, sql`UPDATE gradepath.salary_structures SET name = ${name}, lines = ${json}::jsonb, updated_by = ${user.id}, updated_at = ${now()} WHERE id = ${key} AND status = 'active' RETURNING id`)
        : await one(tx, sql`INSERT INTO gradepath.salary_structures(id, school_id, name, lines, updated_by, updated_at) VALUES (${key}, ${schoolId}, ${name}, ${json}::jsonb, ${user.id}, ${now()}) RETURNING id`);
      if (!row) throw new AppError(404, "Salary structure not found.");
      await kit.audit(tx, schoolId, user, "salary.structure", key, { name });
      return { id: key, name, lines, ...sums(lines) };
    }));
  };
  const archiveStructure = (user, schoolId, id) => run(user, schoolId, "salary.manage", async tx => {
    const row = await one(tx, sql`UPDATE gradepath.salary_structures SET status = 'archived', updated_by = ${user.id}, updated_at = ${now()} WHERE id = ${String(id)} AND status = 'active' RETURNING name`);
    if (!row) throw new AppError(404, "Salary structure not found.");
    await kit.audit(tx, schoolId, user, "salary.structure_archive", String(id), { name: row.name });
    return { archived: true };
  });

  const history = (user, schoolId, userId) => run(user, schoolId, SEE, async tx => ({
    salaries: (await rows(tx, sql`SELECT s.lines, s.starts_on::text AS starts_on, s.note, s.set_at, ${staffName(sql`s.set_by`)} AS setter FROM gradepath.staff_salaries s WHERE s.user_id = ${String(userId)} ORDER BY s.starts_on DESC, s.position DESC LIMIT 50`))
      .map(s => ({ from: s.starts_on, lines: s.lines, note: s.note, setBy: s.setter || "A former member of staff", setAt: num(s.set_at), ...sums(s.lines) })),
    payslips: (await rows(tx, sql`${SLIPS} WHERE p.user_id = ${String(userId)} AND p.paid_on IS NOT NULL ORDER BY p.period DESC, p.paid_on DESC LIMIT 60`)).map(slip)
  }));
  /* A new salary from a day on. Nothing already paid changes. */
  const setSalary = async (user, schoolId, userId, input = {}) => {
    const lines = payLines(input.lines, { empty: input.stop === true }), from = day(input.from, { required: true, name: "day it starts" }), note = text(input.note, 200);
    return run(user, schoolId, "salary.manage", tx => kept(async () => {
      if (!(await people(tx, from)).some(p => p.user_id === String(userId))) throw new AppError(404, "That person isn't staff here.");
      await tx.execute(sql`INSERT INTO gradepath.staff_salaries(id, school_id, user_id, starts_on, lines, note, set_by, set_at) VALUES (${newId()}, ${schoolId}, ${String(userId)}, ${from}, ${JSON.stringify(input.stop === true ? [] : lines)}::jsonb, ${note}, ${user.id}, ${now()})`);
      await kit.audit(tx, schoolId, user, input.stop === true ? "salary.stop" : "salary.set", String(userId), { from });
      return { userId: String(userId), from, ...sums(input.stop === true ? [] : lines) };
    }));
  };

  /* ---------- payroll ---------- */
  const SLIPS = sql`SELECT p.id, p.run_id, p.user_id, p.staff_name, p.staff_no, p.job_title, p.title, p.period::text AS period, p.lines, p.gross_kobo, p.deductions_kobo, p.net_kobo, p.note, p.updated_by, p.paid_on::text AS paid_on FROM gradepath.payslips p`;
  const slip = p => ({ id: p.id, userId: p.user_id, name: p.staff_name, staffNo: p.staff_no, jobTitle: p.job_title, title: p.title, period: p.period, lines: p.lines, gross: num(p.gross_kobo), deductions: num(p.deductions_kobo), net: num(p.net_kobo), note: p.note, paidOn: p.paid_on });
  const needRun = async (tx, id) => {
    const r = await one(tx, sql`${RUNS} WHERE r.id = ${String(id)}`);
    if (!r) throw new AppError(404, "Payroll not found.");
    return r;
  };
  const putSlip = (tx, schoolId, runId, userId, lines, note = "") => tx.execute(sql`INSERT INTO gradepath.payslips(id, school_id, run_id, user_id, staff_name, staff_no, job_title, title, period, lines, gross_kobo, deductions_kobo, net_kobo, note)
    VALUES (${newId()}, ${schoolId}, ${runId}, ${userId}, '', '', '', '', '2000-01-01', ${JSON.stringify(lines)}::jsonb, 0, 0, 0, ${note}) ON CONFLICT (run_id, user_id) WHERE user_id IS NOT NULL DO UPDATE SET lines = excluded.lines, note = excluded.note`);

  /* A monthly payroll starts with everyone who has a salary that month. An extra one starts empty. */
  const create = async (user, schoolId, input = {}) => {
    const kind = input.kind === "extra" ? "extra" : "monthly", period = /^\d{4}-(0[1-9]|1[0-2])$/.test(input.month) ? input.month + "-01" : "", name = kind === "monthly" ? month(period || "2000-01-01") : text(input.name, 60);
    if (!period) throw new AppError(400, "Choose the month.");
    if (period < "2015-01-01" || period > lagosDay(now() + 62 * 86_400_000)) throw new AppError(400, "Choose a month up to two months ahead.");
    if (name.length < 2) throw new AppError(400, "Name the extra payment, like End of year bonus.");
    return run(user, schoolId, "salary.manage", tx => kept(async () => {
      const id = newId();
      await tx.execute(sql`INSERT INTO gradepath.payroll_runs(id, school_id, kind, name, period, created_at) VALUES (${id}, ${schoolId}, ${kind}, ${name}, ${period}, ${now()})`);
      const paid = kind === "monthly" ? (await people(tx, lastDay(period))).filter(p => p.lines?.length && !["left", "suspended"].includes(p.state)) : [];
      for (const p of paid) await putSlip(tx, schoolId, id, p.user_id, p.lines);
      await kit.audit(tx, schoolId, user, "payroll.create", id, { name, people: paid.length });
      return { run: runRow(await needRun(tx, id)) };
    }));
  };
  const get = (user, schoolId, id) => run(user, schoolId, SEE, async (tx, roles, access) => {
    const r = await needRun(tx, id), slips = await rows(tx, sql`${SLIPS} WHERE p.run_id = ${r.id} ORDER BY p.staff_name, p.id`), may = can(access);
    const before = new Map(r.kind === "extra" ? [] : (await rows(tx, sql`SELECT DISTINCT ON (p.user_id) p.user_id, p.net_kobo, p.title FROM gradepath.payslips p JOIN gradepath.payroll_runs x ON x.id = p.run_id WHERE x.kind = 'monthly' AND x.status IN ('approved', 'paid') AND p.period < ${r.period} AND p.user_id IS NOT NULL ORDER BY p.user_id, p.period DESC`)).map(p => [p.user_id, { net: num(p.net_kobo), title: p.title }]));
    const on = new Set(slips.map(p => p.user_id)), worked = [r.created_by, r.submitted_by, ...slips.map(p => p.updated_by)].includes(user.id);
    return { run: runRow(r), slips: slips.map(p => ({ ...slip(p), before: before.get(p.user_id) ?? null })), leftOut: (await people(tx, lastDay(r.period))).filter(p => !on.has(p.user_id)).map(p => ({ userId: p.user_id, name: p.name, state: p.state, lines: p.lines || [], ...sums(p.lines || []) })),
      can: { edit: may.manage && r.status === "draft", send: may.manage && r.status === "draft" && slips.length > 0, back: (may.manage || may.approve) && r.status === "submitted", approve: may.approve && r.status === "submitted" && !worked, why: may.approve && r.status === "submitted" && worked ? RULES.payroll_runs_two_people : "",
        pay: (may.manage || may.approve) && r.status === "approved", cancel: r.status === "approved" ? may.approve : ["draft", "submitted"].includes(r.status) && may.manage } };
  });
  const setSlip = async (user, schoolId, id, input = {}) => {
    const userId = clean(input.userId, 64), remove = input.remove === true, lines = remove ? [] : payLines(input.lines), note = text(input.note, 200);
    if (!userId) throw new AppError(400, "Choose a person.");
    return run(user, schoolId, "salary.manage", tx => kept(async () => {
      const r = await needRun(tx, id);
      if (r.status !== "draft") throw new AppError(409, RULES.payroll_not_draft);
      if (remove) { if (!await one(tx, sql`DELETE FROM gradepath.payslips WHERE run_id = ${r.id} AND user_id = ${userId} RETURNING id`)) throw new AppError(404, "That person isn't on this payroll."); }
      else await putSlip(tx, schoolId, r.id, userId, lines, note);
      await kit.audit(tx, schoolId, user, remove ? "payroll.remove" : "payroll.edit", userId, { payroll: r.name });
      return { run: runRow(await needRun(tx, r.id)) };
    }));
  };

  /* send | back | approve | paid | cancel. The database checks who and in which order. */
  const step = async (user, schoolId, id, input = {}) => {
    const what = String(input.step || ""), note = clean(input.note, 400), permission = { send: ["salary.manage"], back: ["salary.manage", "salary.approve"], approve: ["salary.approve"], paid: ["salary.manage", "salary.approve"], cancel: ["salary.manage", "salary.approve"] }[what];
    if (!permission) throw new AppError(400, "Choose what to do with this payroll.");
    if (["back", "cancel"].includes(what) && note.length < 3) throw new AppError(400, "Say why, in a few words.");
    const set = { send: () => sql`status = 'submitted', submitted_by = ${user.id}, submitted_at = ${now()}, note = ''`, back: () => sql`status = 'draft', submitted_by = NULL, submitted_at = NULL, note = ${note}`,
      approve: () => sql`status = 'approved', decided_by = ${user.id}, decided_at = ${now()}, note = ${note}`, cancel: () => sql`status = 'cancelled', note = ${note}`,
      paid: () => {
        const method = String(input.method || ""), reference = text(input.reference, 80), paidOn = day(input.paidOn, { name: "payment date" }) || lagosDay(now());
        if (!METHODS.includes(method)) throw new AppError(400, "Choose how it was paid.");
        if (paidOn > lagosDay(now())) throw new AppError(400, "The date is in the future.");
        return sql`status = 'paid', paid_on = ${paidOn}, method = ${method}, reference = ${reference}, paid_by = ${user.id}, paid_at = ${now()}`;
      } }[what]();
    return run(user, schoolId, permission, tx => kept(async () => {
      const r = await needRun(tx, id);
      // It may have been sent back, changed and sent again since the page was opened: approving always means the figures that were on the screen.
      if (what === "approve" && input.sentAt !== undefined && Number(input.sentAt) !== num(r.submitted_at)) throw new AppError(409, RULES.payroll_moved_on);
      if (!await one(tx, sql`UPDATE gradepath.payroll_runs SET ${set} WHERE id = ${r.id} AND submitted_at IS NOT DISTINCT FROM ${r.submitted_at} RETURNING id`)) throw new AppError(409, RULES.payroll_moved_on);
      await kit.audit(tx, schoolId, user, "payroll." + what, r.id, { name: r.name, people: r.people });
      return { run: runRow(await needRun(tx, r.id)) };
    }));
  };

  /* A member of staff's own payslips, once paid. No salary permission needed, and nobody else's are ever here. */
  const mine = (user, schoolId) => tenancy.inSchool(user.id, schoolId, STAFF, async tx => {
    await tenancy.needModule(tx, "payroll");
    return { payslips: (await rows(tx, sql`${SLIPS} WHERE p.user_id = ${user.id} AND p.paid_on IS NOT NULL ORDER BY p.period DESC, p.paid_on DESC LIMIT 60`)).map(slip) };
  });

  /* Take-home pay that left between two days, for the statement. null for anyone who may not know it. */
  async function paidOut(tx, access, from, to) {
    if (!access.wide(...SEE)) return null;
    const list = await one(tx, sql`SELECT coalesce(sum(p.net_kobo), 0)::bigint AS n FROM gradepath.payslips p JOIN gradepath.payroll_runs r ON r.id = p.run_id WHERE r.status = 'paid' AND r.paid_on BETWEEN ${from} AND ${to}`);
    return num(list.n);
  }

  return { overview, pending, saveStructure, archiveStructure, history, setSalary, create, get, setSlip, step, mine, paidOut };
}
