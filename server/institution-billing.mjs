// GradePath's billing of schools, organisations and CBT centres: plans, trials, invoices, Paystack payment, receipts,
// grace, renewal, plan changes, refunds, usage limits and the owner's revenue view. Student Plus stays in billing.mjs.
//
// Rules: a plan starts only after this server has verified the charge with Paystack. A browser result is never enough.
// Every invoice has one reference, so a repeated webhook, reload or double click records one payment.
// Renewal is a new invoice the customer pays. Cards are not stored or charged automatically.
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { rows, one, num, kobo, page } from "./school-kit.mjs";

const DAY = 86_400_000;
export const QUOTAS = {
  school: { students: "Active students", staff: "Teachers and staff", storage: "File storage (MB)", devices: "School Boxes", attempts: "CBT results this month" },
  organisation: { campuses: "Campuses", students: "Active students, all campuses", staff: "Teachers and staff, all campuses", storage: "File storage, all campuses (MB)" },
  centre: { labs: "Laboratories", devices: "Computers", exams: "Exams created this month", attempts: "CBT attempts this month" }
};
const OWNER = { school: "school_id", organisation: "organisation_id", centre: "centre_id" };
const naira = value => "₦" + (value / 100).toLocaleString("en-NG");

/* End of one paid period. Months keep the day of the month, or use the month's last day. */
export function periodEnd(start, interval) {
  if (interval === "weekly") return start + 7 * DAY;
  const d = new Date(start), months = interval === "annual" ? 12 : 1;
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months + 1, 0)).getUTCDate();
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, Math.min(d.getUTCDate(), last), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds());
}

/* What an account has right now. Pure, so every edge is testable. */
export function standing({ subscription = null, suspendedAt = null, now, graceDays = 3 }) {
  if (suspendedAt) return { state: "suspended", active: false, graceUntil: null };
  if (!subscription) return { state: "free", active: false, graceUntil: null };
  const { periodEnd: end, trial, cancelAtEnd, endedAt } = subscription;
  if (endedAt) return { state: "ended", active: false, graceUntil: null };
  if (now < end) return { state: trial ? "trial" : cancelAtEnd ? "cancelling" : "active", active: true, graceUntil: null };
  const graceUntil = end + graceDays * DAY;
  if (!trial && !cancelAtEnd && now < graceUntil) return { state: "grace", active: true, graceUntil };
  return { state: "expired", active: false, graceUntil: null };
}

export function createInstitutionBilling(tenancy, payment, fetcher, { mailer = null, now = () => Date.now(), newId = () => randomUUID() } = {}) {
  const { key, mode = "test", graceDays = 3 } = payment;
  // Same live-money switch as the student plans: live mode also needs GRADEPATH_ENABLE_LIVE_PAYMENTS=true (config.mjs).
  const enabled = Boolean(payment.institutions ?? payment.enabled);
  const platform = work => tenancy.withContext({ platform: true }, work);

  /* Runs `work` with platform rights inside the caller's transaction, then puts the caller's rights back. Only used for
     counting and reading plans; ids come from the server. A thrown error rolls the whole transaction back. */
  async function elevated(tx, work) {
    const before = await one(tx, sql`SELECT coalesce(current_setting('app.platform', true), '') AS value`);
    await tx.execute(sql`SELECT set_config('app.platform', 'on', true)`);
    const result = await work();
    await tx.execute(sql`SELECT set_config('app.platform', ${before.value}, true)`);
    return result;
  }

  /* ---------- who may see and pay ---------- */

  async function mayManage(user, category, ownerId) {
    const checks = {
      school: () => tenancy.inSchool(user.id, ownerId, ["owner", "admin"], () => true),
      centre: () => tenancy.withContext({ userId: user.id, centreId: ownerId }, tx => one(tx, sql`SELECT 1 AS ok FROM gradepath.centre_members WHERE centre_id = ${ownerId} AND user_id = ${user.id} AND status = 'active' AND role = 'owner'`)),
      organisation: () => tenancy.withContext({ userId: user.id, orgId: ownerId }, tx => one(tx, sql`SELECT 1 AS ok FROM gradepath.organisation_members WHERE organisation_id = ${ownerId} AND user_id = ${user.id} AND status = 'active' AND role IN ('owner', 'admin')`))
    };
    if (!Object.hasOwn(checks, category)) throw new AppError(404, "Page not found.");
    if (!await checks[category]()) throw new AppError(403, "Only an owner or admin can manage this plan.");
  }

  async function account(tx, category, ownerId, create = false) {
    const column = sql.raw(OWNER[category]);
    if (create) await tx.execute(sql`INSERT INTO gradepath.billing_accounts(id, category, ${column}, created_at) VALUES (${newId()}, ${category}, ${ownerId}, ${now()}) ON CONFLICT DO NOTHING`);
    return one(tx, sql`SELECT * FROM gradepath.billing_accounts WHERE ${column} = ${ownerId} ${create ? sql`FOR UPDATE` : sql``}`);
  }
  const planRow = (tx, code) => one(tx, sql`SELECT * FROM gradepath.billing_plans WHERE code = ${clean(code, 40)}`);
  const planView = p => p && ({ code: p.code, category: p.category, name: p.name, description: p.description, interval: p.interval, amount: num(p.amount_kobo), trialDays: p.trial_days, limits: p.limits, onSale: p.on_sale });
  async function subscription(tx, accountId) {
    const s = accountId && await one(tx, sql`SELECT * FROM gradepath.billing_subscriptions WHERE account_id = ${accountId}`);
    return s ? { plan: s.plan_code, trial: s.trial, startedAt: num(s.started_at), periodStart: num(s.period_start), periodEnd: num(s.period_end), paid: num(s.paid_kobo), cancelAtEnd: s.cancel_at_end, nextPlan: s.next_plan_code, endedAt: num(s.ended_at) } : null;
  }

  /* ---------- limits (the one place that decides what a customer may add) ---------- */

  const monthStart = () => { const d = new Date(now()); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); };
  async function used(tx, category, ownerId, quota) {
    const campus = sql`IN (SELECT school_id FROM gradepath.organisation_schools WHERE organisation_id = ${ownerId} AND status = 'active')`;
    const mine = sql`= ${ownerId}`, schools = category === "organisation" ? campus : mine;
    const query = {
      "school.students": () => sql`SELECT count(*) AS n FROM gradepath.students WHERE school_id ${schools} AND status = 'active'`,
      "school.staff": () => sql`SELECT count(DISTINCT (school_id, user_id)) AS n FROM gradepath.school_memberships WHERE school_id ${schools} AND status = 'active' AND role IN ('owner', 'admin', 'teacher')`,
      "school.storage": () => sql`SELECT ceil(coalesce(sum(size), 0) / 1048576.0) AS n FROM gradepath.school_files WHERE school_id ${schools}`,
      "school.devices": () => sql`SELECT count(*) AS n FROM gradepath.school_devices WHERE school_id ${schools} AND status IN ('pending', 'active')`,
      "school.attempts": () => sql`SELECT count(*) AS n FROM gradepath.exam_results r JOIN gradepath.sync_batches b ON b.id = r.batch_id WHERE r.school_id ${schools} AND b.received_at >= ${monthStart()}`,
      "organisation.campuses": () => sql`SELECT count(*) AS n FROM gradepath.organisation_schools WHERE organisation_id = ${ownerId} AND status = 'active'`,
      "centre.labs": () => sql`SELECT count(*) AS n FROM gradepath.centre_labs WHERE centre_id = ${ownerId} AND status <> 'closed'`,
      "centre.devices": () => sql`SELECT count(*) AS n FROM gradepath.centre_devices WHERE centre_id = ${ownerId} AND status <> 'retired'`,
      "centre.exams": () => sql`SELECT count(*) AS n FROM gradepath.centre_exams WHERE centre_id = ${ownerId} AND created_at >= ${monthStart()}`,
      "centre.attempts": () => sql`SELECT count(*) AS n FROM gradepath.centre_attempts WHERE centre_id = ${ownerId} AND started_at >= ${monthStart()}`
    }[(category === "organisation" && quota !== "campuses" ? "school" : category) + "." + quota];
    return num((await one(tx, query())).n);
  }

  /* The plan in force: the customer's own while active, otherwise the free plan. */
  async function planInForce(tx, category, ownerId) {
    const acc = await account(tx, category, ownerId), sub = await subscription(tx, acc?.id);
    const status = standing({ subscription: sub, suspendedAt: num(acc?.suspended_at), now: now(), graceDays });
    const plan = status.active ? await planRow(tx, sub.plan) : await one(tx, sql`SELECT * FROM gradepath.billing_plans WHERE category = ${category} AND interval = 'free'`);
    return { acc, sub, status, plan };
  }

  async function check(tx, category, ownerId, quota, amount = 1) {
    return elevated(tx, async () => {
      // A campus of an organisation with an active plan uses the organisation's shared limits.
      let scope = { category, ownerId }, force = null;
      if (category === "school") {
        const link = await one(tx, sql`SELECT organisation_id FROM gradepath.organisation_schools WHERE school_id = ${ownerId} AND status = 'active'`);
        const org = link && await planInForce(tx, "organisation", link.organisation_id);
        if (org?.status.active && Object.hasOwn(QUOTAS.organisation, quota)) { scope = { category: "organisation", ownerId: link.organisation_id }; force = org; }
      }
      force ||= await planInForce(tx, category, ownerId);
      if (force.status.state === "suspended") throw new AppError(402, "This account's plan is suspended. Contact GradePath.");
      const limit = force.plan?.limits?.[quota];
      if (!Number.isFinite(limit)) return { limit: null };
      // Two people adding at once are counted one after the other.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${"quota:" + quota + ":" + scope.ownerId}, 0))`);
      const count = await used(tx, scope.category, scope.ownerId, quota);
      if (count + amount > limit) throw new AppError(402, "Your " + force.plan.name + " plan allows " + limit.toLocaleString("en-NG") + " " + QUOTAS[scope.category][quota].toLowerCase() + ", and " + count.toLocaleString("en-NG") + (count === 1 ? " is" : " are") + " in use. Upgrade the plan to add more.");
      return { limit, used: count };
    });
  }
  /* Until when a school (or its organisation) may show its own logo on School Box: the end of the paid or trial period plus
     any grace. null without an active plan. */
  async function brandingUntil(tx, schoolId) {
    return elevated(tx, async () => {
      const link = await one(tx, sql`SELECT organisation_id FROM gradepath.organisation_schools WHERE school_id = ${schoolId} AND status = 'active'`);
      const plans = [await planInForce(tx, "school", schoolId), link && await planInForce(tx, "organisation", link.organisation_id)];
      if (plans[0].status.state === "suspended") return null;
      const ends = plans.filter(p => p?.status.active).map(({ sub }) => sub.periodEnd + (sub.trial || sub.cancelAtEnd ? 0 : graceDays * DAY));
      return ends.length ? Math.max(...ends) : null;
    });
  }
  const limits = { brandingUntil, check: (tx, schoolId, quota, amount) => check(tx, "school", schoolId, quota, amount), checkCentre: (tx, centreId, quota, amount) => check(tx, "centre", centreId, quota, amount), checkOrganisation: (tx, orgId, quota, amount) => check(tx, "organisation", orgId, quota, amount) };

  /* ---------- customer view ---------- */

  const invoiceView = i => ({ id: i.id, number: i.number, plan: i.plan_name ?? i.plan_code, purpose: i.purpose, price: num(i.price_kobo), credit: num(i.credit_kobo), amount: num(i.amount_kobo), status: i.status, reference: i.reference, test: i.mode === "test",
    createdAt: num(i.created_at), paidAt: num(i.paid_at), periodStart: num(i.period_start), periodEnd: num(i.period_end), canPay: i.status === "open" && Boolean(i.checkout_url), receipt: i.receipt_number ?? null, refunded: num(i.refunded_kobo) ?? 0 });
  const INVOICES = sql`SELECT i.*, p.name AS plan_name, r.receipt_number, r.refunded_kobo FROM gradepath.billing_invoices i JOIN gradepath.billing_plans p ON p.code = i.plan_code LEFT JOIN gradepath.billing_payments r ON r.invoice_id = i.id`;

  async function overview(user, category, ownerId) {
    await mayManage(user, category, ownerId);
    return platform(async tx => {
      const { acc, sub, status, plan } = await planInForce(tx, category, ownerId);
      const usage = [];
      for (const [quota, label] of Object.entries(QUOTAS[category])) usage.push({ quota, label, used: await used(tx, category, ownerId, quota), limit: Number.isFinite(plan?.limits?.[quota]) ? plan.limits[quota] : null });
      return { enabled, test: mode === "test", category, state: status.state, graceUntil: status.graceUntil, suspendReason: acc?.suspend_reason || "", plan: planView(plan), subscription: sub, trialUsed: Boolean(acc?.trial_used_at), usage,
        plans: (await rows(tx, sql`SELECT * FROM gradepath.billing_plans WHERE category = ${category} AND on_sale ORDER BY sort, amount_kobo`)).map(planView),
        invoices: acc ? (await rows(tx, sql`${INVOICES} WHERE i.account_id = ${acc.id} ORDER BY i.created_at DESC LIMIT 50`)).map(invoiceView) : [] };
    });
  }

  async function startTrial(user, category, ownerId, input = {}) {
    await mayManage(user, category, ownerId);
    return platform(async tx => {
      const acc = await account(tx, category, ownerId, true), plan = await planRow(tx, input.plan);
      if (!plan?.on_sale || plan.category !== category || !plan.trial_days) throw new AppError(400, "That plan has no free trial.");
      if (acc.suspended_at) throw new AppError(403, "This account is suspended. Contact GradePath.");
      if (acc.trial_used_at || await subscription(tx, acc.id)) throw new AppError(409, "This account has already had a plan or trial.");
      const end = now() + plan.trial_days * DAY;
      await tx.execute(sql`INSERT INTO gradepath.billing_subscriptions(account_id, plan_code, trial, started_at, period_start, period_end, updated_at) VALUES (${acc.id}, ${plan.code}, true, ${now()}, ${now()}, ${end}, ${now()})`);
      await tx.execute(sql`UPDATE gradepath.billing_accounts SET trial_used_at = ${now()} WHERE id = ${acc.id}`);
      await log(tx, acc, user, "billing.trial", { plan: plan.code });
      return { state: "trial", periodEnd: end };
    });
  }

  const log = (tx, acc, user, action, detail = {}) => tx.execute(sql`INSERT INTO gradepath.audit_log(id, school_id, centre_id, organisation_id, actor_id, action, target, detail, at)
    VALUES (${newId()}, ${acc.school_id}, ${acc.centre_id}, ${acc.organisation_id}, ${user?.id ?? null}, ${action}, ${acc.id}, ${JSON.stringify(detail)}, ${now()})`);

  /* ---------- Paystack ---------- */

  async function api(path, body) {
    if (!enabled) throw new AppError(503, "Payments aren't switched on yet. Contact GradePath to pay for a plan.");
    let response, payload;
    try {
      response = await fetcher("https://api.paystack.co" + path, { method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(12_000) });
      payload = await response.json();
    } catch { throw new AppError(502, "Paystack did not respond. Try again."); }
    if (!response.ok || payload?.status !== true) throw new AppError(502, "Paystack could not complete this request. Try again.");
    return payload.data;
  }
  function checkoutUrl(value) {
    try { const url = new URL(value); if (url.protocol === "https:" && url.hostname === "checkout.paystack.com" && !url.username && !url.password) return url.href; } catch { /* refused below */ }
    throw new AppError(502, "Paystack did not return a usable payment page.");
  }

  /* Opens a payment page for a new plan, a renewal or an upgrade. An unpaid invoice for the same thing is reused. */
  async function checkout(user, category, ownerId, input = {}, origin) {
    await mayManage(user, category, ownerId);
    if (!enabled) await api("/");
    const invoice = await platform(async tx => {
      const acc = await account(tx, category, ownerId, true), plan = await planRow(tx, input.plan);
      if (acc.suspended_at) throw new AppError(403, "This account is suspended. Contact GradePath.");
      if (!plan?.on_sale || plan.category !== category || !plan.amount_kobo) throw new AppError(400, "That plan isn't on sale.");
      const sub = await subscription(tx, acc.id), status = standing({ subscription: sub, now: now(), graceDays });
      const price = num(plan.amount_kobo);
      let purpose = "new", credit = 0;
      if (status.active && !sub.trial) {
        if (sub.plan === plan.code) {
          if (sub.periodEnd - now() > 14 * DAY) throw new AppError(409, "You can renew from 14 days before the plan ends.");
          purpose = "renewal";
        } else {
          // Unused time on the current plan counts towards the new one.
          if (now() < sub.periodEnd) credit = Math.floor(sub.paid * (sub.periodEnd - now()) / (sub.periodEnd - sub.periodStart));
          if (credit >= price) throw new AppError(409, "This plan costs less than the time you have left. Choose it as your next plan instead.");
          purpose = "upgrade";
        }
      }
      const open = await one(tx, sql`SELECT * FROM gradepath.billing_invoices WHERE account_id = ${acc.id} AND status = 'open'`);
      if (open) {
        if (open.plan_code === plan.code && open.purpose === purpose && num(open.price_kobo) === price && open.mode === mode && now() - num(open.created_at) < DAY) return open;
        // Never drop an invoice that may just have been paid: settle its real state with Paystack first.
        return { ...open, settleFirst: true };
      }
      const id = newId(), number = "GP-" + new Date(now()).getUTCFullYear() + "-" + String(num((await one(tx, sql`SELECT nextval('gradepath.billing_number_seq') AS n`)).n)).padStart(5, "0");
      await tx.execute(sql`INSERT INTO gradepath.billing_invoices(id, account_id, number, plan_code, purpose, price_kobo, credit_kobo, amount_kobo, reference, mode, created_by, created_at)
        VALUES (${id}, ${acc.id}, ${number}, ${plan.code}, ${purpose}, ${price}, ${credit}, ${price - credit}, ${"gpi-" + randomUUID()}, ${mode}, ${user.id}, ${now()})`);
      await log(tx, acc, user, "billing.invoice", { number, plan: plan.code, purpose });
      return one(tx, sql`SELECT * FROM gradepath.billing_invoices WHERE id = ${id}`);
    });
    if (invoice.settleFirst) {
      const result = invoice.checkout_url ? await settle(invoice.reference) : { status: "failed" };
      if (result.status === "paid") throw new AppError(409, "Your last payment has just been confirmed. Check your plan before paying again.");
      if (result.status === "pending") throw new AppError(409, "Your last payment is still being processed. Try again in a few minutes.");
      await platform(tx => tx.execute(sql`UPDATE gradepath.billing_invoices SET status = 'void' WHERE id = ${invoice.id} AND status = 'open'`));
      return checkout(user, category, ownerId, input, origin);
    }
    if (invoice.checkout_url) return { url: invoice.checkout_url, reference: invoice.reference, number: invoice.number };
    const data = await api("/transaction/initialize", { email: user.email, amount: num(invoice.amount_kobo), currency: "NGN", reference: invoice.reference, callback_url: new URL(category === "centre" ? "/cbt-centres" : "/school", origin).href, metadata: { gradepath_invoice: invoice.number } });
    if (data?.reference !== invoice.reference) throw new AppError(502, "Paystack could not confirm this payment. Try again.");
    const url = checkoutUrl(data.authorization_url);
    await platform(tx => tx.execute(sql`UPDATE gradepath.billing_invoices SET checkout_url = ${url} WHERE id = ${invoice.id} AND status = 'open'`));
    return { url, reference: invoice.reference, number: invoice.number };
  }

  /* Asks Paystack what happened to a reference and applies it once. Used by the return page, the webhook and checkout. */
  async function settle(reference) {
    const data = await api("/transaction/verify/" + encodeURIComponent(reference));
    const paidAt = Date.parse(data?.paid_at ?? data?.paidAt ?? "");
    const outcome = await platform(async tx => {
      const invoice = await one(tx, sql`SELECT * FROM gradepath.billing_invoices WHERE reference = ${reference} FOR UPDATE`);
      if (!invoice) throw new AppError(404, "Payment not found.");
      if (invoice.status === "paid") return { status: "paid" };
      if (data.status !== "success") {
        if (!["failed", "reversed", "abandoned"].includes(data.status)) return { status: "pending" };
        if (data.status !== "abandoned") await tx.execute(sql`UPDATE gradepath.billing_invoices SET failures = 1, last_failed_at = ${now()} WHERE id = ${invoice.id}`);
        return { status: data.status === "abandoned" ? "abandoned" : "failed" };
      }
      if (data.reference !== reference || data.amount !== num(invoice.amount_kobo) || data.currency !== "NGN" || (data.domain && data.domain !== invoice.mode) || invoice.mode !== mode || !Number.isFinite(paidAt) || paidAt > now() + 300_000) {
        throw new AppError(409, "This payment doesn't match its invoice. Contact GradePath before paying again.");
      }
      const acc = await one(tx, sql`SELECT * FROM gradepath.billing_accounts WHERE id = ${invoice.account_id} FOR UPDATE`);
      const plan = await planRow(tx, invoice.plan_code), sub = await subscription(tx, acc.id);
      const status = standing({ subscription: sub, now: now(), graceDays });
      // A renewal continues from the end of the current period, including one paid during the grace days.
      const start = invoice.purpose === "renewal" && status.active && sub.plan === plan.code ? sub.periodEnd : paidAt;
      const end = periodEnd(start, plan.interval);
      await tx.execute(sql`UPDATE gradepath.billing_invoices SET status = 'paid', paid_at = ${paidAt}, period_start = ${start}, period_end = ${end} WHERE id = ${invoice.id}`);
      await tx.execute(sql`INSERT INTO gradepath.billing_payments(id, invoice_id, account_id, receipt_number, provider_id, mode, amount_kobo, paid_at, created_at)
        VALUES (${newId()}, ${invoice.id}, ${acc.id}, ${invoice.number.replace("GP-", "GPR-")}, ${Number.isSafeInteger(data.id) ? data.id : null}, ${mode}, ${num(invoice.amount_kobo)}, ${paidAt}, ${now()})`);
      await tx.execute(sql`INSERT INTO gradepath.billing_subscriptions(account_id, plan_code, trial, started_at, period_start, period_end, paid_kobo, updated_at)
        VALUES (${acc.id}, ${plan.code}, false, ${start}, ${start}, ${end}, ${num(invoice.price_kobo)}, ${now()})
        ON CONFLICT (account_id) DO UPDATE SET plan_code = excluded.plan_code, trial = false, period_start = excluded.period_start, period_end = excluded.period_end, paid_kobo = excluded.paid_kobo,
          cancel_at_end = false, next_plan_code = NULL, ended_at = NULL, updated_at = excluded.updated_at`);
      await log(tx, acc, null, "billing.paid", { number: invoice.number, plan: plan.code });
      const people = await notify(tx, acc, { title: "Payment received: " + plan.name, body: naira(num(invoice.amount_kobo)) + " received. Your plan runs to " + new Date(end).toISOString().slice(0, 10) + ". Receipt " + invoice.number.replace("GP-", "GPR-") + ".", ref: "billing-paid-" + invoice.id });
      return { status: "paid", people };
    });
    await email(outcome.people);
    return { status: outcome.status };
  }

  async function verify(user, category, ownerId, input = {}) {
    await mayManage(user, category, ownerId);
    const reference = clean(input.reference, 80);
    const mine = await platform(async tx => { const acc = await account(tx, category, ownerId); return acc && one(tx, sql`SELECT 1 AS ok FROM gradepath.billing_invoices WHERE reference = ${reference} AND account_id = ${acc.id}`); });
    if (!mine) throw new AppError(404, "That payment isn't for this account.");
    return settle(reference);
  }

  /* Returns true when the event belonged to an institution invoice, so server.mjs knows not to pass it on. */
  async function webhook(raw, signature) {
    if (!enabled) return false;
    const received = typeof signature === "string" && /^[0-9a-f]{128}$/i.test(signature) ? Buffer.from(signature, "hex") : null;
    if (!received || !timingSafeEqual(createHmac("sha512", key).update(raw).digest(), received)) throw new AppError(401, "Invalid webhook signature.");
    let message;
    try { message = JSON.parse(raw.toString("utf8")); } catch { throw new AppError(400, "Invalid webhook payload."); }
    const { event, data } = message ?? {};
    const reference = data?.reference ?? null, refundOf = data?.transaction_reference ?? data?.transaction?.reference ?? null;
    const target = [refundOf, reference].find(value => typeof value === "string" && /^gpi-[0-9a-f-]{36}$/.test(value));
    if (!target) return false;
    if (data.domain && data.domain !== mode) return true;
    if (["charge.success", "charge.failed"].includes(event)) await settle(target);
    else if (event === "refund.processed" && Number.isSafeInteger(data.amount) && data.amount > 0) await refund(target, data.amount, createHash("sha256").update(raw).digest("hex"));
    return true;
  }

  /* Refunds are made by the owner in Paystack; the signed webhook records them. A full refund ends the plan it paid for. */
  async function refund(reference, amount, eventId) {
    const people = await platform(async tx => {
      if (!await one(tx, sql`INSERT INTO gradepath.billing_events(id, event, received_at) VALUES (${eventId}, 'refund.processed', ${now()}) ON CONFLICT DO NOTHING RETURNING id`)) return [];
      const paid = await one(tx, sql`SELECT r.*, i.period_end, i.number FROM gradepath.billing_payments r JOIN gradepath.billing_invoices i ON i.id = r.invoice_id WHERE i.reference = ${reference} FOR UPDATE OF r`);
      if (!paid) throw new AppError(409, "Refund for an unrecorded payment.");
      const total = Math.min(num(paid.amount_kobo), num(paid.refunded_kobo) + amount);
      await tx.execute(sql`UPDATE gradepath.billing_payments SET refunded_kobo = ${total}, refunded_at = ${now()} WHERE id = ${paid.id}`);
      if (total === num(paid.amount_kobo)) await tx.execute(sql`UPDATE gradepath.billing_subscriptions SET ended_at = ${now()}, updated_at = ${now()} WHERE account_id = ${paid.account_id} AND period_end = ${num(paid.period_end)}`);
      const acc = await one(tx, sql`SELECT * FROM gradepath.billing_accounts WHERE id = ${paid.account_id}`);
      await log(tx, acc, null, "billing.refund", { number: paid.number, amount });
      return notify(tx, acc, { title: "Refund recorded", body: naira(amount) + " was refunded on invoice " + paid.number + ".", ref: "billing-refund-" + eventId.slice(0, 24) });
    });
    await email(people);
  }

  /* cancel: keep the plan to the end of the paid period. resume: undo that. next: use another plan after this period. */
  async function change(user, category, ownerId, input = {}) {
    await mayManage(user, category, ownerId);
    return platform(async tx => {
      const acc = await account(tx, category, ownerId, true), sub = await subscription(tx, acc.id);
      const status = standing({ subscription: sub, suspendedAt: num(acc.suspended_at), now: now(), graceDays });
      if (!status.active) throw new AppError(409, "There's no active plan to change.");
      const set = values => tx.execute(sql`UPDATE gradepath.billing_subscriptions SET ${values}, updated_at = ${now()} WHERE account_id = ${acc.id}`);
      if (input.action === "cancel") await set(sql`cancel_at_end = true, next_plan_code = NULL`);
      else if (input.action === "resume") await set(sql`cancel_at_end = false`);
      else if (input.action === "next") {
        const plan = await planRow(tx, input.plan);
        if (!plan?.on_sale || plan.category !== category || plan.interval === "free" || plan.code === sub.plan) throw new AppError(400, "Choose a different plan that is on sale.");
        await set(sql`next_plan_code = ${plan.code}, cancel_at_end = false`);
      } else throw new AppError(400, "Choose cancel, resume or next.");
      await log(tx, acc, user, "billing." + input.action, { plan: input.plan || "" });
      return { subscription: await subscription(tx, acc.id) };
    });
  }

  async function receipt(user, category, ownerId, invoiceId) {
    await mayManage(user, category, ownerId);
    return platform(async tx => {
      const acc = await account(tx, category, ownerId);
      const row = acc && await one(tx, sql`${INVOICES} WHERE i.id = ${String(invoiceId)} AND i.account_id = ${acc.id}`);
      if (!row) throw new AppError(404, "Invoice not found.");
      return { invoice: { ...invoiceView(row), customer: await customerName(tx, acc) } };
    });
  }
  const customerName = async (tx, acc) => (await one(tx, acc.school_id ? sql`SELECT name FROM gradepath.schools WHERE id = ${acc.school_id}` : acc.centre_id ? sql`SELECT name FROM gradepath.centres WHERE id = ${acc.centre_id}` : sql`SELECT name FROM gradepath.organisations WHERE id = ${acc.organisation_id}`)).name;

  /* ---------- notices ---------- */

  /* In-app for schools (that is the table notices live in); email for everyone when email is configured. */
  async function notify(tx, acc, { title, body, ref }) {
    const people = await rows(tx, acc.school_id ? sql`SELECT DISTINCT u.id, u.email FROM gradepath.school_memberships m JOIN gradepath.users u ON u.id = m.user_id WHERE m.school_id = ${acc.school_id} AND m.status = 'active' AND m.role IN ('owner', 'admin')`
      : acc.centre_id ? sql`SELECT u.id, u.email FROM gradepath.centre_members m JOIN gradepath.users u ON u.id = m.user_id WHERE m.centre_id = ${acc.centre_id} AND m.status = 'active' AND m.role = 'owner'`
      : sql`SELECT u.id, u.email FROM gradepath.organisation_members m JOIN gradepath.users u ON u.id = m.user_id WHERE m.organisation_id = ${acc.organisation_id} AND m.status = 'active' AND m.role IN ('owner', 'admin')`);
    if (!acc.school_id) return people.map(p => ({ to: p.email, subject: title, text: body }));
    const sent = [];
    for (const p of people) {
      const added = await one(tx, sql`INSERT INTO gradepath.notifications(id, school_id, user_id, kind, title, body, ref, created_at, email_status) VALUES (${newId()}, ${acc.school_id}, ${p.id}, 'billing', ${title}, ${body}, ${ref}, ${now()}, 'off') ON CONFLICT DO NOTHING RETURNING id`);
      if (added) sent.push({ to: p.email, subject: title, text: body });
    }
    return sent;
  }
  async function email(messages = []) { if (mailer?.enabled) for (const message of messages) await mailer.send(message); }

  /* ---------- GradePath's own console ---------- */

  const listPlans = user => tenancy.asPlatform(user.id, async tx => ({ quotas: QUOTAS, plans: (await rows(tx, sql`SELECT * FROM gradepath.billing_plans ORDER BY category, sort, code`)).map(planView) }));

  async function savePlan(user, code, input = {}) {
    const name = clean(input.name, 60), trialDays = Number(input.trialDays || 0);
    if (name.length < 2) throw new AppError(400, "Name the plan.");
    if (!Number.isInteger(trialDays) || trialDays < 0 || trialDays > 90) throw new AppError(400, "Trials last 0 to 90 days.");
    return tenancy.asPlatform(user.id, async tx => {
      const old = await planRow(tx, code);
      const category = old?.category ?? input.category, interval = old?.interval ?? input.interval;
      if (!Object.hasOwn(QUOTAS, category) || !["free", "weekly", "monthly", "annual"].includes(interval)) throw new AppError(400, "Choose who the plan is for and how often it is paid.");
      if (!old && (!/^[a-z0-9-]{3,40}$/.test(code) || interval === "free")) throw new AppError(400, "Use a short code such as school-term, for a paid plan.");
      const amount = interval === "free" || input.amount === "" || input.amount === undefined || input.amount === null ? null : kobo(input.amount, "price");
      if (amount !== null && amount < 10_000) throw new AppError(400, "The lowest price is ₦100.");
      const onSale = interval !== "free" && input.onSale === true;
      if (onSale && !amount) throw new AppError(400, "Set a price before putting the plan on sale.");
      const values = {};
      for (const quota of Object.keys(QUOTAS[category])) {
        const value = input.limits?.[quota];
        if (value === undefined || value === null || value === "") continue;
        if (!Number.isInteger(Number(value)) || Number(value) < 0 || Number(value) > 10_000_000) throw new AppError(400, "Limits are whole numbers. Leave one blank for no limit.");
        values[quota] = Number(value);
      }
      await tx.execute(sql`INSERT INTO gradepath.billing_plans(code, category, name, description, interval, amount_kobo, trial_days, limits, on_sale, sort, updated_by, updated_at)
        VALUES (${code}, ${category}, ${name}, ${clean(input.description, 300)}, ${interval}, ${amount}, ${interval === "free" ? 0 : trialDays}, ${JSON.stringify(values)}::jsonb, ${onSale}, 9, ${user.id}, ${now()})
        ON CONFLICT (code) DO UPDATE SET name = excluded.name, description = excluded.description, amount_kobo = excluded.amount_kobo, trial_days = excluded.trial_days, limits = excluded.limits, on_sale = excluded.on_sale, updated_by = excluded.updated_by, updated_at = excluded.updated_at`);
      await tenancy.audit(tx, { actorId: user.id, action: "billing.plan", target: code, detail: { from: old ? { amount: num(old.amount_kobo), limits: old.limits, onSale: old.on_sale } : null, to: { amount, limits: values, onSale } } });
      return { plan: planView(await planRow(tx, code)) };
    });
  }

  async function suspendAccount(user, accountId, input = {}) {
    const suspend = input.suspended === true, reason = clean(input.reason, 200);
    if (suspend && reason.length < 3) throw new AppError(400, "Give a reason. The customer will see it.");
    return tenancy.asPlatform(user.id, async tx => {
      const acc = await one(tx, sql`UPDATE gradepath.billing_accounts SET suspended_at = ${suspend ? now() : null}, suspend_reason = ${suspend ? reason : ""} WHERE id = ${String(accountId)} RETURNING *`);
      if (!acc) throw new AppError(404, "Account not found.");
      await log(tx, acc, user, suspend ? "billing.suspend" : "billing.unsuspend", { reason });
      return { id: acc.id, suspended: suspend };
    });
  }

  const customers = (user, query = {}) => tenancy.asPlatform(user.id, async tx => {
    const { limit, offset } = page(query), category = clean(query.category, 20);
    const list = await rows(tx, sql`SELECT a.*, coalesce(s.name, o.name, c.name) AS name, b.plan_code, p.name AS plan_name FROM gradepath.billing_accounts a LEFT JOIN gradepath.schools s ON s.id = a.school_id LEFT JOIN gradepath.organisations o ON o.id = a.organisation_id
      LEFT JOIN gradepath.centres c ON c.id = a.centre_id LEFT JOIN gradepath.billing_subscriptions b ON b.account_id = a.id LEFT JOIN gradepath.billing_plans p ON p.code = b.plan_code WHERE (${category} = '' OR a.category = ${category}) ORDER BY a.created_at DESC, a.id LIMIT ${limit} OFFSET ${offset}`);
    const out = [];
    for (const a of list) { const sub = await subscription(tx, a.id), status = standing({ subscription: sub, suspendedAt: num(a.suspended_at), now: now(), graceDays }); out.push({ id: a.id, category: a.category, name: a.name, plan: a.plan_name || "Free", state: status.state, periodEnd: sub?.periodEnd ?? null }); }
    return { customers: out };
  });

  /* Money figures come only from verified payment rows, less refunds, in the mode the server runs in. */
  const revenue = user => tenancy.asPlatform(user.id, async tx => {
    const paid = await rows(tx, sql`SELECT r.amount_kobo, r.refunded_kobo, r.paid_at, a.category, p.name AS plan FROM gradepath.billing_payments r JOIN gradepath.billing_accounts a ON a.id = r.account_id JOIN gradepath.billing_invoices i ON i.id = r.invoice_id JOIN gradepath.billing_plans p ON p.code = i.plan_code WHERE r.mode = ${mode}`);
    const subs = await rows(tx, sql`SELECT b.*, a.category, a.suspended_at, p.interval, p.amount_kobo FROM gradepath.billing_subscriptions b JOIN gradepath.billing_accounts a ON a.id = b.account_id JOIN gradepath.billing_plans p ON p.code = b.plan_code`);
    const failed = await one(tx, sql`SELECT coalesce(sum(failures), 0)::int AS n FROM gradepath.billing_invoices WHERE mode = ${mode}`);
    const d = new Date(now()), months = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 11 + i, 1)).toISOString().slice(0, 7));
    const trend = Object.fromEntries(months.map(m => [m, 0])), byPlan = {}, byCategory = {};
    let gross = 0, refunded = 0;
    for (const r of paid) {
      const amount = num(r.amount_kobo), back = num(r.refunded_kobo), month = new Date(num(r.paid_at)).toISOString().slice(0, 7);
      gross += amount; refunded += back;
      if (month in trend) trend[month] += amount - back;
      byPlan[r.plan] = (byPlan[r.plan] || 0) + amount - back;
      byCategory[r.category] = (byCategory[r.category] || 0) + amount - back;
    }
    const counts = { active: 0, trial: 0, grace: 0, cancelling: 0, expired: 0, ended: 0, suspended: 0 };
    let mrr = 0;
    for (const s of subs) {
      const { state } = standing({ subscription: { periodEnd: num(s.period_end), trial: s.trial, cancelAtEnd: s.cancel_at_end, endedAt: num(s.ended_at) }, suspendedAt: num(s.suspended_at), now: now(), graceDays });
      counts[state]++;
      if (["active", "grace"].includes(state)) mrr += num(s.paid_kobo) * { weekly: 52 / 12, monthly: 1, annual: 1 / 12 }[s.interval];
    }
    // Plus payments store no amount, so students are counted here and not added to the money totals.
    const plus = await one(tx, sql`SELECT count(*)::int AS payments, count(DISTINCT user_id) FILTER (WHERE expires > ${now()} AND revoked = 0)::int AS active FROM gradepath.payments WHERE mode = ${mode}`);
    const last = trend[months[11]], before = trend[months[10]];
    return { test: mode === "test", enabled, gross, refunded, net: gross - refunded, mrr: Math.round(mrr), failedPayments: failed.n, subscriptions: counts, byPlan, byCategory, trend: months.map(month => ({ month, amount: trend[month] })),
      growth: before ? Math.round((last - before) / before * 1000) / 10 : null, students: plus };
  });

  /* Reminders for plans ending within 7 days or already in grace. Run daily; each notice goes out once per period. */
  async function remind() {
    let sent = 0;
    const due = await platform(tx => rows(tx, sql`SELECT account_id FROM gradepath.billing_subscriptions WHERE ended_at IS NULL AND NOT cancel_at_end AND period_end BETWEEN ${now() - graceDays * DAY} AND ${now() + 7 * DAY}`));
    for (const { account_id: id } of due) {
      const messages = await platform(async tx => {
        const acc = await one(tx, sql`SELECT * FROM gradepath.billing_accounts WHERE id = ${id}`), sub = await subscription(tx, id), late = sub.periodEnd <= now();
        const plan = await planRow(tx, sub.nextPlan || sub.plan), when = new Date(sub.periodEnd).toISOString().slice(0, 10);
        if (sub.trial && late) return [];
        const ref = "billing-" + (late ? "late" : "soon") + "-" + id.slice(0, 40) + "-" + sub.periodEnd;
        if (!await one(tx, sql`INSERT INTO gradepath.billing_events(id, event, received_at) VALUES (${ref}, 'reminder', ${now()}) ON CONFLICT DO NOTHING RETURNING id`)) return [];
        return notify(tx, acc, { title: late ? "Your GradePath plan has ended" : "Your GradePath plan ends on " + when, body: late ? "Pay for " + plan.name + " now to keep your plan's limits. Your records are safe either way." : "Renew " + plan.name + " to keep your plan's limits. Your records are safe either way.", ref });
      });
      sent += messages.length;
      await email(messages);
    }
    return { sent };
  }

  return { limits, overview, startTrial, checkout, verify, webhook, change, receipt, listPlans, savePlan, suspendAccount, customers, revenue, remind };
}
