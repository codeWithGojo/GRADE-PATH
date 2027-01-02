import test from "node:test";
import assert from "node:assert/strict";
import { Copies, Store, type Backend } from "../src/store.ts";
import { ApiError, createApi } from "../src/api.ts";
import { apkLink, older, paystackLink, readLink, sellsHere, webLink } from "../src/links.ts";
import { ExamSheet, lateAnswers, resend, waitingKey } from "../src/exam-sheet.ts";
import { planReminders } from "../src/reminders.ts";
import { LIMIT_REACHED, Practice } from "../src/practice.ts";
import News from "../whats-new.json";
import { version } from "../package.json";
import type { Answers, Paper } from "../src/types.ts";

const phone = () => { const disk = new Map<string, string>(); let full = false; const backend: Backend = { keys: async () => [...disk.keys()], get: async k => disk.get(k) ?? null, set: async (k, v) => { if (full) throw new Error("full"); disk.set(k, v); }, remove: async k => { disk.delete(k); } }; return { disk, backend, fill: () => { full = true; } }; };

test("the store survives a restart, keeps writes in order and says when the phone is full", async () => {
  const p = phone(), a = new Store(p.backend); await a.open(); a.setItem("k", "1"); a.setItem("k", "2"); a.setItem("gone", "x"); a.removeItem("gone"); await a.flush();
  const b = new Store(p.backend); await b.open(); assert.equal(b.getItem("k"), "2"); assert.equal(b.getItem("gone"), null); assert.equal(b.read("k-none", 7), 7);
  p.fill(); b.setItem("k", "3"); await b.flush(); assert.equal(b.sound, false); assert.equal(b.getItem("k"), "3");
});
test("saved copies belong to one person and the oldest go first", async () => {
  const s = new Store(phone().backend), c = new Copies(s); for (let i = 0; i < 70; i++) c.write("a", "/p" + i, { i }, i + 1);
  assert.equal(s.keys("copy:").length, 60); assert.equal(c.read("a", "/p0"), null); assert.deepEqual(c.read<{ i: number }>("a", "/p69")?.data, { i: 69 }); assert.equal(c.read("b", "/p69"), null); c.drop("a"); assert.equal(s.keys("copy:").length, 0);
});

const net = (replies: (number | "down")[], body: unknown = { ok: true }) => { const seen: { method: string; headers: Record<string, string> }[] = []; return { seen, transport: async (r: { method: string; headers: Record<string, string> }) => { seen.push(r); const now = replies.length > 1 ? replies.shift()! : replies[0]; if (now === "down") throw new Error("no route"); return { status: now, data: now < 300 ? JSON.stringify(body) : JSON.stringify({ error: "Said by the server" }) }; } }; };
test("reading is tried again; changes are sent once", async () => {
  let ended = 0; const make = (n: ReturnType<typeof net>) => createApi({ base: "", transport: n.transport, token: () => "t", expired: () => { ended++; }, wait: async () => {} });
  const flaky = net(["down", 502, 200]); assert.deepEqual(await make(flaky)("/x"), { ok: true }); assert.equal(flaky.seen.length, 3); assert.equal(flaky.seen[0].headers.Authorization, "Bearer t"); assert.equal(flaky.seen[0].headers["X-GradePath-Client"], "mobile");
  const once = net(["down", 200]); await assert.rejects(make(once)("/x", { method: "POST", body: {} }), (e: ApiError) => e.status === 0); assert.equal(once.seen.length, 1);
  const off = net(["down"]); await assert.rejects(createApi({ base: "", transport: off.transport, token: () => "t", expired() {}, online: () => false, wait: async () => {} })("/x")); assert.equal(off.seen.length, 1, "no point repeating with no connection");
  const same = net([200]), api = make(same); await Promise.all([api("/x"), api("/x")]); assert.equal(same.seen.length, 1, "two screens share one request");
  await assert.rejects(make(net([401]))("/x"), /Said by the server/); assert.equal(ended, 1); await assert.rejects(make(net([401]))("/x", { method: "DELETE", password: true })); assert.equal(ended, 1, "a wrong password is not an ended session");
  await assert.rejects(createApi({ base: "", transport: async () => ({ status: 200, data: "<html>Hotel Wi-Fi</html>" }), token: () => null, expired() {}, wait: async () => {} })("/x"), (e: ApiError) => e.status === 502);
});

test("links only open known screens or carry a well-formed code", () => {
  const site = "https://gradepath.example", token = "a".repeat(43);
  assert.deepEqual(readLink("gradepath://open/exams", site), { screen: "exams" }); assert.deepEqual(readLink(site + "/#reset=" + token, site), { screen: "reset", token }); assert.deepEqual(readLink(site + "/anything", site), { screen: "home" });
  for (const bad of ["gradepath://open/admin", "gradepath://evil/exams", "https://evil.example/#reset=" + token, "http://gradepath.example/#reset=" + token, site + "/#reset=short", site + "/#reset=" + token + "%3Cscript%3E", "https://gradepath.example@evil.example/", "javascript:alert(1)", "", "x".repeat(600)]) assert.equal(readLink(bad, site), null, bad);
  assert.equal(webLink("https://ok.example/a"), "https://ok.example/a"); for (const bad of ["http://a.example", "javascript:alert(1)", "https://user:pass@a.example", "nonsense"]) assert.equal(webLink(bad), "");
  assert(older("1.9.2", "1.10.0")); assert(!older("1.10.0", "1.9.2")); assert(!older("1.0.0", "")); assert(!older("1.0.0", "new"));
});

const paper = (answers: Record<string, number> = {}, leftMs = 60_000) => ({ leftMs, answers, subjects: [{ name: "Physics", questions: ["a", "b", "c"].map(id => ({ id, stem: "", options: ["1", "2"] })) }] }) as unknown as Paper;
const about = { student: "s", mock: "m", title: "Mock" }, key = waitingKey("me", "s", "m");
test("an answer stays on the phone until the server has it, even one changed while sending", async () => {
  const store = new Store(phone().backend), got: Answers[] = []; let down = true, during = () => {};
  const exam = new ExamSheet({ paper: paper(), store, key, about, send: async a => { if (down) throw new ApiError("x", 0); got.push(a); during(); return { finished: false, saved: 1, leftMs: 50_000 } as never; } });
  exam.choose("a", 1); await assert.rejects(exam.push()); assert.equal(exam.unsent, 1);
  down = false; during = () => { during = () => {}; exam.choose("a", 0); exam.choose("b", 1); }; await exam.push(); assert.deepEqual(got[0], { a: 1 }); assert.deepEqual(exam.waiting, { a: 0, b: 1 }); await exam.push(); assert.equal(exam.unsent, 0); assert.deepEqual(got[1], { a: 0, b: 1 });
});
test("a restart puts unsent answers back over the server's copy, and handing in twice gives one result", async () => {
  const p = phone(), store = new Store(p.backend); let sent = 0; const send = async (_: Answers, submit: boolean) => { sent++; return (submit ? { finished: true, score: 5 } : { finished: false, leftMs: 1 }) as never; };
  new ExamSheet({ paper: paper(), store, key, about, send }).choose("a", 1); await store.flush();
  const again = new Store(p.backend); await again.open(); const exam = new ExamSheet({ paper: paper({ a: 0, c: 1 }), store: again, key, about, send }); assert.deepEqual(exam.answers, { a: 1, c: 1 });
  const [x, y] = await Promise.all([exam.push(true), exam.push(true)]); assert.equal(sent, 1); assert.deepEqual(x, y); assert.equal(again.keys("exam:").length, 0);
});
test("answers that arrive after time are counted as late, not hidden", async () => {
  let clock = 1000; const store = new Store(phone().backend), exam = new ExamSheet({ paper: paper({}, 5000), store, key, about, now: () => clock, send: async () => { throw new ApiError("", 0); } }); exam.choose("a", 1); exam.choose("b", 0); clock = 20_000;
  assert.equal(await resend(store, "me", () => async () => { throw new ApiError("", 0); }, () => false, () => clock), 0); assert.equal(Object.keys(exam.waiting).length, 2, "kept while there is no connection");
  assert.equal(await resend(store, "someone-else", () => async () => assert.fail("never sent as another person"), () => false, () => clock), 0);
  await resend(store, "me", () => async () => ({ finished: true }) as never, () => false, () => clock); assert.equal(lateAnswers(store, key), 2); assert.equal(store.keys("exam:").length, 0);
});

test("reminders cover work, mocks and exam days, never the past", () => {
  const now = Date.parse("2026-11-02T09:00:00+01:00"), H = 3_600_000, a = { id: "a", title: "Essay", subject: "English", open: true, submission: null, dueAt: now + 30 * H }, list = planReminders({ assignments: [a, { ...a, id: "b", submission: {} }, { ...a, id: "c", dueAt: now + H }] as never, mocks: [{ id: "m", title: "Mock", opensAt: now + 5 * H, closesAt: now + 9 * H, done: false, started: false }] as never, events: [{ id: "e", kind: "exam", title: "Biology", detail: "", startsOn: "2026-11-05" }, { id: "h", kind: "holiday", title: "Break", startsOn: "2026-11-05" }] as never }, now);
  assert.deepEqual(list.map(r => r.title), ["Your mock opens in an hour", "English is due tomorrow", "Last 2 hours to start your mock", "English is due in 3 hours", "Tomorrow: Biology"].sort((x, y) => list.findIndex(r => r.title === x) - list.findIndex(r => r.title === y))); assert.equal(list.length, 5); assert.equal(new Set(list.map(r => r.id)).size, 5); assert(list.every(r => r.at > now));
});

test("practice works with no account or internet and is still there after a restart", async () => {
  const p = phone(), store = new Store(p.backend); await store.open(); const none = (async () => { throw new ApiError("", 0); }) as never, practice = new Practice(store, none); practice.open(); assert(practice.questions.length > 100);
  for (let i = 0; i < 3; i++) { await practice.start({ count: 5 }); const s = practice.state.session!; practice.answer(s.questionIds[0], 0); assert(practice.finish()); }
  const extra = await practice.start({ count: 5 }).catch((e: Error) => e.message); assert.equal(extra, LIMIT_REACHED, "the free limit holds on the phone too"); assert.equal(practice.state.session, null);
  await store.flush(); const later = new Store(p.backend), back = new Practice(later, none); await later.open(); back.open(); assert.equal(back.performance.attempts, 3);
});

test("payment pages and downloads open only where they should", () => {
  assert.equal(paystackLink("https://checkout.paystack.com/abc", true), "https://checkout.paystack.com/abc"); assert.equal(paystackLink("https://paystack.com/manage/x"), "https://paystack.com/manage/x");
  for (const bad of ["https://paystack.com/manage/x", "http://checkout.paystack.com/abc", "https://checkout.paystack.com.evil.example/", "https://evil.example/?checkout.paystack.com", "https://me:pw@checkout.paystack.com/", "", null, 7]) assert.equal(paystackLink(bad, true), "", String(bad));
  const apk = "https://github.com/codeWithGojo/GRADE-PATH/releases/download/gradepath-android/GradePath-1.1.0.apk"; assert.equal(apkLink(apk), apk);
  for (const bad of [apk + "?x", apk.replace("codeWithGojo", "someone"), apk.replace("https", "http"), apk.replace(".apk", ".exe"), undefined]) assert.equal(apkLink(bad), "", String(bad));
});
test("Plus is sold only in the website's Android copy, and every version says what's new", () => {
  assert(sellsHere(true, "android")); assert(!sellsHere(false, "android")); assert(!sellsHere(true, "ios"));
  assert((News as Record<string, string[]>)[version]?.length, "add " + version + " to mobile/whats-new.json");
});
