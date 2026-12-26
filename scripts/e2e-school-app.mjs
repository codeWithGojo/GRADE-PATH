// School Box online: signing in, the menu, the address of each page, the badge, tidying the menu, and small screens.
// Usage: node scripts/e2e-school-app.mjs [screenshot-folder]
import assert from "node:assert/strict";
import { base, call, person, problems, open, shot, settle, tab, tidy, pages, send, step, overflow, finish } from "./e2e-kit.mjs";

try {
  const [owner, teacher, fresh] = await Promise.all(["owner", "teacher", "fresh"].map(n => person("e2e-" + n + "@example.com")));
  const post = async (path, body, who = owner) => (await call(path, { method: "POST", body, cookie: who.cookie })).data;
  const { school } = await post("/schools", { name: "Valencia College", slug: "valencia" }), at = "/schools/" + school.id + "/";
  await post("/invites/accept", { token: (await post(at + "invites", { email: "e2e-teacher@example.com", role: "teacher" })).token }, teacher);
  const ready = async page => { await page.waitForFunction(() => document.querySelector("#sb-nav a[aria-current]")); await settle(page); }, title = page => page.locator("#sb-title").innerText();

  const g = await open(null, "/school#calendar"); await g.locator("#sb-gate").waitFor(); assert.ok(!await g.locator("#sb-app").isVisible()); await shot(g, "sign-in");
  const gate = g.locator("#sb-gate"); await gate.getByLabel("Email").fill("e2e-owner@example.com"); await gate.getByLabel("Password").fill("wrong password 1"); await gate.getByRole("button", { name: "Sign in" }).click(); await g.locator("#sb-gate .status[data-tone=error]").waitFor();
  await gate.getByLabel("Password").fill("correct horse battery"); await gate.getByRole("button", { name: "Sign in" }).click(); await ready(g); assert.equal(await title(g), "Calendar", "signing in lands on the page that was asked for");
  await g.getByRole("button", { name: "Sign out" }).click(); await g.locator("#sb-gate").waitFor(); step("someone signs in, lands where they were going, and signs out");

  const o = await open(owner, "/school"); await ready(o); assert.equal(await title(o), "Today"); assert.match(await o.locator("#school-ops").innerText(), /Finish setting up/); await shot(o, "today");
  for (const name of await pages(o)) { await tab(o, name); assert.equal(await o.locator("#schools > section:visible").count(), 1, name + " shows one page"); assert.ok((await o.locator("#schools").innerText()).trim().length > 10, name + " is not empty"); }
  await tab(o, "Calendar"); await tab(o, "Classes and subjects"); await shot(o, "classes"); await o.goBack(); await o.waitForFunction(() => document.getElementById("sb-title").textContent === "Calendar"); await o.reload(); await ready(o); assert.equal(await title(o), "Calendar"); step("every page opens, and Back and Refresh keep the place");

  await tab(o, "Badge and menu"); const look = o.locator("#school-ops"); await look.getByLabel("School colour").fill("#7a1fa2"); await look.getByLabel("Badge shape").selectOption("shield"); await look.getByLabel(/Letters on the badge/).fill("vc"); await shot(o, "badge"); await send(look, "Save badge"); await o.locator("#sb-brand svg.school-badge").waitFor();
  await look.getByLabel(/Your own logo/).setInputFiles("brand/icon-512.png"); await o.locator(".sb-preview img").waitFor(); await send(look, "Save badge"); await o.locator("#sb-brand img.school-badge").waitFor();
  await look.getByLabel(/Your own logo/).setInputFiles({ name: "x.png", mimeType: "image/png", buffer: Buffer.from("not a picture") }); await look.getByText(/Upload the logo as/).waitFor();
  await tab(o, "Today"); await tab(o, "Badge and menu"); await look.getByRole("checkbox", { name: "Assignments" }).uncheck(); await look.getByLabel("Page staff start on").selectOption("timetable"); await send(look, "Save menu"); assert.ok(!(await pages(o)).includes("Assignments")); step("the school sets its badge, colour and menu");
  const t = await open(teacher, "/school"); await ready(t); assert.equal(await title(t), "Timetable"); await t.locator("#sb-brand img.school-badge").waitFor(); const seen = await pages(t); assert.ok(!seen.includes("Assignments")); for (const no of ["Money", "Payroll", "Roles", "Badge and menu", "School setup", "Invite staff"]) assert.ok(!seen.includes(no), no);
  await t.goto(base + "/school#payroll"); await ready(t); assert.notEqual(await title(t), "Payroll", "an address doesn't open what a role doesn't allow");
  await t.getByRole("button", { name: "Settings", exact: true }).click(); await settle(t); assert.equal(await title(t), "Settings"); await t.getByRole("radio", { name: "Dark" }).check(); assert.equal(await t.evaluate(() => document.documentElement.dataset.theme), "dark"); await t.getByRole("radio", { name: "Light" }).check(); await t.locator("#school-ops").getByRole("link", { name: "Edit menu" }).click(); await settle(t); await t.getByRole("checkbox", { name: "Calendar" }).check(); await send(t.locator("#school-ops"), "Save my menu"); assert.equal((await pages(t))[0], "Calendar"); await tidy(t, "Edit menu"); await shot(t, "teacher-menu"); step("a teacher sees only their pages, and pins one");
  const f = await open(fresh, "/school"); await f.locator("#sa-create").waitFor(); assert.deepEqual((await pages(f)).slice(0, 1), ["Your school"]); await shot(f, "no-school"); step("someone without a school can create or join one");

  for (const [width, dark] of [[360, true], [360, false], [768, false], [1024, true]]) {
    const m = await open(owner, "/school", { viewport: { width, height: 780 }, colorScheme: dark ? "dark" : "light" }); await ready(m); const list = await pages(m);
    for (const name of list) { await tab(m, name); await overflow(m, name + " at " + width + " px"); }
    if (width === 360) { await m.locator("#sb-menu").click(); await shot(m, "menu-360-" + (dark ? "dark" : "light")); await m.keyboard.press("Escape"); await m.locator("#sb-nav").waitFor({ state: "hidden" }); } else await shot(m, "at-" + width);
    await m.context().close();
  }
  step("every page fits 360, 768 and 1024 px");
} catch (error) { problems.push(error.stack); }
await finish("School Box online passed.");
