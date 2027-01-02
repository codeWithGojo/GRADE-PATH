/* The journeys that must work, each in its own phone-sized browser against a pretend school. npm run e2e [name...] */
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { mkdir } from "node:fs/promises";
import { buildApp } from "./build.mjs";
import { startSchool, PASSWORD } from "./school.mjs";
import { openBrowser } from "./browser.mjs";
await buildApp({ web: true }); await mkdir("test-output", { recursive: true });
const s = await startSchool(), browser = await openBrowser(), { ids, people } = s, only = process.argv.slice(2);
const running = new AsyncLocalStorage();
async function phone(options = {}) {
  const c = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, ...options }), p = await c.newPage(); p.setDefaultTimeout(7000); p.problems = []; running.getStore()?.push(p);
  p.on("pageerror", e => p.problems.push(e.message)); await p.goto(s.url);
  const button = (name, exact = false) => p.getByRole("button", { name, exact }), tab = name => p.locator("nav button", { hasText: name }).click(), sees = text => p.getByText(text).first().waitFor(), row = text => p.locator("#main button.row", { hasText: text }).first();
  const fill = async (who, password = PASSWORD) => { await p.getByLabel("Email").fill(who.email ?? who); await p.getByLabel("Password", { exact: true }).fill(password); await p.locator("form button[type=submit]").click(); };
  const signIn = async who => { await button(/^sign in/i).first().click(); await fill(people[who]); await p.locator("nav button").first().waitFor(); };
  return { c, p, button, tab, sees, row, fill, signIn, offline: on => c.setOffline(on), back: () => button("Back", true).click(), confirm: name => p.locator("dialog[open], .sheet").last().getByRole("button", { name, exact: true }).click(), kept: () => p.evaluate(() => Object.fromEntries(Object.entries(localStorage))) };
}
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (test, what, ms = 9000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(150)) if (await test()) return; assert.fail("Waited too long: " + what); };
const saves = path => s.network.log.filter(l => l === "POST " + path).length;

const journeys = {
  async signing() {
    const f = await phone(); await f.button("Sign in", true).click(); await f.fill(people.student, "wrong password 1"); await f.sees(/isn't right|incorrect|don't match|wrong/i);
    await f.fill(people.student); await f.sees(/Ada$/); 
    assert(!JSON.stringify(await f.kept()).includes(PASSWORD), "the password is never kept");
    await f.tab("Learn"); await f.row("Assignments").click(); await f.back(); await f.tab("Profile"); await f.button("Sign out", true).click(); await f.confirm("Sign out"); await f.button("Create an account").waitFor();
    const left = JSON.stringify(await f.kept()); assert(!/Quadratic|UC\/001|Ada Obi/.test(left), "nothing of the student's school stays after signing out");
    return f;
  },
  async expired() {
    const f = await phone(); const who = await s.call("/register", { method: "POST", body: { email: "lost@phone.example", password: PASSWORD } });
    await f.button("Sign in", true).click(); await f.fill("lost@phone.example"); await f.p.locator("nav button").first().waitFor();
    await s.post("/account/sign-out-everywhere", {}, { token: who.session.token });
    await f.p.reload(); await f.sees(/sign in again|signed out/i); await f.fill("lost@phone.example"); await f.p.locator("nav button").first().waitFor();
    await f.tab("Profile"); await f.row("Settings").click(); await f.button("Delete my account", true).click(); const wipe = async p => { await f.p.getByLabel("Your password").fill(p); await f.p.locator("form button[type=submit]").click(); await f.confirm("Delete my account"); };
    await wipe("not my password"); await f.sees("Email or password is incorrect."); await wipe(PASSWORD); await f.button("Create an account").waitFor(); await assert.rejects(s.call("/login", { method: "POST", body: { email: "lost@phone.example", password: PASSWORD } }), e => e.status === 401); return f;
  },
  async guest() {
    const f = await phone(); await f.offline(true); await f.button("Study without an account").click(); await f.tab("Practice"); await f.button("Quick 10").click();
    for (let i = 0; i < 10; i++) { await f.p.locator(".option").nth(i % 4).click(); if (i === 3) await f.p.evaluate(() => 1); await f.button(i < 9 ? "Next" : "Finish", true).click(); }
    await f.sees(/%/); await f.p.screenshot({ path: "test-output/guest-result.png" }); await f.offline(false); await f.p.reload(); await f.tab("Practice"); await f.row("Mistakes").waitFor(); assert.match(await f.row("Progress").innerText(), /1 set/);
    await f.tab("Profile"); await f.button("Sign in", true).click(); await f.fill(people.newcomer); await f.sees("Add this phone's practice?"); await f.confirm("Add to my account"); await until(async () => (await s.call("/practice", { token: people.newcomer.token })).attempts?.length === 1, "the guest set to reach the account"); return f;
  },
  async mock() {
    const f = await phone(), path = `/api/student/${ids.ada}/jamb/${ids.mock}`; await f.signIn("student"); await f.tab("Exams"); await f.row("First mock").click(); await f.button("Start the mock").click(); await f.confirm("Start");
    const pick = async n => { await f.p.locator(".option").nth(n).click(); };
    await f.p.locator(".option").first().waitFor(); await pick(0); await f.sees("All answers saved"); await f.p.screenshot({ path: "test-output/mock.png" });
    await f.offline(true); await f.button("Next", true).click(); await pick(1); await f.button("Next", true).click(); await pick(2); await f.sees(/2 answers kept on this phone, waiting/); await f.p.screenshot({ path: "test-output/mock-offline.png" });
    await f.offline(false); await f.sees("All answers saved");
    /* The phone dies with an answer unsent, then opens again. */
    await f.offline(true); await f.button("Next", true).click(); await pick(3); await f.sees(/1 answer kept/); assert(Object.keys(await f.kept()).some(k => k.includes("exam:")), "the unsent answer is on the phone"); await f.p.close(); await f.offline(false);
    f.p = await f.c.newPage(); f.p.setDefaultTimeout(7000); f.p.problems = []; running.getStore()?.push(f.p); await f.p.goto(s.url); const b = name => f.p.getByRole("button", { name, exact: true }); await f.p.locator("nav button", { hasText: "Exams" }).click(); await f.p.locator("#main button.row", { hasText: "First mock" }).click(); await f.p.getByRole("button", { name: /go on|continue/i }).click();
    await f.p.locator(".option").first().waitFor(); await b("All questions").click(); assert.equal(await f.p.locator(".numbers .done").count(), 4, "all four answers came back"); await f.p.screenshot({ path: "test-output/mock-grid.png" });
    /* Handing in arrives, but the reply is lost. Handing in again must not count twice. */
    let lost = false; s.network.loseReply = (m, at) => (m === "POST" && at.startsWith(path)) ? lost = true : false;
    await f.p.locator(".sheet, dialog[open]").getByRole("button", { name: "Hand in" }).click(); await f.p.locator(".sheet, dialog[open]").last().getByRole("button", { name: "Hand in", exact: true }).click(); await until(() => lost, "the lost reply");
    await wait(800); if (!await f.p.getByText("Handed in").count()) { await b("All questions").click(); await f.p.locator(".sheet, dialog[open]").getByRole("button", { name: "Hand in" }).click(); await f.p.locator(".sheet, dialog[open]").last().getByRole("button", { name: "Hand in", exact: true }).click(); }
    await f.p.getByText("Handed in").first().waitFor(); await f.p.getByText(/4 of \d+ questions answered/).waitFor(); await f.p.screenshot({ path: "test-output/mock-result.png" });
    const report = await s.get(ids.at + "jamb-mocks/" + ids.mock); assert.equal(report.sat, 1, "counted once"); return f;
  },
  async homework() {
    const f = await phone(), t = await phone(); await f.signIn("student"); await f.tab("Home"); await f.p.locator(".shortcut", { hasText: "Assignments" }).click(); await f.row("Quadratic").click(); await f.p.getByLabel("Answer").fill("x = 2 or x = 3");
    await f.p.reload(); await f.p.locator(".shortcut", { hasText: "Assignments" }).click(); await f.row("Quadratic").click(); assert.equal(await f.p.getByLabel("Answer").inputValue(), "x = 2 or x = 3", "the draft is kept");
    await f.p.locator("input[type=file]").setInputFiles({ name: "work.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF") }); await f.sees("work.pdf");
    await f.offline(true); await f.button("Hand in", true).click(); await f.sees(/waiting for a connection/); await f.offline(false); await until(async () => (await s.get(ids.at + "submissions/" + ids.assignment, people.teacher)).students.find(x => x.studentId === ids.ada).submission, "the work to arrive by itself");
    await t.signIn("teacher"); await t.tab("Classes"); await t.row("Assignments").click(); await t.row("Quadratic").click(); await t.row("Ada Obi").click(); await t.sees("x = 2 or x = 3"); await t.p.getByLabel(/^Mark out of/).fill("25"); await t.button("Save mark").click(); await t.sees(/from 0 to 20/); await t.p.getByLabel(/^Mark out of/).fill("17"); await t.p.getByLabel("Feedback").fill("Good working."); await t.button("Save mark").click(); await t.sees("17/20");
    await f.back(); await f.sees("17/20"); await f.row("Quadratic").click(); await f.sees("Good working."); assert.deepEqual(t.p.problems, []); await t.c.close(); return f;
  },
  async teacher() {
    const f = await phone(); await f.signIn("teacher"); assert.deepEqual((await f.p.locator("nav button").allInnerTexts()).map(t => t.trim().split("\n").pop().replace(/^, \d+ new$/, "Notifications")).filter(t => /Approvals|Academics/.test(t)), [], "a teacher has no Approvals tab");
    await f.row("Take the register").click(); await f.button("Mark everyone present").click(); await f.p.getByRole("group", { name: "Chika Eze" }).getByRole("button", { name: "Absent" }).click(); await f.button("Save the register").click(); await f.sees("This register has been taken"); await f.back();
    await f.tab("Classes"); await f.row("Assignments").click(); await f.button("New assignment").click(); await f.p.getByLabel("Title").fill("Indices"); await f.p.getByLabel("Instructions").fill("Page 12."); await f.button("Save and send to the class").click(); await f.sees("Work (0 of 4 handed in)");
    const seen = await s.get("/student/" + ids.ada, people.student); assert(seen.assignments.some(a => a.title === "Indices"), "the student has it"); return f;
  },
  async office() {
    const f = await phone(); await f.signIn("owner"); await f.tab("Approvals"); await f.button("Reject", true).click(); await f.confirm("Reject"); await f.sees("Give a reason"); await f.p.keyboard.press("Escape"); await wait(400); await f.button("Approve", true).click(); await f.confirm("Approve"); await f.sees("Nothing to decide");
    await f.tab("Overview"); await f.row("Announcements").click(); await f.button("New announcement").click(); await f.p.getByLabel("Title").fill("Resumption"); await f.p.getByLabel("Message").fill("School opens on Monday."); await f.button("Post", true).click(); await f.confirm("Post"); await f.sees("School opens on Monday."); return f;
  },
  async parent() {
    const f = await phone(), t = await phone(); await f.signIn("parent"); await f.row("Ada Obi").click(); await f.row("Messages").click(); await f.p.getByLabel("Write a message").fill("Ada is unwell today."); await f.button("Send", true).click(); await f.p.locator(".bubble.mine").waitFor();
    await t.signIn("teacher"); await t.row("waiting for a reply").click(); await t.row("Ngozi Obi").click(); await t.sees("Ada is unwell today."); await t.p.getByLabel("Write a message").fill("Thank you. We hope she is better soon."); await t.button("Send", true).click(); await t.p.locator(".bubble.mine").waitFor(); assert.deepEqual(t.p.problems, []); await t.c.close();
    await f.back(); await f.row("Messages").click(); await f.sees("better soon"); return f;
  },
  async centre() {
    const f = await phone(); await f.signIn("invigilator"); await f.row("Mathematics placement").click(); await f.row("Ife Balogun").click(); await f.button("Check in", true).click(); await f.sees("Checked in"); await f.p.getByRole("dialog").waitFor({ state: "detached" }); await f.p.locator("#main").getByRole("button", { name: "Write down an incident" }).click(); await f.p.getByLabel("What happened?").fill("Power went off for two minutes."); await f.button("Save", true).click(); await f.sees("Power went off"); await f.button("Start the sitting", true).click(); await f.confirm("Start the sitting"); await f.sees("Running");
    /* The exam itself stays on the centre's computers. */
    await assert.rejects(s.call("/exam/start", { method: "POST", body: { reference: ids.booking.reference, pin: "000000" } }), e => e.status === 403); return f;
  },
  async limits() {
    for (const [who, path, method] of [["student", ids.at + "students"], ["student", ids.at + "fee-report"], ["parent", ids.at + "dashboard"], ["teacher", ids.at + "fee-report"], ["invigilator", ids.at + "students"], ["newcomer", "/student/" + ids.ada], ["bursar", ids.at + "broadsheet?classId=" + ids.class + "&termId=" + ids.term]]) await assert.rejects(s.call(path, { method, token: people[who].token }), e => [403, 404].includes(e.status), who + " must not reach " + path);
    await assert.rejects(s.call("/student/" + ids.ada, { token: "x".repeat(43) }), e => e.status === 401);
    const f = await phone(); await f.signIn("bursar"); await f.tab("Academics"); await f.row("All students").click(); await f.row("Ada Obi").click(); await f.sees("Admission number"); return f;
  },
  async offline() {
    const f = await phone(); await f.signIn("student"); await f.p.locator(".shortcut", { hasText: "Timetable" }).click(); await f.button("Tue", true).click(); await f.sees("Biology"); /* it opens on today, and Biology is on Tuesday and Friday */ await f.back(); await f.p.locator(".shortcut", { hasText: "Results" }).click(); await f.row("First term").click(); await f.sees("Position"); await f.back(); await f.back();
    await f.p.route("**/api/**", r => r.abort()); await f.p.reload(); await f.sees(/Ada$/); await f.p.locator(".shortcut", { hasText: "Results" }).click(); await f.row("First term").click(); await f.sees("Position"); await f.back(); await f.back(); await f.tab("Learn"); await f.row("Biology").click(); await f.p.locator("#main button.row").first().click(); await f.sees("Know by heart"); await f.back(); await f.back();
    await f.row("My courses").click(); await f.p.locator("#main").getByText(/No connection|Your subjects/).first().waitFor(); await f.p.screenshot({ path: "test-output/offline.png" }); return f;
  },
  async slow() { // 2G: every reply 2.5 s late. Something must show at once.
    const f = await phone(); await f.signIn("student"); await f.p.route("**/api/**", async r => { await wait(2500); await r.continue().catch(() => {}); }); const began = Date.now(); await f.p.reload(); await f.sees("Latest average"); const took = Date.now() - began; assert(took < 2400, "the saved home opens before the network answers, took " + took); return f;
  },
  async update() {
    const f = await phone(); await f.p.route("**/api/status", async r => { const a = await r.fetch(), d = await a.json(); await r.fulfill({ response: a, json: { ...d, mobileApp: { latest: "9.0.0", minimum: "9.0.0" } } }); }); await f.p.reload(); await f.sees(/update/i); assert.equal(await f.p.locator("nav button").count(), 0, "an app that is too old stops");
    await f.button("Update the app").click(); await f.sees("Version 9.1.0 is ready"); return f;
  },
  async updates() {
    const f = await phone(); let asked = ""; await f.c.route("https://github.com/**", r => { asked = r.request().url(); return r.fulfill({ body: "the APK" }); });
    await f.p.route("**/api/status", async r => { const a = await r.fetch(); await r.fulfill({ response: a, json: { ...await a.json(), mobileApp: { latest: "9.1.0" } } }); }); await f.button("Study without an account").click(); await f.p.reload();
    await f.button("See the update").click(); await f.sees("Version 9.1.0 is ready"); await f.sees("Faster mocks"); await f.p.screenshot({ path: "test-output/updates.png" });
    await f.button("Download update (3.9 MB)").click(); await until(() => asked, "the download"); assert.match(asked, /gradepath-android\/GradePath-9\.1\.0\.apk$/); await f.back(); await f.tab("Profile"); await f.sees("New version"); return f;
  },
  async pay() {
    const f = await phone(); let page = 0; await f.c.route("https://checkout.paystack.com/**", r => { page++; return r.fulfill({ body: "Paystack" }); });
    await f.signIn("newcomer");
    const set = async () => { await f.button("Quick 10").click(); const end = f.p.locator(".sheet").getByRole("button", { name: "End it and start new", exact: true }); await f.p.locator(".sheet, .option").first().waitFor(); if (await end.count()) { await end.click(); await f.sees("End that set?"); await end.click(); } };
    for (let i = 0; i < 3; i++) { await f.tab("Practice"); await set(); await f.p.locator(".option").first().waitFor(); await f.p.reload(); await f.p.locator("nav button").first().waitFor(); }
    await f.tab("Practice"); await set(); await f.sees("You've used today's 3 free practice sets"); await f.button("Weekly").click(); await f.sees("Slide to pay ₦500"); await wait(400); await f.p.screenshot({ path: "test-output/pay.png" });
    const thumb = f.p.locator(".slide-thumb"), starts = () => saves("/api/billing/start"), pull = async part => { const a = await thumb.boundingBox(), b = await f.p.locator(".slide").boundingBox(), y = a.y + a.height / 2, x = a.x + a.width / 2; await f.p.mouse.move(x, y); await f.p.mouse.down(); await f.p.mouse.move(x + (b.width - a.width) * part, y, { steps: 8 }); if (part < 1) await f.p.screenshot({ path: "test-output/pay-half.png" }); await f.p.mouse.up(); };
    await pull(.6); await wait(400); assert.equal(starts(), 0, "letting go early pays nothing"); assert.equal(await f.p.locator(".sheet").count(), 1, "and asks nothing");
    await pull(1); await f.sees("Finish paying on Paystack's page"); assert.equal(starts(), 1, "one payment"); await until(() => page === 1, "Paystack's page");
    assert.equal([...s.paystack.charges.values()][0].amount, 50_000, "the weekly price");
    await f.button("Check my payment").click(); await f.sees("hasn't confirmed"); await f.p.screenshot({ path: "test-output/pay-waiting.png" });
    /* The app is closed on Paystack's page. Opening it again finds the payment by itself. */
    s.paystack.finish("failed"); await f.p.reload(); await f.sees("didn't go through"); await f.tab("Profile"); await f.row("GradePath Plus").click();
    await thumb.click(); await f.sees("until you cancel"); await f.confirm("Cancel"); assert.equal(starts(), 1, "a tap only asks"); await thumb.focus(); await f.p.keyboard.press("Enter"); await f.confirm("Go to Paystack"); await f.sees("Finish paying");
    s.paystack.finish(); await f.button("Check my payment").click(); await f.sees("Plus is on until"); await f.p.screenshot({ path: "test-output/pay-done.png" }); await f.p.keyboard.press("Escape"); await f.sees(/^On until/);
    await f.tab("Practice"); await set(); await f.p.locator(".option").first().waitFor(); return f;
  }
};
const began = Date.now(), results = [], queue = Object.entries(journeys).filter(([n]) => !only.length || only.includes(n));
/* Four phones at a time: more than that and a slow laptop, not the app, decides what fails. */
await Promise.all([1, 2, 3, 4].map(async () => {
  for (let next; (next = queue.shift());) {
    const [name, run] = next, at = Date.now(), pages = []; let fault = "";
    try { const f = await running.run(pages, run); assert.deepEqual(f.p.problems, [], "script errors"); }
    catch (e) { for (const [n, p] of pages.entries()) await p.screenshot({ path: `test-output/fail-${name}${n || ""}.png` }).catch(() => {}); fault = e.message.split("\n").slice(0, 14).join(" ") + " " + (e.stack.match(/e2e\.mjs:\d+:\d+/g) || []).slice(0, 2).join(" "); }
    for (const p of pages) await p.context().close().catch(() => {});
    results.push([name, fault, Date.now() - at]);
  }
}));
for (const [name, fault, ms] of results) console.log(`${fault ? "FAIL" : "ok  "} ${name} (${(ms / 1000).toFixed(1)} s) ${fault}`);
await browser.close(); await s.stop(); console.log(`${results.filter(r => !r[1]).length} of ${results.length} journeys passed in ${Math.round((Date.now() - began) / 1000)} s`); process.exit(results.some(r => r[1]) ? 1 : 0);
