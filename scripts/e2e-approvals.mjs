// Drives results approval in Chromium: steps set up, a teacher submits, a head of department and the principal decide,
// then the class is published; and one course. Usage: node scripts/e2e-approvals.mjs [screenshot-folder]
import assert from "node:assert/strict";
import { call, person, problems, open, shot, settle, tab, tidy, openMore, send, step, overflow, finish } from "./e2e-kit.mjs";

try {
  const [owner, teacher, hod, principal, primaryHead] = await Promise.all(["owner", "teacher", "hod", "principal", "small"].map(n => person("e2e-" + n + "@example.com")));
  const post = async (path, body, who = owner) => { const r = await call(path, { method: "POST", body, cookie: who.cookie }); if (r.data.error) throw new Error(path + ": " + r.data.error); return r.data; };
  const { school } = await post("/schools", { name: "Unity College", slug: "unity" }), at = "/schools/" + school.id + "/";
  const { session } = await post(at + "sessions", { name: "2026/2027" }), { term } = await post(at + "terms", { sessionId: session.id, number: 1 }); await post(at + "terms/" + term.id + "/current", {});
  for (const [who, email, roleId] of [[teacher, "teacher"], [hod, "hod", "hod"], [principal, "principal", "principal"]]) { const { token } = await post(at + "invites", { email: "e2e-" + email + "@example.com", role: "teacher", roleId }); await post("/invites/accept", { token }, who); }
  const { class: klass } = await post(at + "classes", { name: "SS1 A", level: "SS1" }), { subject } = await post(at + "subjects", { name: "Biology" });
  await post(at + "classes/" + klass.id + "/subjects", { subjects: [{ subjectId: subject.id, teacherId: teacher.id }] });
  await post(at + "students", { students: [{ admissionNo: "A/1", fullName: "Ada Obi", classId: klass.id }, { admissionNo: "A/2", fullName: "Bola Ade", classId: klass.id }] }); await post(at + "assessment", { components: [{ name: "CA", maxScore: 40 }, { name: "Exam", maxScore: 60 }] });

  const pause = async page => { await page.waitForTimeout(500); await settle(page); }, staff = async who => { const page = await open(who, "/school"); await page.locator("#school-ops").waitFor(); await settle(page); return page; };
  const s = await staff(owner), work = s.locator("#school-ops"); await tab(s, "Approval Centre"); assert.match(await work.innerText(), /Nothing is waiting for you/); assert.doesNotMatch(await work.innerText(), /Results this term/);
  await tab(s, "School setup"); await send(work, "Use two steps: head of department, then principal"); await pause(s); assert.match(await work.innerText(), /Results go through these steps/); await tidy(s, "Setup"); await shot(s, "approval-setup"); step("the school switches on two approval steps");

  /* The teacher enters scores and submits */
  const t = await staff(teacher), scores = t.locator("#ac-scores-section"); await tab(t, "Score entry"); await scores.locator("#ac-sheet").selectOption({ label: "SS1 A · Biology" }); await scores.getByLabel("CA for Ada Obi").fill("31");
  await scores.getByLabel("Exam for Ada Obi").fill("45"); await scores.getByRole("button", { name: "Save scores" }).click(); await t.waitForFunction(() => /Saved 2 scores/.test(document.getElementById("sa-status").textContent));
  await scores.getByRole("button", { name: "Submit for approval" }).click(); await t.waitForFunction(() => /Waiting for Head of department/.test(document.getElementById("ac-sheet-state").textContent)); assert.equal(await scores.locator(".ac-score").count(), 0); await shot(t, "approval-sheet"); step("the teacher submits, and the scores freeze");
  await tab(t, "Approval Centre"); const tb = t.locator("#school-ops"); assert.match(await tb.innerText(), /Waiting for Head of department \(step 1 of 2\)/); await tb.getByRole("button", { name: "Open" }).click(); await pause(t); assert.equal(await tb.getByRole("button", { name: "Approve", exact: true }).count(), 0); assert.equal(await tb.getByRole("button", { name: "Take back" }).count(), 1); step("the teacher can't approve them");

  /* The head of department sends them back, then approves the corrected ones */
  const h = await staff(hod), hb = h.locator("#school-ops"), openIt = async (page, box) => { await tab(page, "Approval Centre"); await box.getByRole("button", { name: "Open" }).first().click(); await pause(page); };
  await openIt(h, hb); assert.match(await hb.innerText(), /Waiting for you/); assert.match(await hb.locator(".ws-box").innerText(), /76/); await tidy(h, "Approvals"); await shot(h, "approval-review");
  let d = await openMore(h, "Send back to be corrected"); await d.getByLabel("What needs correcting?").fill("Bola has no marks."); await send(d, "Send back"); await pause(h); step("sent back with a reason");
  await t.reload(); await tb.waitFor(); await settle(t); await tab(t, "Approval Centre"); assert.match(await tb.innerText(), /Bola has no marks/); await post(at + "scores", { classId: klass.id, subjectId: subject.id, entries: [{ studentId: (await call(at + "students", { cookie: owner.cookie })).data.students.find(x => x.fullName === "Bola Ade").id, componentId: (await call(at + "assessment", { cookie: owner.cookie })).data.components[1].id, score: 40 }] }, teacher);
  { const ada = (await call(at + "students", { cookie: owner.cookie })).data.students.find(x => x.fullName === "Ada Obi").id, ca = (await call(at + "assessment", { cookie: owner.cookie })).data.components.find(c => c.name === "CA").id;
    await post(at + "scores", { classId: klass.id, subjectId: subject.id, entries: [{ studentId: ada, componentId: ca, score: 33 }] }); }
  await tb.getByRole("button", { name: "Submit for approval" }).click(); await pause(t); assert.match(await tb.innerText(), /Waiting for Head/);
  await openIt(h, hb); await send(hb.locator(".ws-box"), "Approve"); await pause(h); assert.match(await hb.innerText(), /Waiting for Principal/); step("the head of department approves");

  /* The principal */
  const p = await staff(principal), pb = p.locator("#school-ops"), results = p.locator("#ac-results-section"); await tab(p, "Results and report cards"); await results.locator("#ac-result-class").selectOption({ label: "SS1 A" }); await p.waitForFunction(() => /Not approved yet: Biology/.test(document.getElementById("ac-lock-state").textContent)); assert.equal(await p.locator("#ac-publish").isVisible(), false); step("nothing can be published before the last step");
  await openIt(p, pb); await send(pb.locator(".ws-box"), "Approve"); await pause(p); assert.match(await pb.innerText(), /Approved/);
  await tab(p, "Results and report cards"); await results.locator("#ac-result-class").selectOption(""); await results.locator("#ac-result-class").selectOption({ label: "SS1 A" }); await p.locator("#ac-publish").waitFor(); await p.locator("#ac-publish").click(); await p.waitForFunction(() => /Published/.test(document.getElementById("ac-lock-state").textContent)); await shot(p, "approval-published"); step("the principal approves and publishes");
  await tab(s, "Activity log"); assert.match(await work.innerText(), /Submitted results for approval/); assert.match(await work.innerText(), /Sent results back/);
  await work.getByText("See the changed marks").click(); assert.match(await work.innerText(), /Ada Obi, CA: was 31, now 33/); assert.match(await work.innerText(), /Assessments: was .*now CA 40, Exam 60/); await shot(s, "activity-before-and-after"); step("the activity log shows a changed mark, before and after");

  /* A small school that never switched it on */
  const small = (await post("/schools", { name: "Hilltop Primary", slug: "hilltop" }, primaryHead)).school; assert.ok(small); const x = await staff(primaryHead); await tab(x, "Approval Centre"); assert.doesNotMatch(await x.locator("#school-ops").innerText(), /Results this term|Submit for approval/); step("a school without steps sees nothing about results");
  const m = await open(principal, "/school", { viewport: { width: 360, height: 780 }, colorScheme: "dark" }); await m.locator("#school-ops").waitFor(); await settle(m); await tab(m, "Approval Centre"); await m.locator("#school-ops").getByRole("button", { name: "Open" }).first().click(); await pause(m); await overflow(m, "phone approvals"); await tidy(m, "phone approvals"); await shot(m, "approval-phone"); step("360 px wide in dark theme");
} catch (error) { problems.push(error.stack); }
await finish("All approval screens passed.");
