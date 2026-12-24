// Drives staff notifications in Chromium: an owner is told about a request, opens it, turns a kind off, and rearranges Today; the
// person who asked hears the answer. Usage: node scripts/e2e-notices.mjs [screenshot-folder]
import assert from "node:assert/strict";
import { call, person, problems, open, shot, settle, tab, openMore, send, step, overflow, finish } from "./e2e-kit.mjs";

try {
  const [owner, bursar] = await Promise.all(["owner", "bursar"].map(n => person("e2e-" + n + "@example.com")));
  const post = async (path, body, who = owner) => { const r = await call(path, { method: "POST", body, cookie: who.cookie }); if (r.data.error) throw new Error(path + ": " + r.data.error); return r.data; }, get = async (path, who = owner) => (await call(path, { cookie: who.cookie })).data;
  const { school } = await post("/schools", { name: "Unity College", slug: "unity" }), at = "/schools/" + school.id + "/";
  const { token } = await post(at + "invites", { email: "e2e-bursar@example.com", role: "teacher", roleId: "bursar" }); await post("/invites/accept", { token }, bursar);
  await post(at + "finance-categories", { kind: "expense", names: ["Fuel"] }); const fuel = (await get(at + "finance-setup")).categories[0].id, spend = title => post(at + "finance-requests", { kind: "expense", title, amount: "9000", categoryId: fuel }, bursar);
  await spend("Diesel"); await spend("A very long request name that has to wrap neatly on a small phone screen without pushing anything off the side");
  const staff = async (who, options) => { const page = await open(who, "/school", options); await page.locator("#school-ops").waitFor(); await settle(page); return page; };
  const headings = page => page.locator("#school-ops-body h3").allTextContents(), badge = page => page.locator("#sb-nav .sb-count");

  const o = await staff(owner), box = o.locator("#school-ops"); assert.match(await box.innerText(), /2 new notifications/); assert.match(await badge(o).first().innerText(), /2/);
  await box.getByRole("link", { name: "2 new notifications" }).click(); await o.locator(".sb-notices").waitFor(); await settle(o); assert.equal(await o.locator(".sb-new").count(), 2); assert.match(await box.innerText(), /Email isn't set up/); assert.equal(await box.getByLabel("Email me too").count(), 0); await shot(o, "notices"); step("the owner is told about two requests");
  await box.getByRole("link", { name: "Request to approve: Diesel" }).click(); await o.locator("#sb-title", { hasText: "Approval Centre" }).waitFor(); await settle(o); await o.waitForFunction(() => document.querySelector("#sb-nav .sb-count")?.textContent.startsWith("1")); step("opening one marks it read");
  await o.locator("tbody tr", { hasText: "Diesel" }).getByRole("button", { name: "Approve" }).click(); await o.waitForTimeout(1000); await settle(o);
  const b = await staff(bursar); assert.match(await b.locator("#school-ops").innerText(), /1 new notification\b/); await b.goto(b.url().split("#")[0] + "#notices"); await b.locator(".sb-new", { hasText: "Diesel was approved" }).waitFor(); await settle(b); await b.getByRole("button", { name: "Mark all as read" }).click(); await b.locator(".sb-new").waitFor({ state: "detached" }); await settle(b); assert.equal(await badge(b).count(), 0); step("the bursar hears the answer and marks it read");

  await o.evaluate(() => { location.hash = "notices"; }); await o.locator(".sb-notices").waitFor(); await settle(o); await box.getByRole("group", { name: "Something needs your decision" }).getByLabel("Show here").uncheck(); await send(box, "Save choices"); await o.getByText("No notifications yet.").waitFor(); assert.equal(await badge(o).count(), 0); await spend("Gravel"); step("a kind turned off is no longer shown");
  await tab(o, "Today"); const before = await headings(o); assert.ok(before.indexOf("Waiting for you") < before.indexOf("Coming up"), before.join()); assert.match(await box.innerText(), /payment requests to approve/, "what waits is still on Today");
  const d = await openMore(o, "Arrange this page"); await d.getByRole("button", { name: "Move Coming up up" }).click(); assert.equal(await o.evaluate(() => document.activeElement.getAttribute("aria-label")), "Move Coming up up"); await d.getByRole("checkbox", { name: "Figures" }).uncheck(); assert.equal(await d.getByRole("checkbox", { name: "Waiting for you" }).count(), 0); await shot(o, "arrange"); await send(d, "Save"); await o.waitForFunction(() => !document.querySelector("#school-ops-body .ws-stats")); await settle(o);
  const after = await headings(o); assert.ok(after.indexOf("Coming up") < after.indexOf("Waiting for you"), after.join()); step("Today is rearranged");
  const m = await staff(owner, { viewport: { width: 360, height: 780 }, colorScheme: "dark" }); assert.equal(await m.locator("#school-ops-body .ws-stats").count(), 0, "the same on another device"); await openMore(m, "Arrange this page"); await overflow(m, "phone Today"); await shot(m, "phone-today");
  await send(await openMore(m, "Arrange this page"), "Put it back as it was"); await m.locator("#school-ops-body .ws-stats").waitFor(); await settle(m);
  await post(at + "my-choices", { notices: { approval: { on: true } } }); await m.evaluate(() => { location.hash = "notices"; }); await m.locator(".sb-notices").waitFor(); await settle(m); await overflow(m, "phone Notifications"); await shot(m, "phone-notices"); step("fits a phone, in dark");
} catch (error) { problems.push(error.stack); }
await finish("The notifications and Today choices passed.");
