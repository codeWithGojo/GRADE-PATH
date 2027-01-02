// Drives stand-ins, deadlines, reminders and the report in Chromium: a director names a stand-in, who takes their turn; the owner sets a
// deadline and reads the report; whoever asked sends a reminder. Usage: node scripts/e2e-approval-timing.mjs [screenshot-folder]
import assert from "node:assert/strict";
import { pg, call, person, problems, open, shot, settle, tab, openMore, step, overflow, finish } from "./e2e-kit.mjs";

try {
  const [owner, clerk, bursar, director] = await Promise.all(["owner", "clerk", "bursar", "director"].map(n => person("e2e-" + n + "@example.com")));
  const post = async (path, body, who = owner) => (await call(path, { method: "POST", body, cookie: who.cookie })).data, get = async (path, who = owner) => (await call(path, { cookie: who.cookie })).data;
  const { school } = await post("/schools", { name: "Unity College", slug: "unity" }), at = "/schools/" + school.id + "/", role = await post(at + "roles", { name: "Director", permissions: ["finance.view", "finance.approve"] });
  for (const [who, name, roleId] of [[clerk, "clerk", "accountant"], [bursar, "bursar", "bursar"], [director, "director", role.id]]) { const { token } = await post(at + "invites", { email: "e2e-" + name + "@example.com", role: "teacher", roleId }); await post("/invites/accept", { token }, who); }
  await post(at + "finance-categories", { kind: "expense", names: ["Fuel"] }); const fuel = (await get(at + "finance-setup")).categories[0].id, spend = (title, amount) => post(at + "finance-requests", { kind: "expense", title, amount, categoryId: fuel, reason: "For the generator" }, clerk);
  await post(at + "approval-limits", { days: 0, bands: [{ upTo: "", roles: [role.id] }] });
  /* As if it was sent some days ago. Only this throwaway database. */
  const age = async (title, days) => { await pg.exec("RESET ROLE; ALTER TABLE gradepath.finance_requests DISABLE TRIGGER USER"); await pg.query("UPDATE gradepath.finance_requests SET requested_at = requested_at - $2::bigint * 86400000, due_on = due_on - $2::int WHERE title = $1", [title, days]); await pg.exec("ALTER TABLE gradepath.finance_requests ENABLE TRIGGER USER; SET ROLE gradepath_app"); };
  const pause = async page => { await page.waitForTimeout(1500); await settle(page); }, staff = async (who, options) => { const page = await open(who, "/school", options); await page.locator("#school-ops").waitFor(); await settle(page); await tab(page, "Approval Centre"); return page; };
  const box = page => page.locator("#school-ops"), row = (page, text) => page.getByRole("region", { name: "Waiting for you" }).locator("tbody tr", { hasText: text });

  const o = await staff(owner); const limit = await openMore(o, "Deadline for money approvals"); await limit.getByLabel("Working days for each step").fill("2"); await limit.getByRole("button", { name: "Save deadline" }).click(); await pause(o); assert.match(await box(o).innerText(), /Deadline for money approvals \(2 working days\)/); step("the owner sets a deadline");
  await spend("New generator", "750000"); await spend("New tank", "300000");

  const d = await staff(director); assert.match(await row(d, "New generator").innerText(), /Due /); assert.equal(await d.getByText("Deadline for money approvals").count(), 0, "a director doesn't set the deadline"); assert.equal(await d.getByText("How long money approvals take").count(), 0);
  const mine = await openMore(d, "Stand-ins for money approvals (none)"); await mine.getByRole("button", { name: "Add stand-in" }).click(); await mine.getByText("Choose one.").waitFor(); assert.equal(await mine.getByLabel("Who is away?").count(), 0, "only for themselves");
  await mine.getByLabel("Who stands in?").selectOption(bursar.id); await mine.getByLabel("Last day").fill(new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10)); await shot(d, "timing-standin-form"); await mine.getByRole("button", { name: "Add stand-in" }).click(); await pause(d);
  await openMore(d, "Stand-ins for money approvals (1)"); assert.match(await box(d).innerText(), /You[\s\S]*e2e-bursar[\s\S]*Now/); await shot(d, "timing-standin-added"); step("a director names a stand-in");

  const b = await staff(bursar); assert.match(await box(b).innerText(), /You stand in for e2e-director until/); assert.match(await row(b, "New generator").innerText(), /stand-in for e2e-director/); await shot(b, "timing-standin-turn");
  assert.ok((await get(at + "my-notices", bursar)).notices.some(n => n.title === "You stand in for e2e-director"), "told about it"); await row(b, "New generator").getByRole("button", { name: "Approve" }).click(); await pause(b); assert.equal(await row(b, "New generator").count(), 0);
  await tab(b, "Money"); await openMore(b, "Requests ("); assert.match(await box(b).innerText(), /by e2e-bursar for e2e-director/); await shot(b, "timing-money"); step("the stand-in approves, and both names show");

  const c = await staff(clerk); assert.equal(await c.getByRole("button", { name: "Remind" }).count(), 0, "not on the day it was sent"); await age("New tank", 9); await c.reload(); await box(c).waitFor(); await settle(c); await tab(c, "Approval Centre"); await c.getByRole("button", { name: "Remind" }).click(); await c.getByText("Reminded. You can do this once a day.").first().waitFor(); await shot(c, "timing-remind");
  await c.getByRole("button", { name: "Remind" }).click(); await c.getByText("You already reminded them today.").first().waitFor(); assert.ok((await get(at + "my-notices", director)).notices.some(n => /^Reminder, still waiting: New tank/.test(n.title))); step("whoever asked reminds them, once a day");

  await o.reload(); await box(o).waitFor(); await settle(o); await tab(o, "Approval Centre"); assert.match(await row(o, "New tank").innerText(), /late\s*Was due/i); const report = await openMore(o, "How long money approvals take"); await report.getByRole("button", { name: "Show" }).click(); await report.getByText("By person").first().waitFor(); const said = await report.innerText();
  assert.match(said, /1 approved, 0 rejected/); assert.match(said, /1 of 1/); assert.match(said, /e2e-bursar[\s\S]*1 as a stand-in/); await shot(o, "timing-report"); step("the owner sees what is late, and the report");
  await tab(o, "Activity log"); const log = await box(o).innerText(); assert.match(log, /Added an approval stand-in/); assert.match(log, /Changed the approval deadline[\s\S]*was no deadline, now 2 working days for each step/); await shot(o, "timing-activity"); step("it is all in the activity log");

  const m = await staff(owner, { viewport: { width: 360, height: 780 }, colorScheme: "dark" }); const small = await openMore(m, "How long money approvals take"); await small.getByRole("button", { name: "Show" }).click(); await small.getByText("By person").first().waitFor(); await openMore(m, "Deadline for money approvals"); const all = await openMore(m, "Stand-ins for money approvals"); await overflow(m, "phone timing"); await shot(m, "timing-phone");
  await all.getByRole("button", { name: "End", exact: true }).click(); await pause(m); assert.deepEqual((await get(at + "approval-timing")).standins, []); step("360 px wide in dark theme, and the owner ends the stand-in");
} catch (error) { problems.push(error.stack); }
await finish("All approval timing screens passed.");
