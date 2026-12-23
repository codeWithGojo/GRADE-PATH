// Drives school money in Chromium: a bursar asks, the owner approves, and the statement and budget follow.
// Usage: node scripts/e2e-finance.mjs [screenshot-folder]
import assert from "node:assert/strict";
import { call, person, problems, open, shot, settle, tab, tidy, openMore, send, step, overflow, finish } from "./e2e-kit.mjs";

try {
  const [owner, bursar, principal] = await Promise.all(["owner", "bursar", "principal"].map(n => person("e2e-" + n + "@example.com")));
  const post = async (path, body, who = owner) => { const r = await call(path, { method: "POST", body, cookie: who.cookie }); if (r.data.error) throw new Error(path + ": " + r.data.error); return r.data; };
  const { school } = await post("/schools", { name: "Unity College", slug: "unity" }), at = "/schools/" + school.id + "/";
  const { session } = await post(at + "sessions", { name: "2026/2027" }), { term } = await post(at + "terms", { sessionId: session.id, number: 1 }); await post(at + "terms/" + term.id + "/current", {});
  for (const [who, email, roleId] of [[bursar, "bursar", "bursar"], [principal, "principal", "principal"]]) { const { token } = await post(at + "invites", { email: "e2e-" + email + "@example.com", role: "teacher", roleId }); await post("/invites/accept", { token }, who); }
  const { class: klass } = await post(at + "classes", { name: "SS1 A", level: "SS1" });
  await post(at + "students", { students: [{ admissionNo: "A/1", fullName: "Ada Obi", classId: klass.id }, { admissionNo: "A/2", fullName: "Bola Ade", classId: klass.id }] }); await post(at + "fees", { name: "Tuition", amount: "50000" });

  const pause = async (page, ms = 500) => { await page.waitForTimeout(ms); await settle(page); }, staff = async (who, options) => { const page = await open(who, "/for-schools", options); await page.locator("#school-ops").waitFor(); await settle(page); return page; };
  const names = page => page.locator("#school-ops [role=tab]").allTextContents();
  const b = await staff(bursar), bb = b.locator("#school-ops"), o = await staff(owner), ob = o.locator("#school-ops");
  await tab(b, "Money"); await tidy(b, "Money, empty"); let d = await openMore(b, "Categories"); await send(d, "Add the usual expense categories"); await pause(b); d = await openMore(b, "Categories"); await send(d, "Add the usual income categories"); await pause(b); step("a bursar sets the usual categories");
  d = await openMore(b, "Give a scholarship"); await b.waitForFunction(() => document.querySelectorAll("#ws-scholars option").length === 2); await d.getByLabel(/^Student/).fill("Bola Ade (A/2)"); await d.getByLabel("Scholarship name").fill("Merit award"); await d.getByLabel("Percent off the fees").fill("50"); await d.getByLabel("Why?").fill("Best result in JSS3"); await send(d, "Ask for approval"); await pause(b, 1500);
  d = await openMore(b, "Ask for an expense"); await d.getByLabel("What is it for?").fill("Diesel for the generator"); await d.getByLabel(/Amount/).fill("12,000"); await send(d, "Ask for approval"); await pause(b, 1500); assert.equal(await bb.getByRole("button", { name: "Approve", exact: true }).count(), 0); d = await openMore(b, "Requests"); assert.match(await d.innerText(), /Diesel/); step("the bursar asks, and can't approve");

  await tab(o, "Money"); assert.match(await ob.innerText(), /Waiting for you/); await tidy(o, "Money, owner"); await shot(o, "money-owner");
  for (let i = 0; i < 2; i++) { await send(ob, "Approve"); await pause(o); } assert.doesNotMatch(await ob.innerText(), /Waiting for you/); step("the owner approves both");
  await b.reload(); await bb.waitFor(); await settle(b); await tab(b, "Money"); d = await openMore(b, "Requests"); await send(d, "Mark as paid"); d = bb.locator(".ws-box"); await d.getByLabel(/reference/).fill("FT-9001"); await send(d, "Save as paid"); await pause(b); assert.match(await bb.locator(".ws-stats").innerText(), /₦12,000/); step("the expense is paid and counted");

  await tab(b, "School fees"); d = await openMore(b, "Send invoices"); await send(d, "Send invoices"); await tab(b, "School fees"); assert.match(await bb.innerText(), /₦25,000/); step("the scholarship comes off the new invoice");
  await bb.locator("tr", { hasText: "Ada Obi" }).getByRole("button", { name: "Open" }).click(); await pause(b); d = bb.locator(".ws-box"); await d.getByLabel(/^Amount/).last().waitFor({ state: "attached" }); const payForm = d.locator("form", { hasText: "Record payment" }); await payForm.getByLabel(/Amount/).fill("30000"); await payForm.getByLabel(/reference/).fill("FT-1"); await send(payForm, "Record payment"); await pause(b, 1800);
  const openAda = async () => { await bb.locator("tr", { hasText: "Ada Obi" }).getByRole("button", { name: "Open" }).click(); await pause(b); }; await openAda(); await send(d, "Refund"); const refund = d.locator("form", { hasText: "Refund date" }); await refund.getByLabel(/Amount/).fill("10000"); await refund.locator("select[name=method]").selectOption("cash"); await refund.getByLabel("Why?").fill("Paid twice at the bank"); await shot(b, "money-invoice"); await send(refund, "Ask for approval"); await pause(b, 1500);
  await openAda(); assert.match(await d.innerText(), /Refund waiting for approval/); await tidy(b, "invoice"); step("a refund is asked for from the payment");
  await o.reload(); await ob.waitFor(); await settle(o); await tab(o, "Money"); await send(ob, "Approve"); await pause(o); assert.match(await ob.locator(".ws-stats").innerText(), /₦20,000/); d = await openMore(o, "Statement"); assert.match(await d.innerText(), /Refunds given back/); assert.match(await d.innerText(), /₦8,000/);
  await openMore(o, "Budgets"); await openMore(o, "New budget"); const make = o.locator("form", { hasText: "Create budget" }); await make.locator("input[name=name]").fill("2026/2027"); await make.getByLabel("First day").fill("2026-09-01"); await make.getByLabel("Last day").fill("2027-08-31"); await make.getByLabel(/Fuel and power/).fill("100000"); await send(make, "Create budget"); await pause(o); await openMore(o, "Budgets"); await send(ob, "Open"); await pause(o); assert.match(await ob.innerText(), /₦100,000/); await tidy(o, "budget"); await shot(o, "money-budget"); step("the statement and a budget show it");
  await tab(o, "Activity log"); assert.match(await ob.innerText(), /Approved a refund/);

  const p = await staff(principal); assert.ok(!(await names(p)).some(n => ["Money", "School fees"].includes(n))); step("the principal sees no money");
  const m = await staff(bursar, { viewport: { width: 360, height: 780 }, colorScheme: "dark" }); await tab(m, "Money"); for (const part of ["Statement", "Requests", "Budgets", "Ask for an expense"]) await openMore(m, part); await overflow(m, "phone money"); await tidy(m, "phone money"); await shot(m, "money-phone"); step("360 px wide in dark theme");
} catch (error) { problems.push(error.stack); }
await finish("All money screens passed.");
