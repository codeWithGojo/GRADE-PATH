// Drives the Approval Centre in Chromium: money, leave, payroll and a journal wait in one list; the owner decides on each, a bursar sees
// only money, and a teacher has no such page. Usage: node scripts/e2e-approval-centre.mjs [screenshot-folder]
import assert from "node:assert/strict";
import { call, person, problems, open, shot, settle, tab, pages, tidy, openMore, send, step, overflow, finish } from "./e2e-kit.mjs";

try {
  const [owner, bursar, officer, keeper, teacher] = await Promise.all(["owner", "bursar", "officer", "keeper", "teacher"].map(n => person("e2e-" + n + "@example.com")));
  const post = async (path, body, who = owner) => { const r = await call(path, { method: "POST", body, cookie: who.cookie }); if (r.data.error) throw new Error(path + ": " + r.data.error); return r.data; }, get = async (path, who = owner) => (await call(path, { cookie: who.cookie })).data;
  const { school } = await post("/schools", { name: "Unity College", slug: "unity" }), at = "/schools/" + school.id + "/", day = plus => new Date(Date.now() + 3_600_000 + plus * 86_400_000).toISOString().slice(0, 10);
  for (const [who, email, roleId] of [[bursar, "bursar", "bursar"], [officer, "officer", "payroll_officer"], [keeper, "keeper", "bookkeeper"], [teacher, "teacher"]]) { const { token } = await post(at + "invites", { email: "e2e-" + email + "@example.com", role: "teacher", roleId }); await post("/invites/accept", { token }, who); }
  await post(at + "directory/" + teacher.id, { fullName: "Tolu Ade" }); await post(at + "directory/" + bursar.id, { fullName: "Bisi Ojo" });
  await post(at + "finance-categories", { kind: "expense", names: ["Fuel"] }); const fuel = (await get(at + "finance-setup")).categories[0].id, spend = (who, title) => post(at + "finance-requests", { kind: "expense", title, amount: "9000", categoryId: fuel, reason: "For the generator" }, who);
  await spend(bursar, "Diesel"); await spend(bursar, "Second drum"); await spend(owner, "New roof");
  await post(at + "leave-types", { name: "Annual leave", days: 10 }); const monday = day((8 - new Date(day(14)).getUTCDay()) % 7 + 14), type = (await get(at + "leave", teacher)).types[0].id; await post(at + "leave", { typeId: type, startsOn: monday, endsOn: monday, reason: "Family matter" }, teacher);
  await post(at + "salaries/" + teacher.id, { from: day(0).slice(0, 8) + "01", lines: [{ kind: "earning", name: "Basic", amount: "80000" }] }, officer); const { run } = await post(at + "payroll", { month: day(0).slice(0, 7) }, officer); await post(at + "payroll/" + run.id + "/step", { step: "send" }, officer);
  await post(at + "ledger-open", { startsOn: day(-5), cash: "5000", bank: "90000" }); const { accounts } = await get(at + "ledger", keeper), account = name => accounts.find(a => a.name === name).id;
  await post(at + "journals", { memo: "Cash to the bank", lines: [{ accountId: account("Bank"), debit: "4000" }, { accountId: account("Cash in hand"), credit: "4000" }] }, keeper);

  const pause = async page => { await page.waitForTimeout(1100); await settle(page); }, staff = async (who, options) => { const page = await open(who, "/school", options); await page.locator("#school-ops").waitFor(); await settle(page); return page; };
  const o = await staff(owner), box = o.locator("#school-ops"), row = text => box.getByRole("region", { name: "Waiting for you" }).locator("tbody tr", { hasText: text }), rows = () => box.getByRole("region", { name: "Waiting for you" }).locator("tbody tr").count();
  await tab(o, "Today"); assert.match(await box.innerText(), /2\s+payment requests to approve[\s\S]*1\s+leave request to decide[\s\S]*1\s+payroll to approve[\s\S]*1\s+journal to approve/); await box.getByRole("link", { name: /payroll to approve/ }).click(); await pause(o);
  assert.equal(await o.locator("#sb-title").innerText(), "Approval Centre"); assert.equal(await rows(), 5); const all = await box.innerText(); assert.match(all, /Diesel[\s\S]*Tolu Ade[\s\S]*Annual leave[\s\S]*Family matter[\s\S]*Cash to the bank[\s\S]*debit ₦4,000/); assert.match(all, /You asked for[\s\S]*New roof/);
  await tidy(o, "Approval Centre"); await shot(o, "centre-owner"); step("Today leads to one list with everything that waits");

  await box.getByLabel("Show").selectOption({ label: "Money (2)" }); assert.equal(await rows(), 2); await row("Diesel").getByRole("button", { name: "Approve" }).click(); await pause(o); assert.equal(await rows(), 1); await box.getByRole("button", { name: "Reject" }).click(); await pause(o); assert.equal(await rows(), 3); step("one request approved, one rejected with a reason");
  await row("Tolu Ade").getByRole("button", { name: "Approve" }).click(); await pause(o); await row("Cash to the bank").getByRole("button", { name: "Approve" }).click(); await pause(o); assert.equal(await rows(), 1);
  assert.equal(await row(run.name).getByRole("button", { name: "Approve" }).count(), 0, "a payroll is opened before it is approved"); await row(run.name).getByRole("button", { name: "Open" }).click(); await pause(o); const card = box.locator(".ws-box").first(); assert.match(await card.innerText(), /Tolu Ade[\s\S]*₦80,000/); await shot(o, "centre-payroll"); await card.getByRole("button", { name: "Approve", exact: true }).click(); await pause(o); await pause(o);
  assert.match(await box.innerText(), /Nothing is waiting for you/); const d = await openMore(o, "Your latest decisions"); assert.match(await d.innerText(), /Payroll[\s\S]*Approved[\s\S]*Second drum[\s\S]*Rejected[\s\S]*Tested/); step("leave, journal and payroll approved, and the decisions are listed");
  await box.getByRole("button", { name: "Cancel" }).click(); await pause(o); assert.doesNotMatch(await box.innerText(), /You asked for/); await spend(owner, "New gate"); step("the owner takes back a request");
  assert.equal((await get(at + "payroll/" + run.id)).run.status, "approved"); assert.deepEqual((await get(at + "finance-requests")).requests.map(r => r.title + " " + r.status).sort(), ["Diesel approved", "New gate pending", "New roof cancelled", "Second drum rejected"]); assert.equal((await get(at + "leave")).team[0].status, "approved");

  const b = await staff(bursar), bb = b.locator("#school-ops"); await tab(b, "Approval Centre"); assert.match(await bb.innerText(), /New gate/); assert.doesNotMatch(await bb.innerText(), /Tolu|payroll|Cash to the bank/i); step("the bursar sees only money");
  const t = await staff(teacher); assert.ok(!(await pages(t)).includes("Approval Centre")); step("a teacher with nothing to approve has no such page");
  await Promise.all([spend(bursar, "A long request name for a phone to wrap properly"), post(at + "journals", { memo: "More cash to the bank", lines: [{ accountId: account("Bank"), debit: "100" }, { accountId: account("Cash in hand"), credit: "100" }] }, keeper)]);
  const m = await staff(owner, { viewport: { width: 360, height: 780 }, colorScheme: "dark" }); await tab(m, "Approval Centre"); await overflow(m, "phone Approval Centre"); for (const b of await m.locator(".sb-cards button").all()) { const at = await b.boundingBox(); assert.ok(at.x >= 0 && at.x + at.width <= 360, "a button is off the screen"); } await shot(m, "centre-phone"); step("360 px wide in dark theme");
} catch (error) { problems.push(error.stack); }
await finish("All Approval Centre screens passed.");
