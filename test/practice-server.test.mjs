// Self-Practice Centre on the server: marking, saved sessions, ownership, offline sync, the leaderboard and its
// row-level security. The same tests run on SQLite (local) and on migrated Postgres as the restricted app role.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";
import { createDatabase } from "../server/store.mjs";
import { exportAccount, deleteAccount } from "../server/account.mjs";
import { createTenancy } from "../server/tenancy.mjs";
import { createPractice, GRACE, IDLE } from "../server/practice.mjs";
import { forward } from "../api/gateway.mjs";
import { migratedDatabase, addUser } from "./helpers/pglite.mjs";
const require = createRequire(import.meta.url);
const Core = require("../practice-centre-core.js"), Bank = require("../bank.js"), Content = require("../bank-content.js");

const bank = Core.bankQuestions(Content, Bank), byId = new Map(bank.map(q => [q.id, q]));
const T = Date.parse("2026-12-23T10:00:00Z"), MIN = 60_000, DAY = 86_400_000; // a Wednesday
const ada = { id: "ada", email: "ada@example.com" }, bola = { id: "bola", email: "bola@example.com" }, chi = { id: "chi" }, dan = { id: "dan" }, mum = { id: "mum" }, boss = { id: "boss" };
const answersFor = (ids, correct = ids.length) => Object.fromEntries(ids.map((id, i) => { const q = byId.get(id); return [id, i < correct ? q.answer : (q.answer + 1) % q.options.length]; }));
const status = code => error => { assert.equal(error.status, code, error.stack); return true; };

/* The hosted adapter's shape over PGlite, so the real SQL runs on Postgres without a network. */
function adapter(pg) {
  const prepare = text => {
    let n = 0;
    const statement = text.replace(/\?/g, () => "$" + ++n), run = values => pg.query(statement, values);
    return { get: async (...v) => (await run(v)).rows[0], all: async (...v) => (await run(v)).rows, run: async (...v) => ({ changes: (await run(v)).affectedRows }) };
  };
  const unlocked = async work => { await pg.exec("BEGIN"); try { const out = await work(); await pg.exec("COMMIT"); return out; } catch (error) { await pg.exec("ROLLBACK"); throw error; } };
  return { prepare, unlocked, transaction: unlocked };
}

let pg, tenancy, hosted, clock = T;
const now = () => clock;
before(async () => {
  const database = await migratedDatabase({ users: ["ada", "bola", "chi", "dan", "mum", "boss"], appRole: false });
  pg = database.pg;
  await pg.exec(`SET search_path = gradepath, pg_catalog;
    INSERT INTO schools(id, name, slug, created_at, updated_at) VALUES ('s1', 'First School', 'first', 0, 0), ('s2', 'Second School', 'second', 0, 0);
    INSERT INTO school_memberships(school_id, user_id, role, created_at, updated_at) VALUES ('s1', 'boss', 'owner', 0, 0);
    INSERT INTO academic_sessions(id, school_id, name, created_at) VALUES ('y1', 's1', '2026/2027', 0), ('y2', 's2', '2026/2027', 0);
    INSERT INTO terms(id, school_id, session_id, number, is_current, created_at) VALUES ('t1', 's1', 'y1', 1, true, 0), ('t2', 's2', 'y2', 1, true, 0);
    INSERT INTO classes(id, school_id, name, level, created_at, updated_at) VALUES ('c1', 's1', 'SS1 A', 'SS1', 0, 0), ('c2', 's1', 'SS1 B', 'SS1', 0, 0), ('c3', 's2', 'SS1', 'SS1', 0, 0);
    INSERT INTO students(id, school_id, admission_no, full_name, user_id, created_at, updated_at) VALUES ('ada-s', 's1', 'A1', 'Ada Obi', 'ada', 0, 0), ('bola-s', 's1', 'A2', 'Bola Ade', 'bola', 0, 0), ('chi-s', 's1', 'A3', 'Chi Eze', 'chi', 0, 0), ('dan-s', 's2', 'B1', 'Dan Musa', 'dan', 0, 0);
    INSERT INTO enrolments(school_id, student_id, session_id, class_id, created_at, updated_at) VALUES ('s1', 'ada-s', 'y1', 'c1', 0, 0), ('s1', 'bola-s', 'y1', 'c2', 0, 0), ('s1', 'chi-s', 'y1', 'c1', 0, 0), ('s2', 'dan-s', 'y2', 'c3', 0, 0);
    SET ROLE gradepath_app;`);
  tenancy = createTenancy(database.db, { now });
  hosted = createPractice(adapter(pg), tenancy, { now });
});

function local() {
  const db = createDatabase(":memory:");
  for (const u of [ada, bola]) db.prepare("INSERT INTO users(id, email, salt, password_hash, created) VALUES (?,?,'s','h',0)").run(u.id, u.email);
  return { db, practice: createPractice(db, null, { now }) };
}
async function clean() { for (const t of ["practice_sessions", "practice_attempts", "practice_bookmarks", "practice_mistakes"]) await pg.exec("DELETE FROM gradepath." + t); }

for (const [name, make] of [["SQLite", async () => local().practice], ["Postgres", async () => { await clean(); return hosted; }]]) {
  test(name + ": the server picks, saves and marks a set, and ignores any score it is sent", async () => {
    clock = T;
    const p = await make(), { session } = await p.start(ada, { subject: "Mathematics", count: 5, seconds: 600 });
    assert.equal(session.questionIds.length, 5);
    assert.ok(session.questionIds.every(id => byId.get(id).subject === "Mathematics"));
    assert.equal(session.endsAt, T + 600_000);
    const answers = answersFor(session.questionIds, 3);
    clock += MIN; await p.save(ada, session.id, { answers, current: 3 });
    const resumed = (await p.state(ada)).session;
    assert.deepEqual([resumed.answers, resumed.current], [answers, 3]);
    clock += MIN;
    const { attempt } = await p.submit(ada, session.id, { answers, correct: 5, total: 5, score: 100, ranked: true, userId: "bola" });
    assert.deepEqual([attempt.total, attempt.answered, attempt.correct, attempt.verified, attempt.ranked, attempt.durationMs], [5, 5, 3, true, true, 2 * MIN]);
    const again = await p.submit(ada, session.id, { answers: answersFor(session.questionIds) });
    assert.equal(again.attempt.correct, 3, "a second submission can't change the score");
    const state = await p.state(ada);
    assert.deepEqual([state.session, state.attempts.length, state.mistakes.length, state.mistakes[0].times], [null, 1, 2, 1]);
    await assert.rejects(p.save(ada, session.id, { answers: {} }), status(409));
  });

  test(name + ": invalid answers are dropped and bad requests refused", async () => {
    clock = T;
    const p = await make(), { session } = await p.start(ada, { count: 5 }), [a, b, c] = session.questionIds;
    clock += MIN;
    const { attempt } = await p.submit(ada, session.id, { answers: { [a]: 99, [b]: "0", [c]: -1, "not-in-set": 0 } });
    assert.deepEqual([attempt.answered, attempt.correct, attempt.ranked], [0, 0, false]);
    await assert.rejects(p.start(ada, { subject: "Nothing here" }), status(404));
    await assert.rejects(p.start(ada, { seconds: 5 }), status(400));
    await assert.rejects(p.start(ada, { mode: "retry", questionIds: ["made-up"] }), status(404));
    await assert.rejects(p.submit(ada, "x' OR 1=1 --", {}), status(404));
  });

  test(name + ": one person can never see or change another's practice", async () => {
    clock = T;
    const p = await make(), { session } = await p.start(ada, { count: 5 });
    await p.sync(ada, { bookmarks: [{ id: bank[0].id, on: true }] });
    for (const work of [() => p.save(bola, session.id, { answers: {} }), () => p.submit(bola, session.id, {}), () => p.abandon(bola, session.id)]) await assert.rejects(work(), status(404));
    const theirs = await p.state(bola);
    assert.deepEqual([theirs.session, theirs.attempts, theirs.bookmarks, theirs.mistakes], [null, [], [], []]);
    await p.sync(bola, { bookmarks: [{ id: bank[0].id, on: false }] });
    const mine = await p.state(ada);
    assert.equal(mine.session.id, session.id);
    assert.equal(mine.bookmarks.length, 1);
  });

  test(name + ": late work is marked but not ranked, and a set out of time never comes back as active", async () => {
    clock = T;
    const p = await make();
    let { session } = await p.start(ada, { count: 5, seconds: 60 });
    clock = session.endsAt + GRACE + 1;
    await assert.rejects(p.save(ada, session.id, { answers: {} }), status(409));
    let { attempt } = await p.submit(ada, session.id, { answers: answersFor(session.questionIds) });
    assert.deepEqual([attempt.correct, attempt.verified, attempt.ranked], [5, true, false]);
    ({ session } = await p.start(ada, { count: 5, seconds: 60 }));
    clock += 20_000; await p.save(ada, session.id, { answers: answersFor(session.questionIds.slice(0, 2)) });
    clock = session.endsAt + 3 * GRACE;
    let state = await p.state(ada);
    assert.deepEqual([state.session, state.closed.outcome, state.attempts[0].answered], [null, "marked", 2]);
    ({ session } = await p.start(ada, { count: 5 }));
    clock += IDLE + 1; state = await p.state(ada);
    assert.deepEqual([state.session, state.closed.outcome, state.attempts.length], [null, "expired", 2]);
  });

  test(name + ": starting a new set ends the last one, and only one is ever active", async () => {
    clock = T;
    const p = await make(), first = (await p.start(ada, { count: 5 })).session, second = (await p.start(ada, { count: 5 })).session;
    assert.equal((await p.state(ada)).session.id, second.id);
    await assert.rejects(p.save(ada, first.id, { answers: {} }), status(409));
    await p.abandon(ada, second.id);
    assert.equal((await p.state(ada)).session, null);
  });

  test(name + ": offline work is marked by the server, sent twice without doubling, and never ranked", async () => {
    clock = T;
    const p = await make(), ids = bank.slice(0, 4).map(q => q.id), answers = answersFor(ids, 1);
    const box = { attempts: [{ id: "offline-1", mode: "set", label: "On the bus", at: T - DAY, durationMs: MIN, correct: 4, ranked: true, answers: ids.map(id => [id, answers[id]]) },
      { id: "offline-2", at: T, answers: [["unknown-question", 0]] }], bookmarks: [{ id: ids[0], on: true }, { id: "unknown-question", on: true }], reviews: [] };
    await p.sync(ada, box);
    const state = await p.sync(ada, box);
    assert.deepEqual(state.attempts.map(a => [a.id, a.correct, a.verified, a.ranked, a.at]), [["offline-1", 1, false, false, T - DAY]]);
    assert.deepEqual([state.mistakes.length, state.mistakes[0].times, state.bookmarks.length, state.skipped], [3, 1, 1, ["offline-2"]]);
    const id = state.mistakes[0].id;
    assert.equal((await p.sync(ada, { reviews: [{ id, understood: true }] })).mistakes.find(m => m.id === id).understood, true);
    clock += DAY;
    const { session } = await p.start(ada, { mode: "mistakes", questionIds: [id] });
    clock += MIN; await p.submit(ada, session.id, { answers: { [id]: (byId.get(id).answer + 1) % byId.get(id).options.length } });
    const again = (await p.state(ada)).mistakes.find(m => m.id === id);
    assert.deepEqual([again.understood, again.times], [false, 2]);
    assert.equal((await p.sync(ada, { bookmarks: [{ id: ids[0], on: false }] })).bookmarks.length, 0);
  });
}

test("the account download includes practice, and deleting the account removes it", async () => {
  clock = T;
  const { db, practice } = local(), { session } = await practice.start(ada, { count: 5 });
  clock += MIN; await practice.submit(ada, session.id, { answers: answersFor(session.questionIds, 2) });
  const data = (await exportAccount(db, ada)).practice;
  assert.deepEqual([data.attempts.length, data.answers.length, data.mistakes.length], [1, 5, 3]);
  await deleteAccount(db, ada.id);
  for (const t of ["sessions", "attempts", "answers", "bookmarks", "mistakes"]) assert.equal(db.prepare("SELECT count(*) AS n FROM practice_" + t).get().n, 0, t);
});

/* ---------- leaderboard ---------- */

async function rankedSet(user, count, correct, wait = 5 * MIN) {
  const { session } = await hosted.start(user, { count });
  clock += wait;
  return { session, ...await hosted.submit(user, session.id, { answers: answersFor(session.questionIds, correct) }) };
}

test("leaderboard: opt-in, made-up names, server scores only, and kept inside one school", async () => {
  await clean(); clock = T;
  assert.deepEqual((await hosted.leaderboard(mum)).schools, [], "an account with no student record has no board");
  await rankedSet(ada, 20, 20);
  let board = await hosted.leaderboard(ada);
  assert.deepEqual([board.schools[0].joined, board.members, board.board], [false, 0, []], "nobody appears without joining");
  await hosted.join(ada, { studentId: "ada-s", join: true });
  board = await hosted.join(bola, { studentId: "bola-s", join: true });
  assert.equal(board.answered, 0);
  assert.match(board.schools[0].nickname, /^[A-Z][a-z]+ [A-Z][a-z]+ \d{2,3}$/);
  await hosted.join(dan, { studentId: "dan-s", join: true });
  clock += MIN;
  assert.equal((await hosted.leaderboard(ada)).answered, 0, "work from before joining is not shared");
  await rankedSet(ada, 40, 30); await rankedSet(bola, 40, 10); await rankedSet(dan, 40, 40);
  await rankedSet(bola, 40, 40, 1000);  // 40 answers in a second is not practice
  await hosted.sync(bola, { attempts: [{ id: "claimed-1", at: clock, answers: bank.map(q => [q.id, q.answer]).slice(0, 100) }] });
  board = await hosted.leaderboard(bola);
  const own = board.board.find(r => r.me);
  assert.deepEqual([board.members, board.board.length, own.rank, own.correct, own.answered], [2, 2, 2, 10, 40]);
  assert.deepEqual(Object.keys(board.board[0]).sort(), ["answered", "correct", "me", "nickname", "rank"], "no names, ids or emails leave the server");
  assert.doesNotMatch(JSON.stringify(board), /Ada|ada|dan|Dan/);
  board = await hosted.leaderboard(bola, { scope: "class" });
  assert.deepEqual([board.scope, board.board.length], ["class", 1], "class view shows only their class");
  assert.equal((await hosted.leaderboard(dan)).board.length, 1);
  await assert.rejects(hosted.join(dan, { studentId: "ada-s", join: true }), status(404));
  await assert.rejects(hosted.join(ada, { studentId: "ada-s" }), status(400));
});

test("leaderboard: a question counts once a week by its first answer, and rejoining doesn't wipe it", async () => {
  await clean(); clock = T + DAY;
  await hosted.join(chi, { studentId: "chi-s", join: true });
  const name = (await hosted.leaderboard(chi)).schools[0].nickname;
  assert.equal((await hosted.leaderboard(chi)).answered, 0);
  clock += MIN;
  const { session } = await rankedSet(chi, 100, 10);
  let me = (await hosted.leaderboard(chi)).board.find(r => r.me);
  assert.deepEqual([me.correct, me.answered], [10, 100]);
  /* Ranked sets can draw the same questions again: only new ones may add to the score. */
  await rankedSet(chi, 100, 100);
  me = (await hosted.leaderboard(chi)).board.find(r => r.me);
  const total = me.answered;
  assert.equal(me.correct, 10 + (total - 100));
  await hosted.join(chi, { studentId: "chi-s", join: false });
  assert.equal((await hosted.leaderboard(ada)).board.length, 2, "leaving removes the entry");
  clock += MIN; await hosted.join(chi, { studentId: "chi-s", join: true }); clock += MIN;
  await rankedSet(chi, 100, 100);
  const after = await hosted.leaderboard(chi);
  assert.ok(after.answered <= bank.length - total, "questions missed before leaving stay counted as already answered");
  assert.ok(session.questionIds.length === 100);
  assert.notEqual((await hosted.join(chi, { studentId: "chi-s", join: true, newName: true })).schools[0].nickname, name);
  clock = T + 7 * DAY;
  assert.deepEqual((await hosted.leaderboard(ada)).board, [], "a new week starts empty");
  clock = T;
});

test("row-level security: the board tables refuse other schools, other students and staff", async () => {
  const see = (userId, schoolId, table) => tenancy.withContext({ userId, schoolId }, async tx => (await tx.execute("SELECT * FROM gradepath." + table)).rows.length);
  const run = (userId, schoolId, text) => tenancy.withContext({ userId, schoolId }, tx => tx.execute(text));
  assert.ok(await see("ada", "s1", "practice_board_members") >= 2);
  for (const table of ["practice_board_members", "practice_board_answers"]) {
    assert.equal(await see("ada", "s2", table), 0, "not another school's");
    assert.equal(await see("mum", "s1", table), 0, "not an outsider's");
    assert.equal(await see("boss", "s1", table), 0, "not staff");
    assert.equal(await see("", "", table), 0, "nothing without a user");
  }
  const denied = work => assert.rejects(work, error => /row-level security|permission denied/.test(error.message + error.cause?.message));
  await denied(run("ada", "s1", "INSERT INTO gradepath.practice_board_answers VALUES ('s1', 'bola-s', '2026-12-21', 'x', 'Maths', 1, 0)"));
  await denied(run("dan", "s1", "INSERT INTO gradepath.practice_board_members VALUES ('s1', 'ada-s', 'dan', 'Bright Kite 12', 0)"));
  await denied(run("ada", "s1", "UPDATE gradepath.practice_board_answers SET correct = 1"));
  await run("ada", "s1", "DELETE FROM gradepath.practice_board_members WHERE student_id = 'bola-s'");
  assert.equal((await hosted.leaderboard(bola)).schools[0].joined, true, "one student can't remove another");
});

test("deleting an account removes its leaderboard entry", async () => {
  await deleteAccount({ ...adapter(pg), prepare: adapter(pg).prepare }, "bola");
  await pg.exec("RESET ROLE");
  assert.equal((await pg.query("SELECT count(*)::int AS n FROM gradepath.practice_board_members WHERE student_id = 'bola-s'")).rows[0].n, 0);
  assert.equal((await pg.query("SELECT count(*)::int AS n FROM gradepath.practice_board_answers WHERE student_id = 'bola-s'")).rows[0].n, 0);
  assert.equal((await pg.query("SELECT full_name FROM gradepath.students WHERE id = 'bola-s'")).rows[0].full_name, "Bola Ade", "the school keeps its record");
  await pg.exec("SET ROLE gradepath_app");
});

/* ---------- over HTTP ---------- */

let server, base;
after(() => server && new Promise(resolve => server.close(resolve)));
async function http() {
  const config = settings({}); config.database = ":memory:";
  ({ server } = createApp(config));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  base = "http://127.0.0.1:" + server.address().port;
}
async function call(path, { method = "GET", body, cookie, origin = base } = {}) {
  const response = await fetch(base + "/api/" + path, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(method !== "GET" ? { origin } : {}), ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, data: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
}

test("routes need a signed-in user and this site, and two presses of Submit give one result", async () => {
  await http();
  for (const [path, method] of [["practice", "GET"], ["practice/leaderboard", "GET"], ["practice/sessions", "POST"], ["practice/sync", "POST"]]) assert.equal((await call(path, { method, body: method === "POST" ? {} : undefined })).status, 401, path);
  const { cookie } = await call("register", { method: "POST", body: { email: "pupil@example.com", password: "correct horse battery" } });
  assert.equal((await call("practice/sessions", { method: "POST", cookie, body: { count: 5 }, origin: "https://evil.example" })).status, 403);
  const started = await call("practice/sessions", { method: "POST", cookie, body: { count: 5, seconds: 300 } });
  assert.equal(started.status, 200, JSON.stringify(started.data));
  assert.doesNotMatch(JSON.stringify(started.data), /explanation|"answer"/);
  const { id, questionIds } = started.data.session, body = { answers: answersFor(questionIds, 4) };
  assert.equal((await call("practice/sessions/" + id, { method: "PUT", cookie, body: { ...body, current: 2 } })).status, 200);
  const both = await Promise.all([1, 2].map(() => call("practice/sessions/" + id + "/submit", { method: "POST", cookie, body })));
  assert.deepEqual(both.map(r => [r.status, r.data.attempt.correct]), [[200, 4], [200, 4]]);
  const state = (await call("practice", { cookie })).data;
  assert.deepEqual([state.attempts.length, state.mistakes.length, state.mistakes[0].times], [1, 1, 1]);
  assert.deepEqual((await call("practice/leaderboard", { cookie })).data, { available: false, schools: [] });
  assert.equal((await call("practice/leaderboard", { method: "PUT", cookie, body: { studentId: "x", join: true } })).status, 503);
  for (const path of ["practice/other", "practice/sessions/" + id + "/other"]) assert.equal((await call(path, { cookie })).status, 404);
});

test("a hosted database without migration 013 says so instead of failing", async () => {
  const missing = Object.assign(new Error('relation "practice_sessions" does not exist'), { code: "42P01" });
  const p = createPractice({ prepare: () => ({ get: async () => { throw missing; } }) }, null);
  await assert.rejects(p.route({ pathname: "/api/practice", method: "GET", user: ada, limit: async () => {} }), status(503));
});

test("the gateway passes the practice routes and nothing similar", async () => {
  const go = async service => (await forward(new Request("https://site.example/?service=" + service), { GRADEPATH_BACKEND_ORIGIN: "https://api.example" }, async () => new Response("{}"))).status;
  for (const path of ["practice", "practice/sync", "practice/leaderboard", "practice/sessions", "practice/sessions/abcd-1234", "practice/sessions/abcd-1234/submit"]) assert.equal(await go(path), 200, path);
  for (const path of ["practice/", "practice/users", "practice/sessions/x", "practice/sessions/abcd-1234/delete", "practice/sessions/../x"]) assert.equal(await go(path), 404, path);
});
