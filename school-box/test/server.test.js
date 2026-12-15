import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "../src/server.js";

const require = createRequire(import.meta.url);
const content = require("../../bank-content.js");
const ids = name => content.questions.filter(q => q.subject === name && q.type === "objective").map(q => q.id);

async function start() {
  const box = createServer();
  const http = await box.listen(0, "127.0.0.1");
  const base = "http://127.0.0.1:" + http.address().port;
  const call = async (path, body, token) => {
    const response = await fetch(base + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { code: response.status, data: await response.json() };
  };
  return { box, call };
}

test("a student signs in, sits the mock, and submits over the LAN API", async () => {
  const { box, call } = await start();
  try {
    box.service.addQuestions(content.questions, content.passages);
    box.service.addStudent({ loginId: "SS3-001", pin: "4821", name: "Ada" });
    const exam = box.service.createExam({ title: "Mock", status: "open", subjects: ["Use of English", "Mathematics", "Physics", "Chemistry"].map(name => ({ name, questionIds: ids(name) })) });

    assert.equal((await call("/api/health")).data.ok, true);
    assert.equal((await call("/api/session/start", { examId: exam })).code, 401);
    assert.equal((await call("/api/login", { loginId: "SS3-001", pin: "4821", device: "x" })).code, 400, "device id required");
    const login = await call("/api/login", { loginId: "ss3-001", pin: "4821", device: "phone-abc123" });
    assert.equal(login.code, 200);
    const { token } = login.data;
    const session = (await call("/api/session/start", { examId: exam }, token)).data;
    assert.equal(session.questions.length, ["Use of English", "Mathematics", "Physics", "Chemistry"].reduce((n, name) => n + ids(name).length, 0));
    assert.ok(session.questions.every(q => q.answer === undefined), "no answer key over the wire");
    const q = session.subjects[0].questionIds[0];
    assert.deepEqual((await call("/api/session/answer", { sessionId: session.sessionId, questionId: q, choice: 1 }, token)).data.ok, true);
    assert.equal((await call("/api/session/answer", { sessionId: session.sessionId, questionId: "nope", choice: 1 }, token)).code, 400);
    const done = (await call("/api/session/submit", { sessionId: session.sessionId }, token)).data;
    assert.equal(done.status, "submitted");
    assert.equal(done.maxScore, 400);
    assert.equal((await call("/api/session/start", { examId: exam }, token)).code, 409);

    // A second phone with the same login is refused until the invigilator resets it.
    const other = (await call("/api/login", { loginId: "SS3-001", pin: "4821", device: "phone-zzz999" })).data.token;
    const exam2 = box.service.createExam({ title: "Weekly test", template: "weekly", minutes: 20, status: "open", subjects: [{ name: "Physics", questionIds: ids("Physics") }] });
    assert.equal((await call("/api/session/start", { examId: exam2 }, token)).code, 200);
    assert.equal((await call("/api/session/start", { examId: exam2 }, other)).code, 409);
  } finally { await box.close(); }
});

test("wrong PINs are rate-limited per login ID, and bad requests get clear errors", async () => {
  const { box, call } = await start();
  try {
    box.service.addStudent({ loginId: "SS3-009", pin: "1111", name: "Bola" });
    for (let i = 0; i < 8; i++) assert.equal((await call("/api/login", { loginId: "SS3-009", pin: "000" + i, device: "phone-abc123" })).code, 401);
    assert.equal((await call("/api/login", { loginId: "SS3-009", pin: "1111", device: "phone-abc123" })).code, 429, "even the right PIN waits");
    assert.equal((await call("/api/login", { loginId: "OTHER-1", pin: "1111", device: "phone-abc123" })).code, 401, "other students are not locked out");
    assert.equal((await call("/api/nope")).code, 404);
    assert.equal((await call("/api/session/start", { examId: "x" }, "f".repeat(48))).code, 401);
  } finally { await box.close(); }
});
