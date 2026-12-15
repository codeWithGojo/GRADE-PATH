import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { AppError, transaction } from "./store.mjs";
import { entitlement } from "./entitlement.mjs";

const DAY = 86_400_000;
const naira = kobo => "₦" + (kobo / 100).toLocaleString("en-NG");
const subscriptionStatuses = new Set(["active", "non-renewing", "attention", "completed", "cancelled"]);
const validReference = value => typeof value === "string" && /^[A-Za-z0-9.-]{4,120}$/.test(value);
const validSubscription = value => typeof value === "string" && /^SUB_[a-zA-Z0-9]+$/.test(value);
const isActiveSubscription = value => ["active", "non-renewing", "attention"].includes(value);

/* End of the paid period for one charge: +7 days for weekly plans, same day next month for monthly. */
function periodEnd(timestamp, interval) {
  return interval === "weekly" ? timestamp + 7 * DAY : nextMonth(timestamp);
}

function nextMonth(timestamp) {
  const date = new Date(timestamp);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 2, 0)).getUTCDate();
  const day = Math.min(lastDay, date.getUTCDate());
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, day, date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds());
}

function hostedUrl(value, checkout = false) {
  try {
    const url = new URL(value);
    const host = checkout ? url.hostname === "checkout.paystack.com"
      : url.hostname === "paystack.com" || url.hostname.endsWith(".paystack.com");
    if (url.protocol === "https:" && host && !url.username && !url.password) return url.href;
  } catch {}
  throw new AppError(502, "Paystack did not return a usable hosted page.");
}

export function createBilling(db, config, fetcher) {
  const { enabled, key, mode, plan, graceDays = 3, amount = 100_000, interval = "monthly" } = config;

  function requireConfig() {
    if (!enabled) throw new AppError(503, "Paystack is not configured. See README.md.");
  }

  async function api(path, body) {
    requireConfig();
    let response;
    let payload;
    try {
      response = await fetcher("https://api.paystack.co" + path, {
        method: body ? "POST" : "GET",
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(12_000)
      });
      payload = await response.json();
    } catch {
      throw new AppError(502, "Paystack did not respond. Check your connection and try again.");
    }
    if (!response.ok || payload?.status !== true) {
      const error = new AppError(502, "Paystack could not complete this request. Check your Paystack dashboard.");
      error.providerStatus = response.status;
      throw error;
    }
    return payload.data;
  }

  async function currentPayment(userId) {
    return await db.prepare(`
      SELECT paid_at, expires FROM payments WHERE user_id=? AND mode=? AND plan=? AND revoked=0
      ORDER BY expires DESC LIMIT 1
    `).get(userId, mode, plan);
  }

  async function pending(userId) {
    return await db.prepare(`
      SELECT reference, url, state, created FROM checkouts WHERE user_id=? AND mode=? AND plan=?
      AND state IN ('opening', 'pending') LIMIT 1
    `).get(userId, mode, plan);
  }

  async function currentSubscription(userId) {
    return await db.prepare(`
      SELECT subscriptions.code, subscriptions.status FROM subscriptions
      JOIN billing_customers ON subscriptions.customer = billing_customers.code
      AND subscriptions.mode = billing_customers.mode AND subscriptions.plan = billing_customers.plan
      WHERE billing_customers.user_id=? AND billing_customers.mode=? AND billing_customers.plan=?
      ORDER BY subscriptions.created DESC LIMIT 1
    `).get(userId, mode, plan);
  }

  async function summary(userId) {
    const paid = enabled ? await currentPayment(userId) : null;
    const sub = enabled ? await currentSubscription(userId) : null;
    const intent = enabled ? await pending(userId) : null;
    const history = enabled ? await db.prepare("SELECT reference,paid_at,expires,revoked FROM payments WHERE user_id=? AND mode=? AND plan=? ORDER BY paid_at DESC LIMIT 20").all(userId, mode, plan) : [];
    const access = entitlement({ paidUntil: paid?.expires ?? null, status: sub?.status || "", now: Date.now(), graceDays });
    return {
      history, status: sub?.status || "", active: access.active, access: access.state, graceUntil: access.graceUntil,
      paidUntil: paid?.expires ?? null, paidAt: paid?.paid_at ?? null,
      canManage: Boolean(paid || sub),
      hasSubscription: Boolean(sub && isActiveSubscription(sub.status)),
      pending: intent?.reference ?? null, canContinue: Boolean(intent?.url)
    };
  }

  async function lookupPlan() {
    const data = await api("/plan/" + encodeURIComponent(plan));
    if (data?.plan_code !== plan || data.amount !== amount || data.interval !== interval || data.currency !== "NGN") {
      throw new AppError(503, "Use a " + interval + " NGN " + naira(amount) + " plan in Paystack.");
    }
    return data;
  }

  async function start(user, origin) {
    requireConfig();
    const existing = await summary(user.id);
    if (existing.active || existing.hasSubscription) throw new AppError(409, "Manage your existing subscription before opening another checkout.");
    const prior = await pending(user.id);
    if (prior?.url) return { url: prior.url, reference: prior.reference };
    if (prior) throw new AppError(409, "A checkout is opening. Use Check payment status before trying again.");
    await lookupPlan();
    const reference = "gradepath-" + randomUUID();
    const reservation = await transaction(db, async () => {
      const concurrent = await pending(user.id);
      if (concurrent) return concurrent;
      const current = await summary(user.id);
      if (current.active || current.hasSubscription) throw new AppError(409, "You already have a subscription.");
      await db.prepare("INSERT INTO checkouts VALUES (?, ?, ?, ?, NULL, 'opening', ?)").run(reference, user.id, mode, plan, Date.now());
      return null;
    });
    if (reservation?.url) return { url: reservation.url, reference: reservation.reference };
    if (reservation) throw new AppError(409, "A checkout is already opening.");
    try {
      const callback = new URL("/", origin);
      const data = await api("/transaction/initialize", {
        email: user.email, amount, currency: "NGN", plan, reference,
        callback_url: callback.href, metadata: { gradepath_checkout: reference }
      });
      if (data?.reference !== reference) throw new AppError(502, "The checkout reference could not be confirmed.");
      const url = hostedUrl(data.authorization_url, true);
      await db.prepare("UPDATE checkouts SET url=?, state='pending' WHERE reference=? AND state='opening'").run(url, reference);
      return { url, reference };
    } catch (error) {
      if (error.providerStatus && error.providerStatus >= 400 && error.providerStatus < 500 && error.providerStatus !== 429) {
        await db.prepare("UPDATE checkouts SET state='failed' WHERE reference=? AND state='opening'").run(reference);
      }
      throw error;
    }
  }

  async function verifiedCharge(reference) {
    if (!validReference(reference)) throw new AppError(400, "Invalid payment reference.");
    return api("/transaction/verify/" + encodeURIComponent(reference));
  }

  async function recordCharge(userId, reference, data) {
    const paid = Date.parse(data.paid_at ?? data.paidAt ?? "");
    if (data.status !== "success" || data.reference !== reference || data.amount !== amount || data.currency !== "NGN"
      || (data.domain && data.domain !== mode) || !Number.isFinite(paid) || paid > Date.now() + 300_000) {
      throw new AppError(409, "This transaction does not match the GradePath Plus plan.");
    }
    await db.prepare(`
      INSERT INTO payments(reference, mode, plan, provider_id, user_id, paid_at, expires)
      VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(reference, mode) DO NOTHING
    `).run(reference, mode, plan, Number.isSafeInteger(data.id) ? data.id : null, userId, paid, periodEnd(paid, interval));
  }

  async function verify(user, reference) {
    requireConfig();
    if (!validReference(reference)) throw new AppError(400, "Invalid payment reference.");
    const intent = await db.prepare(`
      SELECT state, created FROM checkouts WHERE reference=? AND user_id=? AND mode=? AND plan=?
    `).get(reference, user.id, mode, plan);
    if (!intent) throw new AppError(404, "This checkout does not belong to your account.");
    if (intent.state === "paid") return { status: "paid", ...await summary(user.id) };

    let data;
    try {
      data = await verifiedCharge(reference);
    } catch (error) {
      if (error.providerStatus === 404 && intent.state === "opening" && Date.now() - intent.created > 900_000) {
        await db.prepare("UPDATE checkouts SET state='failed' WHERE reference=? AND state='opening'").run(reference);
        return { status: "failed", ...await summary(user.id) };
      }
      throw error;
    }

    if (data.status !== "success") {
      if (["failed", "reversed"].includes(data.status)) {
        await db.prepare("UPDATE checkouts SET state='failed' WHERE reference=? AND state!='paid'").run(reference);
        return { status: "failed", ...await summary(user.id) };
      }
      return { status: "pending", ...await summary(user.id) };
    }

    const providerPlan = data.plan?.plan_code ?? (typeof data.plan === "string" ? data.plan : "");
    const customer = data.customer;
    if (customer?.email?.toLowerCase() !== user.email || !/^CUS_[a-zA-Z0-9]+$/.test(customer?.customer_code || "")
      || (providerPlan && providerPlan !== plan)) throw new AppError(409, "The payment does not match this account.");
    await transaction(db, async () => {
      await recordCharge(user.id, reference, data);
      await db.prepare(`
        INSERT INTO billing_customers VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(user_id, mode, plan) DO UPDATE SET code=excluded.code, provider_id=excluded.provider_id
      `).run(user.id, mode, plan, customer.customer_code, Number.isSafeInteger(customer.id) ? customer.id : null);
      await db.prepare("UPDATE checkouts SET state='paid' WHERE reference=?").run(reference);
    });
    return { status: "paid", ...await summary(user.id) };
  }

  async function saveSubscription(data, event = "") {
    const code = data?.subscription_code;
    const customer = data?.customer?.customer_code;
    const configuredPlan = data?.plan?.plan_code ?? data?.plan;
    if (!validSubscription(code) || !/^CUS_[a-zA-Z0-9]+$/.test(customer || "")
      || configuredPlan !== plan || (data.domain && data.domain !== mode)) return null;
    const rawStatus = event === "subscription.disable" ? "cancelled"
      : event === "subscription.not_renew" ? "non-renewing" : data.status;
    const status = subscriptionStatuses.has(rawStatus) ? rawStatus : "active";
    const timestamp = Date.parse(data.createdAt ?? data.created_at ?? "");
    await db.prepare(`
      INSERT INTO subscriptions VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(code, mode) DO UPDATE SET status =
        CASE WHEN ? = 'subscription.create' THEN subscriptions.status ELSE excluded.status END
      WHERE subscriptions.plan=excluded.plan AND subscriptions.customer=excluded.customer
    `).run(code, mode, plan, customer, status, Number.isFinite(timestamp) ? timestamp : Date.now(), event);
    return { code, customer };
  }

  async function manage(user) {
    requireConfig();
    let sub = await currentSubscription(user.id);
    if (!sub) {
      const customer = await db.prepare("SELECT code, provider_id FROM billing_customers WHERE user_id=? AND mode=? AND plan=?")
        .get(user.id, mode, plan);
      if (!customer?.provider_id) throw new AppError(404, "No subscription was found for this account.");
      const remotePlan = await lookupPlan();
      const params = new URLSearchParams({ customer: customer.provider_id, plan: remotePlan.id, perPage: "25" });
      const records = await api("/subscription?" + params);
      for (const candidate of Array.isArray(records) ? records : []) {
        if (candidate?.customer?.customer_code === customer.code) await saveSubscription(candidate);
      }
      sub = await currentSubscription(user.id);
    }
    if (!sub) throw new AppError(404, "The subscription is still being confirmed. Check back shortly.");
    const data = await api("/subscription/" + encodeURIComponent(sub.code) + "/manage/link");
    return { url: hostedUrl(data?.link) };
  }

  async function webhook(raw, signature) {
    requireConfig();
    const received = typeof signature === "string" && /^[0-9a-f]{128}$/i.test(signature) ? Buffer.from(signature, "hex") : null;
    const expected = createHmac("sha512", key).update(raw).digest();
    if (!received || !timingSafeEqual(expected, received)) throw new AppError(401, "Invalid webhook signature.");
    let message;
    try { message = JSON.parse(raw.toString("utf8")); } catch { throw new AppError(400, "Invalid webhook payload."); }
    const { event, data } = message ?? {};
    if (!data || (data.domain && data.domain !== mode)) return;
    if (event === "invoice.payment_failed") {
      const code = data.subscription?.subscription_code;
      const customer = data.customer?.customer_code;
      if (validSubscription(code) && typeof customer === "string") await db.prepare(
        "UPDATE subscriptions SET status='attention' WHERE code=? AND customer=? AND plan=? AND mode=? AND status='active'"
      ).run(code, customer, plan, mode);
      return;
    }
    if (["subscription.create", "subscription.not_renew", "subscription.disable"].includes(event)) {
      await saveSubscription(data, event);
      return;
    }
    if (event === "charge.success" && validReference(data.reference)) {
      const owner = await db.prepare(`
        SELECT users.id, users.email FROM checkouts JOIN users ON users.id=checkouts.user_id
        WHERE checkouts.reference=? AND checkouts.mode=? AND checkouts.plan=?
      `).get(data.reference, mode, plan);
      if (owner) await verify(owner, data.reference);
      return;
    }
    if (event === "invoice.update" && data.paid === true && validReference(data.transaction?.reference)
      && validSubscription(data.subscription?.subscription_code)) {
      const code = data.subscription.subscription_code;
      const customer = data.customer?.customer_code;
      const owner = await db.prepare("SELECT user_id FROM billing_customers WHERE code=? AND mode=? AND plan=?")
        .get(customer || "", mode, plan);
      if (!owner) return;
      let sub = await db.prepare("SELECT customer FROM subscriptions WHERE code=? AND mode=? AND plan=?").get(code, mode, plan);
      if (!sub) {
        const info = await api("/subscription/" + encodeURIComponent(code));
        const matched = await saveSubscription(info);
        if (matched?.code === code) sub = matched;
      }
      if (sub?.customer !== customer) return;
      const reference = data.transaction.reference;
      const recorded = await db.prepare("SELECT 1 FROM payments WHERE reference=? AND mode=?").get(reference, mode);
      if (recorded) return;
      const charge = await verifiedCharge(reference);
      if (charge.customer?.customer_code !== customer) throw new AppError(409, "Renewal payment customer did not match.");
      await transaction(db, async () => {
        await recordCharge(owner.user_id, reference, charge);
        await db.prepare("UPDATE subscriptions SET status='active' WHERE code=? AND mode=? AND plan=? AND status='attention'").run(code, mode, plan);
      });
      return;
    }
    if (event === "refund.processed" && data.amount >= amount) {
      const reference = data.transaction_reference ?? data.transaction?.reference;
      if (validReference(reference)) await db.prepare("UPDATE payments SET revoked=1 WHERE reference=? AND mode=? AND plan=?").run(reference, mode, plan);
      else if (Number.isSafeInteger(data.transaction?.id)) await db.prepare("UPDATE payments SET revoked=1 WHERE provider_id=? AND mode=? AND plan=?").run(data.transaction.id, mode, plan);
    }
  }

  return { summary, start, verify, manage, webhook };
}

/* Several Paystack plans (weekly, monthly) over the same tables: each plan gets its own instance, and every query
   already filters by plan code, so no schema change is needed. A student holds at most one plan at a time. */
export function createBillingPlans(db, payment, fetcher) {
  const plans = (payment.plans || []).filter(item => item.plan);
  const instances = new Map(plans.map(item => [item.key, createBilling(db, { ...payment, plan: item.plan, amount: item.amount, interval: item.interval }, fetcher)]));
  const byCode = new Map(plans.map(item => [item.plan, item.key]));
  /* Monthly stays the default so existing clients and subscribers behave as before. */
  const first = plans.find(item => item.key === "monthly")?.key ?? plans[0]?.key;
  const require = key => {
    const instance = instances.get(key);
    if (!payment.enabled || !instance) throw new AppError(key && plans.length ? 400 : 503, key && plans.length ? "Choose weekly or monthly." : "Paystack is not configured. See README.md.");
    return instance;
  };

  async function summary(userId) {
    const all = [];
    for (const item of plans) all.push({ key: item.key, amount: item.amount, ...await instances.get(item.key).summary(userId) });
    /* The plan the student actually holds or is buying; null when they have none. */
    const current = all.find(row => row.active) || all.find(row => row.hasSubscription) || all.find(row => row.pending) || null;
    const history = all.flatMap(row => row.history.map(entry => ({ ...entry, plan: row.key, amount: row.amount })))
      .sort((a, b) => b.paid_at - a.paid_at).slice(0, 20);
    const base = current || all.find(row => row.canManage) || { history: [], status: "", active: false, access: "none", graceUntil: null, paidUntil: null, paidAt: null, canManage: false, hasSubscription: false, pending: null, canContinue: false };
    return { ...base, plan: current?.key ?? null, history, plans: plans.map(item => ({ key: item.key, amount: item.amount, interval: item.interval })) };
  }

  async function start(user, origin, key = first) {
    const instance = require(key);
    const current = await summary(user.id);
    if (current.plan && current.plan !== key && (current.active || current.hasSubscription)) {
      throw new AppError(409, "Manage your existing subscription before opening another checkout.");
    }
    if (current.plan && current.plan !== key && current.pending) throw new AppError(409, "Finish or wait out your other checkout first.");
    return instance.start(user, origin);
  }

  async function verify(user, reference) {
    const row = typeof reference === "string" ? await db.prepare("SELECT plan FROM checkouts WHERE reference=? AND user_id=? AND mode=?").get(reference, user.id, payment.mode) : null;
    const key = row ? byCode.get(row.plan) : first;
    return { ...await require(key).verify(user, reference), ...await summary(user.id) };
  }

  async function manage(user) {
    const current = await summary(user.id);
    return require(current.plan || first).manage(user);
  }

  /* Each instance ignores events for other plans; signature is checked by each with the same key. */
  async function webhook(raw, signature) {
    if (!plans.length) return require(null);
    for (const item of plans) await instances.get(item.key).webhook(raw, signature);
  }

  return { summary, start, verify, manage, webhook };
}
