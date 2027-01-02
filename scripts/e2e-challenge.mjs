// Challenge Mode on the JAMB page: choose levels, sit a timed set, see results by level and topic, get advice, report a question.
// Run: node scripts/e2e-challenge.mjs [screenshot-folder]
import assert from "node:assert/strict";
import { open, person, call, shot, step, overflow, finish } from "./e2e-kit.mjs";
const student = await person("student@example.com");
const page = await open(student, "/jamb-cbt", { serviceWorkers: "block" });
await page.locator('[name="cbt-kind"][value="challenge"]').check();
assert.match(await page.locator("#cbt-challenge-supply").innerText(), /ready: Hard \d+, Very Hard \d+, JAMB Challenge \d+/); await shot(page, "challenge-setup"); step("levels and how many questions each has");
await page.locator("#cbt-challenge-levels").getByLabel(/JAMB Challenge/).uncheck(); await page.locator("#cbt-challenge-levels").getByLabel(/^\s*Hard/).uncheck();
await page.locator("#cbt-challenge-count").selectOption("5"); await page.getByRole("button", { name: "Start challenge" }).click();
await page.locator("#cbt-question .source-label", { hasText: "Very Hard" }).waitFor(); step("only the chosen level is asked");
const wrong = await page.evaluate(() => { const byId = Object.fromEntries(GradePathBankStore.questions.map(q => [q.id, q])), s = JSON.parse(localStorage.getItem("gradepath-cbt-v1")); return s.subjects.flatMap(x => x.questionIds.map(id => (byId[id].answer + 1) % 4)); });
for (const [i, choice] of wrong.entries()) { await page.locator("#cbt-question .cbt-option").nth(choice).click(); await page.waitForTimeout(1100); if (i < wrong.length - 1) await page.locator("#cbt-next").click(); }
await page.locator("#cbt-submit").click(); const sure = page.locator("dialog[open] button.primary"); if (await sure.count()) await sure.click();
await page.locator("#cbt-analysis").getByText("By level").waitFor(); assert.match(await page.locator("#cbt-analysis").innerText(), /Very Hard\s+0 of 5\s+\d+ s/); await shot(page, "challenge-result"); step("results by level, topic and time");
await page.locator(".cbt-review > summary").click(); const first = page.locator("#cbt-review > *", { has: page.locator(".cbt-report") }).first(); await first.locator("summary").click(); await first.getByRole("button", { name: "Report this question" }).click();
await first.getByLabel("Details (optional)").fill("Checking the report"); await first.getByRole("button", { name: "Send report" }).click(); await first.getByText("Your report was sent").waitFor();
const { data } = await call("/support", { cookie: student.cookie }); assert.match(data.tickets[0].subject, /^Question report: CH-MTH-/); step("a report reaches the support desk");
await page.locator("#cbt-again").click(); await page.locator("#cbt-advice").getByText("What to practise next").waitFor(); assert.match(await page.locator("#cbt-advice").innerText(), /Mathematics/); await shot(page, "challenge-advice"); step("advice comes from the answers");
await page.reload(); await page.locator("#cbt-advice").getByText("What to practise next").waitFor(); step("and is still there after a reload");
const phone = await open(null, "/jamb-cbt", { viewport: { width: 375, height: 812 } }); await phone.locator('[name="cbt-kind"][value="challenge"]').check(); await shot(phone, "challenge-phone"); await overflow(phone, "challenge setup"); step("fits a phone");
await finish("Challenge Mode works.");
