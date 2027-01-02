// Drives GradePath Super Admin in Chromium, next to the student site, against a throwaway in-memory Postgres.
// Usage: node scripts/e2e-super-admin.mjs [screenshot-folder]   (needs Playwright, like the other browser checks)
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";
import { createTenancy } from "../server/tenancy.mjs";
import { createDatabase, hashPassword } from "../server/store.mjs";
import { adminSettings, createAdminApp } from "../server/admin-app.mjs";
import { totp } from "../server/admin-auth.mjs";
import { audit } from "./axe.mjs";
import { migratedDatabase, addUser } from "../test/helpers/pglite.mjs";
const require = createRequire(import.meta.url);
let playwright; try { playwright = require("playwright"); } catch { playwright = require("../school-box/node_modules/playwright"); }
const shots = process.argv[2]; if (shots) await mkdir(shots, { recursive: true });
const PASSWORD = "correct horse battery", SETUP = randomBytes(18).toString("base64url"), problems = [];
const listen = async server => { await new Promise(resolve => server.listen(0, "127.0.0.1", resolve)); return "http://127.0.0.1:" + server.address().port; };

const { db, pg } = await migratedDatabase({ approval: true });
const config = settings({}); config.database = ":memory:";
const site = createApp(config, undefined, { tenancy: createTenancy(db) }).server, siteBase = await listen(site);
let shift = 0; const now = () => Date.now() + shift; // codes work once, so move time on instead of waiting 30 seconds
const admin = createAdminApp(adminSettings({ GRADEPATH_ADMIN_KEY: randomBytes(32).toString("base64url"), GRADEPATH_ADMIN_SETUP_CODE: SETUP }), { database: db, core: createDatabase(":memory:"), now }).server, adminBase = await listen(admin);
const { hash, salt } = await hashPassword(PASSWORD), people = {};
for (const email of ["boss@gp.example", "helper@gp.example", "head@school.example"]) {
  const r = await fetch(siteBase + "/api/register", { method: "POST", headers: { "content-type": "application/json", origin: siteBase }, body: JSON.stringify({ email, password: PASSWORD }) });
  people[email] = { id: (await r.json()).account.id, cookie: r.headers.get("set-cookie").split(";")[0] };
  await addUser(pg, people[email].id, email); await pg.exec("RESET ROLE"); await pg.query("UPDATE gradepath.users SET password_hash = $2, salt = $3 WHERE id = $1", [people[email].id, hash, salt]); await pg.exec("SET ROLE gradepath_app");
}
await pg.exec("RESET ROLE"); await pg.query("INSERT INTO gradepath.platform_staff(user_id, level, created_at, updated_at) VALUES ($1, 'super', 0, 0)", [people["boss@gp.example"].id]); await pg.exec("SET ROLE gradepath_app");

const browser = await playwright.chromium.launch();
async function open(url, options = {}, cookie) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, ...options });
  if (cookie) { const [name, value] = cookie.split("="); await context.addCookies([{ name, value, url }]); }
  context.setDefaultTimeout(10_000); const page = await context.newPage();
  page.on("pageerror", e => problems.push(url + ": " + e.message));
  page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) problems.push(url + ": " + m.text()); });
  await page.goto(url); return page;
}
const shot = async (page, name) => { if (shots) await page.screenshot({ path: shots + "/" + name + ".png", fullPage: true }); await audit(page, name, problems); };
const settled = page => page.waitForFunction(() => !document.querySelector("[aria-busy=true]") && ![...document.querySelectorAll(".status")].some(s => s.textContent === "Working…"));
const step = text => console.log("ok  " + text);
const visit = async (page, name) => { await page.getByRole("navigation").getByRole("link", { name, exact: true }).click(); await page.waitForFunction(t => document.getElementById("title").textContent === t, name); await settled(page); const bad = await page.locator("#view [data-tone=error].status").allTextContents(); if (bad.filter(Boolean).length) problems.push(name + ": " + bad.join()); };
const next = secret => { shift += 31_000; return totp(secret, Math.floor(now() / 30_000)); };
const unbase32 = text => { let bits = ""; for (const c of text) bits += "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0"); return Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2))); };
async function enrol(page, email, code) {
  await page.getByRole("button", { name: /First time here/ }).click();
  await page.getByLabel("Email").fill(email); await page.getByLabel("Password").fill(PASSWORD); await page.getByLabel("Setup code").fill(code);
  await page.getByRole("button", { name: "Set up my sign-in" }).click();
  const secret = unbase32((await page.locator("code.key").textContent()).replace(/\s/g, "")); await shot(page, "admin-authenticator");
  await page.getByLabel(/6-digit code/).fill(next(secret)); await page.getByRole("button", { name: "Finish" }).click();
  await page.locator(".codes li").first().waitFor(); assert.equal(await page.locator(".codes li").count(), 8);
  await page.getByRole("button", { name: "I've saved them" }).click(); await page.locator("#office").waitFor(); await settled(page);
  return secret;
}
const confirm = async (page, secret) => { const box = page.getByRole("dialog"); await box.waitFor(); await box.getByLabel("Password").fill(PASSWORD); await box.getByLabel(/Code/).fill(next(secret)); await box.getByRole("button", { name: "Confirm" }).click(); await box.waitFor({ state: "hidden" }); await settled(page); };

try {
  const head = await open(siteBase + "/school", {}, people["head@school.example"].cookie);
  await head.locator("#sa-create").waitFor();
  await head.locator("#sa-name").fill("Unity College"); await head.locator("#sa-phone").fill("0803 000 0000"); await head.locator("#sa-place").fill("Ibadan, Oyo"); await head.locator("#sa-about").fill("Mixed secondary school with two campuses.");
  await head.getByRole("button", { name: "Create school" }).click(); await head.locator("#sa-waiting", { hasText: "waiting for GradePath to check it" }).waitFor(); assert.ok(await head.locator("#sa-school").isHidden()); await shot(head, "site-school-waiting");
  assert.ok(await head.locator("#platform-admin").isHidden()); step("a new school waits, and says so");

  const page = await open(adminBase); await page.getByRole("button", { name: "Sign in", exact: true }).waitFor(); await shot(page, "admin-sign-in");
  const secret = await enrol(page, "boss@gp.example", SETUP); step("the first Super Admin sets up an authenticator and recovery codes");
  await page.getByText("1 school is waiting to be checked").waitFor(); await shot(page, "admin-overview");
  await page.getByRole("link", { name: "Check" }).click(); await page.getByRole("link", { name: "Unity College" }).click(); await page.getByLabel("Note or reason").fill("Which state board are you registered with?"); await shot(page, "admin-school-check");
  await page.getByRole("button", { name: "Refuse" }).click(); await page.locator(".tag", { hasText: "Refused" }).first().waitFor(); step("a school is refused with a reason");
  await head.reload(); await head.locator("#sa-waiting", { hasText: "Which state board" }).waitFor(); await shot(head, "site-school-refused");
  assert.equal(await head.locator("#sa-place").inputValue(), "Ibadan, Oyo"); await head.locator("#sa-about").fill("Registered with Oyo State."); await head.getByRole("button", { name: "Send again" }).click(); await head.locator("#sa-waiting", { hasText: "waiting for GradePath to check it" }).waitFor();
  await page.reload(); await page.getByText("Registered with Oyo State.").waitFor(); await page.getByRole("button", { name: "Start review" }).click(); await page.getByRole("heading", { name: "You're checking this school" }).waitFor(); await settled(page); await shot(page, "admin-school-reviewing");
  await head.reload(); await head.locator("#sa-waiting", { hasText: "GradePath is checking Unity College now" }).waitFor(); await shot(head, "site-school-reviewing");
  await visit(page, "Overview"); await page.getByText("1 school is under review, by you").waitFor(); await shot(page, "admin-overview-review"); await page.getByRole("link", { name: "Open", exact: true }).click(); await page.getByText("by boss@gp.example").waitFor(); await settled(page); await shot(page, "admin-schools-review"); await page.getByRole("link", { name: "Unity College" }).click();
  await page.getByRole("button", { name: "Put back" }).click(); await page.getByRole("heading", { name: "Check this school" }).waitFor(); await page.getByRole("button", { name: "Start review" }).click(); await page.getByRole("heading", { name: "You're checking this school" }).waitFor(); await page.getByText("Last decided").waitFor(); step("a school goes under review, says so to its owner, and can be put back");
  const checker = async email => { await pg.exec("RESET ROLE"); await pg.exec("SET app.platform = 'on'"); await pg.query("UPDATE gradepath.schools SET checking_by = $1 WHERE status = 'reviewing'", [people[email].id]); await pg.exec("RESET app.platform; SET ROLE gradepath_app"); };
  await checker("helper@gp.example"); await page.reload(); await page.getByText("helper@gp.example has been checking this school").waitFor(); assert.equal(await page.getByRole("button", { name: "Approve" }).count(), 0); await settled(page); await shot(page, "admin-school-other-reviewing");
  await page.setViewportSize({ width: 360, height: 780 }); await shot(page, "admin-school-other-phone"); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  await page.getByRole("button", { name: "Take over" }).click(); await page.getByRole("heading", { name: "You're checking this school" }).waitFor(); await settled(page); await shot(page, "admin-school-mine-phone"); await page.setViewportSize({ width: 1280, height: 860 }); step("nobody else decides while someone is checking, unless they take over");
  await page.getByRole("button", { name: "Approve" }).click(); await page.getByRole("heading", { name: "Suspend this school" }).waitFor(); await settled(page); await shot(page, "admin-school");
  await head.reload(); await head.locator("#sa-school").waitFor(); step("the owner corrects it, it is approved, and the school opens");

  await head.goto(siteBase + "/#account"); await head.locator("#help-desk").waitFor(); await head.locator("#help-desk").getByLabel("Subject").fill("Adding a second campus"); await head.locator("#help-desk").getByLabel("Message", { exact: false }).last().fill("How do we add our Osogbo campus?");
  await head.getByRole("button", { name: "Send message" }).click(); await head.getByText(/Your ticket number is GP-/).waitFor(); await shot(head, "site-help");
  await visit(page, "Support"); await page.getByRole("link", { name: /^GP-/ }).click(); await page.getByRole("textbox", { name: "Reply" }).fill("Ask them about the plan first"); await page.getByLabel(/Staff note only/).check(); await page.getByRole("button", { name: "Save" }).click(); await page.locator("li.internal").waitFor(); await settled(page);
  await page.getByRole("textbox", { name: "Reply" }).fill("Open Settings, then Campuses, then Add a campus."); await page.getByRole("button", { name: "Save" }).click(); await page.locator(".ws-chat li.staff:not(.internal)").waitFor(); await settled(page); await shot(page, "admin-ticket");
  await head.reload(); await head.locator("#help-desk").getByRole("button", { name: "Open", exact: true }).click(); await head.getByText("Open Settings, then Campuses").waitFor(); assert.equal(await head.getByText("Ask them about the plan").count(), 0); step("a ticket is answered, and the staff note stays inside");

  shift += 16 * 60_000; // a sign-in counts as confirmed for 15 minutes
  await visit(page, "Staff"); await page.getByLabel("Their GradePath email").fill("helper@gp.example"); await page.getByRole("button", { name: "Add", exact: true }).click(); await shot(page, "admin-confirm"); await confirm(page, secret);
  const code = await page.locator(".ws-code code").textContent(); await shot(page, "admin-staff");
  const helper = await open(adminBase); await enrol(helper, "helper@gp.example", code);
  assert.deepEqual(await helper.getByRole("navigation").getByRole("link").allTextContents(), ["Overview", "Schools", "CBT centres", "Accounts", "Support", "Announcements", "Health"]); step("a support person joins with a one-time code and sees only their part");

  await visit(helper, "Announcements"); await helper.getByLabel("Title").fill("Short break tonight"); await helper.getByLabel("Message").fill("GradePath will be off from 10 pm to 10:15 pm."); await helper.getByLabel("Kind").selectOption("warning"); await helper.getByRole("button", { name: "Publish" }).click(); await helper.locator("td", { hasText: "Short break tonight" }).waitFor(); await shot(helper, "admin-announcements");
  await pg.exec("RESET ROLE"); await pg.query("UPDATE gradepath.platform_announcements SET starts_at = $1", [Date.now() - 1000]); await pg.exec("SET ROLE gradepath_app");
  await head.reload(); await head.locator(".site-announcement", { hasText: "Short break tonight" }).waitFor(); await head.getByRole("button", { name: /Hide announcement/ }).click(); await head.reload(); await head.locator("#help-desk").waitFor(); await settled(head); assert.equal(await head.locator(".site-announcement").count(), 0); step("an announcement shows on the student site and can be hidden");

  await visit(page, "Accounts"); await page.getByLabel("Search").fill("head@"); await page.getByRole("link", { name: "head@school.example" }).waitFor(); await page.getByRole("link", { name: "head@school.example" }).click(); await page.getByText("Opening this page is recorded").waitFor(); await settled(page); await shot(page, "admin-account");
  await page.getByLabel("Reason").fill("Testing"); await page.getByRole("button", { name: "Suspend", exact: true }).click(); await page.getByRole("button", { name: "Give back" }).waitFor(); await settled(page); await page.getByRole("button", { name: "Give back" }).click(); await page.getByRole("button", { name: "Suspend", exact: true }).waitFor(); step("an account is suspended and given back");
  await visit(page, "Plans and income"); await page.getByRole("tab", { name: "Plans" }).click(); await settled(page); const plan = page.locator("details", { hasText: "Modules this plan includes" }).first(); await plan.locator("summary").first().click(); await plan.getByLabel("Timetable").uncheck(); await plan.getByRole("button", { name: "Save modules" }).click(); await settled(page); await shot(page, "admin-plans"); step("a plan leaves out a module");
  for (const name of ["Overview", "Schools", "CBT centres", "Health", "Activity", "Settings"]) { await visit(page, name); await shot(page, "admin-" + name.toLowerCase().replace(/ /g, "-")); }
  await page.locator("#view").getByLabel("On", { exact: true }).first().uncheck(); await page.getByText("Check new schools first is off.").waitFor(); step("every page opens, and a setting is changed");

  // Made-up people in this throwaway database, spread over the year, so the growth page has something to draw.
  await pg.exec("RESET ROLE");
  for (let i = 0; i < 60; i++) { const joined = Date.now() - (i % 11) * 30.4 * 86_400_000 - 3_600_000, id = "grow-" + i; await addUser(pg, id, id + "@grow.example"); await pg.query("UPDATE gradepath.users SET created = $2 WHERE id = $1", [id, joined]);
    for (let n = 0; n <= i % 4; n++) { const at = joined + n * 30.4 * 86_400_000; if (at < Date.now()) await pg.query("INSERT INTO gradepath.practice_attempts(user_id, id, mode, label, total, answered, correct, started_at, submitted_at, duration_ms) VALUES ($1, $2, 'set', 'x', 10, 5, 3, $3, $3, 1)", [id, "attempt-" + n, Math.round(at)]); } }
  await pg.exec("SET ROLE gradepath_app");
  await visit(page, "Growth"); const chart = page.getByRole("group", { name: "New accounts by month" }); assert.equal(await chart.getByRole("button").count(), 12);
  await chart.getByRole("button").last().focus(); await page.keyboard.press("ArrowLeft"); const spot = await chart.getByRole("button").nth(10).getAttribute("aria-label"); assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), spot); assert.equal(await page.locator(".bars-now").first().textContent(), spot);
  await page.getByText("See every number").click(); assert.equal(await page.getByRole("region", { name: "Growth by month" }).locator("tbody tr").count(), 12); await page.getByText("No open school has gone quiet.").waitFor(); await shot(page, "admin-growth"); step("growth shows twelve months, works from the keyboard, and lists every number");
  await visit(page, "Activity"); await page.getByText(/Was on, now off/).first().waitFor(); await shot(page, "admin-activity-changes"); step("the activity log says what a setting was before");

  const phone = await open(adminBase, { viewport: { width: 360, height: 740 }, colorScheme: "dark" }); await shot(phone, "admin-phone-sign-in"); await phone.getByLabel("Email").fill("boss@gp.example"); await phone.getByLabel("Password").fill(PASSWORD); await phone.getByLabel(/Code/).fill(next(secret)); await phone.getByRole("button", { name: "Sign in", exact: true }).click(); await phone.locator("#office").waitFor(); await settled(phone);
  for (const name of ["Overview", "Growth", "Schools", "CBT centres", "Accounts", "Support", "Plans and income", "Announcements", "Health", "Activity", "Staff", "Settings"]) {
    await phone.getByRole("button", { name: "Menu" }).click(); await visit(phone, name);
    const wide = await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (wide > 1) problems.push(name + " is " + wide + "px too wide on a phone");
    if (["Overview", "Growth", "Schools", "Staff"].includes(name)) await shot(phone, "admin-phone-" + name.toLowerCase());
  }
  step("every page fits a 360 px phone in dark mode");
  await phone.getByRole("button", { name: "Menu" }).click(); await phone.getByRole("button", { name: "Sign out" }).click(); await phone.getByText("You're signed out.").waitFor(); step("signing out closes it");
  // Password-only sign-in, for building: a second copy of the app that names one account.
  await pg.exec("RESET ROLE"); await pg.query("INSERT INTO gradepath.platform_staff(user_id, level, created_at, updated_at) VALUES ($1, 'super', 0, 0)", [people["head@school.example"].id]); await pg.exec("SET ROLE gradepath_app");
  const easy = createAdminApp(adminSettings({ GRADEPATH_ADMIN_KEY: randomBytes(32).toString("base64url"), GRADEPATH_ADMIN_PASSWORD_ONLY: "head@school.example" }), { database: db, core: createDatabase(":memory:"), now }).server;
  const solo = await open(await listen(easy), { viewport: { width: 360, height: 780 } });
  await solo.getByLabel("Email").fill("head@school.example"); await solo.getByLabel("Password").fill(PASSWORD); await shot(solo, "admin-password-only-sign-in"); await solo.getByRole("button", { name: "Sign in", exact: true }).click();
  await solo.getByText("Phone codes are off for your account").waitFor(); await settled(solo); await shot(solo, "admin-password-only"); assert.ok(await solo.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  shift += 16 * 60_000; await solo.goto(solo.url().split("#")[0] + "#staff"); await solo.getByLabel("Their GradePath email").fill("nobody@gp.example"); await solo.getByRole("button", { name: "Add", exact: false }).last().click();
  const again = solo.getByRole("dialog"); await again.waitFor(); assert.equal(await again.getByLabel(/Code/).count(), 0); await again.getByLabel("Password").fill(PASSWORD); await again.getByRole("button", { name: "Confirm" }).click(); await again.waitFor({ state: "hidden" });
  await solo.getByText("No account uses that email").waitFor(); easy.closeAllConnections(); easy.close(); step("a named account signs in and confirms with its password alone");
} catch (error) { problems.push(error.stack); }
await browser.close(); for (const s of [site, admin]) { s.closeAllConnections(); s.close(); }
if (problems.length) { console.error("\nProblems:\n" + problems.join("\n")); process.exit(1); }
console.log("\nSuper Admin works in the browser."); process.exit(0);
