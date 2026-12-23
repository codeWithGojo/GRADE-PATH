// Organisations, institutional plans, limits and payments on real Postgres (PGlite) with a fake Paystack.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createKit } from "../server/school-kit.mjs";
import { createInstitutionBilling, periodEnd, standing } from "../server/institution-billing.mjs";
import { createInstitutions } from "../server/institution-routes.mjs";
import { settings } from "../server/config.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const DAY = 86_400_000, NOW = Date.UTC(2026, 9, 6, 9), KEY = "sk_test_synthetic";
const person = id => ({ id, email: id + "@example.com" });
const head = person("in-head"), schoolA = person("in-a"), schoolB = person("in-b"), viewer = person("in-viewer"), outsider = person("in-outsider"), admin = person("in-admin"), teacher = person("in-teacher");
let clock = NOW, tenancy, billing, orgs, core, a, b, org, mails = [], calls = [];
const charges = new Map();
const status = (code, text) => error => { assert.equal(error.status, code, error.stack); if (text) assert.match(error.message, text); return true; };
const denied = error => /row-level security|permission denied/.test(error.cause?.message ?? error.message);

/* Stands in for Paystack: remembers what was asked for, and only "pays" when a test says so. */
async function fetcher(url, options) {
  const path = new URL(url).pathname, reply = data => ({ ok: true, status: 200, json: async () => ({ status: true, data }) });
  assert.equal(options.headers.Authorization, "Bearer " + KEY);
  if (path === "/transaction/initialize") { const body = JSON.parse(options.body); calls.push(body); charges.set(body.reference, { status: "abandoned", reference: body.reference, amount: body.amount, currency: "NGN", domain: "test", id: calls.length }); return reply({ reference: body.reference, authorization_url: "https://checkout.paystack.com/" + calls.length }); }
  return reply(charges.get(decodeURIComponent(path.split("/").pop())));
}
const pay = (reference, extra = {}) => charges.set(reference, { ...charges.get(reference), status: "success", paid_at: new Date(clock).toISOString(), ...extra });
const hook = (event, data, key = KEY) => { const raw = Buffer.from(JSON.stringify({ event, data })); return billing.webhook(raw, createHmac("sha512", key).update(raw).digest("hex")); };

before(async () => {
  const { db } = await migratedDatabase({ users: [head, schoolA, schoolB, viewer, outsider, admin, teacher].map(u => u.id), admins: [admin.id] });
  const now = () => clock;
  tenancy = createTenancy(db, { now });
  billing = createInstitutionBilling(tenancy, { key: KEY, mode: "test", graceDays: 3, institutions: true }, fetcher, { now, mailer: { enabled: true, send: async message => { mails.push(message); return true; } } });
  core = createSchoolCore(tenancy, { now, limits: billing.limits });
  const kit = createKit(tenancy, { now }); kit.limits = billing.limits;
  orgs = createInstitutions(kit, billing).organisations;
  a = (await tenancy.createSchool(schoolA, { name: "North Campus School", slug: "in-north" })).id;
  b = (await tenancy.createSchool(schoolB, { name: "South Campus School", slug: "in-south" })).id;
  const invite = await core.invite(schoolA, a, { email: teacher.email, role: "teacher" });
  await core.acceptInvite(teacher, { token: invite.token });
});

test("period and access rules at the edges", () => {
  assert.equal(new Date(periodEnd(Date.UTC(2027, 0, 31), "monthly")).toISOString().slice(0, 10), "2027-02-28");
  assert.equal(new Date(periodEnd(Date.UTC(2028, 1, 29), "annual")).toISOString().slice(0, 10), "2029-02-28");
  const at = (now, extra = {}) => standing({ subscription: { periodEnd: 1000, trial: false, cancelAtEnd: false, endedAt: null, ...extra }, now, graceDays: 3 }).state;
  assert.deepEqual([at(999), at(1000), at(1000 + 3 * DAY), at(1000, { trial: true }), at(1000, { cancelAtEnd: true }), at(5, { endedAt: 1 })], ["active", "grace", "expired", "expired", "expired", "ended"]);
  assert.equal(standing({ now: 1 }).state, "free");
  assert.equal(standing({ subscription: { periodEnd: 9 }, suspendedAt: 1, now: 2 }).state, "suspended");
});

test("live payments need the same owner switch as the student plans", () => {
  const live = { PAYSTACK_MODE: "live", PAYSTACK_SECRET_KEY: "sk_live_x", PUBLIC_URL: "https://example.com" };
  assert.equal(settings(live).payment.institutions, false);
  assert.equal(settings({ PAYSTACK_SECRET_KEY: "sk_test_x" }).payment.institutions, true);
  assert.equal(settings({}).payment.institutions, false);
});

test("nothing is for sale until the owner sets a price", async () => {
  assert.deepEqual((await billing.overview(schoolA, "school", a)).plans, []);
  await assert.rejects(billing.checkout(schoolA, "school", a, { plan: "school-monthly" }, "https://example.com"), status(400));
  await assert.rejects(billing.savePlan(schoolA, "school-monthly", { name: "Mine", amount: "100", onSale: true }), status(403));
  await assert.rejects(billing.savePlan(admin, "school-monthly", { name: "School monthly", onSale: true }), status(400));
  await billing.savePlan(admin, "school-monthly", { name: "School monthly", amount: "10000", onSale: true, trialDays: 14, limits: { students: 3 } });
  await billing.savePlan(admin, "school-annual", { name: "School annual", amount: "90000", onSale: true, limits: {} });
  await billing.savePlan(admin, "school-free", { name: "Free", limits: { students: 1, staff: 5 } });
  assert.deepEqual((await billing.overview(schoolA, "school", a)).plans.map(p => p.amount), [1_000_000, 9_000_000]);
  await assert.rejects(billing.overview(teacher, "school", a), status(403));
  await assert.rejects(billing.overview(schoolB, "school", a), status(403));
  await assert.rejects(billing.overview(schoolA, "centre", a), status(403));
});

test("limits: the free plan stops at its number; a trial raises it, once", async () => {
  await core.addStudents(schoolA, a, { admissionNo: "A1", fullName: "One Pupil" });
  await assert.rejects(core.addStudents(schoolA, a, { admissionNo: "A2", fullName: "Two Pupil" }), status(402, /allows 1 active students, and 1 is in use/));
  assert.equal((await billing.startTrial(schoolA, "school", a, { plan: "school-monthly" })).state, "trial");
  await assert.rejects(billing.startTrial(schoolA, "school", a, { plan: "school-monthly" }), status(409));
  await core.addStudents(schoolA, a, { admissionNo: "A2", fullName: "Two Pupil" });
  await assert.rejects(core.addStudents(schoolA, a, { students: [{ admissionNo: "A3", fullName: "C C" }, { admissionNo: "A4", fullName: "D D" }] }), status(402));
  const seen = await billing.overview(schoolA, "school", a);
  assert.deepEqual(seen.usage.find(u => u.quota === "students"), { quota: "students", label: "Active students", used: 2, limit: 3 });
  // A school's own logo on School Box lasts as long as its plan. The box learns the date from here.
  const until = (school, actor) => tenancy.withContext({ userId: actor.id, schoolId: school }, tx => billing.limits.brandingUntil(tx, school));
  assert.equal(await until(a, schoolA), clock + 14 * 86_400_000, "a trial has no grace days");
  assert.equal(await until(b, schoolB), null, "no plan, no logo");
  // The limit check borrows platform rights only for its own count.
  await tenancy.withContext({ userId: schoolB.id, schoolId: b }, async tx => { await billing.limits.check(tx, b, "students", 1); assert.equal((await tx.execute(sql`SELECT 1 FROM gradepath.students`)).rows.length, 0); });
});

test("payment: only a verified, matching charge starts the plan, and only once", async () => {
  const opened = await billing.checkout(schoolA, "school", a, { plan: "school-monthly" }, "https://example.com");
  assert.deepEqual([calls.at(-1).amount, calls.at(-1).currency], [1_000_000, "NGN"]);
  assert.equal((await billing.checkout(schoolA, "school", a, { plan: "school-monthly" }, "https://example.com")).reference, opened.reference, "a second click reuses the invoice");
  assert.equal((await billing.verify(schoolA, "school", a, opened)).status, "abandoned");
  assert.equal((await billing.overview(schoolA, "school", a)).state, "trial", "coming back from checkout proves nothing");
  await assert.rejects(billing.verify(schoolB, "school", b, opened), status(404));
  pay(opened.reference, { amount: 100 });
  await assert.rejects(billing.verify(schoolA, "school", a, opened), status(409));
  pay(opened.reference, { amount: 1_000_000, domain: "live" });
  await assert.rejects(billing.verify(schoolA, "school", a, opened), status(409));
  pay(opened.reference, { domain: "test" });
  await assert.rejects(hook("charge.success", { reference: opened.reference, domain: "test" }, "wrong-key"), status(401));
  await Promise.all([hook("charge.success", { reference: opened.reference, domain: "test" }), billing.verify(schoolA, "school", a, opened)]);
  assert.equal(await hook("charge.success", { reference: opened.reference, domain: "test" }), true, "a repeated webhook is accepted and changes nothing");
  assert.equal(await hook("charge.success", { reference: "gradepath-student", domain: "test" }), false, "student payments go to billing.mjs");
  const now = await billing.overview(schoolA, "school", a);
  assert.deepEqual([now.state, now.invoices.length, now.invoices[0].status, now.subscription.periodEnd], ["active", 1, "paid", periodEnd(NOW, "monthly")]);
  assert.match(now.invoices[0].receipt, /^GPR-2026-\d{5}$/);
  assert.equal((await billing.receipt(schoolA, "school", a, now.invoices[0].id)).invoice.customer, "North Campus School");
  assert.equal(mails.filter(m => m.to === schoolA.email && /received/.test(m.subject)).length, 1);
  assert.equal((await tenancy.withContext({ userId: schoolA.id, schoolId: a }, tx => tx.execute(sql`SELECT kind FROM gradepath.notifications`))).rows.length, 1);
});

test("renewal keeps unused days; upgrade credits them; cancel runs to the end", async () => {
  await assert.rejects(billing.checkout(schoolA, "school", a, { plan: "school-monthly" }, "https://example.com"), status(409, /14 days/));
  const first = (await billing.overview(schoolA, "school", a)).subscription.periodEnd;
  clock = first - 5 * DAY;
  assert.equal((await billing.remind()).sent, 1);
  assert.equal((await billing.remind()).sent, 0, "one reminder per period");
  const renewal = await billing.checkout(schoolA, "school", a, { plan: "school-monthly" }, "https://example.com");
  pay(renewal.reference); await billing.verify(schoolA, "school", a, renewal);
  const second = (await billing.overview(schoolA, "school", a)).subscription.periodEnd;
  assert.equal(second, periodEnd(first, "monthly"));
  clock = first + Math.round((second - first) / 2);
  const upgrade = await billing.checkout(schoolA, "school", a, { plan: "school-annual" }, "https://example.com");
  assert.equal(calls.at(-1).amount, 8_500_000, "half a month's ₦10,000 comes off ₦90,000");
  pay(upgrade.reference); await billing.verify(schoolA, "school", a, upgrade);
  assert.equal((await billing.overview(schoolA, "school", a)).plan.code, "school-annual");
  await core.addStudents(schoolA, a, { students: [{ admissionNo: "A3", fullName: "C C" }, { admissionNo: "A4", fullName: "D D" }] });
  await assert.rejects(billing.checkout(schoolA, "school", a, { plan: "school-monthly" }, "https://example.com"), status(409, /next plan/));
  assert.equal((await billing.change(schoolA, "school", a, { action: "next", plan: "school-monthly" })).subscription.nextPlan, "school-monthly");
  assert.equal((await billing.change(schoolA, "school", a, { action: "cancel" })).subscription.cancelAtEnd, true);
  assert.equal((await billing.overview(schoolA, "school", a)).state, "cancelling");
  await billing.change(schoolA, "school", a, { action: "resume" });
});

test("a failed charge is counted; grace then expiry fall back to the free limits without losing records", async () => {
  const end = (await billing.overview(schoolA, "school", a)).subscription.periodEnd;
  clock = end + DAY;
  assert.equal((await billing.overview(schoolA, "school", a)).state, "grace");
  const late = await billing.checkout(schoolA, "school", a, { plan: "school-annual" }, "https://example.com");
  charges.set(late.reference, { ...charges.get(late.reference), status: "failed" });
  await hook("charge.failed", { reference: late.reference, domain: "test" });
  assert.equal((await billing.revenue(admin)).failedPayments, 1);
  clock = end + 4 * DAY;
  assert.equal((await billing.overview(schoolA, "school", a)).state, "expired");
  await assert.rejects(core.addStudents(schoolA, a, { admissionNo: "A9", fullName: "Late One" }), status(402));
  assert.equal((await core.listStudents(schoolA, a)).length, 4);
});

test("refunds: recorded once from the signed webhook; a full refund ends the plan", async () => {
  const again = await billing.checkout(schoolA, "school", a, { plan: "school-annual" }, "https://example.com");
  pay(again.reference); await billing.verify(schoolA, "school", a, again);
  const part = { transaction_reference: again.reference, amount: 1_000_000, domain: "test", id: 1 };
  await hook("refund.processed", part); await hook("refund.processed", part);
  assert.equal((await billing.overview(schoolA, "school", a)).invoices[0].refunded, 1_000_000);
  assert.equal((await billing.overview(schoolA, "school", a)).state, "active");
  await hook("refund.processed", { ...part, amount: 8_000_000, id: 2 });
  assert.equal((await billing.overview(schoolA, "school", a)).state, "ended");
  const money = await billing.revenue(admin);
  assert.deepEqual([money.gross, money.refunded, money.mrr, money.subscriptions.ended], [1_000_000 * 2 + 8_500_000 + 9_000_000, 9_000_000, 0, 1]);
  assert.equal(money.trend.length, 12);
  await assert.rejects(billing.revenue(schoolA), status(403));
});

test("suspension by GradePath blocks additions and payment", async () => {
  const account = (await billing.customers(admin)).customers[0];
  await assert.rejects(billing.suspendAccount(schoolA, account.id, { suspended: false }), status(403));
  await billing.suspendAccount(admin, account.id, { suspended: true, reason: "Chargeback" });
  await assert.rejects(core.addStudents(schoolA, a, { admissionNo: "S1", fullName: "Sus Pended" }), status(402, /suspended/));
  await assert.rejects(billing.checkout(schoolA, "school", a, { plan: "school-annual" }, "https://example.com"), status(403));
  await billing.suspendAccount(admin, account.id, { suspended: false });
});

test("billing tables are closed to every ordinary user in the database itself", async () => {
  for (const table of ["billing_plans", "billing_accounts", "billing_subscriptions", "billing_invoices", "billing_payments", "billing_events"]) {
    const found = await tenancy.withContext({ userId: schoolA.id, schoolId: a }, tx => tx.execute(sql.raw("SELECT 1 FROM gradepath." + table)));
    assert.equal(found.rows.length, 0, table);
  }
  await assert.rejects(tenancy.withContext({ userId: schoolA.id, schoolId: a }, tx => tx.execute(sql`INSERT INTO gradepath.billing_accounts(id, category, school_id, created_at) VALUES ('x', 'school', ${b}, 0)`)), denied);
  await assert.rejects(tenancy.withContext({ platform: true }, tx => tx.execute(sql`UPDATE gradepath.billing_payments SET amount_kobo = 1`)), denied, "even the platform can't rewrite an amount");
});

test("organisations: a school joins only when its own owner agrees, and shares totals, not records", async () => {
  org = (await orgs.create(head, { name: "Unity Schools", slug: "unity-group" })).organisation.id;
  const { code } = await orgs.joinCode(head, org, { campusName: "North" });
  await assert.rejects(orgs.join(teacher, a, { code }), status(403));
  assert.equal((await orgs.join(schoolA, a, { code })).confirm, false, "shows who is asking before anything changes");
  assert.equal((await orgs.dashboard(head, org)).campuses.length, 0);
  assert.equal((await orgs.join(schoolA, a, { code, confirm: true })).organisation, "Unity Schools");
  await assert.rejects(orgs.join(schoolB, b, { code, confirm: true }), status(400), "a code works once");
  await orgs.join(schoolB, b, { code: (await orgs.joinCode(head, org, { campusName: "South" })).code, confirm: true });
  const view = await orgs.dashboard(head, org);
  assert.deepEqual([view.campuses.map(c => c.name), view.totals.students, view.totals.staff], [["North", "South"], 4, 3]);
  assert.doesNotMatch(JSON.stringify(view), /One Pupil/);
  await assert.rejects(core.listStudents(head, a), status(403), "the organisation's owner has no role in the school");
  const other = (await orgs.create(outsider, { name: "Other Group", slug: "other-group" })).organisation.id;
  await assert.rejects(orgs.join(schoolA, a, { code: (await orgs.joinCode(outsider, other)).code, confirm: true }), status(409));
  await assert.rejects(orgs.dashboard(outsider, org), status(403));
  await assert.rejects(tenancy.withContext({ userId: outsider.id, orgId: other }, tx => tx.execute(sql`INSERT INTO gradepath.organisation_schools(id, organisation_id, school_id, joined_at) VALUES ('grab', ${other}, ${b}, 0)`)), denied);
  assert.equal((await tenancy.withContext({ userId: outsider.id, orgId: org }, tx => tx.execute(sql`SELECT 1 FROM gradepath.organisation_schools`))).rows.length, 0);
});

test("campus-wide permission: a viewer sees only the campuses they were given", async () => {
  await assert.rejects(orgs.invite(head, org, { email: viewer.email, role: "viewer", campuses: ["elsewhere"] }), status(400));
  const { code } = await orgs.invite(head, org, { email: viewer.email, role: "viewer", campuses: [b] });
  await assert.rejects(orgs.acceptInvite(outsider, { code }), status(403));
  await orgs.acceptInvite(viewer, { code });
  assert.deepEqual((await orgs.dashboard(viewer, org)).campuses.map(c => c.name), ["South"]);
  await assert.rejects(orgs.joinCode(viewer, org), status(403));
  await assert.rejects(tenancy.withContext({ userId: viewer.id, orgId: org }, async tx => { const r = await tx.execute(sql`UPDATE gradepath.organisation_members SET role = 'owner' WHERE user_id = ${viewer.id} RETURNING role`); if (!r.rows.length) throw Object.assign(new Error("permission denied: nothing changed")); }), denied);
});

test("an organisation's plan covers its campuses with shared limits, until a campus leaves", async () => {
  await billing.savePlan(admin, "organisation-annual", { name: "Institution annual", amount: "500000", onSale: true, limits: { students: 5, campuses: 2 } });
  const bought = await billing.checkout(head, "organisation", org, { plan: "organisation-annual" }, "https://example.com");
  pay(bought.reference); await billing.verify(head, "organisation", org, bought);
  await core.addStudents(schoolB, b, { admissionNo: "B1", fullName: "South One" });
  await assert.rejects(core.addStudents(schoolB, b, { admissionNo: "B2", fullName: "South Two" }), status(402, /all campuses/));
  await assert.rejects(orgs.joinCode(head, org), status(402));
  await orgs.leave(schoolB, b);
  assert.equal((await orgs.dashboard(head, org)).campuses.length, 1);
  await assert.rejects(core.addStudents(schoolB, b, { admissionNo: "B2", fullName: "South Two" }), status(402, /Free plan/), "back on its own plan");
  assert.equal((await orgs.forSchool(schoolB, b)).link, null);
});
