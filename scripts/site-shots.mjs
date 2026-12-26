/* Takes the pictures on the public home page from the real app, with the made-up practice school (npm run try-school, which must
   be running). Usage: node scripts/site-shots.mjs [folder]   Needs Playwright, like scripts/smoke-pages.cjs. */
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
const require = createRequire(import.meta.url);
let playwright; try { playwright = require("playwright"); } catch { playwright = require("../school-box/node_modules/playwright"); }
const out = process.argv[2] || "site", door = "http://127.0.0.1:4299", base = "http://127.0.0.1:4300";
await mkdir(out, { recursive: true });
const browser = await playwright.chromium.launch();

async function open(who, path, { width = 1280, height = 800, scale = 1 } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: "reduce", serviceWorkers: "block" }), page = await context.newPage(); page.setDefaultTimeout(8000);
  if (who) await page.goto(door + "/" + who);
  await page.goto(base + path); await page.waitForLoadState("networkidle"); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(500);
  return page;
}
async function save(page, name, quality = 82) {
  const client = await page.context().newCDPSession(page), { data } = await client.send("Page.captureScreenshot", { format: "webp", quality });
  await writeFile(out + "/" + name + ".webp", Buffer.from(data, "base64")); console.log(name, Math.round(data.length * .75 / 1024) + " KB"); await page.context().close();
}
const owner = await open("owner", "/school");
/* Results show best once they are published. */
await owner.evaluate(async () => {
  const get = async path => (await fetch("/api" + path)).json(), { schools } = await get("/schools"), at = "/schools/" + schools[0].id, { classes } = await get(at + "/overview"), klass = classes.find(c => c.name === "SS1 Gold");
  await fetch("/api" + at + "/result-locks", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ classId: klass.id, status: "published" }) });
});
await save(owner, "school-today");
const results = await open("owner", "/school#results"); await results.locator("#ac-result-class").selectOption({ label: "SS1 Gold" }); await results.locator("#ac-broadsheet tbody tr").first().waitFor(); await results.waitForTimeout(500); await save(results, "school-results");
const card = await open("owner", "/school#results"); await card.locator("#ac-result-class").selectOption({ label: "SS1 Gold" }); await card.getByRole("button", { name: "Report card", exact: true }).first().click(); await card.locator("#ac-card").waitFor(); await card.waitForTimeout(700); await card.locator("#ac-card").evaluate(e => e.scrollIntoView({ block: "start" })); await card.waitForTimeout(300); await save(card, "school-report-card");
const fees = await open("bursar", "/school#fees"); await fees.waitForTimeout(600); await save(fees, "school-fees");
await save(await open(null, "/demo/parent", { width: 390, height: 780, scale: 2 }), "parent-phone");
await save(await open(null, "/demo/student"), "student");
const cbt = await open(null, "/jamb-cbt"); await cbt.getByRole("button", { name: "Start mock" }).click(); await cbt.waitForTimeout(1200);
for (const key of ["a", "n", "c", "n", "b", "n", "d", "n", "a", "n"]) { await cbt.keyboard.press(key); await cbt.waitForTimeout(80); }
await save(cbt, "cbt");
const phone = await open(null, "/jamb-cbt", { width: 390, height: 780, scale: 2 }); await phone.getByText("Practice mock", { exact: true }).click(); await phone.locator("#cbt-practice-count").selectOption("10");
await phone.getByRole("button", { name: "Start practice mock" }).click(); await phone.locator(".cbt-option").first().click(); await phone.locator(".cbt-why").waitFor(); await phone.evaluate(() => scrollBy(0, document.getElementById("cbt-screen").getBoundingClientRect().top - 12)); await phone.waitForTimeout(400); await save(phone, "mock-phone");
await browser.close();
