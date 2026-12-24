// The shared behaviour behind docs/DESIGN.md: one-tap registers, sorting, errors beside the field, and no typed work lost.
// Run: node scripts/e2e-design.mjs [screenshot-folder]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { base, call, person, open, shot, settle, tab, step, overflow, send, finish } from "./e2e-kit.mjs";
const owner = await person("owner@example.com"), post = async (path, body) => (await call(path, { method: "POST", body, cookie: owner.cookie })).data;
const made = await post("/schools", { name: "Unity College", slug: "unity" }), at = "/schools/" + (made.school || made).id;
const session = await post(at + "/sessions", { name: "2026/2027" }), term = await post(at + "/terms", { sessionId: (session.session || session).id, number: 1 });
await post(at + "/terms/" + (term.term || term).id + "/current");
const made2 = await post(at + "/classes", { name: "SS1 Blue", level: "SS1" }), classId = (made2.class || made2).id;
const subjects = []; for (const [name, code] of [["Biology", "BIO"], ["Physics", "PHY"]]) { const made3 = await post(at + "/subjects", { name, code }); subjects.push({ subjectId: (made3.subject || made3).id, teacherId: owner.id }); }
await post(at + "/classes/" + classId + "/subjects", { subjects });
await post(at + "/students", { students: [["U/10", "Bola Ade"], ["U/9", "Chidi Eze"], ["U/2", "Ada Obi"]].map(([admissionNo, fullName]) => ({ admissionNo, fullName, classId })) });

const page = await open(owner, "/school"), work = page.locator("#school-ops"); await page.locator("#sb-nav a[aria-current]").waitFor();
await tab(page, "Student profiles");
const column = n => page.locator(".ws-table:visible tbody tr td:nth-child(" + n + ")").allInnerTexts();
await page.getByRole("button", { name: "Number", exact: true }).click(); assert.deepEqual((await column(2)).map(t => t.trim()), ["U/2", "U/9", "U/10"]);
await page.getByRole("button", { name: "Number", exact: true }).click(); assert.deepEqual((await column(2)).map(t => t.trim()), ["U/10", "U/9", "U/2"]);
assert.equal(await page.locator('.ws-table:visible th[aria-sort="descending"]').count(), 1); assert.equal(await page.locator("#sb-crumb").innerText(), "Students"); step("a list sorts by a column, and the page says where you are");

await tab(page, "Calendar"); const box = page.locator("details.ws-more", { has: page.locator("form.ws-form") }).first(); if (!await box.evaluate(e => e.open)) await box.locator("summary").first().click();
const form = box.locator("form.ws-form").first(); await form.locator("button[type=submit]").click();
await form.locator('[aria-invalid="true"]').first().waitFor(); const wrong = form.locator("input").first();
assert.equal(await wrong.evaluate(e => document.getElementById(e.getAttribute("aria-describedby")).textContent), "Fill this in."); assert.ok(await wrong.evaluate(e => e === document.activeElement)); await shot(page, "design-errors");
await wrong.fill("Prize day"); assert.equal(await wrong.getAttribute("aria-invalid"), null); step("an error is written beside its field and goes when it is put right");

await page.evaluate(() => { window.asked = 0; window.confirm = () => { window.asked++; return false; }; });
await page.locator("#sb-nav").getByRole("link", { name: "Today", exact: true }).click(); await page.waitForFunction(() => window.asked === 1);
assert.equal(new URL(page.url()).hash, "#calendar"); assert.equal(await wrong.inputValue(), "Prize day");
await page.evaluate(() => { window.confirm = () => true; }); await tab(page, "Today"); step("leaving with something unsaved asks first, and staying keeps it");

await tab(page, "Assessment and grading"); await page.getByRole("button", { name: "Save assessments" }).click(); await page.locator("#sa-status[data-tone=success]").waitFor(); await tab(page, "Score entry"); const classes = page.locator("#ac-sheet"), values = await classes.locator("option").evaluateAll(all => all.map(o => o.value).filter(Boolean));
await classes.selectOption(values[0]); await page.locator(".ac-score").first().waitFor(); await page.locator(".ac-score").first().fill("12");
await page.evaluate(() => { window.confirm = () => false; }); await classes.selectOption(values[1]); await page.waitForTimeout(200);
assert.equal(await classes.inputValue(), values[0]); assert.equal(await page.locator(".ac-score").first().inputValue(), "12"); step("typed scores aren't lost by choosing another class");
await page.setViewportSize({ width: 1280, height: 420 }); await page.locator("#ac-save-scores").click(); const answer = page.locator("#sa-status"); await answer.getByText(/Saved 1 score/).waitFor();
const where = await answer.boundingBox(); assert.ok(where.y >= 0 && where.y + where.height <= 421, "the answer is in view"); step("the answer to Save is in view on a long page");

const phone = await open(owner, "/school", { viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true }); await phone.locator("#sb-app").waitFor(); await tab(phone, "Attendance"); await settle(phone);
const ops = phone.locator("#school-ops"), mark = (name, what) => phone.getByRole("group", { name: "Mark for " + name }).getByRole("radio", { name: what, exact: true });
await mark("Bola Ade", "Absent").tap(); await ops.getByRole("button", { name: "Mark the rest present" }).first().tap(); assert.ok(await mark("Bola Ade", "Absent").isChecked()); assert.ok(await mark("Ada Obi", "Present").isChecked());
const save = await ops.getByRole("button", { name: "Save register", exact: true }).boundingBox(); assert.ok(save.y + save.height <= 781, "Save stays on the screen"); assert.ok(save.height >= 47.5, "Save is " + save.height + "px tall");
await send(ops, "Save register"); assert.match(await ops.innerText(), /3 saved, 1 absent/); const told = await ops.getByText("3 saved, 1 absent").boundingBox(); assert.ok(told.y > 0 && told.y + told.height <= 781, "the answer shows where the button is"); assert.doesNotMatch(await ops.innerText(), /Not taken yet/); await overflow(phone, "register"); await shot(phone, "design-register");
const small = await phone.locator("main button:visible, #sb-app header button:visible").evaluateAll(all => all.filter(b => b.getBoundingClientRect().height < 43.5).map(b => b.textContent.trim() + " " + b.getBoundingClientRect().height)); assert.deepEqual(small, []);
await phone.reload(); await phone.locator("#sb-nav a[aria-current]").waitFor({ state: "attached" }); await tab(phone, "Attendance"); assert.ok(await mark("Bola Ade", "Absent").isChecked()); step("a register is taken with one tap a person, saved, and still there after a reload");
const { routes } = createRequire(import.meta.url)("../routes.js"), low = [];
for (const path of ["/", ...routes.map(r => r.path)]) {
  await phone.goto(base + path); await phone.waitForTimeout(250);
  low.push(...await phone.locator("button:visible, a.button:visible, select:visible, input:visible, summary:visible, nav a:visible").evaluateAll((all, path) => all.filter(e => e.getBoundingClientRect().height < 47.5 && !/checkbox|radio|range|file/.test(e.type)).map(e => path + " " + e.tagName + " " + e.id + " " + e.textContent.trim().slice(0, 24) + " " + Math.round(e.getBoundingClientRect().height)), path));
  await overflow(phone, path + " by touch");
}
assert.deepEqual(low, []); step("every button, field and link to a page is at least 48 px tall under a finger");
for (const [who, view] of [[phone, "phone"], [page, "computer"]]) {
  await who.goto(base + "/workspace"); if (view === "computer") await who.setViewportSize({ width: 1280, height: 800 });
  if (view === "phone") await who.locator("#menu-toggle").click(); // on a phone the study path is in the Menu
  for (const name of ["Secondary", "University"]) {
    const choice = who.locator(".mode-tabs").getByRole("tab", { name, exact: true }); await choice.click(); await who.waitForTimeout(900);
    const [c, h] = [await choice.boundingBox(), await who.locator(".mode-tabs .t-tabs-pill").boundingBox()];
    for (const k of ["x", "y", "width", "height"]) assert.ok(Math.abs(c[k] - h[k]) <= 1.5, `${view}, ${name}: the highlight's ${k} is ${h[k]}, the button's ${c[k]}`);
  }
}
step("the study path highlight covers the chosen button on a phone and a computer");
await finish("The shared design behaviour works.");
