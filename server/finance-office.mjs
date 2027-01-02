// The rest of a school's money (migration 018): requests that a second person approves (reversals, refunds, discounts,
// scholarships, expenses), other income, vendors, categories, budgets and the statement. The database carries out an approved
// request itself and refuses one that its asker approves, so these functions mostly explain and present. A request sent under an approval
// limit (migration 030) needs its steps approved in turn, by different people; the limits are set in approval-limits.mjs.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { rows, one, num, inList, text, guarded, day, lagosDay, kobo, page, EMAIL, staffName as NAME } from "./school-kit.mjs";
import { changes } from "./history.mjs";
import { METHODS } from "./school-finance.mjs";

const KINDS = ["reversal", "refund", "discount", "scholarship", "expense"];
const ANY = ["finance.view", "finance.report", "finance.approve", "finance.expense", "finance.reverse", "finance.invoice"];
const RULES = {
  finance_requests_two_people: "You asked for this, so someone else has to approve it.",
  finance_requests_one_reversal: "A reversal of this was already asked for.",
  finance_already_reversed: "This was already reversed, or isn't paid yet.",
  finance_has_refund: "This payment has a refund, so it can't be reversed.",
  finance_refund_too_big: "That's more than is left of this payment.",
  finance_invoice_cancelled: "This invoice was cancelled.",
  finance_discount_too_big: "The discount is more than the bill.",
  finance_same_person: "You, or someone standing in for you, approved an earlier step, so someone else has to approve this one.",
  finance_more_steps: "Someone else still has to approve this after you. Refresh.",
  finance_last_step: "This is now the last step. Refresh and approve it again.",
  finance_already_decided: "Someone has already decided on this. Refresh.",
  finance_requests_reason: "Say why, in a few words.",
  finance_categories_name: "That category already exists.",
  vendors_name: "That vendor already exists.",
  budgets_name: "A budget with this name already exists.",
  budgets_dates: "A budget ends after it starts, and covers at most about two years."
};
const CONFLICTS = ["finance_requests_two_people", "finance_already_reversed", "finance_already_decided", "finance_same_person", "finance_more_steps", "finance_last_step", "finance_has_refund", "finance_invoice_cancelled"].map(k => RULES[k]);
const kept = (work, options = {}) => guarded(work, { rules: RULES, missing: "Something this refers to isn't in this school.", ...options })
  .catch(error => { if (error instanceof AppError && error.status === 400 && CONFLICTS.includes(error.message)) error.status = 409; throw error; });

export function createFinanceOffice(kit, { salariesPaid = async () => null } = {}) {
  const { now, newId } = kit, run = kit.withPermission;
  const LIST = sql`SELECT r.*, r.paid_on::text AS paid_day, r.due_on::text AS due_day, ${NAME(sql`r.decided_for`)} AS decider_for, k.name AS campus, ${NAME(sql`r.requested_by`)} AS asker, ${NAME(sql`r.decided_by`)} AS decider, s.full_name, c.name AS category, v.name AS vendor,
      i.number AS invoice, p.receipt_number AS receipt, o.receipt_number AS income_receipt, x.number AS expense_number
    FROM gradepath.finance_requests r JOIN gradepath.campuses k ON k.id = r.campus_id LEFT JOIN gradepath.students s ON s.id = r.student_id LEFT JOIN gradepath.finance_categories c ON c.id = r.category_id
      LEFT JOIN gradepath.vendors v ON v.id = r.vendor_id LEFT JOIN gradepath.invoices i ON i.id = r.invoice_id LEFT JOIN gradepath.fee_payments p ON p.id = r.payment_id
      LEFT JOIN gradepath.other_income o ON o.id = r.income_id LEFT JOIN gradepath.finance_requests x ON x.id = r.expense_id`;
  /* Adds whose turn it is and who approved so far. Hundreds may wait at the same step, so each step at each campus is asked about once. */
  async function withSteps(tx, list) {
    const limited = list.filter(r => r.steps.length); if (!limited.length) return list.map(r => ({ ...r, my_step: true }));
    const key = r => JSON.stringify([r.steps, r.step, r.campus_id]), turns = new Map(limited.filter(r => r.status === "pending").map(r => [key(r), r])), signed = Map.groupBy(await rows(tx, sql`SELECT a.request_id, a.decided_by AS by, ${NAME(sql`a.decided_by`)} AS name, a.standing_for AS for_id, ${NAME(sql`a.standing_for`)} AS for_name, a.step, a.decided_at AS at
      FROM gradepath.finance_approvals a WHERE a.request_id IN (${inList(limited.map(r => r.id))}) ORDER BY a.step`), a => a.request_id);
    for (const [k, r] of turns) turns.set(k, await one(tx, sql`SELECT gradepath.may_take_step(${JSON.stringify(r.steps)}::jsonb, ${r.step}::int, ${r.campus_id}) AS my_step, gradepath.step_after(${JSON.stringify(r.steps)}::jsonb, ${r.step}::int) AS next_step`));
    // Somebody else's turn that this person may take today. Most people stand in for nobody, and then nothing more is asked.
    const others = limited.filter(r => r.status === "pending" && !turns.get(key(r)).my_step), standing = others.length && await one(tx, sql`SELECT 1 FROM gradepath.approval_standins s WHERE s.standin_id = gradepath.tenant_user() AND s.ended_at IS NULL AND gradepath.school_today() BETWEEN s.starts_on AND s.ends_on LIMIT 1`);
    const places = new Map();
    if (standing) {
      // Whose place they may take depends on the step's role and the campus, so it is asked once for each. The request then rules out whoever asked or already approved, as standin_for does again at the decision.
      const spot = r => JSON.stringify([r.steps[r.step]?.role || "", r.campus_id]), spots = new Map();
      for (const r of others) if (!spots.has(spot(r))) spots.set(spot(r), await rows(tx, sql`SELECT x.id, ${NAME(sql`x.id`)} AS name FROM unnest(gradepath.standin_places(${r.steps[r.step]?.role || ""}, ${r.campus_id})) WITH ORDINALITY x(id, n) ORDER BY x.n`));
      for (const r of others) { const p = spots.get(spot(r)).find(p => p.id !== r.requested_by && !(signed.get(r.id) || []).some(a => a.by === p.id || a.for_id === p.id)); if (p) places.set(r.id, p.name || "a colleague"); }
    }
    return list.map(r => r.steps.length ? { ...r, ...(r.status === "pending" && turns.get(key(r))), ...(places.has(r.id) && { my_step: true, place: places.get(r.id) }), approvals: signed.get(r.id) } : { ...r, my_step: true });
  }
  const shape = (r, user, access) => {
    const at = key => access.covers(key, r.campus_id, null), pending = r.status === "pending", mine = r.requested_by === user.id, steps = r.steps, approved = r.approvals || [], before = approved.some(a => a.by === user.id || a.for_id === user.id), may = pending && !mine && at("finance.approve") && r.my_step && !before;
    const why = !pending || !at("finance.approve") ? "" : mine ? RULES.finance_requests_two_people : before ? RULES.finance_same_person : !r.my_step ? "Your role doesn't approve this amount." : "";
    return { id: r.id, number: r.number, kind: r.kind, title: r.title, reason: r.reason, amount: num(r.amount_kobo), percent: r.percent, status: r.status, campus: r.campus,
      student: r.full_name || "", category: r.category || "", vendor: r.vendor || "", about: r.receipt || r.income_receipt || r.expense_number || r.invoice || "",
      askedBy: r.asker || "A former member of staff", askedAt: num(r.requested_at), decidedBy: r.decided_at ? r.decider || "A former member of staff" : "", decidedFor: r.decider_for || "", dueOn: pending ? r.due_day : null, late: pending && Boolean(r.due_day) && r.due_day < lagosDay(now()), standingFor: may && r.place || "", decidedAt: num(r.decided_at), note: r.decision_note,
      paidOn: r.paid_day, method: r.method, reference: r.reference, paid: r.kind === "refund" ? r.status === "approved" : Boolean(r.paid_at), reversed: Boolean(r.reversed_at), ended: Boolean(r.ended_at),
      step: r.step, steps: steps.map(s => s.name), waitingFor: pending && steps.length ? steps[r.step].name : "", last: !steps.length || r.next_step >= steps.length,
      approvals: approved.map(a => ({ by: a.name || "A former member of staff", for: a.for_name || "", as: steps[a.step].name, at: num(a.at) })),
      // Which other requests counted is for people who may see those requests, not for everyone who asks for something.
      together: r.counted_kobo ? at("finance.approve") || at("finance.view") || at("finance.report") ? { amount: num(r.counted_kobo), requests: r.counted_with } : { amount: null, requests: [] } : null,
      can: { approve: may, why, cancel: pending && mine, remind: pending && mine,
        pay: r.kind === "expense" && r.status === "approved" && !r.paid_at && at("finance.expense"), end: r.kind === "scholarship" && r.status === "approved" && !r.ended_at && (at("finance.invoice") || at("finance.approve")),
        reverse: r.kind === "expense" && Boolean(r.paid_at) && !r.reversed_at && at("finance.reverse") } };
  };
  async function needRequest(tx, id) {
    const row = await one(tx, sql`${LIST} WHERE r.id = ${String(id)}`);
    if (!row) throw new AppError(404, "Request not found.");
    return (await withSteps(tx, [row]))[0];
  }
  const how = (input, name) => {
    const method = String(input.method || ""), reference = text(input.reference, 80), paidOn = day(input.paidOn, { name }) || lagosDay(now());
    if (!METHODS.includes(method)) throw new AppError(400, "Choose how it was paid.");
    if (["transfer", "pos", "cheque"].includes(method) && reference.length < 3) throw new AppError(400, "Enter the bank, POS or cheque reference.");
    if (paidOn > lagosDay(now())) throw new AppError(400, "The date is in the future.");
    return { method, reference, paidOn };
  };

  /* Files one request inside someone else's transaction. The database fills in the campus, student and, for a reversal, the amount. */
  async function ask(tx, schoolId, user, r) {
    const id = newId(), number = "REQ-" + lagosDay(now()).slice(0, 4) + "-" + String(await kit.nextNumber(tx, schoolId, "finance_request")).padStart(5, "0");
    // A reversal's amount is replaced by the real one; the campus too, except for an expense.
    const campusId = r.campusId || (await one(tx, sql`SELECT id FROM gradepath.campuses WHERE school_id = ${schoolId} AND is_default`)).id;
    await tx.execute(sql`INSERT INTO gradepath.finance_requests(id, school_id, campus_id, number, kind, title, reason, amount_kobo, percent, payment_id, income_id, expense_id, invoice_id, student_id, category_id, category_kind, vendor_id, paid_on, method, reference, requested_by, requested_at)
      VALUES (${id}, ${schoolId}, ${campusId}, ${number}, ${r.kind}, ${r.title}, ${r.reason || ""}, ${r.amount ?? null}, ${r.percent ?? null}, ${r.paymentId ?? null}, ${r.incomeId ?? null}, ${r.expenseId ?? null}, ${r.invoiceId ?? null},
        ${r.studentId ?? null}, ${r.categoryId ?? null}, ${r.categoryId ? "expense" : null}, ${r.vendorId ?? null}, ${r.paidOn ?? null}, ${r.method || ""}, ${r.reference || ""}, ${user.id}, ${now()})`);
    await kit.audit(tx, schoolId, user, r.kind + ".request", id, { number, title: r.title, ...(r.amount && r.kind !== "reversal" && { amount: r.amount }), ...(r.percent && { percent: r.percent }) });
    return id;
  }

  async function request(user, schoolId, input = {}) {
    const kind = String(input.kind || ""), reason = clean(input.reason, 400), ref = key => clean(input[key], 64) || null;
    if (!KINDS.includes(kind)) throw new AppError(400, "Choose what you are asking for.");
    if (kind !== "expense" && reason.length < 3) throw new AppError(400, RULES.finance_requests_reason);
    const named = (fallback = "") => { const title = text(input.title, 80) || fallback; if (title.length < 2) throw new AppError(400, kind === "expense" ? "Say what the money is for." : "Give it a name."); return title; };
    const r = { kind, reason };
    if (kind === "reversal") {
      Object.assign(r, { title: "Reversal", paymentId: ref("paymentId"), incomeId: ref("incomeId"), expenseId: ref("expenseId"), amount: 100 });
      if ([r.paymentId, r.incomeId, r.expenseId].filter(Boolean).length !== 1) throw new AppError(400, "Choose what to reverse.");
    } else if (kind === "refund") Object.assign(r, { title: "Refund", paymentId: ref("paymentId"), amount: kobo(input.amount, "refund"), ...how(input, "refund date") });
    else if (kind === "discount") Object.assign(r, { title: named("Discount"), invoiceId: ref("invoiceId"), amount: kobo(input.amount, "discount") });
    else if (kind === "scholarship") {
      const percent = input.percent === undefined || input.percent === null || input.percent === "" ? null : Number(input.percent);
      if (percent !== null && (!Number.isInteger(percent) || percent < 1 || percent > 100)) throw new AppError(400, "The percentage is a whole number from 1 to 100.");
      if ((percent === null) === !input.amount) throw new AppError(400, "Give either a percentage or an amount.");
      Object.assign(r, { title: named("Scholarship"), studentId: ref("studentId"), percent, amount: percent === null ? kobo(input.amount, "scholarship") : null });
    } else Object.assign(r, { title: named(), categoryId: ref("categoryId"), vendorId: ref("vendorId"), campusId: ref("campusId"), amount: kobo(input.amount, "expense") });
    const about = { refund: r.paymentId, discount: r.invoiceId, scholarship: r.studentId, expense: r.categoryId }[kind];
    if (kind !== "reversal" && !about) throw new AppError(400, { refund: "Choose the payment.", discount: "Choose the invoice.", scholarship: "Choose the student.", expense: "Choose a category." }[kind]);
    return run(user, schoolId, { expense: "finance.expense", discount: "finance.invoice", scholarship: "finance.invoice" }[kind] || "finance.reverse", (tx, roles, access) => kept(async () => {
      const id = await ask(tx, schoolId, user, r);
      return { request: shape(await needRequest(tx, id), user, access) };
    }));
  }

  const requests = (user, schoolId, query = {}) => run(user, schoolId, ANY, async (tx, roles, access) => {
    const { limit, offset } = page(query), status = clean(query.status, 20), kind = clean(query.kind, 20);
    const list = await rows(tx, sql`SELECT y.*, count(*) OVER()::int AS found FROM (${LIST}) y WHERE (${status} = '' OR y.status = ${status}) AND (${kind} = '' OR y.kind = ${kind}) ORDER BY (y.status = 'pending') DESC, y.requested_at DESC, y.id LIMIT ${limit} OFFSET ${offset}`);
    const waiting = num((await one(tx, sql`SELECT count(*)::int AS n FROM gradepath.finance_requests WHERE status = 'pending'`)).n);
    return { requests: (await withSteps(tx, list)).map(r => shape(r, user, access)), total: list[0]?.found ?? 0, waiting };
  });

  /* Requests this person can approve now, or asked for and still wait. */
  const pending = async (tx, user, access) => (await withSteps(tx, await rows(tx, sql`SELECT y.* FROM (${LIST}) y WHERE y.status = 'pending' AND (y.requested_by = ${user.id} OR ${access.can("finance.approve")}) ORDER BY y.requested_at, y.id LIMIT 500`)))
    .map(r => ({ ...shape(r, user, access), mine: r.requested_by === user.id })).filter(r => r.mine || r.can.approve);

  const decide = (user, schoolId, id, input = {}) => run(user, schoolId, "finance.approve", (tx, roles, access) => kept(async () => {
    const status = { approve: "approved", reject: "rejected" }[input.decision], note = clean(input.note, 400);
    if (!status) throw new AppError(400, "Choose approve or reject.");
    if (status === "rejected" && note.length < 3) throw new AppError(400, "Say why you are rejecting it.");
    const r = await needRequest(tx, id), { can, last, standingFor } = shape(r, user, access);
    if (r.status !== "pending") throw new AppError(409, RULES.finance_already_decided);
    // The page says which step the person was looking at, so an approval never counts for a step they didn't see.
    if (input.step !== undefined && Number(input.step) !== r.step) throw new AppError(409, RULES.finance_already_decided);
    if (!can.approve) throw new AppError(403, can.why || "This is for someone else to approve.");
    const facts = { number: r.number, title: r.title, ...(r.amount_kobo && { amount: num(r.amount_kobo) }), ...(standingFor && { standingFor }) };
    if (status === "approved" && !last) {
      await tx.execute(sql`INSERT INTO gradepath.finance_approvals(id, school_id, request_id, step, note, decided_by, decided_at) VALUES (${newId()}, ${schoolId}, ${r.id}, ${r.step}, ${note}, ${user.id}, ${now()})`);
      await kit.audit(tx, schoolId, user, r.kind + ".approve_step", r.id, { ...facts, step: r.steps[r.step].name });
      return { request: shape(await needRequest(tx, r.id), user, access) };
    }
    const row = await one(tx, sql`UPDATE gradepath.finance_requests SET status = ${status}, decided_by = ${user.id}, decided_at = ${now()}, decision_note = ${note} WHERE id = ${r.id} AND status = 'pending' AND step = ${r.step} RETURNING id`);
    if (!row) throw new AppError(409, RULES.finance_already_decided);
    await kit.audit(tx, schoolId, user, r.kind + "." + input.decision, r.id, { ...facts, ...(r.steps.length && { step: r.steps[r.step].name }) });
    return { request: shape(await needRequest(tx, r.id), user, access) };
  }));

  /* One change to a request, once. */
  const change = (permission, action, may, refusal, set) => (user, schoolId, id, input = {}) => run(user, schoolId, permission, (tx, roles, access) => kept(async () => {
    const r = await needRequest(tx, id);
    if (!may(shape(r, user, access).can)) throw new AppError(409, refusal);
    await tx.execute(sql`UPDATE gradepath.finance_requests SET ${set(user, input)} WHERE id = ${r.id}`);
    await kit.audit(tx, schoolId, user, action(r), r.id, { number: r.number, title: r.title });
    return { request: shape(await needRequest(tx, r.id), user, access) };
  }));
  const cancel = change(ANY, r => r.kind + ".cancel", can => can.cancel, "Only the person who asked can cancel this, and only before it is decided.", () => sql`status = 'cancelled', decided_at = ${now()}`);
  const markPaid = change("finance.expense", () => "expense.paid", can => can.pay, "Only an approved expense that isn't paid yet can be marked as paid.", (user, input) => {
    const { method, reference, paidOn } = how(input, "payment date");
    return sql`paid_on = ${paidOn}, method = ${method}, reference = ${reference}, paid_by = ${user.id}, paid_at = ${now()}`;
  });
  const endScholarship = change(["finance.invoice", "finance.approve"], () => "scholarship.end", can => can.end, "This scholarship isn't running.", user => sql`ended_at = ${now()}, ended_by = ${user.id}`);

  /* ---------- categories, vendors, other income ---------- */
  const setup = (user, schoolId) => run(user, schoolId, [...ANY, "finance.record", "finance.budget"], async tx => ({
    categories: (await rows(tx, sql`SELECT id, kind, name FROM gradepath.finance_categories WHERE status = 'active' ORDER BY kind DESC, name`)),
    vendors: (await rows(tx, sql`SELECT id, name, phone, email, note FROM gradepath.vendors WHERE status = 'active' ORDER BY name`))
  }));
  async function addCategories(user, schoolId, input = {}) {
    const kind = String(input.kind || ""), names = [...new Map((Array.isArray(input.names) ? input.names : [input.name]).slice(0, 30).map(n => text(n, 60)).map(n => [n.toLowerCase(), n])).values()];
    if (!["income", "expense"].includes(kind)) throw new AppError(400, "Choose income or expense.");
    if (!names.length || names.some(n => n.length < 2)) throw new AppError(400, "Name the category.");
    return run(user, schoolId, "finance.budget", (tx, roles, access) => kept(async () => {
      access.needWide("finance.budget");
      for (const name of names) await tx.execute(sql`INSERT INTO gradepath.finance_categories(id, school_id, kind, name, created_at) VALUES (${newId()}, ${schoolId}, ${kind}, ${name}, ${now()})`);
      await kit.audit(tx, schoolId, user, "finance.category", "", { kind, names: names.join(", ") });
      return { added: names.length };
    }));
  }
  const archiveCategory = (user, schoolId, id) => run(user, schoolId, "finance.budget", async (tx, roles, access) => {
    access.needWide("finance.budget");
    const row = await one(tx, sql`UPDATE gradepath.finance_categories SET status = 'archived' WHERE id = ${String(id)} AND status = 'active' RETURNING name`);
    if (!row) throw new AppError(404, "Category not found.");
    await kit.audit(tx, schoolId, user, "finance.category_archive", String(id), { name: row.name });
    return { archived: true }; // what was recorded under it keeps its name
  });
  async function saveVendor(user, schoolId, id, input = {}) {
    const name = text(input.name, 80), phone = text(input.phone, 20), email = clean(input.email, 180).toLowerCase(), note = text(input.note, 200), status = input.archived ? "archived" : "active";
    if (name.length < 2) throw new AppError(400, "Name the vendor.");
    if (email && !EMAIL.test(email)) throw new AppError(400, "Enter a valid email address.");
    return run(user, schoolId, "finance.expense", tx => kept(async () => {
      const key = id ? String(id) : newId(), before = id ? await one(tx, sql`SELECT name, phone, email, note, status FROM gradepath.vendors WHERE id = ${key} FOR UPDATE`) : null;
      const row = id ? await one(tx, sql`UPDATE gradepath.vendors SET name = ${name}, phone = ${phone}, email = ${email}, note = ${note}, status = ${status} WHERE id = ${key} RETURNING id`)
        : await tx.execute(sql`INSERT INTO gradepath.vendors(id, school_id, name, phone, email, note, created_at) VALUES (${key}, ${schoolId}, ${name}, ${phone}, ${email}, ${note}, ${now()})`);
      if (!row) throw new AppError(404, "Vendor not found.");
      await kit.audit(tx, schoolId, user, "vendor.save", key, { name, ...changes(before, { name, phone, email, note, status }, { quiet: ["phone", "email", "note"] }) });
      return { vendor: { id: key, name, phone, email, note } };
    }));
  }
  const INCOME = sql`SELECT o.id, o.receipt_number, o.title, o.amount_kobo, o.method, o.reference, o.received_on::text AS received_on, o.reversed_at, c.name AS category, k.name AS campus,
      EXISTS (SELECT 1 FROM gradepath.finance_requests r WHERE r.income_id = o.id AND r.status = 'pending') AS waiting
    FROM gradepath.other_income o JOIN gradepath.finance_categories c ON c.id = o.category_id JOIN gradepath.campuses k ON k.id = o.campus_id`;
  const incomeRow = o => ({ id: o.id, receipt: o.receipt_number, title: o.title, amount: num(o.amount_kobo), method: o.method, reference: o.reference, receivedOn: o.received_on, category: o.category, campus: o.campus, reversed: Boolean(o.reversed_at), waiting: o.waiting });
  const income = (user, schoolId, query = {}) => run(user, schoolId, ["finance.view", "finance.report"], async tx => {
    const { limit, offset } = page(query);
    return { income: (await rows(tx, sql`${INCOME} ORDER BY o.received_on DESC, o.recorded_at DESC, o.id LIMIT ${limit} OFFSET ${offset}`)).map(incomeRow) };
  });
  async function addIncome(user, schoolId, input = {}) {
    const title = text(input.title, 120), amount = kobo(input.amount), key = clean(input.requestKey, 80), { method, reference, paidOn } = how(input, "date received");
    if (title.length < 2) throw new AppError(400, "Say what the money was for or who gave it.");
    if (!/^[\w-]{8,80}$/.test(key)) throw new AppError(400, "Refresh the page and try again.");
    return run(user, schoolId, "finance.record", (tx, roles, access) => kept(async () => {
      const campusId = clean(input.campusId, 64) || (await one(tx, sql`SELECT id FROM gradepath.campuses WHERE school_id = ${schoolId} AND is_default`)).id;
      if (!access.covers("finance.record", campusId, null)) throw new AppError(403, "You can only record money for your own campus.");
      const id = newId(), receipt = "RCT-" + lagosDay(now()).slice(0, 4) + "-" + String(await kit.nextNumber(tx, schoolId, "receipt")).padStart(5, "0");
      await tx.execute(sql`INSERT INTO gradepath.other_income(id, school_id, campus_id, category_id, receipt_number, title, amount_kobo, method, reference, received_on, request_key, recorded_by, recorded_at)
        VALUES (${id}, ${schoolId}, ${campusId}, ${clean(input.categoryId, 64)}, ${receipt}, ${title}, ${amount}, ${method}, ${reference}, ${paidOn}, ${key}, ${user.id}, ${now()})`);
      await kit.audit(tx, schoolId, user, "income.record", id, { receipt, title, amount });
      return { receipt, amount };
    }, { duplicate: "That was already recorded.", missing: "Choose an income category." }));
  }

  /* ---------- statement and budgets ---------- */

  /* Money in and out between two days, by the day it moved. Row security limits a campus bursar to their campus. */
  async function totals(tx, from, to, campusId = "") {
    const at = column => sql`(${campusId} = '' OR ${column} = ${campusId})`;
    const fees = await one(tx, sql`SELECT coalesce(sum(p.amount_kobo), 0)::bigint AS n FROM gradepath.fee_payments p JOIN gradepath.invoices i ON i.id = p.invoice_id WHERE p.reversed_at IS NULL AND p.paid_on BETWEEN ${from} AND ${to} AND ${at(sql`i.campus_id`)}`);
    const refunds = await one(tx, sql`SELECT coalesce(sum(r.amount_kobo), 0)::bigint AS n FROM gradepath.finance_requests r WHERE r.kind = 'refund' AND r.status = 'approved' AND r.paid_on BETWEEN ${from} AND ${to} AND ${at(sql`r.campus_id`)}`);
    const other = await rows(tx, sql`SELECT c.id, c.name, sum(o.amount_kobo)::bigint AS n FROM gradepath.other_income o JOIN gradepath.finance_categories c ON c.id = o.category_id
      WHERE o.reversed_at IS NULL AND o.received_on BETWEEN ${from} AND ${to} AND ${at(sql`o.campus_id`)} GROUP BY c.id, c.name ORDER BY c.name`);
    const spent = await rows(tx, sql`SELECT c.id, c.name, sum(r.amount_kobo)::bigint AS n FROM gradepath.finance_requests r JOIN gradepath.finance_categories c ON c.id = r.category_id
      WHERE r.kind = 'expense' AND r.paid_at IS NOT NULL AND r.reversed_at IS NULL AND r.paid_on BETWEEN ${from} AND ${to} AND ${at(sql`r.campus_id`)} GROUP BY c.id, c.name ORDER BY c.name`);
    const list = part => part.map(c => ({ id: c.id, name: c.name, amount: num(c.n) })), sum = part => part.reduce((total, c) => total + c.amount, 0);
    const income = list(other), expenses = list(spent), feesIn = num(fees.n), refunded = num(refunds.n), totalIn = feesIn - refunded + sum(income), totalOut = sum(expenses);
    return { fees: feesIn, refunds: refunded, income, expenses, totalIn, totalOut, net: totalIn - totalOut };
  }
  const statement = (user, schoolId, query = {}) => run(user, schoolId, "finance.report", async (tx, roles, access) => {
    const to = day(query.to) || lagosDay(now()), from = day(query.from) || to.slice(0, 4) + "-01-01", campusId = clean(query.campusId, 64);
    if (from > to) throw new AppError(400, "The first day is after the last day.");
    if (campusId && !access.covers("finance.report", campusId, null)) throw new AppError(403, "You can only see your own campus.");
    const owed = await one(tx, sql`SELECT coalesce(sum(r.amount_kobo), 0)::bigint AS n FROM gradepath.finance_requests r WHERE r.kind = 'expense' AND r.status = 'approved' AND r.paid_at IS NULL AND (${campusId} = '' OR r.campus_id = ${campusId})`);
    const t = await totals(tx, from, to, campusId);
    // Salaries are for the whole school, and only for people who may see salaries. Everyone else is told they are missing.
    const salaries = campusId ? null : await salariesPaid(tx, access, from, to), paid = salaries ?? 0;
    return { from, to, wholeSchool: !campusId && access.wide("finance.report"), ...t, totalOut: t.totalOut + paid, net: t.net - paid, salaries, toPay: num(owed.n) };
  });
  const budgets = (user, schoolId) => run(user, schoolId, ["finance.budget", "finance.report"], async (tx, roles, access) => ({
    canSet: access.wide("finance.budget"),
    budgets: (await rows(tx, sql`SELECT id, name, starts_on::text AS starts_on, ends_on::text AS ends_on FROM gradepath.budgets WHERE status = 'active' ORDER BY starts_on DESC, name`)).map(b => ({ id: b.id, name: b.name, startsOn: b.starts_on, endsOn: b.ends_on }))
  }));
  const budget = (user, schoolId, id) => run(user, schoolId, ["finance.budget", "finance.report"], async (tx, roles, access) => {
    const b = await one(tx, sql`SELECT id, name, starts_on::text AS starts_on, ends_on::text AS ends_on FROM gradepath.budgets WHERE id = ${String(id)} AND status = 'active'`);
    if (!b) throw new AppError(404, "Budget not found.");
    if (!access.wide("finance.report")) throw new AppError(403, "Comparing a budget needs reports for the whole school.");
    const lines = await rows(tx, sql`SELECT c.id, c.kind, c.name, l.amount_kobo FROM gradepath.budget_lines l JOIN gradepath.finance_categories c ON c.id = l.category_id WHERE l.budget_id = ${b.id} ORDER BY c.kind DESC, c.name`);
    const real = await totals(tx, b.starts_on, b.ends_on), actual = new Map([...real.income, ...real.expenses].map(c => [c.id, c.amount]));
    const planned = lines.map(l => ({ categoryId: l.id, kind: l.kind, name: l.name, budget: num(l.amount_kobo), actual: actual.get(l.id) ?? 0 })), known = new Set(lines.map(l => l.id));
    // Money that moved in a category nobody budgeted for is shown too, against a budget of nothing.
    const extra = [["income", real.income], ["expense", real.expenses]].flatMap(([kind, list]) => list.filter(c => !known.has(c.id)).map(c => ({ categoryId: c.id, kind, name: c.name, budget: 0, actual: c.amount })));
    return { budget: { id: b.id, name: b.name, startsOn: b.starts_on, endsOn: b.ends_on }, lines: [...planned, ...extra], fees: real.fees - real.refunds };
  });
  async function saveBudget(user, schoolId, id, input = {}) {
    const name = text(input.name, 60), startsOn = day(input.startsOn, { required: true, name: "first day" }), endsOn = day(input.endsOn, { required: true, name: "last day" });
    const lines = (Array.isArray(input.lines) ? input.lines : []).slice(0, 100).filter(l => l?.amount).map(l => ({ categoryId: clean(l.categoryId, 64), amount: kobo(l.amount, "budget") }));
    if (name.length < 2) throw new AppError(400, "Name the budget, like 2026/2027.");
    if (!lines.length) throw new AppError(400, "Set an amount for at least one category.");
    if (new Set(lines.map(l => l.categoryId)).size !== lines.length) throw new AppError(400, "A category is there twice.");
    return run(user, schoolId, "finance.budget", (tx, roles, access) => kept(async () => {
      access.needWide("finance.budget");
      const key = id ? String(id) : newId(), planned = async () => { const b = await one(tx, sql`SELECT name, starts_on::text AS "startsOn", ends_on::text AS "endsOn", (SELECT coalesce(sum(amount_kobo), 0) FROM gradepath.budget_lines WHERE budget_id = b.id) AS total FROM gradepath.budgets b WHERE id = ${key}`); return b && { ...b, total: num(b.total) }; };
      const before = id ? await planned() : null;
      if (id) {
        if (!await one(tx, sql`UPDATE gradepath.budgets SET name = ${name}, starts_on = ${startsOn}, ends_on = ${endsOn}, updated_by = ${user.id}, updated_at = ${now()} WHERE id = ${key} AND status = 'active' RETURNING id`)) throw new AppError(404, "Budget not found.");
        await tx.execute(sql`DELETE FROM gradepath.budget_lines WHERE budget_id = ${key}`);
      } else await tx.execute(sql`INSERT INTO gradepath.budgets(id, school_id, name, starts_on, ends_on, updated_by, updated_at) VALUES (${key}, ${schoolId}, ${name}, ${startsOn}, ${endsOn}, ${user.id}, ${now()})`);
      await tx.execute(sql`INSERT INTO gradepath.budget_lines(school_id, budget_id, category_id, amount_kobo) VALUES ${sql.join(lines.map(l => sql`(${schoolId}, ${key}, ${l.categoryId}, ${l.amount})`), sql`, `)}`);
      await kit.audit(tx, schoolId, user, "budget.save", key, before ? { name, ...changes(before, await planned()) } : { name, total: lines.reduce((sum, l) => sum + l.amount, 0) });
      return { id: key };
    }));
  }

  return { ask, request, requests, pending, decide, cancel, markPaid, endScholarship, setup, addCategories, archiveCategory, saveVendor, income, addIncome, statement, budgets, budget, saveBudget };
}
