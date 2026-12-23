// Drives the school, student, parent, CBT centre and plan screens in Chromium against a throwaway in-memory Postgres
// and a pretend Paystack. Nothing here touches a real database or real money.
// Usage: node scripts/e2e-institutions.mjs [screenshot-folder]   (needs Playwright, like scripts/smoke-pages.cjs)
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";
import { createTenancy } from "../server/tenancy.mjs";
import { migratedDatabase, addUser } from "../test/helpers/pglite.mjs";
const require = createRequire(import.meta.url);
let playwright; try { playwright = require("playwright"); } catch { playwright = require("../school-box/node_modules/playwright"); }

const shots = process.argv[2]; if (shots) await mkdir(shots, { recursive: true });
const charges = new Map();
const paystack = async (url, options) => {
  const path = new URL(url).pathname, reply = data => ({ ok: true, status: 200, json: async () => ({ status: true, data }) });
  if (path === "/transaction/initialize") { const b = JSON.parse(options.body); charges.set(b.reference, { status: "abandoned", reference: b.reference, amount: b.amount, currency: "NGN", domain: "test", id: charges.size + 1 }); return reply({ reference: b.reference, authorization_url: "https://checkout.paystack.com/test" }); }
  return reply(charges.get(decodeURIComponent(path.split("/").pop())));
};
const { db, pg } = await migratedDatabase();
const config = settings({ PAYSTACK_SECRET_KEY: "sk_test_synthetic" }); config.database = ":memory:";
const { server, db: accounts } = createApp(config, paystack, { tenancy: createTenancy(db) });
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + server.address().port;
const call = async (path, { method = "GET", body, cookie } = {}) => { const r = await fetch(base + "/api" + path, { method, headers: { "content-type": "application/json", ...(method !== "GET" ? { origin: base } : {}), ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined }); const data = await r.json(); if (!r.ok) throw new Error(path + " " + r.status + " " + data.error); return { data, cookie: r.headers.get("set-cookie")?.split(";")[0] }; };
const person = async email => { const s = await call("/register", { method: "POST", body: { email, password: "correct horse battery" } }); await addUser(pg, s.data.account.id, email); return { cookie: s.cookie, id: s.data.account.id }; };

const browser = await playwright.chromium.launch();
const problems = [];
async function open(who, path, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
  if (who) { const [name, value] = who.cookie.split("="); await context.addCookies([{ name, value, url: base }]); }
  if (options.colorScheme === "dark") await context.addInitScript(() => localStorage.setItem("gradepath-theme", "dark"));
  context.setDefaultTimeout(10_000); const page = await context.newPage();
  page.on("pageerror", e => problems.push(path + ": " + e.message));
  page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|ERR_INTERNET/.test(m.text())) problems.push(path + ": " + m.text()); });
  page.on("dialog", d => d.accept(d.type() === "prompt" ? (d.defaultValue() || "Tested") : undefined));
  await page.goto(base + path); return page;
}
const shot = async (page, name) => { if (shots) await page.screenshot({ path: shots + "/" + name + ".png", fullPage: true }); };
const settle = page => page.waitForFunction(() => !document.querySelector(".ws-panel[aria-busy], [aria-busy=true]") && ![...document.querySelectorAll(".status")].some(s => s.textContent === "Working…"));
async function tab(page, name) { await page.getByRole("tab", { name, exact: true }).first().click(); await settle(page); const bad = await page.locator(".ws .status[data-tone=error]").allTextContents(); if (bad.length) problems.push(name + ": " + bad.join(" | ")); await tidy(page, name); }
const tidy = async (page, name) => { const wrong = await page.locator("#sa-status[data-tone=error]").allTextContents(); if (wrong.length) problems.push(name + ": " + wrong.join());  const found = await page.locator(".ws:visible").evaluateAll(all => all.map(e => e.innerText).join("\n").match(/^.*\b(null|undefined|NaN|\[object)\b.*$/m)?.[0]); if (found) problems.push(name + " shows: " + found); };
const more = (page, text) => page.locator("details.ws-more", { has: page.locator("summary", { hasText: text }) }).last();
async function openMore(page, text) { const d = more(page, text); if (!await d.evaluate(e => e.open)) await d.locator("summary").first().click(); return d; }
async function send(scope, button) { await scope.getByRole("button", { name: button, exact: true }).first().click(); const page = scope.page(); await settle(page); const bad = await page.locator(".ws .status[data-tone=error]:visible").allTextContents(); if (bad.length) throw new Error(button + ": " + bad.join(" | ")); }
const step = text => console.log("ok  " + text);
const overflow = async (page, name) => { const by = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (by > 1) problems.push(name + " is " + by + "px too wide on a phone"); };

try {
  const [owner, mum, pupil, hub, platform] = await Promise.all(["e2e-owner@example.com", "e2e-mum@example.com", "e2e-pupil@example.com", "e2e-hub@example.com", "e2e-platform@example.com"].map(person)), [bursar, northHead] = await Promise.all(["e2e-bursar@example.com", "e2e-north@example.com"].map(person));
  await pg.exec("RESET ROLE"); await pg.query("UPDATE gradepath.users SET role = 'admin' WHERE id = $1", [platform.id]); await pg.exec("SET ROLE gradepath_app"); await accounts.prepare("UPDATE users SET role='admin' WHERE id=?").run(platform.id);
  const post = (path, body, who = owner) => call(path, { method: "POST", body, cookie: who.cookie }).then(r => r.data);
  const { school } = await post("/schools", { name: "Unity College", slug: "unity" }), at = "/schools/" + school.id + "/";
  const { session } = await post(at + "sessions", { name: "2026/2027" });
  const { term } = await post(at + "terms", { sessionId: session.id, number: 1, startsOn: "2026-09-14", endsOn: "2027-12-18" }); await post(at + "terms/" + term.id + "/current", {});
  const { class: klass } = await post(at + "classes", { name: "JSS1 A", level: "JSS1" }), { subject } = await post(at + "subjects", { name: "Mathematics", code: "MTH" });
  await post(at + "classes/" + klass.id + "/subjects", { subjects: [{ subjectId: subject.id, teacherId: owner.id }] });

  /* School */
  const s = await open(owner, "/for-schools"); await s.locator("#school-ops").waitFor(); await settle(s);
  assert.match(await s.locator("#school-ops-body").innerText(), /Students/); step("staff see today's page");
  await tab(s, "Admissions"); let d = await openMore(s, "Admission form settings"); await d.getByLabel("Accept applications").check(); await d.getByLabel("Levels you admit into").fill("JSS1"); await send(d, "Save settings");
  const family = await open(null, "/apply?school=unity"); await family.getByLabel("Child's full name").fill("Kemi Lawal"); await family.getByLabel("Date of birth").fill("2014-05-01"); await family.getByLabel("Your full name").fill("Mrs Lawal"); await family.getByLabel("Your email").fill("e2e-mum@example.com"); await family.getByLabel("Your phone").fill("08030000000"); await family.getByLabel(/I'm this child's parent/).check(); await family.getByRole("button", { name: "Send application" }).click();
  const applied = await family.locator(".ws-code code").innerText(); step("a family applies without an account"); await shot(family, "apply");
  d = await openMore(family, "Check an application"); await d.getByLabel("Your application code").fill(applied); await send(d, "Check"); assert.match(await family.locator("#apply-body").innerText(), /Submitted/); await family.getByLabel("What is it?").fill("Birth certificate"); await family.locator("#apply-body input[type=file]").setInputFiles({ name: "birth.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 test") }); await send(family.locator("#apply-body"), "Send document"); step("the family checks the application and sends a document");
  await s.getByRole("tab", { name: "Admissions" }).click(); await settle(s); d = await openMore(s, "Kemi Lawal"); await shot(s, "admissions"); await send(d, "Refuse"); await s.waitForTimeout(300); await settle(s); d = await openMore(s, "Kemi Lawal"); await send(d, "Accept"); await s.waitForTimeout(300); await settle(s); d = await openMore(s, "Kemi Lawal"); await send(d, "Approve"); await settle(s); await s.waitForTimeout(300); await settle(s);
  d = await openMore(s, "Kemi Lawal"); await d.getByLabel("Class").selectOption({ label: "JSS1 A" }); await send(d, "Register student");
  const guardianCode = await s.locator("#school-ops .ws-code code").innerText(); step("staff approve and register the child, and get a guardian code");
  await tab(s, "Students"); await send(s.locator("#school-ops"), "Login code"); const studentCode = await s.locator("#school-ops .ws-code code").innerText(); await send(s.locator("#school-ops"), "Open"); assert.match(await s.locator("#school-ops .ws-box").innerText(), /Kemi Lawal/); step("student profile and login code");
  await tab(s, "Attendance"); await send(s.locator("#school-ops"), "Mark the rest present"); await send(s.locator("#school-ops"), "Save register"); assert.match(await s.locator("#school-ops").innerText(), /1 saved, 0 absent/); await shot(s, "attendance"); step("register saved");
  await tab(s, "Timetable"); d = await openMore(s, "School day"); await d.getByLabel(/Periods, one per line/).fill("Period 1, 08:00, 08:40\nBreak, 08:40, 09:00, break\nPeriod 2, 09:00, 09:40"); await send(d, "Save school day"); await s.waitForTimeout(400); await settle(s);
  d = await openMore(s, "Add a lesson"); await send(d, "Add lesson"); await s.waitForTimeout(400); await settle(s); await send(s.locator("#school-ops"), "Publish timetable"); await s.waitForTimeout(400); await settle(s); assert.match(await s.locator("#school-ops").innerText(), /Published:/); await shot(s, "timetable"); step("timetable built and published");
  await tab(s, "Calendar"); d = await openMore(s, "Add a date"); await d.getByLabel("Title").fill("Open day"); await d.getByLabel("Starts").fill("2027-01-20"); await send(d, "Add to calendar"); await s.waitForTimeout(300); assert.match(await s.locator("#school-ops").innerText(), /Open day/); step("calendar date added");
  await tab(s, "Assignments"); d = await openMore(s, "Set an assignment"); await d.getByLabel("Title").fill("Fractions"); await d.getByLabel("Due").fill("2027-01-10T16:00"); await d.getByLabel("Instructions").fill("Do questions 1 to 5."); await send(d, "Save as draft"); await s.waitForTimeout(400); await settle(s); await send(s.locator("#school-ops"), "Publish"); step("assignment published");
  await tab(s, "School fees"); d = await openMore(s, "Fee structure"); await d.getByLabel("Fee", { exact: true }).fill("Tuition"); await d.getByLabel(/Amount/).fill("50000"); await send(d, "Add fee"); await s.waitForTimeout(400); await settle(s);
  d = await openMore(s, "Send invoices"); await send(d, "Send invoices"); await tab(s, "School fees"); await send(s.locator("#school-ops"), "Open"); d = s.locator("#school-ops .ws-box"); await d.getByLabel(/Amount/).fill("20,000"); await d.getByLabel(/reference/).fill("FT-1"); await send(d, "Record payment"); assert.match(await d.innerText(), /Receipt RCP|Receipt \w+/); await s.waitForTimeout(1800); await settle(s); assert.match(await s.locator("#school-ops").innerText(), /₦30,000/); await shot(s, "fees"); step("fees billed, part-paid and receipted");
  d = await openMore(s, "Match a bank statement"); await d.getByLabel(/Paste lines/).fill("FT-1, 20000\nFT-9, 500"); await send(d, "Match"); assert.match(await d.innerText(), /1 matched.*1 not recorded/); step("bank statement matched");
  for (const name of ["Messages", "Organisation", "Staff"]) await tab(s, name);
  d = await openMore(s, "Owner"); await d.getByLabel("Full name").fill("Ada Obi"); await d.getByLabel("Employment").selectOption("on_leave"); await send(d, "Save record"); step("staff record saved");

  /* School setup: campuses, departments, modules, roles and the log */
  const work = s.locator("#school-ops"), pause = async () => { await s.waitForTimeout(500); await settle(s); };
  await tab(s, "School setup"); d = await openMore(s, "Add a campus"); await d.getByLabel("Campus name").fill("North campus"); await send(d, "Add campus"); await pause(); assert.equal(await s.getByRole("tab", { name: "School setup" }).getAttribute("aria-selected"), "true", "the same tab stays open");
  d = await openMore(s, "Add a department"); await d.getByLabel("Name", { exact: true }).fill("Science"); await send(d, "Add department"); await pause(); assert.match(await work.innerText(), /North campus/); await tidy(s, "School setup"); await shot(s, "setup"); step("a campus and a department are added");
  await work.getByRole("button", { name: "Switch off Timetable" }).click(); await pause(); assert.equal(await s.getByRole("tab", { name: "Timetable" }).count(), 0); await work.getByRole("button", { name: "Switch on Timetable" }).click(); await pause(); assert.equal(await s.getByRole("tab", { name: "Timetable" }).count(), 1); step("a module switches off and on");
  await tab(s, "Roles"); d = await openMore(s, "Create a role"); await d.getByLabel("Role name").fill("Fees desk"); await d.getByLabel("See fees, invoices and payments").check(); await d.getByLabel("Record and reconcile payments").check(); await send(d, "Create role"); await pause(); assert.match(await work.innerText(), /Fees desk/); await openMore(s, "Bursar"); await shot(s, "roles"); step("the school makes its own role");
  const records = s.locator("#school-admin"), invite = async (email, role, campus) => { const box = records.locator("#sa-staff-section"); if (!await box.evaluate(e => e.open)) await box.locator("summary").first().click(); await box.getByLabel("Email").fill(email); await box.getByLabel("Role").selectOption({ label: role }); await box.getByLabel("Campus").selectOption({ label: campus }); await box.getByRole("button", { name: "Invite", exact: true }).click(); await s.locator("#sa-invite-code strong", { hasText: /./ }).waitFor(); await s.waitForFunction(e => document.getElementById("sa-invite-code").textContent.includes(e), email); return s.locator("#sa-invite-code strong").innerText(); };
  await post("/invites/accept", { token: await invite("e2e-bursar@example.com", "Bursar", "Every campus") }, bursar); await post("/invites/accept", { token: await invite("e2e-north@example.com", "School Administrator", "North campus") }, northHead);
  const tabNames = async page => (await page.locator("#school-ops [role=tab]").allInnerTexts()).join(", ");
  const b = await open(bursar, "/for-schools"); await b.locator("#school-ops").waitFor(); await settle(b); assert.match(await tabNames(b), /School fees/); assert.doesNotMatch(await tabNames(b), /School setup|Roles|Activity|Admissions|Students/); assert.equal(await b.locator("#sa-staff-section").isVisible(), false); await tab(b, "School fees"); assert.match(await b.locator("#school-ops").innerText(), /₦30,000/); await tidy(b, "Bursar"); await shot(b, "bursar"); step("a bursar gets the money and nothing else");
  const n = await open(northHead, "/for-schools"); await n.locator("#school-ops").waitFor(); await settle(n); assert.doesNotMatch(await tabNames(n), /School fees|School setup|Activity/); await tab(n, "Students"); assert.doesNotMatch(await n.locator("#school-ops").innerText(), /Kemi/); await tab(n, "Campuses"); assert.doesNotMatch(await n.locator("#school-ops").innerText(), /main campus/i); for (const name of ["Staff", "Roles", "Attendance"]) await tab(n, name); await tidy(n, "Campus administrator"); await shot(n, "campus-admin"); step("a campus administrator sees only their campus");
  await s.reload(); await s.locator("#school-ops").waitFor(); await settle(s); await tab(s, "Staff"); d = await openMore(s, "e2e-bursar"); await d.locator("select[name=roleId]").selectOption({ label: "Fees desk" }); await send(d, "Give role"); await pause(); d = await openMore(s, "e2e-bursar"); assert.match(await d.innerText(), /Fees desk/); await shot(s, "staff-roles"); await d.locator("tr", { hasText: "Bursar" }).getByRole("button", { name: "Take away" }).click(); await pause(); await b.reload(); await b.locator("#school-ops").waitFor(); await settle(b); await tab(b, "School fees"); assert.doesNotMatch(await b.locator("#school-ops").innerText(), /Overdue|Send invoices to a class/); step("changing someone's role changes what they see");
  await tab(s, "Campuses"); assert.match(await work.innerText(), /North campus/); await shot(s, "campuses"); await tab(s, "Activity log"); assert.match(await work.innerText(), /Took a role away/); await tidy(s, "Activity log"); assert.match(await work.innerText(), /₦20,000/); await shot(s, "activity"); step("the activity log shows it");

  /* Student */
  const p = await open(pupil, "/my-school"); await p.locator("#myschool-body").getByLabel("Code from your school").fill(studentCode); await p.getByRole("button", { name: "Link my record" }).click(); await p.getByRole("tab", { name: "Overview" }).waitFor(); await settle(p); assert.match(await p.locator("#myschool-body").innerText(), /Fractions/); await shot(p, "student");
  await tab(p, "Assignments"); d = await openMore(p, "Fractions"); await d.getByLabel("Your answer").fill("1/2, 3/4"); await send(d, "Hand in"); await p.waitForTimeout(1200); await settle(p); assert.match(await p.locator("#myschool-body").innerText(), /Handed in/); for (const name of ["Timetable", "Results", "Attendance", "Fees"]) await tab(p, name); step("a student links, sees everything and hands in work");
  await tab(s, "Assignments"); await send(s.locator("#school-ops"), "Open"); d = await openMore(s, "Kemi Lawal"); await d.getByLabel(/Mark out of/).fill("8"); await d.getByLabel("Feedback").fill("Good work"); await send(d, "Save mark"); step("the teacher marks it");

  /* Parent */
  const g = await open(mum, "/parents"); await g.getByLabel(/Got a code/).fill(guardianCode); await g.getByRole("button", { name: "Check code" }).click(); await g.locator("#pp-consent-box").check(); await g.getByRole("button", { name: "Link my children" }).click(); await g.locator("#pp-children button").first().click(); await g.getByRole("tab", { name: "School fees" }).waitFor(); await settle(g);
  await tab(g, "School fees"); assert.match(await g.locator("#pp-more").innerText(), /₦30,000/); await shot(g, "parent"); await tab(g, "Assignments"); assert.match(await g.locator("#pp-more").innerText(), /8 \/ 10/); for (const name of ["Timetable", "Dates"]) await tab(g, name);
  await tab(g, "Messages"); await g.locator("#pp-more textarea").fill("Kemi will be late tomorrow."); await send(g.locator("#pp-more"), "Send"); step("a parent sees fees, marks and dates, and writes to the school");
  await tab(s, "Messages"); await send(s.locator("#school-ops"), "Open"); await s.getByLabel("Reply").fill("Thank you."); await send(s.locator("#school-ops"), "Send reply"); step("the school replies");

  /* GradePath admin and plans */
  const a = await open(platform, "/for-schools"); await a.getByRole("tab", { name: "Plans and prices" }).waitFor(); await tab(a, "Plans and prices"); d = await openMore(a, "School · "); const planName = await d.locator("summary").innerText(); await d.getByLabel(/Price/).fill("25000"); await d.getByLabel("On sale").check(); await send(d, "Save plan"); step("GradePath prices a plan (" + planName.split(" · ")[1] + ")");
  await tab(s, "GradePath plan"); await shot(s, "plan"); await s.route("https://checkout.paystack.com/**", route => route.fulfill({ body: "Paystack test page" })); await s.getByRole("button", { name: "Choose" }).first().click(); await s.waitForURL(/checkout\.paystack/); const [reference] = [...charges.keys()].slice(-1);
  await s.goto(base + "/for-schools?reference=" + reference); await s.waitForFunction(() => /haven't received/.test(document.getElementById("global-status").textContent)); step("coming back without paying doesn't start the plan");
  charges.set(reference, { ...charges.get(reference), status: "success", paid_at: new Date().toISOString() }); await s.locator("#school-ops").waitFor(); await settle(s); await tab(s, "GradePath plan"); await s.getByRole("button", { name: /Check payment/ }).click(); await s.getByText("Paid until").waitFor({ timeout: 6000 }).catch(async e => { console.log(await s.locator("#school-ops-body").innerText()); throw e; }); await send(s.locator("#school-ops"), "View"); assert.match(await s.locator("#school-ops .ac-card").innerText(), /Receipt/); step("a verified payment starts the plan and gives a receipt");
  await tab(a, "Revenue"); assert.match(await a.locator("#platform-more").innerText(), /₦25,000/); await shot(a, "revenue"); await tab(a, "Customers"); step("the payment shows in GradePath's revenue");

  /* Organisation */
  const org = s.locator("#organisations"); if (!await org.locator("details").first().evaluate(e => e.open)) await org.locator("summary").first().click(); await org.getByLabel("Organisation name").fill("Unity Group"); await org.getByLabel(/Short address/).fill("unity-group"); await send(org, "Create organisation"); await org.getByRole("tab", { name: "Campuses" }).waitFor(); await settle(s); d = await openMore(s, "Add a campus"); await send(d, "Get a code"); const campusCode = await org.locator(".ws-code code").innerText();
  await tab(s, "Organisation"); await s.getByLabel("Code from the organisation").fill(campusCode); await send(s.locator("#school-ops"), "Check code"); await s.waitForTimeout(500); assert.match(await s.locator("#school-ops").innerText(), /Part of Unity Group/); await org.getByRole("tab", { name: "Campuses" }).click(); await settle(s); assert.match(await org.innerText(), /Unity College/); step("a school joins an organisation, which sees its totals");

  /* CBT centre */
  const c = await open(hub, "/cbt-centres"); await c.locator("#centres-body").getByLabel("Centre name").fill("Ibadan Hub"); await c.locator("#centres-body").getByLabel(/Short address/).fill("ibadan-hub"); await c.getByRole("button", { name: "Register centre" }).click(); await c.locator("#centres-body").getByLabel("Street address").waitFor();
  for (const [label, value] of [["Street address", "1 Ring Road"], ["City or town", "Ibadan"], ["State", "Oyo"], ["Contact person", "Ola Ade"], ["Email", "ola@example.com"], ["Phone", "08030000000"]]) await c.locator("#centres-body").getByLabel(label, { exact: true }).fill(value); await c.locator("#centres-body").getByLabel(/Send to GradePath/).check(); await send(c.locator("#centres-body"), "Save"); step("a centre registers and asks for approval");
  await tab(a, "CBT centres"); d = await openMore(a, "Ibadan Hub"); await send(d, "Approve"); step("GradePath approves it");
  await c.reload(); await c.getByRole("tab", { name: "Dashboard" }).waitFor(); await settle(c); await tab(c, "Labs and computers"); d = await openMore(c, "Add a lab"); await d.getByLabel("Name").fill("Main hall"); await d.getByLabel("Seats").fill("20"); await send(d, "Add lab"); await c.waitForTimeout(300); await settle(c); d = await openMore(c, "Main hall"); await d.getByLabel("How many").fill("5"); await send(d, "Add computers");
  await tab(c, "Exams"); d = await openMore(c, "Add your own questions"); await d.getByLabel("Subject", { exact: true }).fill("Biology"); await d.getByLabel("Questions", { exact: false }).last().fill([1, 2, 3].map(n => "Question " + n + "?\nA. One\nB. Two\nC. Three\nD. Four\nAnswer: B\nWhy: Two is right.").join("\n\n")); await send(d, "Add questions"); await c.waitForTimeout(400); await settle(c);
  d = await openMore(c, "Create an exam"); await d.getByLabel("Title").fill("Biology mock"); await d.getByLabel(/^Subjects/).selectOption({ label: "Biology · your questions (3)" }); await d.getByLabel("Questions per subject").fill("3"); await d.getByLabel(/Show candidates/).check(); await send(d, "Create exam"); await c.waitForTimeout(400); await settle(c); await send(c.locator("#centres-body"), "Open for booking"); await c.waitForTimeout(300); await settle(c); step("a lab, questions and an exam are set up");
  await tab(c, "Sessions"); d = await openMore(c, "Schedule a session"); const soon = new Date(Date.now() + 120_000); await d.getByLabel("Starts").fill(new Date(soon - soon.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)); await send(d, "Schedule"); await c.waitForTimeout(400); await settle(c); await shot(c, "centre-sessions"); step("a session is scheduled");
  const x = await open(null, "/exam-hall?centre=ibadan-hub"); await x.locator("#exam-body").getByLabel(/Full name/).fill("Uche Eze"); await x.locator("#exam-body").getByLabel("Phone").fill("08031111111"); await x.locator("#exam-body").getByLabel(/may use these details/).check(); await x.getByRole("button", { name: "Book my seat" }).click(); const examCode = await x.locator(".ws-code code").innerText(); step("a candidate books a seat");
  await send(c.locator("#centres-body"), "Open"); await c.waitForTimeout(300); await settle(c); for (const b of ["Identity checked", "Check in", "Start the session"]) { await send(c.locator("#centres-body"), b); await c.waitForTimeout(400); await settle(c); }
  await x.locator("#exam-body").getByLabel("Your exam code").fill(examCode); await x.getByRole("button", { name: "Enter", exact: true }).click(); await x.getByRole("button", { name: "Start my exam" }).click(); await x.locator("#exam-body .cbt-question").waitFor(); assert.equal(await x.locator(".sidebar").isVisible(), false, "no study menu during an exam"); await shot(x, "exam");
  await x.keyboard.press("b"); await x.waitForTimeout(1300); assert.equal(await x.locator("#exam-body .cbt-save").innerText(), "All answers saved"); step("an answer is saved with the keyboard");
  await x.context().setOffline(true); await x.keyboard.press("n"); await x.keyboard.press("b"); await x.waitForTimeout(1300); assert.match(await x.locator("#exam-body .cbt-save").innerText(), /1 answer waiting/); await x.context().setOffline(false); await x.waitForFunction(() => document.querySelector("#exam-body .cbt-save").textContent === "All answers saved", null, { timeout: 8000 }); step("the connection drops, the answer waits, then sends itself");
  await x.reload(); await x.locator("#exam-body .cbt-question").waitFor(); assert.equal(await x.locator("#exam-body .cbt-grid .answered").count(), 2); step("a refresh brings the exam back with both answers");
  await send(c.locator("#centres-body"), "Refresh"); await c.waitForTimeout(300); assert.match(await c.locator("#centres-body").innerText(), /2 of 3 answered/); await shot(c, "centre-live"); step("the invigilator watches it live");
  await x.getByRole("button", { name: "Submit exam" }).click(); await x.getByText("Exam submitted").waitFor(); assert.match(await x.locator("#exam-body").innerText(), /67 \/ 100/); await shot(x, "exam-done"); step("the server marks it: 67 / 100");
  await tab(c, "Results"); assert.match(await c.locator("#centres-body").innerText(), /67 \/ 100/); for (const name of ["Dashboard", "Candidates", "People", "Activity", "GradePath plan", "Centre details"]) await tab(c, name);

  /* A full GradePath mathematics paper: every formula formatted, the diagram drawn */
  const at2 = "/centres/" + (await call("/centres", { cookie: hub.cookie })).data.centres[0].id + "/", room = (await post(at2 + "labs", { name: "Second hall", capacity: 5 }, hub)).lab.id, maths = (await call(at2 + "exams", { cookie: hub.cookie })).data.subjects.gradepath.find(x => x.subject === "Mathematics").count;
  const paper = (await post(at2 + "exams", { title: "Maths", source: "gradepath", minutes: 60, subjects: [{ name: "Mathematics", count: maths }] }, hub)).exam.id; await post(at2 + "exams/" + paper, { status: "open" }, hub);
  const sitting = (await post(at2 + "sessions", { examId: paper, labId: room, startsAt: Date.now() + 60_000, capacity: 2 }, hub)).session.id, booked = (await post(at2 + "bookings", { sessionId: sitting, fullName: "Bola Ade", phone: "08032222222" }, hub)).booking;
  const [row] = (await call(at2 + "sessions/" + sitting, { cookie: hub.cookie })).data.bookings; await post(at2 + "candidates/" + row.candidateId, { verification: "verified" }, hub); await post(at2 + "bookings/" + row.id + "/check-in", {}, hub);
  await post(at2 + "sessions/" + sitting + "/status", { status: "running" }, hub);
  const y = await open(null, "/exam-hall"); await y.locator("#exam-body").getByLabel("Your exam code").fill(booked.code); await y.getByRole("button", { name: "Enter", exact: true }).click(); await y.getByRole("button", { name: "Start my exam" }).click(); let formulas = 0, pictures = 0;
  for (let i = 0; i < maths; i++) { const q = y.locator("#exam-body .cbt-question"); await q.waitFor(); if ((await q.innerText()).includes("$")) problems.push("raw maths: " + (await q.innerText()).slice(0, 80)); formulas += await q.locator(".m").count(); if (await q.locator("img").count()) { await y.waitForFunction(() => document.querySelector("#exam-body img")?.naturalWidth > 0); pictures += 1; await shot(y, "exam-diagram"); } await y.keyboard.press("n"); }
  assert.ok(formulas > 0 && pictures > 0, "formulas " + formulas + ", pictures " + pictures); step("a full maths paper shows its formulas and diagram");

  /* Phone width and dark theme */
  for (const [who, path, name, tabs] of [[owner, "/for-schools", "phone-school", ["School fees", "Timetable", "Staff", "Roles", "School setup", "Campuses", "Activity log", "GradePath plan"]], [hub, "/cbt-centres", "phone-centre", ["Sessions", "Exams"]], [pupil, "/my-school", "phone-student", ["Assignments"]], [null, "/apply?school=unity", "phone-apply", []], [null, "/exam-hall?centre=ibadan-hub", "phone-exam", []]]) {
    const m = await open(who, path, { viewport: { width: 375, height: 812 }, colorScheme: "dark" }); await m.waitForTimeout(900); await settle(m); await overflow(m, name); for (const t of tabs) { await tab(m, t); await tidy(m, name + " " + t); await overflow(m, name + " " + t); } await shot(m, name); await m.context().close();
  }
  step("phone width and dark theme");
} catch (error) { problems.push(error.stack); }
await browser.close(); server.closeAllConnections?.(); server.close();
if (problems.length) { console.error("\nProblems:\n" + problems.join("\n")); process.exit(1); }
console.log("\nAll institution screens passed."); process.exit(0);
