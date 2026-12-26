// No answer is lost without a trace: Wi-Fi drops, pauses, a restarted exam server, a hurried Submit and time running out.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { createServer } from "../src/server.js";

const require = createRequire(import.meta.url);
const content = require("../../bank-content.js");
let chromium = null;
try { ({ chromium } = require("playwright")); } catch { /* not installed (e.g. CI): skip */ }
const ids = name => content.questions.filter(q => q.subject === name && q.type === "objective").map(q => q.id);
const wait = ms => new Promise(done => setTimeout(done, ms));

function fill(box) {
  box.service.addQuestions(content.questions, content.passages);
  const ada = box.service.addStudent({ loginId: "SS3-001", pin: "4821", name: "Ada" }), bayo = box.service.addStudent({ loginId: "SS3-002", pin: "4821", name: "Bayo" });
  const staff = box.service.addStaff({ loginId: "INV-1", pin: "246810", name: "Inv", role: "invigilator" });
  const exam = box.service.createExam({ title: "Mock", status: "open", subjects: ["Use of English", "Mathematics", "Physics", "Chemistry"].map(name => ({ name, questionIds: ids(name) })) });
  return { ada, bayo, staff, exam };
}

test("late answers are written down once, change no mark, and belong to their own student", async () => {
  const box = createServer(), { service } = box;
  try {
    const { ada, bayo, exam } = fill(box), paper = service.startSession(exam, ada, "dev-a"), [one, two, three] = paper.subjects[0].questionIds;
    service.answer(paper.sessionId, ada, one, 1);
    assert.deepEqual(service.lateAnswers(paper.sessionId, ada, [{ questionId: two, choice: 1 }]), { status: "active", late: 0 }, "nothing is late while the paper is open");
    const { score } = service.submit(paper.sessionId, ada);
    // One was already counted, one isn't in this exam and one isn't an option.
    const list = [{ questionId: one, choice: 1 }, { questionId: two, choice: 2 }, { questionId: "nope", choice: 1 }, { questionId: three, choice: 9 }, null];
    for (let i = 0; i < 2; i++) assert.deepEqual(service.lateAnswers(paper.sessionId, ada, list), { status: "submitted", late: 1 });
    assert.deepEqual(service.changes().filter(c => c.action === "answers.late").map(c => c.detail.answers), [{ [two]: 2 }], "sent twice, written once");
    for (let choice = 0; choice < 5; choice++) for (const questionId of [two, three]) service.lateAnswers(paper.sessionId, ada, [{ questionId, choice }]);
    assert.equal(service.changes().filter(c => c.action === "answers.late").length, 5, "one paper can't fill the log");
    assert.deepEqual(service.results(exam).map(r => [r.score, r.late]), [[score, 1]]);
    assert.throws(() => service.lateAnswers(paper.sessionId, bayo, list), /not found/);
    assert.deepEqual(service.lateAnswers(paper.sessionId, ada, "x"), { status: "submitted", late: 0 });
  } finally { await box.close(); }
});

test("student page: no answer is lost to a dropped connection", { skip: !chromium && "Playwright not installed" }, async t => {
  const browser = await chromium.launch();
  /* A student answers one question, loses the connection and answers another. Then `act` happens. */
  async function scene(act) {
    const dir = mkdtempSync(join(tmpdir(), "schoolbox-")), errors = [];
    let skew = 0; const open = () => createServer({ databasePath: join(dir, "box.sqlite"), clock: () => Date.now() + skew });
    let box = open(), http = await box.listen(0, "127.0.0.1"); const { port } = http.address(), { staff, exam } = fill(box);
    const page = await (await browser.newContext()).newPage(); page.setDefaultTimeout(20_000); page.on("pageerror", error => errors.push(error.message));
    const signIn = async (id = "ss3-001") => { await page.fill("#login-id", id); await page.fill("#login-pin", "4821"); await page.click("#login-form button[type=submit]"); await page.waitForSelector("#exam-list button:visible, .option:visible"); };
    const start = async () => { if (!await page.locator(".option:visible").count()) await page.click("#exam-list button"); await page.waitForSelector(".option:visible"); };
    const saved = () => box.box.db.select().from(box.box.schema.answers).all().length;
    const until = async (what, message) => { for (let i = 0; i < 80; i++) { if (await what()) return; await wait(250); } assert.fail(message); };
    try {
      await page.goto("http://127.0.0.1:" + port); await signIn(); await start();
      await page.keyboard.press("a"); await until(() => saved() === 1, "the first answer is saved");
      await page.route("**/api/**", route => route.abort());
      await page.keyboard.press("n"); await page.keyboard.press("b"); await page.waitForSelector("#save-status.error");
      await act({
        page, signIn, start, saved, until, exam, staff, box: () => box, online: () => page.unroute("**/api/**"), later: ms => { skew += ms; },
        restart: async () => { const old = box.http ?? http; setTimeout(() => old.closeAllConnections(), 100); await box.close(); box = open(); http = await box.listen(port, "127.0.0.1"); }
      });
      assert.deepEqual(errors, []);
    } finally { http.closeAllConnections(); await box.close(); await page.context().close(); rmSync(dir, { recursive: true, force: true }); }
  }
  try {
    await Promise.all([
      t.test("the connection returns during a pause", () => scene(async s => {
        s.box().service.pauseExam(s.exam, s.staff); await s.online(); await wait(4000);
        assert.equal(s.saved(), 1); assert.match(await s.page.textContent("#save-status"), /paused/);
        s.box().service.resumeExam(s.exam, s.staff); await s.until(() => s.saved() === 2, "sent after the pause");
      })),
      t.test("Submit waits for the last answers", () => scene(async s => {
        await s.page.click("#submit"); await s.page.click("#submit-yes"); await wait(500);
        assert.equal(await s.page.isVisible("#exam"), true, "not submitted without them");
        await s.online(); await s.page.click("#submit"); await s.page.click("#submit-yes");
        await s.page.waitForSelector("#done:not([hidden])"); assert.equal(s.saved(), 2);
      })),
      t.test("the exam server restarts", () => scene(async s => {
        await s.restart(); await s.online(); await s.page.waitForSelector("#login:not([hidden])"); await wait(3500);
        await s.signIn(); await s.start(); await s.until(() => s.saved() === 2, "sent after signing in again");
      })),
      t.test("time runs out first: the student and the teacher are told", () => scene(async s => {
        s.later(3 * 3_600_000); await s.online(); await s.page.waitForSelector("#done:not([hidden])");
        await s.until(async () => /1 answer reached/.test(await s.page.textContent("#late-status")), "the student is told");
        assert.equal(s.saved(), 1); assert.equal(s.box().service.results(s.exam)[0].late, 1);
        assert.equal(await s.page.evaluate(() => JSON.parse(localStorage.getItem("box-queue")).length), 0);
      })),
      t.test("another student signs in on the same computer in between", () => scene(async s => {
        await s.restart(); await s.online(); await s.page.waitForSelector("#login:not([hidden])");
        await s.signIn("ss3-002"); await s.start();
        // They answer the whole subject, so also the question the first student's waiting answer is for (each paper has its own order).
        const all = ids("Use of English").length;
        for (let i = 0; i < all; i++) { await s.page.keyboard.press("a"); await s.page.keyboard.press("n"); }
        await s.until(() => s.saved() === 1 + all, "their own answers");
        await s.restart(); await s.page.waitForSelector("#login:not([hidden])");
        await s.signIn(); await s.start(); await s.until(() => s.saved() === 2 + all, "the first student's answer was kept for them");
      }))
    ]);
  } finally { await browser.close(); }
});
