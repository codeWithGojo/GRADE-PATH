// Copies of the hosted database: every row comes back, only the private key opens them, and a bad copy is refused.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";
import { createTenancy } from "../server/tenancy.mjs";
import { exportLines, newKeys, openCopy, restoreCopy, writeCopy } from "../server/backup.mjs";
import { migratePostgres } from "../server/pg-migrations.mjs";
import { migratedDatabase, addUser, runner } from "./helpers/pglite.mjs";

const { publicKey, privateKey } = newKeys(), empty = [];
const link = pg => ({ exec: sql => pg.exec(sql), query: async (sql, values) => (await pg.query(sql, values)).rows });
const blank = () => { const pg = new PGlite(); empty.push(pg); return link(pg); };
let dir, pg, db, server, file, school;

/* A school made through the real API, so its rows are the shapes production has. */
before(async () => {
  dir = await mkdtemp(join(tmpdir(), "gradepath-backup-"));
  const made = await migratedDatabase();
  pg = made.pg; db = link(pg);
  const config = settings({}); config.database = ":memory:";
  ({ server } = createApp(config, undefined, { tenancy: createTenancy(made.db) }));
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const base = "http://127.0.0.1:" + server.address().port;
  const send = async (path, body, cookie) => {
    const response = await fetch(base + "/api/" + path, { method: "POST", headers: { "content-type": "application/json", origin: base, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
    const data = await response.json(); assert.ok(response.ok, path + ": " + data.error);
    return { data, cookie: response.headers.get("set-cookie")?.split(";")[0] };
  };
  const { data: { account }, cookie } = await send("register", { email: "owner@school.example", password: "correct horse battery" });
  await addUser(pg, account.id, account.email ?? "owner@school.example");
  const post = async (path, body = {}) => (await send(path, body, cookie)).data;
  school = (await post("schools", { name: "Ọ̀ṣun \"Unity\" College \\ 'A'", slug: "copy-school" })).school.id;
  const at = "schools/" + school + "/", { session } = await post(at + "sessions", { name: "2026/2027" }), { term } = await post(at + "terms", { sessionId: session.id, number: 1 });
  await post(at + "terms/" + term.id + "/current");
  const { class: klass } = await post(at + "classes", { name: "SS1 Gold", level: "SS1" }), { subject } = await post(at + "subjects", { name: "Biology" });
  await post(at + "classes/" + klass.id + "/subjects", { subjects: [{ subjectId: subject.id, teacherId: account.id }] });
  const { students } = await post(at + "students", { students: ["Ada Obi", "Bola Ade"].map((fullName, i) => ({ admissionNo: "C/" + i, fullName, classId: klass.id })) });
  const { components } = await post(at + "assessment", { components: [{ name: "Exam", maxScore: 100 }] });
  await post(at + "scores", { classId: klass.id, subjectId: subject.id, entries: students.map((s, i) => ({ studentId: s.id, componentId: components[0].id, score: 61.5 + i })) });
  await post(at + "result-locks", { classId: klass.id, termId: term.id, status: "published" }); // from here a rule refuses new scores
  await post(at + "fees", { name: "Tuition", amount: "50000" });
  await post(at + "invoices", { classId: klass.id });
  await post(at + "admissions", { isOpen: true, levels: ["SS1"] });
  const { code } = (await send("admissions/copy-school", { fullName: "Kemi Lawal", dateOfBirth: "2014-05-01", level: "SS1", guardianName: "Mrs Lawal", guardianEmail: "lawal@example.com", guardianPhone: "08030000000", relationship: "mother", consent: true })).data;
  await send("applications/documents", { code, name: "certificate.pdf", data: Buffer.concat([Buffer.from("%PDF-1.4 "), Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 256))]).toString("base64") });
  await pg.exec("RESET ROLE");
  await pg.query("UPDATE gradepath.users SET salt = $1", ["line\nbreak\r\u2028\u2029\ttab \u{1F393} \"quote\" {}"]);
  await pg.exec("SELECT nextval('gradepath.billing_number_seq'); SELECT nextval('gradepath.billing_number_seq')");
  file = join(dir, "good.gpbackup");
  await writeCopy(file, exportLines(db, { now: 1000 }), publicKey);
});
after(async () => { await new Promise(done => server.close(done)); for (const one of empty) await one.close(); await rm(dir, { recursive: true, force: true }); });

test("every row comes back into an empty database, with its links, rules and counters", async () => {
  const back = blank(), done = await restoreCopy(back, await openCopy(file, { privateKey }));
  assert.deepEqual([done.takenAt, done.accounts], [1000, 1]);
  const tables = (await db.query("SELECT tablename AS t FROM pg_tables WHERE schemaname = 'gradepath' ORDER BY 1")).map(row => row.t);
  let filled = 0;
  for (const t of tables) {
    const all = "SELECT x::text AS x FROM gradepath." + t + " x ORDER BY 1", rows = await db.query(all);
    assert.deepEqual(await back.query(all), rows, t);
    if (rows.length) filled++;
  }
  assert.ok(filled >= 20, "the school fills many tables: " + filled);
  assert.equal(done.tables, tables.length);
  const shape = `SELECT (SELECT count(*) FROM pg_constraint WHERE connamespace = 'gradepath'::regnamespace AND convalidated)::int AS links, (SELECT count(*) FROM pg_policies WHERE schemaname = 'gradepath')::int AS rules,
    (SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid WHERE c.relnamespace = 'gradepath'::regnamespace AND NOT t.tgisinternal AND t.tgenabled = 'O')::int AS guards`;
  assert.deepEqual(await back.query(shape), await db.query(shape));
  await assert.rejects(back.query("DELETE FROM gradepath.scores"), /./, "the guard on published results is on again");
  assert.equal(Number((await back.query("SELECT nextval('gradepath.billing_number_seq') AS n"))[0].n), Number((await db.query("SELECT nextval('gradepath.billing_number_seq') AS n"))[0].n), "receipt numbers go on from where they were");
  await assert.rejects(restoreCopy(back, await openCopy(file, { privateKey })), /already has GradePath accounts/);
  await back.exec("SET ROLE gradepath_app");
  assert.equal((await back.query("SELECT * FROM gradepath.students")).length, 0, "schools stay apart");
});

test("only the right key opens a copy, and nothing in it can be read or changed", async () => {
  const bytes = await readFile(file), other = join(dir, "other.gpbackup");
  for (const secret of ["Ada Obi", "owner@school.example", "gradepath"]) assert.equal(bytes.includes(secret), false, secret);
  await assert.rejects(openCopy(file, { privateKey: newKeys().privateKey }), /isn't the private key/);
  for (const at of [bytes.length - 1, bytes.length >> 1, 540]) {
    const changed = Buffer.from(bytes); changed[at] ^= 1; await writeFile(other, changed);
    await assert.rejects(openCopy(other, { privateKey }), /can't be opened/, "byte " + at);
  }
  await writeFile(other, bytes.subarray(0, bytes.length - 100)); await assert.rejects(openCopy(other, { privateKey }), /changed or damaged/);
  await writeFile(other, bytes.subarray(0, 100)); await assert.rejects(openCopy(other, { privateKey }), /incomplete/);
  await writeFile(other, "not a copy, whatever its name says"); await assert.rejects(openCopy(other, { privateKey }), /isn't a GradePath database copy/);
  await assert.rejects(writeCopy(file, exportLines(db), publicKey), /EEXIST/, "a copy is never written over");
});

test("the read-only account makes a full copy and can't change anything; the site's own account is refused", async () => {
  await pg.exec((await readFile(new URL("../ops/backup/backup-role.sql", import.meta.url), "utf8")));
  try {
    await pg.exec("SET ROLE gradepath_backup");
    let last; for await (const line of exportLines(db)) last = line;
    assert.deepEqual([last.end.students.rows, last.end.users.rows], [2, 1]);
    await assert.rejects(pg.query("DELETE FROM gradepath.students"), /permission denied/);
    await pg.exec("SET ROLE gradepath_app");
    await assert.rejects(async () => { for await (const line of exportLines(db)) void line; }, /can't read every row/);
  } finally { await pg.exec("RESET ROLE"); }
});

test("a copy from an older database goes back at that version", async () => {
  const old = new PGlite(); empty.push(old);
  await migratePostgres(runner(old), { upTo: 3 }); await addUser(old, "early");
  const path = join(dir, "old.gpbackup"); await writeCopy(path, exportLines(link(old)), publicKey);
  const back = blank(), done = await restoreCopy(back, await openCopy(path, { privateKey }));
  assert.deepEqual([done.version, done.accounts], [3, 1]);
  assert.ok((await migratePostgres(back)).length > 20, "and can be brought up to date");
});

test("a copy that doesn't fit is refused and nothing of it is kept", async () => {
  const good = []; for await (const line of exportLines(db)) good.push(line);
  const from = change => { const lines = structuredClone(good); change(lines); return async function* () { yield* lines; }; };
  const users = lines => lines.findIndex(line => line.table === "users"), refuse = async (change, why) => {
    const back = blank(); await assert.rejects(restoreCopy(back, from(change)), why);
    assert.equal((await back.query("SELECT 1 FROM gradepath.users")).length, 0);
  };
  await refuse(lines => lines.splice(users(lines) + 1, 1), /users has 1 rows, but 0/);
  await refuse(lines => { lines.find(line => line.table === "users").columns[0].name = "renamed"; }, /doesn't match GradePath's migrations/);
  await assert.rejects(restoreCopy(blank(), from(lines => { lines[0].version = 999; })), /doesn't have/);
  await pg.exec("CREATE SCHEMA extra; CREATE TABLE extra.t(id int)");
  await assert.rejects(async () => { for await (const line of exportLines(db)) void line; }, /outside gradepath/);
  await pg.exec("DROP SCHEMA extra CASCADE");
});

test("the command makes keys once, checks a copy, and says plainly what went wrong", async () => {
  const run = (...args) => { const { status, stdout, stderr } = spawnSync(process.execPath, ["scripts/backup.mjs", ...args], { cwd: fileURLToPath(new URL("..", import.meta.url)), encoding: "utf8", env: { ...process.env, BACKUP_DATABASE_URL: "", GRADEPATH_BACKUP_PUBLIC_KEY: "" } }); return { status, said: stdout + stderr }; };
  const keys = join(dir, "keys"), secret = join(dir, "private.pem"); await writeFile(secret, privateKey);
  assert.equal(run("key", "--out", keys).status, 0);
  assert.deepEqual((await readdir(keys)).sort(), ["gradepath-backup-private.pem", "gradepath-backup-public.pem"]);
  assert.equal(run("key", "--out", keys).status, 1, "a second run can't replace the key");
  assert.match(run("key", "--out", "keys").said, /outside the code/);
  const good = run("check", file, "--key", secret); assert.equal(good.status, 0, good.said); assert.match(good.said, /The copy is good: 1 accounts/);
  const wrong = run("check", file, "--key", join(keys, "gradepath-backup-private.pem")); assert.equal(wrong.status, 1); assert.match(wrong.said, /isn't the private key/);
  assert.match(run("save", "--out", dir).said, /Set BACKUP_DATABASE_URL/);
});

test("the daily call sends reminders only with its secret, also through the gateway", async () => {
  const { forward } = await import("../api/gateway.mjs"), secret = "s".repeat(40), app = async env => {
    const config = settings(env); config.database = ":memory:"; const made = createApp(config, undefined, { tenancy: createTenancy((await migratedDatabase()).db) });
    await new Promise(done => made.server.listen(0, "127.0.0.1", done));
    const get = async authorization => { const r = await fetch("http://127.0.0.1:" + made.server.address().port + "/api/jobs/daily", { headers: authorization ? { authorization } : {} }); return { status: r.status, data: await r.json() }; };
    return { get, stop: () => new Promise(done => made.server.close(done)) };
  };
  const on = await app({ CRON_SECRET: secret }), off = await app({});
  try {
    assert.deepEqual(await on.get("Bearer " + secret), { status: 200, data: { reminders: 0, approvals: 0 } });
    for (const wrong of [undefined, "Bearer nope", "Bearer ", secret]) assert.equal((await on.get(wrong)).status, 404);
    for (const any of [undefined, "Bearer ", "Bearer " + secret]) assert.equal((await off.get(any)).status, 404, "without a secret the address doesn't exist");
  } finally { await on.stop(); await off.stop(); }
  assert.throws(() => settings({ CRON_SECRET: "short" }), /32 random characters/);
  const seen = []; await forward(new Request("https://site.example/?service=jobs/daily", { headers: { authorization: "Bearer x" } }), { GRADEPATH_BACKEND_ORIGIN: "https://api.example" }, async (url, options) => { seen.push(url.pathname, options.headers.get("authorization")); return new Response("{}"); });
  assert.deepEqual(seen, ["/api/jobs/daily", "Bearer x"]);
  const { crons } = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8")); assert.deepEqual(crons.map(c => c.path), ["/api/jobs/daily"]);
});
