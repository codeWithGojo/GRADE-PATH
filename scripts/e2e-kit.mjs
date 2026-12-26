// Shared by the browser checks: runs the app in Chromium against a throwaway in-memory Postgres
// and a pretend Paystack. Nothing here touches a real database or real money.
// Used by scripts/e2e-institutions.mjs and scripts/e2e-university.mjs [screenshot-folder]   (needs Playwright, like scripts/smoke-pages.cjs)
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";
import { createTenancy } from "../server/tenancy.mjs";
import { audit } from "./axe.mjs";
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
const config = settings({ PAYSTACK_SECRET_KEY: "sk_test_synthetic" }); config.database = ":memory:"; config.siteAdmin = true;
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
const shot = async (page, name) => { if (shots) await page.screenshot({ path: shots + "/" + name + ".png", fullPage: true }); await audit(page, name, problems); };
const settle = page => page.waitForFunction(() => !document.querySelector(".ws-panel[aria-busy], [aria-busy=true]") && ![...document.querySelectorAll(".status")].some(s => s.textContent === "Working…"));
/* Clicks a page in the School Box menu, opening its group first when it is closed, as a person does. */
async function menuLink(page, name) {
  const link = page.locator("#sb-nav").getByRole("link", { name, exact: true, includeHidden: true }).first(); await link.waitFor({ state: "attached" });
  if (!await link.isVisible()) await link.locator("xpath=ancestor::*[contains(@class,'sb-group')]").locator("> button").click();
  await link.click();
}
/* A page of School Box online (its menu), or a tab anywhere else. On a phone the menu is opened first. */
async function tab(page, name) {
  if (await page.locator("#sb-app").count()) { if (await page.locator("#sb-menu").isVisible() && await page.locator("#sb-menu").getAttribute("aria-expanded") !== "true") await page.locator("#sb-menu").click(); await menuLink(page, name); await page.waitForFunction(n => document.getElementById("sb-title").textContent === n, name); }
  else await page.getByRole("tab", { name, exact: true }).first().click();
  await settle(page); const bad = await page.locator(".ws .status[data-tone=error]").allTextContents(); if (bad.length) problems.push(name + ": " + bad.join(" | ")); await tidy(page, name); }
const tidy = async (page, name) => { const wrong = await page.locator("#sa-status[data-tone=error]").allTextContents(); if (wrong.length) problems.push(name + ": " + wrong.join());  const found = await page.locator(".ws:visible").evaluateAll(all => all.map(e => e.innerText).join("\n").match(/^.*\b(null|undefined|NaN|\[object)\b.*$/m)?.[0]); if (found) problems.push(name + " shows: " + found); };
const more = (page, text) => page.locator("details.ws-more", { has: page.locator("summary", { hasText: text }) }).last();
async function openMore(page, text) { const d = more(page, text); if (!await d.evaluate(e => e.open)) await d.locator("summary").first().click(); return d; }
async function send(scope, button) { await scope.getByRole("button", { name: button, exact: true }).first().click(); const page = scope.page(); await settle(page); const bad = await page.locator(".ws .status[data-tone=error]:visible").allTextContents(); if (bad.length) throw new Error(button + ": " + bad.join(" | ")); }
const pages = page => page.locator("#sb-nav a").allTextContents();
const step = text => console.log("ok  " + text);
const overflow = async (page, name) => { const by = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (by > 1) problems.push(name + " is " + by + "px too wide on a phone"); };
async function finish(message) {
  await browser.close(); server.closeAllConnections?.(); server.close();
  if (problems.length) { console.error("\nProblems:\n" + problems.join("\n")); process.exit(1); }
  console.log("\n" + message); process.exit(0);
}
export { shots, charges, pg, accounts, base, call, person, problems, open, shot, settle, tab, menuLink, pages, tidy, openMore, send, step, overflow, finish };
