// Opens every workspace page of the built site in Chromium and fails on any JavaScript error.
// Usage: npm run build && node scripts/smoke-pages.cjs   (needs Playwright; serves dist/ itself)
let playwright; try { playwright = require("playwright"); } catch { playwright = require("node:module").createRequire(require("node:path").join(__dirname, "..", "school-box", "package.json"))("playwright"); }
const { chromium } = playwright;
const http = require("node:http");
const { readFile } = require("node:fs/promises");
const path = require("node:path");

const dist = path.join(__dirname, "..", "dist");
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".woff": "font/woff" };
const server = http.createServer(async (req, res) => {
  let file = path.join(dist, decodeURIComponent(req.url.split("?")[0]));
  if (!path.extname(file)) file = path.join(file, "index.html");
  try { const body = await readFile(file); res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});

(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(page.url() + " → " + error.message));
  await page.goto(base + "/"); await page.waitForTimeout(600);
  const { routes: pages } = require("../routes.js");
  const routes = pages.map(route => route.path);
  const wrongPage = [];
  for (const route of pages) {
    await page.goto(base + route.path); await page.waitForTimeout(350);
    const visible = await page.evaluate(() => [...document.querySelectorAll(".page")].find(section => !section.hidden)?.id);
    if (visible !== route.page && !(route.page === "school" || route.page === "exams")) wrongPage.push(route.path + " showed " + visible);
  }
  /* Old #links redirect to real addresses; menu links change the address; Back works. */
  await page.goto(base + "/#history"); await page.waitForTimeout(400);
  if (new URL(page.url()).pathname !== "/nigerian-history") wrongPage.push("#history redirected to " + page.url());
  await page.click(".nav a[href='#formulas']"); await page.waitForTimeout(300);
  if (new URL(page.url()).pathname !== "/formulas") wrongPage.push("menu link went to " + page.url());
  await page.goBack(); await page.waitForTimeout(300);
  if (new URL(page.url()).pathname !== "/nigerian-history" || !(await page.isVisible("#history"))) wrongPage.push("Back button went to " + page.url());
  const checks = {
    "#history": () => document.querySelectorAll("#history-timeline h2").length,
    "#formulas": () => document.querySelectorAll("#formula-list > *").length,
    "#cbt": () => document.querySelectorAll("#cbt-s1 option").length,
    "#library": () => document.querySelectorAll("#lib-subject option").length
  };
  const empty = [];
  for (const [route, count] of Object.entries(checks)) { await page.goto(base + "/" + route); await page.waitForTimeout(400); if (!(await page.evaluate(count))) empty.push(route); }
  empty.push(...wrongPage);
  await browser.close(); server.close();
  console.log("smoke: " + routes.length + " pages opened, " + errors.length + " errors, " + empty.length + " empty");
  for (const error of errors) console.error("  " + error);
  for (const route of empty) console.error("  empty: " + route);
  process.exit(errors.length || empty.length ? 1 : 0);
})();
