import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";

const DAY = 86_400_000;

test("weekly Exam Sprint plan: ₦500 checkout, 7-day period, one plan at a time, weekly renewal", async () => {
  const config = settings({ PAYSTACK_SECRET_KEY: "sk_test_fixture", PAYSTACK_PLAN_CODE: "PLN_monthly", PAYSTACK_WEEKLY_PLAN_CODE: "PLN_weekly" });
  config.database = ":memory:";
  assert.deepEqual(config.payment.plans.map(p => [p.key, p.amount, p.interval]), [["weekly", 50000, "weekly"], ["monthly", 100000, "monthly"]]);
  const key = config.payment.key;
  const plans = {
    PLN_weekly: { id: 11, plan_code: "PLN_weekly", amount: 50000, currency: "NGN", interval: "weekly" },
    PLN_monthly: { id: 12, plan_code: "PLN_monthly", amount: 100000, currency: "NGN", interval: "monthly" }
  };
  const customer = { id: 2, customer_code: "CUS_week", email: "sprint@example.test" };
  const subscription = { subscription_code: "SUB_week", status: "active", plan: plans.PLN_weekly, customer };
  const transactions = new Map();
  const initialized = [];
  const paidAt = Date.now() - DAY;

  const { server } = createApp(config, async (target, request) => {
    const url = new URL(target);
    if (url.pathname.startsWith("/plan/")) return Response.json({ status: true, data: plans[url.pathname.split("/").at(-1)] });
    if (url.pathname === "/transaction/initialize") {
      const data = JSON.parse(request.body);
      initialized.push(data);
      transactions.set(data.reference, { id: 7, status: "success", domain: "test", reference: data.reference, amount: data.amount,
        currency: "NGN", plan: plans[data.plan], customer, paid_at: new Date(paidAt).toISOString() });
      return Response.json({ status: true, data: { reference: data.reference, authorization_url: "https://checkout.paystack.com/week" } });
    }
    if (url.pathname.startsWith("/transaction/verify/")) return Response.json({ status: true, data: transactions.get(url.pathname.split("/").at(-1)) });
    throw new Error("Unexpected fixture request " + url.pathname);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  let cookie = "";
  const request = async (path, method = "GET", input) => {
    const response = await fetch(origin + path, { method, headers: { Origin: origin, Cookie: cookie, ...(input ? { "Content-Type": "application/json" } : {}) }, body: input ? JSON.stringify(input) : undefined });
    return { code: response.status, data: await response.json(), cookie: response.headers.get("set-cookie") };
  };
  const webhook = (event, data) => {
    const raw = JSON.stringify({ event, data });
    return fetch(origin + "/api/webhooks/paystack", { method: "POST", headers: { "Content-Type": "application/json", "x-paystack-signature": createHmac("sha512", key).update(raw).digest("hex") }, body: raw });
  };

  try {
    assert.deepEqual((await request("/api/status")).data.billingPlans, [
      { key: "weekly", amount: 50000, interval: "weekly" }, { key: "monthly", amount: 100000, interval: "monthly" }]);
    cookie = (await request("/api/register", "POST", { email: customer.email, password: "a-long-test-password" })).cookie.split(";")[0];
    assert.equal((await request("/api/billing/start", "POST", { plan: "yearly" })).code, 400);
    assert.equal((await request("/api/status")).data.account.billing.plan, null, "no plan before buying one");

    const checkout = (await request("/api/billing/start", "POST", { plan: "weekly" })).data;
    assert.equal(initialized.length, 1);
    assert.equal(initialized[0].amount, 50000, "₦500 in kobo");
    assert.equal(initialized[0].plan, "PLN_weekly");
    assert.equal((await request("/api/billing/start", "POST", { plan: "monthly" })).code, 409, "no second plan while a weekly checkout is pending");

    const verified = (await request("/api/billing/verify", "POST", { reference: checkout.reference })).data;
    assert.equal(verified.active, true);
    assert.equal(verified.plan, "weekly");
    assert.equal(verified.paidUntil, paidAt + 7 * DAY, "weekly period is 7 days");
    assert.equal(verified.history[0].amount, 50000);
    assert.equal((await request("/api/billing/start", "POST", { plan: "monthly" })).code, 409, "one plan at a time");
    assert.equal((await request("/api/billing/start", "POST", {})).code, 409, "default (monthly) is blocked too");

    // Weekly renewal through the subscription webhooks extends by another week.
    assert.equal((await webhook("subscription.create", subscription)).status, 200);
    const renewal = "gradepath-week-renewal";
    const renewedAt = Date.now() - 1000;
    transactions.set(renewal, { ...transactions.get(checkout.reference), id: 8, reference: renewal, paid_at: new Date(renewedAt).toISOString() });
    assert.equal((await webhook("invoice.update", { paid: true, customer, subscription, transaction: { reference: renewal } })).status, 200);
    const renewed = (await request("/api/status")).data.account.billing;
    assert.equal(renewed.paidUntil, renewedAt + 7 * DAY, "renewal adds one week from the renewal charge");
    assert.equal(renewed.status, "active");
    assert.equal(renewed.history.length, 2);

    // A reference that is not this account's checkout is refused.
    const wrong = (await request("/api/billing/verify", "POST", { reference: "gradepath-not-mine" }));
    assert.equal(wrong.code, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test("weekly plan config is validated", () => {
  assert.throws(() => settings({ PAYSTACK_WEEKLY_PLAN_CODE: "weekly" }), /PAYSTACK_WEEKLY_PLAN_CODE/);
  assert.throws(() => settings({ PAYSTACK_PLAN_CODE: "PLN_same", PAYSTACK_WEEKLY_PLAN_CODE: "PLN_same" }), /different Paystack plans/);
  const weeklyOnly = settings({ PAYSTACK_SECRET_KEY: "sk_test_x", PAYSTACK_WEEKLY_PLAN_CODE: "PLN_w" });
  assert.equal(weeklyOnly.payment.enabled, true);
  assert.deepEqual(weeklyOnly.payment.plans.map(p => p.key), ["weekly"]);
});
