// The study tools in the real GradePath Student window and in School Box's Study room, with the whole site in shared/.
// Needs a display: SCHOOL_BOX_E2E=1 node --test test/student-window.test.js. GRADEPATH_STUDENT_EXE tests a packaged app;
// GRADEPATH_STUDENT_OLD_EXE saves work in an older one first and opens it in the new one.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "../src/server.js";

const require = createRequire(import.meta.url), env = process.env;
let electron = null, chromium = null;
try { ({ _electron: electron, chromium } = require("playwright")); } catch { /* not installed */ }
const skip = !(env.SCHOOL_BOX_E2E === "1" && electron) && "set SCHOOL_BOX_E2E=1 (needs a display)";
const main = resolve(fileURLToPath(new URL("../student/main.mjs", import.meta.url)));

/* Every new page, used as a student would. origin: gradepath://app, or the Study room's address. */
async function tools(page, origin, shot) {
  const problems = []; page.on("pageerror", error => problems.push(String(error))); page.on("console", m => { if (m.type() === "error" && !/\/api\/(practice$|waec\/)|\/brand\/site\//.test(m.location().url)) problems.push(m.text() + " " + m.location().url); /* practice history, WAEC questions and the website's home page pictures, are online only */ });
  const go = async path => { await page.goto(origin + path); await page.waitForFunction(() => window.GP && window.GradePathStudy && window.GradePathPast); };
  await go("/problem-solver"); const solver = page.locator("#solver-host");
  await solver.getByText("This needs the AI tutor on the GradePath website.").waitFor();
  assert.equal(await solver.locator("input[type=file]").count(), 0, "no photo box that can't work");
  await solver.getByLabel("Your question").fill("2x^2 - 5x - 3 = 0"); await solver.getByRole("button", { name: "Work it out" }).click();
  await solver.getByText("x = 3 or x = −1/2").first().waitFor();
  await solver.getByRole("button", { name: "Save this solution" }).click(); await solver.getByText("Saved.", { exact: true }).waitFor(); await shot("solver");
  await solver.getByLabel("Your question").fill("A trader sold 20 bags"); await solver.getByRole("button", { name: "Work it out" }).click(); await page.waitForTimeout(500);
  assert.doesNotMatch(await solver.innerText(), /undefined|Cannot read/);
  await go("/diagrams"); const diagrams = page.locator("#diagrams-host");
  assert.equal(await diagrams.getByRole("button", { name: "Write it with AI" }).count(), 0);
  await diagrams.locator(".st-chips button").first().click(); await diagrams.locator(".st-view svg").waitFor(); await shot("diagram");
  await go("/illustrations?item=projectile"); await page.locator("#illustrations-host .ill-stage svg").waitFor(); await shot("illustration");
  await go("/course-roadmap"); await page.locator("#roadmap-host .rm-levels").waitFor(); await shot("roadmap");
  await go("/past-questions"); await page.locator("#past-host form").waitFor();
  await go("/study-notes"); await page.locator(".note h2").first().waitFor({ timeout: 15_000 }).catch(async error => { throw new Error("No note opened. The page says: " + (await page.locator("#topics").innerText()).slice(0, 900) + "\n" + problems.join("\n"), { cause: error }); });
  await page.waitForTimeout(400); assert.ok(await page.locator(".note h2").first().isVisible(), "the loading shapes never cover a note that is already open");
  await go("/waec-practice"); const waec = page.locator("#waec-centre"); await waec.getByText(/WAEC questions are on the GradePath website/).first().waitFor(); await shot("waec");
  assert.doesNotMatch(await waec.innerText(), /Check your connection/);
  await go("/saved"); await page.locator("#saved-host").getByText("2x^2 - 5x - 3 = 0").first().waitFor(); await shot("saved");
  assert.deepEqual(problems, []);
}
const shots = (page, name) => async part => { if (env.SCHOOL_BOX_SHOTS) await page.screenshot({ path: join(env.SCHOOL_BOX_SHOTS, name + "-" + part + ".png") }); };

test("GradePath Student: the study tools work with no internet, and saved work stays", { skip, timeout: 150_000 }, async () => {
  const userData = mkdtempSync(join(tmpdir(), "student-ud-")), exe = env.GRADEPATH_STUDENT_EXE, running = [];
  const open = async path => { const app = await electron.launch({ executablePath: path || require("electron"), args: ["--no-sandbox", "--user-data-dir=" + userData, ...(path ? [] : [main])] }); running.push(app); const page = await app.firstWindow(); await page.waitForFunction(() => window.GP?.state); return { app, page }; };
  try {
    if (env.GRADEPATH_STUDENT_OLD_EXE) {
      const old = await open(env.GRADEPATH_STUDENT_OLD_EXE); console.log("older app:", await old.page.evaluate(() => window.GradePathApp.version));
      await old.page.evaluate(() => { GP.state.tasks.push({ id: "t1", title: "Revise osmosis", done: false, due: "2027-01-09" }); if (!GP.commit()) throw new Error("not saved"); }); await old.page.waitForTimeout(800); await old.app.close();
    }
    const first = await open(exe); console.log("app:", await first.page.evaluate(() => window.GradePathApp.version));
    if (env.GRADEPATH_STUDENT_OLD_EXE) assert.equal(await first.page.evaluate(() => GP.state.tasks.find(t => t.id === "t1")?.title), "Revise osmosis", "work from the older app");
    await first.page.context().setOffline(true);
    await tools(first.page, "gradepath://app", shots(first.page, "student")); await first.page.waitForTimeout(800); await first.app.close();
    const again = await open(exe); await again.page.goto("gradepath://app/saved"); await again.page.locator("#saved-host").getByText("2x^2 - 5x - 3 = 0").first().waitFor(); await again.app.close();
  } finally { for (const app of running) await app.close().catch(() => {}); try { rmSync(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* Windows still holds a file; it is in the temporary folder */ } }
});

test("School Box's Study room: the same tools, kept for the student", { skip, timeout: 120_000 }, async () => {
  const box = createServer(), browser = await chromium.launch();
  try {
    const at = "http://127.0.0.1:" + (await box.listen(0, "127.0.0.1")).address().port, room = "http://127.0.0.1:" + (await box.study.listen(0, "127.0.0.1", new URL(at).port)).address().port;
    box.service.addStudent({ loginId: "SS3-001", pin: "4821", name: "Ada Obi" });
    const post = async (path, body, token) => (await fetch(at + path, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: JSON.stringify(body) })).json();
    const enter = async page => { const { token } = await post("/api/login", { loginId: "SS3-001", pin: "4821", device: "phone-abc123" }); await page.goto(room + "/enter?t=" + (await post("/api/study/enter", {}, token)).ticket); await page.waitForFunction(() => window.GP?.state); };
    const page = await (await browser.newContext()).newPage(); await enter(page); await tools(page, room, shots(page, "box")); await page.waitForTimeout(3000);
    const other = await (await browser.newContext()).newPage(); await enter(other); await other.goto(room + "/saved"); await other.locator("#saved-host").getByText("2x^2 - 5x - 3 = 0").first().waitFor(); // on another computer
  } finally { await browser.close(); await box.close(); }
});
