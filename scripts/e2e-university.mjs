// Drives programmes and courses in Chromium the way a university would: staff set up, a lecturer enters marks, results are
// published, the student registers and reads a CGPA, a parent looks. Usage: node scripts/e2e-university.mjs [screenshot-folder]
import assert from "node:assert/strict";
import { call, person, problems, open, shot, settle, tab, tidy, openMore, send, step, overflow, finish } from "./e2e-kit.mjs";

try {
  const [vc, lecturer, ada, mum, head] = await Promise.all(["vc", "lecturer", "ada", "mum", "head"].map(n => person("e2e-" + n + "@example.com")));
  const post = async (path, body, who = vc) => { const r = await call(path, { method: "POST", body, cookie: who.cookie }); if (r.data.error) throw new Error(path + ": " + r.data.error); return r.data; };
  const { school } = await post("/schools", { name: "Lakeside University", slug: "lakeside" }), at = "/schools/" + school.id + "/";
  await post(at + "settings", { name: "Lakeside University", kind: "university" });
  const { session } = await post(at + "sessions", { name: "2026/2027" }), { term } = await post(at + "terms", { sessionId: session.id, number: 1 }); await post(at + "terms/" + term.id + "/current", {});
  await post(at + "departments", { name: "Computer Science" });
  await post(at + "students", { students: [{ admissionNo: "U/1", fullName: "Ada Obi" }, { admissionNo: "U/2", fullName: "Bola Ade" }] });
  const { token } = await post(at + "invites", { email: "e2e-lecturer@example.com", role: "teacher" }); await post("/invites/accept", { token }, lecturer);

  const s = await open(vc, "/for-schools"), work = s.locator("#school-ops"); await work.waitFor(); await settle(s);
  const pause = async (page = s) => { await page.waitForTimeout(500); await settle(page); };
  assert.match(await s.locator("#sa-term").innerText(), /First semester/); step("a university sees semesters, not terms");
  await tab(s, "School setup"); await work.getByLabel("Title of the head").fill("Vice-Chancellor"); await work.getByLabel("Second part of the year").fill("Rain semester"); await work.getByLabel("First part of the year").fill("Harmattan semester"); await work.getByLabel("Third part of the year").fill("Long vacation");
  await send(work, "Save names and rules"); await pause(); assert.match(await s.locator("#sa-term").innerText(), /Harmattan semester/); assert.equal(await work.getByLabel("Title of the head").inputValue(), "Vice-Chancellor"); await shot(s, "uni-setup"); step("it uses its own names for them");

  await tab(s, "Programmes"); let d;
  for (const [code, title, units] of [["CSC 101", "Introduction to Computing", "3"], ["MTH 101", "Algebra", "4"], ["GST 101", "Use of English", "2"]]) { d = await openMore(s, "Add a course"); await d.getByLabel("Code", { exact: true }).fill(code); await d.getByLabel("Title").fill(title); await d.getByLabel("Credit units").fill(units); await send(d, "Add course"); await pause(); }
  d = await openMore(s, "Add a programme"); await d.getByLabel("Name", { exact: true }).fill("Computer Science"); await d.getByLabel("Short code").fill("CSC"); await d.getByLabel("Award").fill("B.Sc."); await d.getByLabel("Levels, in order").fill("100L, 200L, 300L, 400L"); await d.getByLabel("Least units a term").fill("5"); await d.getByLabel("Most units a term").fill("9"); await send(d, "Add programme"); await pause();
  for (const [course, kind] of [["CSC 101 Introduction to Computing", "Compulsory"], ["MTH 101 Algebra", "Compulsory"], ["GST 101 Use of English", "Elective"]]) { d = await openMore(s, "Add or change a course on this programme"); await d.locator("select[name=courseId]").selectOption({ label: course }); await d.locator("select[name=kind]").selectOption({ label: kind }); await send(d, "Save"); await pause(); }
  d = await openMore(s, "Put students on this programme"); await d.locator("select[name=studentIds]").selectOption([{ index: 0 }, { index: 1 }]); await send(d, "Put on programme"); await pause();
  assert.match(await work.innerText(), /Ada Obi/); assert.match(await work.locator("table").first().innerText(), /\b2\b/, "the list counts them straight away"); assert.match(await s.locator("#ac-term").innerText(), /Harmattan semester/); await tidy(s, "Programmes"); await shot(s, "uni-programmes"); step("a programme, its courses and its students");

  await tab(s, "Courses"); d = await openMore(s, "Start courses this term"); await send(d, "Start all planned courses"); await s.waitForTimeout(1500); await settle(s); assert.equal(await work.locator("table").first().locator("tbody tr").count(), 3);
  d = await openMore(s, "When students can register"); await d.getByLabel("Opens").fill("2020-01-01"); await d.getByLabel("Closes").fill("2099-12-31"); await send(d, "Save dates"); await pause(); assert.match(await work.innerText(), /Students can choose their courses from/); step("courses started and registration opened");
  const row = (page, code) => page.locator("#school-ops tr", { hasText: code }).first();
  await row(s, "CSC 101").getByRole("button", { name: "Open" }).click(); await pause(); d = await openMore(s, "Change the lecturer"); await d.locator("select[name=lecturerId]").selectOption({ label: "e2e-lecturer@example.com" }); await send(d, "Save lecturer"); await pause();

  /* The student registers */
  await tab(s, "Students"); await row(s, "Ada Obi").getByRole("button", { name: "Login code" }).click(); await pause(); const code = await work.locator(".ws-code code").innerText();
  const p = await open(ada, "/my-school"), mine = p.locator("#myschool-body"); await mine.getByLabel("Code from your school").fill(code); await p.getByRole("button", { name: "Link my record" }).click(); await p.getByRole("tab", { name: "Overview" }).waitFor(); await settle(p);
  await tab(p, "Courses"); await mine.getByLabel(/CSC 101/).check(); assert.match(await mine.innerText(), /3 units, under your minimum of 5/); await mine.getByLabel(/MTH 101/).check(); await shot(p, "uni-register"); await send(mine, "Save my courses"); await p.waitForTimeout(1900); await settle(p);
  assert.equal(await mine.getByLabel(/MTH 101/).isChecked(), true); assert.equal(await mine.getByLabel(/GST 101/).isChecked(), false); step("the student chooses their courses");

  /* The lecturer marks */
  await post(at + "assessment", { components: [{ name: "CA", maxScore: 30 }, { name: "Exam", maxScore: 70 }] });
  const l = await open(lecturer, "/for-schools"); await l.locator("#school-ops").waitFor(); await settle(l); await tab(l, "Courses"); assert.match(await l.locator("#school-ops").innerText(), /Courses you teach/);
  await row(l, "CSC 101").getByRole("button", { name: "Open" }).click(); await pause(l); const sheet = l.locator("#school-ops .ws-box"); await sheet.getByLabel("CA for Ada Obi").fill("25"); await sheet.getByLabel("Exam for Ada Obi").fill("50"); assert.match(await sheet.innerText(), /75/); await send(sheet, "Save marks"); assert.match(await sheet.innerText(), /2 marks saved/);
  assert.equal(await sheet.getByRole("button", { name: "Publish results" }).count(), 0); await tidy(l, "Lecturer"); await shot(l, "uni-marks"); step("the lecturer enters marks and can't publish them");

  /* Published */
  await tab(s, "Courses"); await row(s, "CSC 101").getByRole("button", { name: "Open" }).click(); await pause(); await send(work.locator(".ws-box"), "Publish results"); await pause(); assert.match(await row(s, "CSC 101").innerText(), /published/i);
  await row(s, "MTH 101").getByRole("button", { name: "Open" }).click(); await pause(); d = work.locator(".ws-box"); await d.getByLabel("CA for Ada Obi").fill("20"); await d.getByLabel("Exam for Ada Obi").fill("31"); await send(d, "Save marks"); await send(d, "Publish results"); await pause();
  await tab(p, "Courses"); assert.match(await mine.innerText(), /3\.86/); assert.match(await mine.innerText(), /Second class upper/); await tidy(p, "Student courses"); await shot(p, "uni-student"); step("the student sees GPA, CGPA and class");
  await tab(s, "Programmes"); await work.locator(".ws-box tr", { hasText: "Ada Obi" }).getByRole("button", { name: "Academic record" }).click(); await pause(); assert.match(await work.locator(".ac-card").innerText(), /Harmattan semester, 2026\/2027/); await shot(s, "uni-record"); step("staff open and can print the academic record");
  await tab(s, "Activity log"); assert.match(await work.innerText(), /Opened an academic record/); assert.match(await work.innerText(), /A student chose their courses/);

  /* A parent looks */
  const student = (await call(at + "students", { cookie: vc.cookie })).data.students.find(x => x.fullName === "Ada Obi");
  const invite = await post(at + "guardians", { fullName: "Mrs Obi", email: "e2e-mum@example.com", children: [{ studentId: student.id, relationship: "mother" }] }); assert.ok(invite.token);
  const g = await open(mum, "/parents"); await g.getByLabel(/Got a code/).fill(invite.token); await g.getByRole("button", { name: "Check code" }).click(); await g.locator("#pp-consent-box").check(); await g.getByRole("button", { name: "Link my children" }).click(); await g.locator("#pp-children button").first().click(); await g.getByRole("tab", { name: "Courses and CGPA" }).waitFor(); await settle(g);
  await tab(g, "Courses and CGPA"); assert.match(await g.locator("#pp-more").innerText(), /3\.86/); assert.equal(await g.locator("#pp-more input[type=checkbox]").count(), 0); step("a parent sees the results and can't change courses");

  /* A primary school never meets any of it */
  const primary = (await post("/schools", { name: "Hilltop Primary", slug: "hilltop" }, head)).school; await post("/schools/" + primary.id + "/settings", { name: "Hilltop Primary", kind: "primary" }, head);
  const h = await open(head, "/for-schools"); await h.locator("#school-ops").waitFor(); await settle(h); const names = (await h.locator("#school-ops [role=tab]").allInnerTexts()).join(", "); assert.doesNotMatch(names, /Programmes|Courses/); assert.match(names, /School setup/); step("a primary school sees no programmes or courses");

  for (const [who, path, name, tabs] of [[vc, "/for-schools", "phone-uni", ["Programmes", "Courses", "School setup"]], [ada, "/my-school", "phone-student", ["Courses"]]]) {
    const m = await open(who, path, { viewport: { width: 360, height: 780 }, colorScheme: "dark" }); await m.waitForTimeout(900); await settle(m);
    for (const t of tabs) { await tab(m, t); await tidy(m, name + " " + t); await overflow(m, name + " " + t); await shot(m, "uni-" + name + "-" + t.replace(/ /g, "-")); }
  }
  step("360 px wide in dark theme");
} catch (error) { problems.push(error.stack); }
await finish("All university screens passed.");
