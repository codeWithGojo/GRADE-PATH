import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "../src/server.js";

/* A tiny stand-in for the built site, so these tests don't need `npm run build`. */
function site() {
  const dir = mkdtempSync(join(tmpdir(), "box-site-"));
  mkdirSync(join(dir, "account"));
  writeFileSync(join(dir, "index.html"), "<!DOCTYPE html><html><head><title>GradePath</title></head><body>site</body></html>");
  writeFileSync(join(dir, "app.js"), "/* app */");
  writeFileSync(join(dir, "sw.js"), "/* worker */");
  writeFileSync(join(dir, "pages.json"), JSON.stringify([{ page: "overview", path: "/workspace" }, { page: "tutor", path: "/study-pal" }, { page: "account", path: "/account" }]));
  return dir;
}

async function start(options = {}) {
  const dir = site(), box = createServer({ siteDir: dir, ...options });
  const http = await box.listen(0, "127.0.0.1"), examPort = http.address().port;
  const studyPort = (await box.study.listen(0, "127.0.0.1", examPort)).address().port;
  const room = "http://127.0.0.1:" + studyPort;
  const call = async (path, body, token) => {
    const response = await fetch("http://127.0.0.1:" + examPort + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body && JSON.stringify(body) });
    return { code: response.status, data: await response.json() };
  };
  const student = async (loginId, name, device = "phone-abc123") => {
    if (!box.service.listStudents().some(s => s.loginId === loginId)) box.service.addStudent({ loginId, pin: "4821", name });
    return (await call("/api/login", { loginId, pin: "4821", device })).data.token;
  };
  const enter = async token => {
    const { data } = await call("/api/study/enter", {}, token);
    const response = await fetch(room + "/enter?t=" + data.ticket, { redirect: "manual" });
    return { response, ticket: data.ticket, cookie: response.headers.get("set-cookie")?.split(";")[0] };
  };
  const visit = (path, cookie, { method = "GET", body, origin = room } = {}) => fetch(room + path, { method, redirect: "manual", headers: { ...(cookie ? { cookie } : {}), ...(method === "GET" ? {} : { origin, "Content-Type": "application/json" }) }, body: body && JSON.stringify(body) });
  const openExam = () => { const id = box.service.createExam({ title: "Test", template: "test", minutes: 10, status: "open", subjects: [{ name: "Physics", questionIds: ["q1"] }] }); return id; };
  return { box, call, student, enter, visit, openExam, room, close: async () => { await box.close(); rmSync(dir, { recursive: true, force: true }); } };
}
const addQuestion = box => box.service.addQuestions([{ id: "q1", type: "objective", subject: "Physics", topic: "Motion", stem: "Speed is", options: ["a", "b", "c", "d"], answer: 0, explanation: "x", status: "draft" }], []);

test("students enter with a ticket that works once; pages need it", async () => {
  const s = await start();
  try {
    assert.equal((await s.visit("/workspace")).status, 401);
    assert.equal((await s.call("/api/study/enter", {})).code, 401);
    const { response, ticket, cookie } = await s.enter(await s.student("SS3-001", "Ada"));
    assert.equal(response.status, 303);
    assert.match(response.headers.get("set-cookie"), /HttpOnly; SameSite=Lax/);
    assert.equal((await s.visit("/enter?t=" + ticket)).status, 401, "used once");
    const html = await (await s.visit("/workspace", cookie)).text();
    assert.ok(html.indexOf("/box-session.js") < html.indexOf("<title>"), "saved work is ready before the site runs");
    assert.equal((await s.visit("/app.js", cookie)).status, 200);
    assert.equal((await s.visit("/account", cookie)).headers.get("location"), "/workspace");
    assert.equal((await s.visit("/", cookie)).headers.get("location"), "/workspace");
    assert.equal((await s.visit("/sw.js", cookie)).status, 404, "no offline copy that could outlive the lock");
    const status = await (await s.visit("/api/status", cookie)).json();
    assert.deepEqual([status.account.name, status.account.role, status.billingMode], ["Ada", "student", ""]);
  } finally { await s.close(); }
});

test("an open exam closes the room and the assistant for everyone, but unsaved work can still be saved", async () => {
  const s = await start();
  try {
    addQuestion(s.box);
    const token = await s.student("SS3-001", "Ada"), { cookie } = await s.enter(token);
    const exam = s.openExam();
    assert.equal((await s.call("/api/study", null, token)).data.state, "exam");
    assert.equal((await s.call("/api/study/enter", {}, token)).code, 423);
    for (const path of ["/workspace", "/app.js", "/api/box/state", "/box-session.js"]) assert.equal((await s.visit(path, cookie)).status, 423, path);
    assert.equal((await s.visit("/api/tutor", cookie, { method: "POST", body: { mode: "explain", question: "motion" } })).status, 423);
    assert.equal((await s.visit("/api/box/work", cookie, { method: "PUT", body: { base: 0, data: { a: "1" } } })).status, 200);
    s.box.service.setExamStatus(exam, "closed");
    assert.equal((await s.visit("/workspace", cookie)).status, 200);
  } finally { await s.close(); }
});

test("each student's work is their own, and older work never replaces newer work", async () => {
  const s = await start();
  try {
    const ada = (await s.enter(await s.student("SS3-001", "Ada"))).cookie, bola = (await s.enter(await s.student("SS3-002", "Bola </script>", "phone-def456"))).cookie;
    const put = (cookie, base, data, origin) => s.visit("/api/box/work", cookie, { method: "PUT", body: { base, data }, origin });
    const first = await (await put(ada, 0, { "gradepath-v2": "ada" })).json();
    assert.ok(first.base > 0);
    assert.equal((await put(ada, 0, { "gradepath-v2": "old" })).status, 409);
    assert.equal((await put(ada, first.base, { bad: 1 })).status, 400);
    assert.equal((await put(ada, first.base, { a: "1" }, "http://evil.test")).status, 403);
    assert.match(await (await s.visit("/box-session.js", ada)).text(), /"gradepath-v2":"ada"/);
    const other = await (await s.visit("/box-session.js", bola)).text();
    assert.ok(!other.includes('"ada"') && !other.split("\n")[0].includes("</script>"));
    await s.visit("/api/box/leave", ada, { method: "POST" });
    assert.equal((await s.visit("/workspace", ada)).status, 401);
  } finally { await s.close(); }
});

test("only an admin changes the settings; switching the room off closes it", async () => {
  const s = await start();
  try {
    s.box.service.addStaff({ loginId: "ADMIN-1", pin: "482916", name: "Admin", role: "admin" });
    s.box.service.addStaff({ loginId: "TEACH-1", pin: "135790", name: "Teacher", role: "teacher" });
    const login = async (loginId, pin) => (await s.call("/api/staff/login", { loginId, pin })).data.token;
    const admin = await login("ADMIN-1", "482916"), teacher = await login("TEACH-1", "135790");
    assert.equal((await s.call("/api/staff/study", null, teacher)).code, 403);
    assert.equal((await s.call("/api/staff/study", { perDay: 0 }, admin)).code, 400);
    const student = await s.student("SS3-001", "Ada"), { cookie } = await s.enter(student);
    assert.equal((await s.call("/api/staff/study", { room: false, perDay: 5 }, admin)).data.state, "off");
    assert.equal((await s.visit("/workspace", cookie)).status, 423);
    assert.equal((await s.call("/api/study/enter", {}, student)).code, 423);
  } finally { await s.close(); }
});
