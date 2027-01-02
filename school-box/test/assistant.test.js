import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../src/server.js";
import { createController } from "../src/controller.js";

const KEY = "sk-test-abcdefghijklmnopqrstuvwxyz";
const safe = { protect: text => Buffer.from(text).toString("base64"), unprotect: text => Buffer.from(text, "base64").toString() };
const reply = text => ({ ok: true, status: 200, json: async () => ({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text }] }], output_text: text }) });
const good = JSON.stringify({ answer: "Force equals mass times acceleration.", source_ids: [], questions: [] });

test("without internet the answers come from the library, say so, and cost nothing", async () => {
  const { assistant, close, service } = createServer();
  try {
    assert.equal(assistant.status().route, "offline");
    const answer = await assistant.ask("s1", { mode: "explain", question: "Explain Newton's second law of force" });
    assert.match(answer.answer, /offline answer from GradePath's library, not the AI/);
    assert.match(answer.answer, /F = m a/);
    assert.equal(answer.remaining, 20);
    const quiz = await assistant.ask("s1", { mode: "quiz", question: "photosynthesis" });
    assert.ok(quiz.questions.length && quiz.questions.every(q => q.options.length === 4 && q.options[q.answer] && q.explanation));
    assert.match((await assistant.ask("s1", { mode: "explain", question: "who won the premier league" })).answer, /Nothing in the library matches/);
    const notes = await assistant.ask("s1", { mode: "notes", question: "What is osmosis?", extracts: [{ title: "Bio", number: 1, text: "Plants need light. Osmosis is the movement of water across a membrane." }] });
    assert.match(notes.answer, /Osmosis is the movement/);
    assert.equal(notes.sources[0].title, "Bio");
    await assert.rejects(assistant.ask("s1", { mode: "explain", question: " " }), error => error.status === 400);
    for (const mode of ["solve", "diagram"]) await assert.rejects(assistant.ask("s1", { mode, question: "photosynthesis" }), error => error.status === 503 && /hasn't connected/.test(error.message));
    assistant.saveSettings({ assistant: false });
    await assert.rejects(assistant.ask("s1", { mode: "explain", question: "force" }), error => error.status === 403);
    assert.equal(service.setting("assistant-uses"), null);
  } finally { await close.call({ http: null }); }
});

test("the school's own key is encrypted, never shown, limited per student, and falls back when offline", async () => {
  let sent = [], online = true, now = Date.UTC(2026, 11, 22, 10);
  const box = createServer({ clock: () => now, fetch: async (url, options) => { if (!online) throw new Error("no internet"); sent.push({ url, ...options }); return reply(good); } });
  const { assistant, service } = box;
  try {
    assert.throws(() => assistant.saveKey(KEY), /can't store the key safely/);
    assistant.connect(safe);
    assert.throws(() => assistant.saveKey("hello"), /doesn't look like/);
    const status = assistant.saveKey(KEY);
    assert.deepEqual([status.route, status.keySaved], ["own", true]);
    assert.ok(!JSON.stringify([status, service.setting("assistant-key"), service.activity?.() ?? []]).includes(KEY));
    assistant.saveSettings({ perDay: 2 });
    const first = await assistant.ask("s1", { mode: "explain", question: "force" });
    assert.deepEqual([first.answer, first.remaining], ["Force equals mass times acceleration.", 1]);
    assert.equal(new URL(sent[0].url).hostname, "api.openai.com");
    online = false;
    const failed = await assistant.ask("s1", { mode: "explain", question: "newton force" });
    assert.match(failed.answer, /not the AI/);
    assert.equal(failed.remaining, 1, "a failed question isn't counted");
    assert.match(assistant.status().lastError, /internet connection/);
    online = true;
    await assistant.ask("s1", { mode: "explain", question: "force" });
    await assert.rejects(assistant.ask("s1", { mode: "explain", question: "force" }), error => error.status === 402);
    assert.equal((await assistant.ask("s2", { mode: "explain", question: "force" })).remaining, 1);
    now += 86_400_000;
    assert.equal(assistant.allowance("s1").remaining, 2);
    assert.equal(assistant.saveKey("").route, "offline");
  } finally { await box.close(); }
});

test("a worked solution from a photo, and a diagram, come back whole through the school's own key", async () => {
  const solved = { read: "3x = 9", unclear: "", steps: [{ do: "Divide by 3", math: "x = 3", why: "To leave x alone", simple: "" }], final: "x = 3", check: "3 × 3 = 9", other: "", formulas: [], mistakes: [], similar: [] };
  let online = true, sent = "", next = { answer: "Solved.", source_ids: [], questions: [], result: solved };
  const box = createServer({ fetch: async (url, options) => { if (!online) throw new Error("no internet"); sent = options.body; return reply(JSON.stringify(next)); } });
  try {
    box.assistant.connect(safe); box.assistant.saveKey(KEY);
    const image = "data:image/png;base64," + Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(90_000)]).toString("base64");
    assert.equal((await box.assistant.ask("s1", { mode: "solve", question: "Solve the picture", image })).result.final, "x = 3");
    assert.ok(sent.includes(image));
    next = { answer: "A cycle.", source_ids: [], questions: [], result: { outline: "A -> B" } };
    assert.equal((await box.assistant.ask("s1", { mode: "diagram", type: "cycle", question: "Water cycle" })).result.outline, "A -> B");
    online = false; const left = box.assistant.allowance("s1").remaining;
    await assert.rejects(box.assistant.ask("s1", { mode: "solve", question: "A word problem" }), error => error.status === 503);
    assert.equal(box.assistant.allowance("s1").remaining, left, "a failed question isn't counted");
  } finally { await box.close(); }
});

test("a box linked to GradePath asks through its link, without naming the student", async () => {
  const calls = [];
  const cloudFetch = async (url, options) => {
    calls.push({ url: String(url), headers: options.headers, body: options.body });
    const data = String(url).endsWith("/register") ? { secret: "s".repeat(43), deviceId: "d", deviceName: "Lab", school: { id: "x", name: "Unity" } } : { answer: "Linked answer", sources: [], questions: [] };
    return { ok: true, status: 200, json: async () => data, text: async () => JSON.stringify(data) };
  };
  const controller = createController({ port: 0, host: "127.0.0.1", interfaces: {}, cloud: { ...safe, fetch: cloudFetch }, autoSync: false });
  try {
    const student = controller.service.addStudent({ loginId: "SS3-001", pin: "4821", name: "Ada Obi" });
    await controller.cloud.link({ url: "https://gradepath.example", code: "ABCD-EFGH", name: "Lab" });
    assert.equal(controller.assistant.status().route, "linked");
    assert.equal((await controller.assistant.ask(String(student.id ?? student), { mode: "explain", question: "force" })).answer, "Linked answer");
    const asked = calls.at(-1);
    assert.match(asked.url, /\/api\/device\/tutor$/);
    assert.ok(!/Ada|SS3-001/.test(asked.body));
    /* This pretend website is older than the box: it sends no worked result. */
    await assert.rejects(controller.assistant.ask("s1", { mode: "diagram", type: "cycle", question: "Water cycle" }), error => error.status === 503);
    assert.equal(JSON.parse(calls.at(-1).body).type, "cycle");
  } finally { await controller.close(); }
});
