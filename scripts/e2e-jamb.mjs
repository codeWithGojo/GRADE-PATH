// Drives school-run JAMB preparation in Chromium: enrol, schedule, sit a mock (with a refresh and a lost connection), compare.
// Usage: node scripts/e2e-jamb.mjs [screenshot-folder]
import assert from "node:assert/strict";
import { call, person, problems, open, shot, settle, tab, tidy, openMore, send, step, overflow, finish } from "./e2e-kit.mjs";

const local = ms => { const d = new Date(ms); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
try {
  const [owner, teacher, ada, bola] = await Promise.all(["owner", "teacher", "ada", "bola"].map(n => person("e2e-" + n + "@example.com")));
  const post = async (path, body, who = owner) => { const r = await call(path, { method: "POST", body, cookie: who.cookie }); if (r.data.error) throw new Error(path + ": " + r.data.error); return r.data; };
  const { school } = await post("/schools", { name: "Unity College", slug: "unity" }), at = "/schools/" + school.id + "/";
  const { session } = await post(at + "sessions", { name: "2026/2027" }), { term } = await post(at + "terms", { sessionId: session.id, number: 1 }); await post(at + "terms/" + term.id + "/current", {});
  const { token } = await post(at + "invites", { email: "e2e-teacher@example.com", role: "teacher" }); await post("/invites/accept", { token }, teacher);
  const { class: gold } = await post(at + "classes", { name: "SS3 Gold", level: "SS3", formTeacherId: teacher.id }), { class: blue } = await post(at + "classes", { name: "SS3 Blue", level: "SS3" });
  const { students } = await post(at + "students", { students: [{ admissionNo: "U/1", fullName: "Ada Obi", classId: gold.id }, { admissionNo: "U/2", fullName: "Bola Ade", classId: blue.id }] });
  for (const [who, name] of [[ada, "Ada Obi"], [bola, "Bola Ade"]]) await post("/student/link", { code: (await post(at + "students/" + students.find(s => s.fullName === name).id + "/code", {})).code }, who);
  const pause = async (page, ms = 1200) => { await page.waitForTimeout(ms); await settle(page); }, staff = async (who, options) => { const page = await open(who, "/school", options); await page.locator("#school-ops").waitFor(); await settle(page); return page; };

  const o = await staff(owner), ob = o.locator("#school-ops"); await tab(o, "JAMB"); await shot(o, "jamb-empty");
  let d;
  for (const klass of ["SS3 Gold", "SS3 Blue"]) {
    d = await openMore(o, "Enrol or change candidates"); await d.locator("label.field", { hasText: /^Class/ }).locator("select").selectOption({ label: klass }); await d.getByRole("button", { name: "Tick everyone" }).click();
    for (const [n, s] of [[2, "Physics"], [3, "Chemistry"], [4, "Biology"]]) await d.getByLabel("Subject " + n).selectOption(s); await d.getByLabel(/^Target/).fill("240"); if (klass === "SS3 Gold") await shot(o, "jamb-enrol");
    await send(d, "Enrol ticked students"); await pause(o);
  }
  assert.match(await ob.innerText(), /Ada Obi/); assert.match(await ob.innerText(), /not official past papers/); step("the school enrols candidates and is told plainly how many questions there are");
  d = await openMore(o, "Schedule a mock"); await d.getByLabel("Name", { exact: true }).fill("First term mock"); await d.getByLabel("Opens").fill(local(Date.now() - 120_000)); await d.getByLabel("Last time to start").fill(local(Date.now() + 3_600_000)); await send(d, "Schedule mock"); assert.match(await d.innerText(), /Scheduled for 2 candidates/); await pause(o, 3200); await shot(o, "jamb-staff"); step("a mock is scheduled");

  const a = await open(ada, "/my-school"), ab = a.locator("#myschool-body"); await tab(a, "JAMB"); assert.match(await ab.innerText(), /Open until/); await shot(a, "jamb-student"); await ab.getByRole("button", { name: "Start", exact: true }).click(); await a.locator("#myschool .cbt-question").waitFor();
  assert.equal(await a.locator(".sidebar").isVisible(), false, "the menu is out of the way"); const total = await a.locator("#myschool .cbt-grid button").count(); assert.ok(total > 60); await shot(a, "jamb-writing");
  for (let i = 0; i < 6; i++) { await a.locator("#myschool .cbt-option").first().click(); await a.getByRole("button", { name: "Next" }).click(); } await a.waitForFunction(() => document.querySelector("#myschool .cbt-save").textContent === "All answers saved");
  await a.context().setOffline(true); await a.locator("#myschool .cbt-option").nth(1).click(); await a.waitForTimeout(1500); assert.match(await a.locator("#myschool .cbt-save").innerText(), /1 answer waiting/); const checked = a.waitForResponse(r => r.url().endsWith("/api/status")); await a.context().setOffline(false); await checked; await a.waitForTimeout(1200);
  assert.ok(await a.locator("#myschool .cbt-question").isVisible(), "the exam stays open when the connection returns"); await a.waitForFunction(() => document.querySelector("#myschool .cbt-save").textContent === "All answers saved");
  await a.reload(); await tab(a, "JAMB"); await ab.getByRole("button", { name: "Go on writing" }).click(); await a.locator("#myschool .cbt-question").waitFor(); assert.equal(await a.locator("#myschool .cbt-grid .answered").count(), 7, "answers survive a refresh and a lost connection");
  await a.getByRole("button", { name: "Hand in" }).click(); await a.getByText("Each subject is marked out of 100").waitFor(); assert.match(await ab.innerText(), /Answers open here/); await tidy(a, "Mock result"); await shot(a, "jamb-result"); await a.getByRole("button", { name: "Back to My school" }).click(); await tab(a, "JAMB"); assert.match(await ab.innerText(), /\/ 400/); step("a student sits it, refreshes, loses the connection, and hands it in");

  const m = await open(bola, "/my-school", { viewport: { width: 360, height: 780 }, colorScheme: "dark" }); await tab(m, "JAMB"); await overflow(m, "phone JAMB tab"); await m.getByRole("button", { name: "Start", exact: true }).click(); await m.locator("#myschool .cbt-question").waitFor(); await overflow(m, "phone mock"); await shot(m, "jamb-phone-writing"); await m.locator("#myschool .cbt-option").first().click(); await m.getByRole("button", { name: "Hand in" }).click(); await m.getByText("Each subject is marked out of 100").waitFor(); await overflow(m, "phone result"); await shot(m, "jamb-phone-result"); step("another sits it on a phone in dark theme");

  await o.reload(); await ob.waitFor(); await settle(o); await tab(o, "JAMB"); await ob.getByRole("button", { name: "Results" }).first().click(); await o.locator(".ws-box").waitFor(); assert.match(await o.locator(".ws-box").innerText(), /Classes compared[\s\S]*SS3 Gold/); await tidy(o, "Mock results"); await shot(o, "jamb-compare");
  const t = await staff(teacher, { viewport: { width: 360, height: 780 } }); await tab(t, "JAMB"); const text = await t.locator("#school-ops").innerText(); assert.match(text, /Ada Obi/); assert.doesNotMatch(text, /Bola Ade|Schedule a mock|Enrol or change/); await overflow(t, "phone staff JAMB"); await shot(t, "jamb-phone-teacher"); step("the school compares classes; a form teacher sees only their own");
  const p = await open(ada, "/jamb-cbt"); await p.waitForTimeout(800); assert.match(await p.locator("#main").innerText(), /JAMB/); step("a student's own JAMB practice is untouched");
} catch (error) { problems.push(error.stack); }
await finish("All school JAMB screens passed.");
