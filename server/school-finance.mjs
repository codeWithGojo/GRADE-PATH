// School fees: what a school charges its own students. Fee items per term and class, invoices, payments the school
// received outside GradePath (cash, transfer, POS), receipts, balances, reports and reconciliation against a bank list.
// Reversals, refunds, discounts, scholarships and expenses are asked for and approved in server/finance-office.mjs.
// GradePath never holds this money. Subscription billing for GradePath itself lives in server/org-billing.mjs.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { rows, one, num, text, inList, guarded, day, lagosDay, kobo, page } from "./school-kit.mjs";
import { KEPT, PLACED, PROGRAMME_THEN } from "./trends.mjs";

export const METHODS = ["cash", "transfer", "pos", "cheque", "other"];
const PAID = sql`coalesce((SELECT sum(gradepath.payment_kept(p.id, p.amount_kobo)) FROM gradepath.fee_payments p WHERE p.invoice_id = i.id AND p.reversed_at IS NULL), 0)::bigint`;

export function createSchoolFinance(kit, guardians, ask) {
  const { now, newId } = kit;
  const run = kit.withPermission;

  const INVOICES = sql`SELECT i.id, i.number, i.term_id, i.student_id, i.total_kobo, i.due_on::text AS due_on, i.status, i.void_reason, i.issued_at, ${PAID} AS paid_kobo,
      s.full_name, s.admission_no, c.name AS class_name, gradepath.term_name(t.school_id, t.number) AS term_name, a.name AS session_name
    FROM gradepath.invoices i JOIN gradepath.students s ON s.id = i.student_id JOIN gradepath.terms t ON t.id = i.term_id
    JOIN gradepath.academic_sessions a ON a.id = t.session_id LEFT JOIN gradepath.classes c ON c.id = i.class_id`;
  const invoice = i => {
    const total = num(i.total_kobo), paid = num(i.paid_kobo), today = lagosDay(now());
    return { id: i.id, number: i.number, studentId: i.student_id, fullName: i.full_name, admissionNo: i.admission_no, className: i.class_name || "",
      term: i.term_name + ", " + i.session_name, total, paid, balance: total - paid, dueOn: i.due_on, issuedAt: num(i.issued_at), voidReason: i.void_reason,
      status: i.status === "void" ? "void" : paid >= total ? "paid" : i.due_on && i.due_on < today ? "overdue" : paid ? "part-paid" : "unpaid" };
  };
  const PAYMENTS = sql`SELECT p.*, gradepath.payment_kept(p.id, p.amount_kobo) AS kept,
      (SELECT min(r.kind) FROM gradepath.finance_requests r WHERE r.payment_id = p.id AND r.status = 'pending') AS waiting, p.paid_on::text AS paid_day, s.full_name, i.number AS invoice_number FROM gradepath.fee_payments p
    JOIN gradepath.students s ON s.id = p.student_id JOIN gradepath.invoices i ON i.id = p.invoice_id`;
  const payment = p => ({ id: p.id, receipt: p.receipt_number, invoiceId: p.invoice_id, invoice: p.invoice_number, studentId: p.student_id, fullName: p.full_name, amount: num(p.amount_kobo),
    method: p.method, reference: p.reference, paidOn: p.paid_day, recordedAt: num(p.recorded_at), reversed: Boolean(p.reversed_at), reverseReason: p.reverse_reason, reconciled: Boolean(p.reconciled_at), refunded: num(p.amount_kobo) - num(p.kept), waiting: p.waiting || "" });

  /* ---------- fee structure ---------- */

  const items = (user, schoolId, { termId } = {}) => run(user, schoolId, ["finance.view", "finance.invoice"], async tx => {
    const term = await kit.needTerm(tx, termId);
    const list = await rows(tx, sql`SELECT f.id, f.name, f.amount_kobo, f.class_id, f.status, c.name AS class_name FROM gradepath.fee_items f LEFT JOIN gradepath.classes c ON c.id = f.class_id
      WHERE f.term_id = ${term.id} AND f.status = 'active' ORDER BY c.name NULLS FIRST, f.name`);
    return { termId: term.id, items: list.map(f => ({ id: f.id, name: f.name, amount: num(f.amount_kobo), classId: f.class_id, className: f.class_name || "Every class" })) };
  });

  async function addItem(user, schoolId, input = {}) {
    const name = text(input.name, 80), amount = kobo(input.amount, "fee");
    if (name.length < 2) throw new AppError(400, "Name the fee, like Tuition.");
    return run(user, schoolId, "finance.invoice", tx => guarded(async () => {
      const term = await kit.needTerm(tx, input.termId), id = newId();
      await tx.execute(sql`INSERT INTO gradepath.fee_items(id, school_id, term_id, class_id, name, amount_kobo, created_by, created_at)
        VALUES (${id}, ${schoolId}, ${term.id}, ${clean(input.classId, 64) || null}, ${name}, ${amount}, ${user.id}, ${now()})`);
      await kit.audit(tx, schoolId, user, "fee.create", id, { name, amount });
      return { item: { id, name, amount } };
    }, { missing: "Choose a class of this school." }));
  }

  const archiveItem = (user, schoolId, id) => run(user, schoolId, "finance.invoice", async tx => {
    const row = await one(tx, sql`UPDATE gradepath.fee_items SET status = 'archived' WHERE id = ${String(id)} AND status = 'active' RETURNING id`);
    if (!row) throw new AppError(404, "Fee not found.");
    await kit.audit(tx, schoolId, user, "fee.archive", row.id);
    return { archived: true }; // invoices already issued keep their own copy of the line
  });

  /* ---------- invoices ---------- */

  /* Bills a class (or some of its students) for the term. Students who already have an open invoice are skipped. */
  async function issue(user, schoolId, input = {}) {
    const dueOn = day(input.dueOn, { name: "due date" }), classId = clean(input.classId, 64);
    const only = Array.isArray(input.studentIds) ? [...new Set(input.studentIds.map(String))].slice(0, 500) : null;
    const discount = input.discount ? { name: text(input.discountName, 80) || "Discount", amount: kobo(input.discount, "discount") } : null;
    if (discount && only?.length !== 1) throw new AppError(400, "Choose one student to give a discount.");
    const result = await run(user, schoolId, "finance.invoice", tx => guarded(async () => {
      const term = await kit.needTerm(tx, input.termId);
      const lines = await rows(tx, sql`SELECT id, name, amount_kobo FROM gradepath.fee_items WHERE term_id = ${term.id} AND status = 'active' AND (class_id IS NULL OR class_id = ${classId}) ORDER BY name`);
      if (!lines.length) throw new AppError(400, "Add fees for this class and term first.");
      const members = (await rows(tx, sql`SELECT s.id FROM gradepath.enrolments e JOIN gradepath.students s ON s.id = e.student_id WHERE e.class_id = ${classId} AND e.session_id = ${term.session_id}
        AND s.status = 'active' AND NOT EXISTS (SELECT 1 FROM gradepath.invoices i WHERE i.student_id = s.id AND i.term_id = ${term.id} AND i.status = 'open') ORDER BY s.full_name`)).map(r => r.id);
      const students = only ? members.filter(id => only.includes(id)) : members;
      if (!students.length) throw new AppError(409, "There's nobody left to bill in this class for this term.");
      const fees = lines.reduce((sum, line) => sum + num(line.amount_kobo), 0);
      const awards = await rows(tx, sql`SELECT id, student_id, title, percent, amount_kobo FROM gradepath.finance_requests WHERE kind = 'scholarship' AND status = 'approved' AND ended_at IS NULL
        AND student_id IN (${inList(students)}) ORDER BY decided_at, number, id`);
      let billed = 0;
      const year = lagosDay(now()).slice(0, 4), first = num(await kit.nextNumber(tx, schoolId, "invoice", students.length)) - students.length + 1, at = now();
      const bills = students.map((studentId, i) => {
        const off = []; let total = fees;
        for (const a of awards.filter(a => a.student_id === studentId)) {
          const amount = Math.min(total, a.percent ? Math.round(fees * a.percent / 100) : num(a.amount_kobo));
          if (amount > 0) { off.push({ id: a.id, name: a.title, amount }); total -= amount; }
        }
        if (discount && discount.amount > total) throw new AppError(400, "The discount is more than the fees.");
        billed += total;
        return { id: newId(), number: "INV-" + year + "-" + String(first + i).padStart(5, "0"), studentId, total, off };
      });
      // A hundred bills at a time: a big school is billed in a few writes instead of thousands.
      for (let i = 0; i < bills.length; i += 100) {
        const some = bills.slice(i, i + 100);
        await tx.execute(sql`INSERT INTO gradepath.invoices(id, school_id, number, term_id, student_id, class_id, total_kobo, due_on, issued_by, issued_at)
          VALUES ${sql.join(some.map(b => sql`(${b.id}, ${schoolId}, ${b.number}, ${term.id}, ${b.studentId}, ${classId}, ${b.total}, ${dueOn}, ${user.id}, ${at})`), sql`, `)}`);
        // Fees first: the database checks a scholarship against the fees already on the bill.
        for (const values of [some.flatMap(b => lines.map(l => sql`(${newId()}, ${schoolId}, ${b.id}, ${l.id}, ${l.name}, ${num(l.amount_kobo)}, ${null})`)), some.flatMap(b => b.off.map(o => sql`(${newId()}, ${schoolId}, ${b.id}, ${null}, ${o.name}, ${-o.amount}, ${o.id})`))])
          for (let n = 0; n < values.length; n += 5000) await tx.execute(sql`INSERT INTO gradepath.invoice_lines(id, school_id, invoice_id, fee_item_id, name, amount_kobo, request_id) VALUES ${sql.join(values.slice(n, n + 5000), sql`, `)}`);
      }
      const discountId = discount && await ask(tx, schoolId, user, { kind: "discount", title: discount.name, reason: "Asked for when the invoice was issued.", amount: discount.amount, invoiceId: bills[0].id });
      const { created } = await guardians.notifyGuardiansOf(tx, schoolId, students, { kind: "fees", title: t => "School fees for " + t.full_name.split(/\s+/)[0],
        body: () => term.name + " fees are ready to view." + (dueOn ? " Due by " + dueOn + "." : ""), ref: t => "invoice:" + term.id + ":" + t.student_id });
      await kit.audit(tx, schoolId, user, "invoice.issue", classId, { count: students.length, total: billed });
      return { issued: students.length, total: billed, notified: created, ...(discount && { discountWaiting: true, discountId }) };
    }, { missing: "Choose a class of this school.", duplicate: "Someone else billed this class just now. Refresh." }));
    if (result.notified) await guardians.deliverPending({ limit: 100 });
    return result;
  }

  const invoices = (user, schoolId, query = {}) => run(user, schoolId, "finance.view", async tx => {
    const { limit, offset } = page(query), term = await kit.needTerm(tx, query.termId);
    const classId = clean(query.classId, 64), wanted = clean(query.status, 20);
    const search = "%" + clean(query.q, 60).toLowerCase().replace(/[%_\\]/g, "") + "%";
    const base = sql`SELECT x.*, count(*) OVER()::int AS found FROM (${INVOICES} WHERE i.school_id = ${schoolId} AND i.term_id = ${term.id} AND (${classId} = '' OR i.class_id = ${classId})) x
      WHERE (lower(x.full_name) LIKE ${search} OR lower(x.number) LIKE ${search} OR lower(x.admission_no) LIKE ${search}) AND CASE ${wanted}
        WHEN 'owing' THEN x.status = 'open' AND x.paid_kobo < x.total_kobo WHEN 'overdue' THEN x.status = 'open' AND x.paid_kobo < x.total_kobo AND x.due_on < ${lagosDay(now())}
        WHEN 'paid' THEN x.status = 'open' AND x.paid_kobo >= x.total_kobo WHEN 'void' THEN x.status = 'void' ELSE true END
      ORDER BY x.full_name, x.id LIMIT ${limit} OFFSET ${offset}`;
    const list = await rows(tx, base);
    return { invoices: list.map(invoice), total: list[0]?.found ?? 0 };
  });

  async function detail(tx, id) {
    const row = await one(tx, sql`${INVOICES} WHERE i.id = ${String(id)} AND i.school_id = gradepath.tenant_school()`);
    if (!row) throw new AppError(404, "Invoice not found.");
    const lines = await rows(tx, sql`SELECT name, amount_kobo FROM gradepath.invoice_lines WHERE invoice_id = ${row.id} ORDER BY amount_kobo DESC, name`);
    const paid = await rows(tx, sql`${PAYMENTS} WHERE p.invoice_id = ${row.id} ORDER BY p.recorded_at`);
    const school = await one(tx, sql`SELECT name FROM gradepath.schools WHERE id = gradepath.tenant_school()`);
    return { school: school.name, invoice: invoice(row), lines: lines.map(l => ({ name: l.name, amount: num(l.amount_kobo) })), payments: paid.map(payment) };
  }
  const getInvoice = (user, schoolId, id) => run(user, schoolId, "finance.view", tx => detail(tx, id));

  async function voidInvoice(user, schoolId, id, input = {}) {
    const reason = clean(input.reason, 200);
    if (reason.length < 3) throw new AppError(400, "Say why this invoice is being cancelled.");
    return run(user, schoolId, "finance.invoice", async tx => {
      const row = await one(tx, sql`SELECT id, status FROM gradepath.invoices WHERE id = ${String(id)} AND school_id = ${schoolId} FOR UPDATE`);
      if (!row) throw new AppError(404, "Invoice not found.");
      if (row.status === "void") throw new AppError(409, "This invoice is already cancelled.");
      if (await one(tx, sql`SELECT 1 AS paid FROM gradepath.fee_payments WHERE invoice_id = ${row.id} AND reversed_at IS NULL LIMIT 1`)) throw new AppError(409, "This invoice has payments. Ask for them to be reversed first.");
      await tx.execute(sql`UPDATE gradepath.invoices SET status = 'void', void_reason = ${reason}, voided_by = ${user.id}, voided_at = ${now()} WHERE id = ${row.id}`);
      await kit.audit(tx, schoolId, user, "invoice.void", row.id, { reason });
      return detail(tx, row.id);
    });
  }

  /* ---------- payments ---------- */

  /* requestKey comes from the browser once per form, so pressing Save twice records one payment. */
  async function pay(user, schoolId, invoiceId, input = {}) {
    const amount = kobo(input.amount, "amount paid"), paidOn = day(input.paidOn, { name: "payment date" }) || lagosDay(now());
    const reference = text(input.reference, 80), key = clean(input.requestKey, 80);
    if (!METHODS.includes(input.method)) throw new AppError(400, "Choose how it was paid.");
    if (paidOn > lagosDay(now())) throw new AppError(400, "The payment date is in the future.");
    if (["transfer", "pos", "cheque"].includes(input.method) && reference.length < 3) throw new AppError(400, "Enter the bank, POS or cheque reference.");
    if (!/^[\w-]{8,80}$/.test(key)) throw new AppError(400, "Refresh the page and try again.");
    const result = await run(user, schoolId, "finance.record", tx => guarded(async () => {
      const row = await one(tx, sql`SELECT id, student_id, status, total_kobo FROM gradepath.invoices WHERE id = ${String(invoiceId)} AND school_id = ${schoolId} FOR UPDATE`);
      if (!row) throw new AppError(404, "Invoice not found.");
      const repeat = await one(tx, sql`${PAYMENTS} WHERE p.school_id = ${schoolId} AND p.request_key = ${key}`);
      if (repeat) {
        if (repeat.invoice_id !== row.id || num(repeat.amount_kobo) !== amount) throw new AppError(409, "Refresh the page and try again.");
        return { payment: payment(repeat), repeated: true };
      }
      if (row.status !== "open") throw new AppError(409, "This invoice was cancelled.");
      const paid = num((await one(tx, sql`SELECT coalesce(sum(gradepath.payment_kept(id, amount_kobo)), 0)::bigint AS n FROM gradepath.fee_payments WHERE invoice_id = ${row.id} AND reversed_at IS NULL`)).n);
      const left = num(row.total_kobo) - paid;
      if (amount > left) throw new AppError(400, "That's more than the balance of ₦" + (left / 100).toLocaleString("en-NG") + ".");
      const id = newId(), receipt = "RCT-" + lagosDay(now()).slice(0, 4) + "-" + String(await kit.nextNumber(tx, schoolId, "receipt")).padStart(5, "0");
      await tx.execute(sql`INSERT INTO gradepath.fee_payments(id, school_id, invoice_id, student_id, receipt_number, amount_kobo, method, reference, paid_on, request_key, recorded_by, recorded_at)
        VALUES (${id}, ${schoolId}, ${row.id}, ${row.student_id}, ${receipt}, ${amount}, ${input.method}, ${reference}, ${paidOn}, ${key}, ${user.id}, ${now()})`);
      const { created } = await guardians.notifyGuardiansOf(tx, schoolId, [row.student_id], { kind: "fees", title: t => "Payment received for " + t.full_name.split(/\s+/)[0],
        body: () => "Receipt " + receipt + " is ready to view.", ref: t => "receipt:" + id + ":" + t.student_id });
      await kit.audit(tx, schoolId, user, "payment.record", id, { receipt, amount, method: input.method });
      return { payment: payment(await one(tx, sql`${PAYMENTS} WHERE p.id = ${id}`)), balance: left - amount, notified: created };
    }, { rules: { fee_payments_reference: "That payment reference is already recorded." } }));
    if (result.notified) await guardians.deliverPending({ limit: 100 });
    return result;
  }

  const payments = (user, schoolId, query = {}) => run(user, schoolId, "finance.view", async tx => {
    const { limit, offset } = page(query), from = day(query.from) || "1970-01-01", to = day(query.to) || "9999-12-31";
    const list = await rows(tx, sql`${PAYMENTS} WHERE p.school_id = ${schoolId} AND p.paid_on BETWEEN ${from} AND ${to} AND (${query.unreconciled === "1"} = false OR (p.reconciled_at IS NULL AND p.reversed_at IS NULL))
      ORDER BY p.paid_on DESC, p.recorded_at DESC, p.id LIMIT ${limit} OFFSET ${offset}`);
    return { payments: list.map(payment) };
  });

  /* Term totals come only from issued invoices and payments that were not reversed. */
  const report = (user, schoolId, { termId } = {}) => run(user, schoolId, "finance.report", async tx => {
    const term = await kit.needTerm(tx, termId), today = lagosDay(now());
    const byClass = await rows(tx, sql`SELECT coalesce(c.name, 'No class') AS class_name, coalesce(k.name, '') AS campus, count(*)::int AS invoices, sum(i.total_kobo)::bigint AS billed, sum(${PAID})::bigint AS paid,
        sum(CASE WHEN i.due_on < ${today} THEN i.total_kobo - ${PAID} ELSE 0 END)::bigint AS overdue
      FROM gradepath.invoices i LEFT JOIN gradepath.classes c ON c.id = i.class_id LEFT JOIN gradepath.campuses k ON k.id = i.campus_id WHERE i.term_id = ${term.id} AND i.status = 'open' GROUP BY c.id, c.name, k.id, k.name ORDER BY c.name, k.name`);
    const byMethod = await rows(tx, sql`SELECT p.method, count(*)::int AS n, sum(gradepath.payment_kept(p.id, p.amount_kobo))::bigint AS total, sum(p.amount_kobo) FILTER (WHERE p.reconciled_at IS NOT NULL)::bigint AS reconciled
      FROM gradepath.fee_payments p JOIN gradepath.invoices i ON i.id = p.invoice_id WHERE i.term_id = ${term.id} AND p.reversed_at IS NULL GROUP BY p.method ORDER BY p.method`);
    // By programme only where the school runs programmes; everyone else gets an empty list.
    const programmes = await one(tx, sql`SELECT 1 AS ok FROM gradepath.programmes WHERE school_id = ${schoolId} AND NOT 'programmes' = ANY (gradepath.tenant_modules_off()) LIMIT 1`)
      ? await rows(tx, sql`${PLACED} SELECT pg.id, max(pg.name) AS name, count(*)::int AS invoices, sum(i.total_kobo)::bigint AS billed, coalesce(sum(paid.kept), 0)::bigint AS paid
        FROM gradepath.invoices i ${KEPT} ${PROGRAMME_THEN} WHERE i.term_id = ${term.id} AND i.status = 'open' GROUP BY pg.id ORDER BY pg.id IS NULL, name`) : [];
    const sum = key => byClass.reduce((total, row) => total + num(row[key]), 0);
    return { term: term.name + ", " + term.session_name, billed: sum("billed"), paid: sum("paid"), outstanding: sum("billed") - sum("paid"), overdue: sum("overdue"),
      classes: byClass.map(c => ({ className: c.class_name, campus: c.campus, invoices: c.invoices, billed: num(c.billed), paid: num(c.paid), outstanding: num(c.billed) - num(c.paid) })),
      programmes: programmes.map(p => ({ name: p.name || "No programme", invoices: p.invoices, billed: num(p.billed), paid: num(p.paid), outstanding: num(p.billed) - num(p.paid) })),
      methods: byMethod.map(m => ({ method: m.method, count: m.n, total: num(m.total), reconciled: num(m.reconciled) || 0 })) };
  });

  /* Ticks off payments that appear on the school's bank or POS statement: same reference and same amount. */
  async function reconcile(user, schoolId, input = {}) {
    const lines = (Array.isArray(input.lines) ? input.lines : []).slice(0, 1000).map(l => ({ reference: text(l?.reference, 80), amount: l?.amount }));
    if (!lines.length) throw new AppError(400, "Paste at least one line from the statement.");
    return run(user, schoolId, "finance.record", async tx => {
      const wanted = lines.filter(l => l.reference), out = { matched: [], different: [], unknown: [] };
      const found = wanted.length ? await rows(tx, sql`SELECT id, receipt_number, reference, amount_kobo, reconciled_at FROM gradepath.fee_payments
        WHERE school_id = ${schoolId} AND reversed_at IS NULL AND lower(reference) IN (${inList([...new Set(wanted.map(l => l.reference.toLowerCase()))])})`) : [];
      for (const line of lines) {
        const amount = kobo(line.amount, "statement amount");
        const same = found.filter(p => p.reference.toLowerCase() === line.reference.toLowerCase());
        const match = same.find(p => num(p.amount_kobo) === amount);
        if (match) out.matched.push({ receipt: match.receipt_number, reference: line.reference, amount, id: match.id });
        else if (same.length) out.different.push({ receipt: same[0].receipt_number, reference: line.reference, statement: amount, recorded: num(same[0].amount_kobo) });
        else out.unknown.push({ reference: line.reference, amount });
      }
      const ids = [...new Set(out.matched.map(m => m.id))];
      if (ids.length) await tx.execute(sql`UPDATE gradepath.fee_payments SET reconciled_at = ${now()}, reconciled_by = ${user.id} WHERE reconciled_at IS NULL AND id IN (${inList(ids)})`);
      await kit.audit(tx, schoolId, user, "payments.reconcile", "", { matched: ids.length, different: out.different.length, unknown: out.unknown.length });
      return { ...out, matched: out.matched.map(({ id, ...rest }) => rest) };
    });
  }

  /* ---------- student and parent side: row-level security limits these to the linked student ---------- */

  async function forStudent(tx, studentId, { most = 20 } = {}) {
    const list = await rows(tx, sql`${INVOICES} WHERE i.student_id = ${studentId} AND i.status = 'open' ORDER BY i.issued_at DESC, i.number DESC LIMIT ${most}`);
    const out = [];
    for (const row of list) {
      const { invoice: one, lines, payments: paid } = await detail(tx, row.id);
      out.push({ ...one, lines, payments: paid.filter(p => !p.reversed).map(({ receipt, amount, method, paidOn }) => ({ receipt, amount, method, paidOn })) });
    }
    return { invoices: out, balance: out.reduce((sum, i) => sum + i.balance, 0) };
  }

  return { items, addItem, archiveItem, issue, invoices, getInvoice, voidInvoice, pay, payments, report, reconcile, forStudent };
}
