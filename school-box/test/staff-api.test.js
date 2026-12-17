import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "../src/server.js";
import { openDatabase } from "../src/db.js";
import { createExamService } from "../src/exam-service.js";

const require = createRequire(import.meta.url);
const content = require("../../bank-content.js");
const ids = name => content.questions.filter(q => q.subject === name && q.type === "objective").map(q => q.id);

async function start() {
  const box = createServer();
  box.service.addQuestions(content.questions, content.passages);
  for (const [id, role] of [["ADM-1", "admin"], ["TCH-1", "teacher"], ["INV-1", "invigilator"]]) box.service.addStaff({ loginId: id, pin: "135790", name: id, role });
  box.service.addStudent({ loginId: "SS3-001", pin: "4821", name: "Ada" });
  const http = await box.listen(0, "127.0.0.1");
  const base = "http://127.0.0.1:" + http.address().port;
  const call = async (path, body, token) => {
    const response = await fetch(base + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { code: response.status, data: await response.json() };
  };
  const staff = async id => (await call("/api/staff/login", { loginId: id, pin: "135790" })).data.token;
  return { box, call, staff };
}

test("staff roles: teachers set exams, invigilators run the room, admins see the change log", async () => {
  const { box, call, staff } = await start();
  try {
    const [admin, teacher, invigilator] = [await staff("ADM-1"), await staff("TCH-1"), await staff("INV-1")];
    const subjects = ["Use of English", "Mathematics", "Physics", "Chemistry"].map(name => ({ name, questionIds: ids(name) }));
    assert.equal((await call("/api/staff/exams", { title: "Mock", template: "jamb", minutes: 120, subjects }, invigilator)).code, 403);
    const created = await call("/api/staff/exams", { title: "SS3 Mock 2", template: "jamb", minutes: 120, subjects }, teacher);
    assert.equal(created.code, 201);
    const exam = created.data.id;
    assert.equal((await call("/api/staff/exams", undefined, invigilator)).data[0].title, "SS3 Mock 2");
    assert.equal((await call(`/api/staff/exams/${exam}/open`, {}, invigilator)).code, 200);

    const student = (await call("/api/login", { loginId: "SS3-001", pin: "4821", device: "phone-abc123" })).data.token;
    const session = (await call("/api/session/start", { examId: exam }, student)).data;
    assert.equal((await call("/api/session/ping", { sessionId: session.sessionId, position: "0:3", left: true }, student)).data.status, "active");

    let live = (await call(`/api/staff/exams/${exam}/live`, undefined, invigilator)).data;
    assert.deepEqual([live.students[0].name, live.students[0].online, live.students[0].warnings, live.students[0].position], ["Ada", true, 1, "0:3"]);
    live = (await call(`/api/staff/exams/${exam}/extend`, { minutes: 10 }, invigilator)).data;
    assert.equal(live.students[0].extraMinutes, 10);
    live = (await call(`/api/staff/exams/${exam}/pause`, {}, invigilator)).data;
    assert.equal(live.exam.paused, true);
    assert.equal((await call("/api/session/ping", { sessionId: session.sessionId, position: "0:3" }, student)).data.paused, true);
    await call(`/api/staff/exams/${exam}/resume`, {}, invigilator);
    const studentId = live.students[0].studentId;
    assert.equal((await call(`/api/staff/exams/${exam}/students/${studentId}/reset`, {}, invigilator)).code, 200);
    assert.equal((await call(`/api/staff/exams/${exam}/students/${studentId}/explode`, {}, invigilator)).code, 404);
    assert.equal((await call(`/api/staff/exams/${exam}/close`, {}, invigilator)).data.students[0].status, "submitted");

    assert.equal((await call(`/api/staff/exams/${exam}/results`, undefined, invigilator)).code, 403);
    assert.equal((await call(`/api/staff/exams/${exam}/results`, undefined, teacher)).data[0].name, "Ada");
    assert.equal((await call("/api/staff/changes", undefined, teacher)).code, 403);
    const log = (await call("/api/staff/changes", undefined, admin)).data.map(entry => entry.action);
    assert.deepEqual(log.reverse(), ["exam.open", "exam.extend", "exam.pause", "exam.resume", "student.reset-login", "exam.close"]);
    assert.equal((await call(`/api/staff/exams/${exam}/live`, undefined, student)).code, 401, "student tokens are not staff tokens");
  } finally { await box.close(); }
});

test("staff PINs are rate-limited", async () => {
  const { box, call } = await start();
  try {
    for (let i = 0; i < 8; i++) assert.equal((await call("/api/staff/login", { loginId: "ADM-1", pin: "00000" + i })).code, 401);
    assert.equal((await call("/api/staff/login", { loginId: "ADM-1", pin: "135790" })).code, 429);
  } finally { await box.close(); }
});

test("the first admin is created on the box from the command line", () => {
  const dir = mkdtempSync(join(tmpdir(), "schoolbox-"));
  try {
    const db = join(dir, "box.sqlite");
    const run = args => execFileSync(process.execPath, ["src/create-staff.js", ...args], { cwd: new URL("..", import.meta.url), env: { ...process.env, SCHOOL_BOX_DB: db }, encoding: "utf8" });
    assert.match(run(["--id", "ADMIN-1", "--pin", "482916", "--name", "Mrs Okafor"]), /Created admin ADMIN-1/);
    assert.throws(() => run(["--id", "ADMIN-2", "--pin", "12"]), /6–8 digits/);
    const box = openDatabase(db);
    assert.equal(createExamService({ ...box, schoolId: "school-1" }).staffLogin("admin-1", "482916").role, "admin");
    box.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("sign-ins expire after 12 hours", async () => {
  let now = 1_800_000_000_000;
  const box = createServer({ clock: () => now });
  box.service.addQuestions(content.questions, content.passages);
  box.service.addStaff({ loginId: "INV-1", pin: "135790", name: "I", role: "invigilator" });
  box.service.addStudent({ loginId: "SS3-001", pin: "4821", name: "Ada" });
  const http = await box.listen(0, "127.0.0.1");
  const base = "http://127.0.0.1:" + http.address().port;
  const call = async (path, body, token) => (await fetch(base + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined })).status;
  try {
    const staff = (await (await fetch(base + "/api/staff/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loginId: "INV-1", pin: "135790" }) })).json()).token;
    const student = (await (await fetch(base + "/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loginId: "SS3-001", pin: "4821", device: "phone-abc123" }) })).json()).token;
    assert.equal(await call("/api/staff/exams", undefined, staff), 200);
    assert.equal(await call("/api/exams", undefined, student), 200);
    now += 12 * 60 * 60_000 + 1;
    assert.equal(await call("/api/staff/exams", undefined, staff), 401);
    assert.equal(await call("/api/exams", undefined, student), 401);
  } finally { await box.close(); }
});
