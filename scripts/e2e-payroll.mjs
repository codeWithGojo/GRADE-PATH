// Drives leave and payroll in Chromium: a payroll officer prepares, the owner approves, a teacher reads their own payslip.
// Usage: node scripts/e2e-payroll.mjs [screenshot-folder]
import assert from "node:assert/strict";
import { call, person, problems, open, shot, settle, tab, tidy, openMore, send, step, overflow, finish } from "./e2e-kit.mjs";

// The Monday after next, plus some days, so the check works on any date.
const monday = plus => { const d = new Date(); d.setUTCDate(d.getUTCDate() + 15 - d.getUTCDay() + plus); return d.toISOString().slice(0, 10); };
try {
  const [owner, officer, principal, teacher] = await Promise.all(["owner", "officer", "principal", "teacher"].map(n => person("e2e-" + n + "@example.com")));
  const post = async (path, body, who = owner) => { const r = await call(path, { method: "POST", body, cookie: who.cookie }); if (r.data.error) throw new Error(path + ": " + r.data.error); return r.data; };
  const { school } = await post("/schools", { name: "Unity College", slug: "unity" }), at = "/schools/" + school.id + "/";
  for (const [who, email, roleId] of [[officer, "officer", "payroll_officer"], [principal, "principal", "principal"], [teacher, "teacher", undefined]]) { const { token } = await post(at + "invites", { email: "e2e-" + email + "@example.com", role: "teacher", roleId }); await post("/invites/accept", { token }, who); }
  await post(at + "directory/" + teacher.id, { fullName: "Ada Obi", jobTitle: "Mathematics teacher", staffNo: "T-014" });
  const pause = async (page, ms = 600) => { await page.waitForTimeout(ms); await settle(page); }, staff = async (who, options) => { const page = await open(who, "/for-schools", options); await page.locator("#school-ops").waitFor(); await settle(page); return page; };
  const names = page => page.locator("#school-ops [role=tab]").allTextContents(), box = page => page.locator("#school-ops .ws-panel > .ws-stack > div > .ws-box");

  const o = await staff(owner), ob = o.locator("#school-ops"); await tab(o, "Leave"); let d = await openMore(o, "Kinds of leave"); await send(d, "Add the usual kinds"); await pause(o);
  const t = await staff(teacher), tb = t.locator("#school-ops"); assert.ok(!(await names(t)).includes("Payroll")); await tab(t, "Leave"); assert.match(await tb.innerText(), /Annual leave left/);
  d = await openMore(t, "Ask for leave"); await d.getByLabel("First day").fill(monday(0)); await d.getByLabel("Last day").fill(monday(4)); await d.getByLabel(/^Reason/).fill("Family event"); await send(d, "Ask for leave"); await pause(t, 1600); assert.match(await tb.innerText(), /5 days/); await tidy(t, "Leave, teacher"); await shot(t, "leave-teacher");
  const p = await staff(principal), pb = p.locator("#school-ops"); assert.ok(!(await names(p)).includes("Payroll")); await tab(p, "Leave"); assert.match(await pb.innerText(), /Waiting for you/); await shot(p, "leave-principal"); await send(pb, "Approve"); await pause(p); d = await openMore(p, "Workload"); assert.match(await d.innerText(), /Ada Obi/); await tidy(p, "Leave, principal"); step("a teacher asks for leave and the principal approves it");

  const f = await staff(officer), fb = f.locator("#school-ops"); await tab(f, "Payroll"); await openMore(f, "Salary structures"); d = await openMore(f, "New salary structure"); await d.getByLabel("Name", { exact: true }).first().fill("Grade level 8");
  for (const [i, n] of [[0, "150,000"], [1, "50000"], [4, "16000"]]) await d.getByLabel("Amount in naira").nth(i).fill(n); assert.match(await d.innerText(), /take-home ₦184,000/); await send(d, "Add structure"); await pause(f);
  d = await openMore(f, "Salaries"); await d.locator("tr", { hasText: "Ada Obi" }).getByRole("button", { name: "Set salary" }).click(); await box(f).getByLabel("Start from a salary structure").selectOption({ label: "Grade level 8" }); await box(f).getByLabel("Starts on").fill("2026-01-01"); await shot(f, "salary-form"); await send(box(f), "Save salary"); await pause(f); assert.match(await fb.locator(".ws-stats").innerText(), /₦184,000/); step("a salary is set from a structure");
  d = await openMore(f, "Start a payroll"); await send(d, "Start"); await box(f).waitFor(); assert.match(await box(f).innerText(), /Ada Obi/); await box(f).getByRole("button", { name: "Edit" }).click(); await box(f).getByRole("button", { name: "Add a line" }).click(); await box(f).getByLabel("Name", { exact: true }).last().fill("Loan"); await box(f).getByLabel("Kind").last().selectOption("deduction"); await box(f).getByLabel("Amount in naira").last().fill("4000"); await send(box(f), "Save on this payroll"); await pause(f); assert.match(await box(f).innerText(), /₦180,000/);
  await tidy(f, "Payroll, officer"); await shot(f, "payroll-draft"); await send(box(f), "Send for approval"); await pause(f, 1500); step("the officer prepares a payroll and sends it");
  await o.reload(); await ob.waitFor(); await settle(o); await tab(o, "Payroll"); await ob.getByRole("button", { name: "Open" }).first().click(); await box(o).waitFor(); await tidy(o, "Payroll, owner"); await shot(o, "payroll-approve"); await send(box(o), "Approve"); await pause(o, 1500); await ob.getByRole("button", { name: "Open" }).first().click(); await box(o).waitFor(); await send(box(o), "Mark as paid"); await pause(o, 1700); assert.match(await ob.innerText(), /Paid/); step("the owner approves it and marks it paid");
  await tab(o, "Money"); assert.match(await ob.innerText(), /Salaries are counted/); d = await openMore(o, "Statement"); assert.match(await d.innerText(), /take-home pay/); await tab(o, "Activity log"); assert.match(await ob.innerText(), /Approved a payroll/); assert.doesNotMatch(await ob.innerText(), /180,000|18000000/);
  await tab(t, "My payslips"); await tb.getByRole("button", { name: "Open" }).first().click(); assert.match(await tb.locator(".ws-box").innerText(), /Take-home pay[\s\S]*₦180,000/); await tidy(t, "My payslips"); await shot(t, "payslip"); step("the teacher reads their own payslip");
  for (const who of [teacher, principal]) await assert.rejects(call(at + "payroll", { cookie: who.cookie }), /403/);

  const m = await staff(officer, { viewport: { width: 360, height: 780 }, colorScheme: "dark" }); await tab(m, "Payroll"); await openMore(m, "Salaries"); await m.locator("#school-ops").getByRole("button", { name: "Change" }).first().click(); await box(m).waitFor(); await overflow(m, "phone payroll"); await tidy(m, "phone payroll"); await shot(m, "phone-payroll"); await tab(m, "Leave"); await overflow(m, "phone leave"); step("both fit a 360 px phone");
} catch (error) { problems.push(error.stack); }
await finish("All leave and payroll screens passed.");
