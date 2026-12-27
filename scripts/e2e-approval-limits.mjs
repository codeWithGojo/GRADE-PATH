// Drives approval limits in Chromium: the owner sets one with two steps, a bursar and then a director approve a large expense, and a small
// one split in two is counted together. Usage: node scripts/e2e-approval-limits.mjs [screenshot-folder]
import assert from "node:assert/strict";
import { call, person, problems, open, shot, settle, tab, openMore, step, overflow, finish } from "./e2e-kit.mjs";

try {
  const [owner, clerk, bursar, director] = await Promise.all(["owner", "clerk", "bursar", "director"].map(n => person("e2e-" + n + "@example.com")));
  const post = async (path, body, who = owner) => (await call(path, { method: "POST", body, cookie: who.cookie })).data, get = async (path, who = owner) => (await call(path, { cookie: who.cookie })).data;
  const { school } = await post("/schools", { name: "Unity College", slug: "unity" }), at = "/schools/" + school.id + "/", role = await post(at + "roles", { name: "Director", permissions: ["finance.view", "finance.approve"] });
  for (const [who, name, roleId] of [[clerk, "clerk", "accountant"], [bursar, "bursar", "bursar"]]) { const { token } = await post(at + "invites", { email: "e2e-" + name + "@example.com", role: "teacher", roleId }); await post("/invites/accept", { token }, who); }
  await post(at + "finance-categories", { kind: "expense", names: ["Fuel"] }); const fuel = (await get(at + "finance-setup")).categories[0].id, spend = (title, amount) => post(at + "finance-requests", { kind: "expense", title, amount, categoryId: fuel, reason: "For the generator" }, clerk);
  await spend("Sent before", "900000");
  const pause = async page => { await page.waitForTimeout(1100); await settle(page); }, staff = async (who, options) => { const page = await open(who, "/school", options); await page.locator("#school-ops").waitFor(); await settle(page); await tab(page, "Approval Centre"); return page; };

  const o = await staff(owner), box = o.locator("#school-ops"); await openMore(o, "Approval limits for money"); assert.match(await box.innerText(), /No limits yet[\s\S]*1 request is already waiting/);
  await box.getByRole("button", { name: "Set a limit" }).click(); const form = box.getByRole("region", { name: "Set a limit" }), band = n => form.locator("fieldset").nth(n);
  await form.getByRole("button", { name: "Save limit" }).click(); await o.getByText("Choose who approves each amount.").first().waitFor(); step("a limit with nobody to approve isn't saved");
  await band(0).getByLabel("Up to (₦)").fill("100,000"); await band(0).getByLabel("Who approves").selectOption({ label: "Bursar" }); await band(1).getByLabel("Who approves").selectOption({ label: "Bursar" }); await band(1).getByRole("button", { name: "Add a step" }).click(); await band(1).getByLabel("Then").selectOption({ label: "Director (nobody yet)" }); await shot(o, "limits-editor");
  await form.getByRole("button", { name: "Add an amount" }).click(); assert.equal(await form.locator("fieldset").count(), 3); assert.equal(await band(0).getByLabel("Up to (₦)").inputValue(), "100,000", "what was typed stays"); await band(1).getByRole("button", { name: "Remove this amount" }).click(); assert.equal(await band(1).getByLabel("Then").inputValue(), role.id);
  await form.getByRole("button", { name: "Save limit" }).click(); await pause(o); await openMore(o, "Approval limits for money"); assert.match(await box.innerText(), /Nobody has this role yet, so only the owner can approve its step: Director/); assert.match(await box.innerText(), /Every kind of request, whole school[\s\S]*Up to ₦100,000: Bursar[\s\S]*Above that: Bursar, then Director/); await shot(o, "limits-saved"); step("the owner sets a limit with two steps");
  const { token } = await post(at + "invites", { email: "e2e-director@example.com", role: "teacher", roleId: role.id }); await post("/invites/accept", { token }, director);

  await spend("New generator", "750000"); const b = await staff(bursar), row = (page, text) => page.getByRole("region", { name: "Waiting for you" }).locator("tbody tr", { hasText: text });
  assert.match(await row(b, "New generator").innerText(), /Waiting for Bursar \(step 1 of 2\)/); assert.equal(await b.getByText("Approval limits for money").count(), 0, "a bursar doesn't set limits"); const d = await staff(director); assert.equal(await row(d, "New generator").count(), 0);
  await row(b, "New generator").getByRole("button", { name: "Approve" }).click(); await b.getByText("It now goes to Director.").first().waitFor(); await pause(b); assert.equal(await row(b, "New generator").count(), 0); step("the bursar approves the first step and it moves on");
  await d.reload(); await d.locator("#school-ops").waitFor(); await settle(d); await tab(d, "Approval Centre"); assert.match(await row(d, "New generator").innerText(), /step 2 of 2[\s\S]*Approved by [\s\S]* as Bursar/); await shot(d, "limits-director"); await row(d, "New generator").getByRole("button", { name: "Approve" }).click(); await pause(d); step("the director approves the last step");
  assert.equal((await get(at + "finance-requests")).requests.find(r => r.title === "New generator").status, "approved");

  await spend("Diesel part two", "60000"); await tab(b, "Today"); await tab(b, "Approval Centre"); assert.match(await row(b, "Diesel part two").innerText(), /Counted together with REQ-[\s\S]* in all/); step("a small request after a large one is counted together with it");
  await tab(b, "Money"); assert.match(await b.locator("#school-ops").innerText(), /Diesel part two/); await openMore(b, "Requests ("); await shot(b, "limits-money");
  await tab(o, "Activity log"); assert.match(await box.innerText(), /Set an approval limit[\s\S]*was no limit, now up to ₦100,000: Bursar/); step("the change is in the activity log");

  const m = await staff(owner, { viewport: { width: 360, height: 780 }, colorScheme: "dark" }); await openMore(m, "Approval limits for money"); await m.getByRole("button", { name: "Change" }).click(); await overflow(m, "phone limits"); await shot(m, "limits-phone"); await m.locator("#school-ops").getByRole("button", { name: "Remove", exact: true }).click(); await pause(m); assert.deepEqual((await get(at + "approval-limits")).limits, []); step("360 px wide in dark theme, and a limit is removed");
} catch (error) { problems.push(error.stack); }
await finish("All approval limit screens passed.");
