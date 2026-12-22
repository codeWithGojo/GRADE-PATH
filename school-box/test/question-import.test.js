import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { questionsFromCsv, questionsFromXlsx } from "../src/import.js";
import { createServer } from "../src/server.js";

const fixture = readFileSync(new URL("./fixtures/questions.xlsx", import.meta.url));
const CSV = "Subject,Topic,Question,A,B,C,D,Answer,Explanation,Exam\nMathematics,Indices,\"Simplify 2^3 × 2^2\",16,32,64,8,b,Add the powers: 2^5 = 32.,JAMB\n";

test("question sheets: approved columns, letter answers, every sheet, clear row errors", async () => {
  const csv = questionsFromCsv(CSV);
  assert.deepEqual(csv.problems, []);
  assert.deepEqual({ ...csv.questions[0] }, { subject: "Mathematics", topic: "Indices", stem: "Simplify 2^3 × 2^2", options: ["16", "32", "64", "8"], answer: 1, explanation: "Add the powers: 2^5 = 32.", difficulty: 2, exam: "JAMB" });
  const xlsx = await questionsFromXlsx(fixture);
  assert.equal(xlsx.questions.length, 2);
  assert.deepEqual(xlsx.questions.map(q => [q.answer, q.difficulty]), [[1, 1], [2, 2]]);
  assert.deepEqual(xlsx.problems, ['Sheet "Bad" row 2: Answer must be a letter matching one of the options (got "D").']);
  assert.match(questionsFromCsv("Name,Class\nA,B").problems[0], /Subject, Topic, Question/);
});

test("teachers import questions over the API, labelled as the school's, and can build exams from them", async () => {
  const box = createServer();
  const http = await box.listen(0, "127.0.0.1");
  const base = "http://127.0.0.1:" + http.address().port;
  const call = async (path, body, token) => {
    const response = await fetch(base + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { code: response.status, data: await response.json() };
  };
  try {
    box.service.addStaff({ loginId: "TCH-1", pin: "135790", name: "T", role: "teacher" });
    box.service.addStaff({ loginId: "INV-1", pin: "135790", name: "I", role: "invigilator" });
    const teacher = (await call("/api/staff/login", { loginId: "TCH-1", pin: "135790" })).data.token;
    const invigilator = (await call("/api/staff/login", { loginId: "INV-1", pin: "135790" })).data.token;
    const bad = await call("/api/staff/questions/import", { format: "xlsx", base64: fixture.toString("base64") }, teacher);
    assert.equal(bad.code, 400);
    assert.match(bad.data.error, /Answer must be a letter/);
    assert.equal(box.service.subjectSummary().length, 0, "nothing half-imported");
    assert.equal((await call("/api/staff/questions/import", { format: "csv", text: CSV }, invigilator)).code, 403);
    const ok = await call("/api/staff/questions/import", { format: "csv", text: CSV + "Mathematics,Indices,What is 5^0?,0,1,5,10,B,,\n" }, teacher);
    assert.equal(ok.code, 201);
    assert.equal(ok.data.count, 2);
    assert.deepEqual(ok.data.subjects, [{ subject: "Mathematics", count: 2, unreviewed: 0 }]);
    const exam = box.service.createExamFromBank({ title: "Maths test", template: "weekly", subjectNames: ["Mathematics"] });
    box.service.setExamStatus(exam, "open");
    const student = box.service.addStudent({ loginId: "SS3-001", pin: "1234", name: "Ada" });
    const view = box.service.startSession(exam, student, "dev-1");
    assert.ok(view.questions.every(q => q.source === "Set by your school"));
    assert.ok(box.service.changes().some(c => c.action === "questions.import"));
  } finally { await box.close(); }
});
