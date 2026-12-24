// Phase 4: the separate Super Admin app. Its own sign-in, second factor and session; no school role gets in;
// each staff level opens only its part; and the database keeps schools, tickets and staff safe from direct SQL.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";
import { createTenancy } from "../server/tenancy.mjs";
import { createDatabase, hashPassword } from "../server/store.mjs";
import { ADMIN_FILES, ADMIN_HEADERS, LEVELS, adminSettings, createAdminApp } from "../server/admin-app.mjs";
import { base32, createVault, stepOf, totp } from "../server/admin-auth.mjs";
import { migratedDatabase, addUser } from "./helpers/pglite.mjs";

const PASSWORD = "correct horse battery", SETUP = "first-setup-code-0001", HOUR = 3_600_000;
const unbase32 = text => { let bits = ""; for (const c of text) bits += "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0"); return Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2))); };
let clock = Date.now(), pg, db, admin, adminBase, site, siteBase, siteTenancy, users = {};
const at = () => clock;

async function listen(server) { await new Promise(resolve => server.listen(0, "127.0.0.1", resolve)); return "http://127.0.0.1:" + server.address().port; }
let visitorIp = 0; // each call comes from its own address, so only the limits a test is about can stop it
async function call(base, path, { method = "GET", body, cookie, origin = base } = {}) {
  const r = await fetch(base + path, { method, headers: { "x-gradepath-client-ip": "10.0." + (++visitorIp >> 8) + "." + (visitorIp & 255), ...(body ? { "content-type": "application/json" } : {}), ...(method === "GET" ? {} : { origin }), ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  return { status: r.status, data: text ? JSON.parse(text) : {}, cookie: r.headers.get("set-cookie")?.split(";")[0], raw: r.headers.get("set-cookie") || "", headers: r.headers };
}
const office = (path, who, body, method = body ? "POST" : "GET") => call(adminBase, "/api/" + path, { method, body, cookie: who?.cookie });
const portal = (path, who, body, method = body ? "POST" : "GET") => call(siteBase, "/api/" + path, { method, body, cookie: who?.cookie });
const owner = async (sql, params = []) => { await pg.exec("RESET ROLE"); try { return (await pg.query(sql, params)).rows; } finally { await pg.exec("SET ROLE gradepath_app"); } };
/* Each code works once, so every use moves the clock on to the next 30 seconds. */
const code = person => { clock += 31_000; return totp(person.secret, Math.floor(clock / 30_000)); };
async function enrol(email, setup) {
  const first = await office("login", null, { email, password: PASSWORD, setup });
  assert.equal(first.status, 200, JSON.stringify(first.data)); assert.equal(first.data.stage, "setup");
  const person = { email, id: users[email].id, secret: unbase32(first.data.secret) };
  const done = await call(adminBase, "/api/setup", { method: "POST", cookie: first.cookie, body: { code: code(person) } });
  assert.equal(done.status, 200, JSON.stringify(done.data));
  return Object.assign(person, { cookie: done.cookie, recovery: done.data.recoveryCodes });
}
const confirmAgain = person => office("confirm", person, { password: PASSWORD, code: code(person) });

let boss, helper, money, second;
/* Skips the route's own check, to prove the one next to the data. */
const addStaffAs = person => admin.auth.staff.add({ id: person.id }, { email: "owner@school.example", level: "super" });
before(async () => {
  const database = await migratedDatabase({ approval: true }); ({ pg, db } = database);
  const { hash, salt } = await hashPassword(PASSWORD);
  // The student site keeps its accounts in SQLite here, so each person exists in both.
  const config = settings({}); config.database = ":memory:"; config.trustProxy = true;
  siteTenancy = createTenancy(db, { now: at });
  const made = createApp(config, undefined, { tenancy: siteTenancy }); site = made.server; siteBase = await listen(site);
  for (const email of ["boss@gp.example", "helper@gp.example", "money@gp.example", "second@gp.example", "owner@school.example", "other@school.example", "teacher@school.example", "parent@home.example", "pupil@home.example"]) {
    const s = await call(siteBase, "/api/register", { method: "POST", body: { email, password: PASSWORD } });
    assert.equal(s.status, 201 - (s.status === 200 ? 1 : 0)); users[email] = { id: s.data.account.id, cookie: s.cookie, email };
    await addUser(pg, s.data.account.id, email);
    await owner("UPDATE gradepath.users SET password_hash = $2, salt = $3 WHERE id = $1", [s.data.account.id, hash, salt]);
  }
  await owner("INSERT INTO gradepath.platform_staff(user_id, level, created_at, updated_at) VALUES ($1, 'super', 0, 0)", [users["boss@gp.example"].id]);
  const adminConfig = { ...adminSettings({ GRADEPATH_ADMIN_KEY: randomBytes(32).toString("base64url"), GRADEPATH_ADMIN_SETUP_CODE: SETUP, TRUST_PROXY: "true" }) };
  admin = createAdminApp(adminConfig, { database: db, core: createDatabase(":memory:"), now: at }); adminBase = await listen(admin.server);
});
after(() => Promise.all([site, admin?.server].map(s => s && new Promise(resolve => { s.closeAllConnections(); s.close(resolve); }))));

test("authenticator codes match the published test values, and a stored secret opens only for its owner", () => {
  const secret = Buffer.from("12345678901234567890");
  assert.equal(totp(secret, Math.floor(59 / 30)), "287082"); assert.equal(totp(secret, Math.floor(1111111109 / 30)), "081804"); assert.equal(totp(secret, Math.floor(20000000000 / 30)), "353130");
  assert.equal(base32(secret), "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  assert.equal(stepOf(secret, "287082", 59_000 + 30_000), 1); assert.equal(stepOf(secret, "287082", 59_000 + 90_000), 0);
  const vault = createVault(randomBytes(32).toString("base64url")), sealed = vault.seal(secret, "u1");
  assert.ok(vault.open(sealed, "u1").equals(secret)); assert.throws(() => vault.open(sealed, "u2"));
  assert.throws(() => createVault("short"), /GRADEPATH_ADMIN_KEY/);
  assert.throws(() => adminSettings({ PUBLIC_URL: "https://a.example", GRADEPATH_ADMIN_URL: "https://a.example" }), /own address/);
});

test("the first Super Admin needs the server's setup code; a password alone never gets in", async () => {
  const email = "boss@gp.example";
  assert.equal((await office("login", null, { email, password: PASSWORD })).status, 401);
  assert.equal((await office("login", null, { email, password: PASSWORD, setup: "wrong-setup-code-9999" })).status, 401);
  assert.equal((await office("login", null, { email, password: "not the password", setup: SETUP })).status, 401);
  assert.equal((await office("login", null, { email: "owner@school.example", password: PASSWORD, setup: SETUP })).status, 401, "a school owner can't use the setup code");
  const half = await office("login", null, { email, password: PASSWORD, setup: SETUP });
  assert.equal((await office("overview", half)).status, 401, "a half-finished setup opens nothing");
  boss = await enrol(email, SETUP);
  assert.equal(boss.recovery.length, 8);
  assert.equal((await office("overview", boss)).status, 200);
  assert.equal((await office("login", null, { email, password: PASSWORD, setup: SETUP })).status, 401, "the setup code is dead once someone has a second factor");
  const [stored] = await owner("SELECT totp_secret FROM gradepath.platform_staff WHERE user_id = $1", [boss.id]);
  assert.ok(!stored.totp_secret.includes(base32(boss.secret)));
});

test("codes and recovery codes work once, the cookie is strict, and other sites are refused", async () => {
  const now = code(boss), input = { email: boss.email, password: PASSWORD, code: now };
  const first = await office("login", null, input);
  assert.equal(first.status, 200); assert.match(first.raw, /HttpOnly; SameSite=Strict/);
  assert.equal((await office("login", null, input)).status, 401, "the same code again");
  assert.equal((await office("login", null, { ...input, code: boss.recovery[0] })).status, 200);
  assert.equal((await office("login", null, { ...input, code: boss.recovery[0] })).status, 401);
  assert.equal((await call(adminBase, "/api/login", { method: "POST", body: input, origin: "https://evil.example" })).status, 403);
  assert.equal((await call(adminBase, "/api/users/" + boss.id + "/sign-out", { method: "POST", body: {}, cookie: boss.cookie, origin: siteBase })).status, 403, "the student site can't act here");
  await office("logout", first, {}); assert.equal((await office("overview", first)).status, 401);
});

test("no student-site session or school role reaches any Super Admin route", async () => {
  const people = users, school = (await portal("schools", people["owner@school.example"], { name: "Unity College", slug: "unity", phone: "08030000000", place: "Ibadan", about: "Secondary school" })).data.school;
  assert.equal(school.status, "pending");
  assert.equal((await office("schools/" + school.id + "/decision", boss, { decision: "approve" })).status, 200);
  for (const [who, role] of [["teacher", "teacher"], ["parent", "parent"], ["pupil", "student"]]) await owner("INSERT INTO gradepath.school_memberships(school_id, user_id, role, created_at, updated_at) VALUES ($1, $2, $3, 0, 0)", [school.id, people[Object.keys(people).find(e => e.startsWith(who))].id, role]);
  users.school = school;
  const routes = Object.keys(admin.ROUTES); assert.ok(routes.length > 30);
  for (const email of ["owner@school.example", "teacher@school.example", "parent@home.example", "pupil@home.example"]) {
    const { cookie } = people[email], token = cookie.split("=")[1];
    for (const route of routes) {
      const [method, path] = route.split(" "), url = "/api/" + path.replace(":id", "x1");
      for (const sent of [undefined, cookie, "gp_admin=" + token, "__Host-gp_admin=" + token]) assert.equal((await call(adminBase, url, { method, body: method === "GET" ? undefined : {}, cookie: sent })).status, 401, email + " " + route);
    }
    assert.equal((await office("login", null, { email, password: PASSWORD, code: "123456" })).status, 401);
    // The student site has no Super Admin routes at all, and Super Admin sessions mean nothing there.
    for (const [path, method] of [["platform/schools", "GET"], ["platform/plans", "GET"], ["platform/centres", "GET"], ["platform/revenue", "GET"], ["platform/schools/x1/status", "POST"], ["admin/allowance", "PUT"]]) assert.equal((await portal(path, { cookie }, method === "GET" ? undefined : {}, method)).status, 404);
  }
  assert.equal((await portal("schools", { cookie: "gradepath_session=" + boss.cookie.split("=")[1] })).status, 401);
  for (const file of ["/server.mjs", "/server/admin-app.mjs", "/.env", "/index.html", "/../package.json"]) assert.equal((await fetch(adminBase + file)).status, 404);
});

test("staff levels open only their own part, and sensitive actions ask for the password and code again", async () => {
  clock += 16 * 60_000; // past the 15 minutes a sign-in counts as confirmed
  const refused = await office("staff", boss, { email: "helper@gp.example", level: "support" });
  assert.equal(refused.status, 403); assert.equal(refused.data.confirm, true);
  assert.equal((await office("confirm", boss, { password: "wrong password!", code: code(boss) })).status, 400);
  assert.equal((await office("confirm", boss, { password: PASSWORD, code: "000000" })).status, 400);
  assert.equal((await confirmAgain(boss)).status, 200);
  const add = async (email, level) => { const r = await office("staff", boss, { email, level }); assert.equal(r.status, 200, JSON.stringify(r.data)); return enrol(email, r.data.setupCode); };
  helper = await add("helper@gp.example", "support"); money = await add("money@gp.example", "billing"); second = await add("second@gp.example", "super");
  assert.equal((await office("staff", boss, { email: "nobody@gp.example", level: "support" })).status, 404);
  for (const [person, level] of [[helper, "support"], [money, "billing"]]) for (const [route, [part, , sensitive]] of Object.entries(admin.ROUTES)) {
    const [method, path] = route.split(" ");
    const r = await office(path.replace(":id", "none"), person, method === "GET" ? undefined : {}, method);
    if (LEVELS[level].includes(part)) assert.ok(r.status !== 401 && (r.status !== 403 || (sensitive && r.data.confirm)), level + " should open " + route + ": " + r.status + " " + r.data.error);
    else assert.equal(r.status, 403, level + " must not open " + route);
  }
});

test("nobody changes their own level, and the last Super Admin stays, even by direct SQL", async () => {
  assert.equal((await office("staff/" + boss.id, boss, { level: "support" })).status, 400);
  const platform = (userId, sql) => pg.transaction(async tx => { await tx.query("SELECT set_config('app.platform', 'on', true), set_config('app.user_id', $1, true)", [userId]); return tx.query(sql); });
  await assert.rejects(platform(boss.id, "UPDATE gradepath.platform_staff SET level = 'support' WHERE user_id = '" + boss.id + "'"), /own level/);
  assert.equal((await office("staff/" + second.id, boss, { action: "remove" })).status, 200);
  assert.equal((await office("overview", second)).status, 401, "removing someone ends their session at once");
  await assert.rejects(platform("", "UPDATE gradepath.platform_staff SET status = 'removed' WHERE user_id = '" + boss.id + "'"), /last Super Admin/);
  await assert.rejects(platform("", "DELETE FROM gradepath.platform_staff"), /permission denied/);
  await assert.rejects(owner("DELETE FROM gradepath.users WHERE id = $1", [boss.id]), /last Super Admin/);
  await assert.rejects(addStaffAs(helper), /Only a Super Admin/);
  // Outside the platform context the app role sees nothing here and can't add itself.
  for (const table of ["platform_staff", "platform_sessions", "platform_recovery_codes"]) assert.equal((await pg.query("SELECT count(*)::int AS n FROM gradepath." + table)).rows[0].n, 0);
  await assert.rejects(pg.query("INSERT INTO gradepath.platform_staff(user_id, level, created_at, updated_at) VALUES ($1, 'super', 0, 0)", [users["owner@school.example"].id]), /row-level security/);
});

test("sessions end after 30 idle minutes, and after 8 hours whatever happens", async () => {
  const login = async () => (await office("login", null, { email: helper.email, password: PASSWORD, code: code(helper) }));
  let s = await login(); clock += 29 * 60_000; assert.equal((await office("overview", s)).status, 200);
  clock += 31 * 60_000; assert.equal((await office("overview", s)).status, 401);
  s = await login(); const until = clock + 8 * HOUR;
  while (clock + 25 * 60_000 < until) { clock += 25 * 60_000; assert.equal((await office("me", s)).data.me?.level, "support"); }
  clock = until + 1000; assert.equal((await office("overview", s)).status, 401);
  for (const p of [boss, helper, money]) p.cookie = (await office("login", null, { email: p.email, password: PASSWORD, code: code(p) })).cookie;
});

test("a new school waits, can't be opened by its owner even by direct SQL, and can be corrected and sent again", async () => {
  const person = users["other@school.example"], made = (await portal("schools", person, { name: "Hope Academy", slug: "hope" })).data.school;
  assert.equal(made.status, "pending");
  assert.ok((await portal("schools/" + made.id + "/overview", person)).status >= 400, "a waiting school can't be used");
  const asOwner = sql => pg.transaction(async tx => { await tx.query("SELECT set_config('app.user_id', $1, true), set_config('app.school_id', $2, true)", [person.id, made.id]); return tx.query(sql); });
  await assert.rejects(asOwner("UPDATE gradepath.schools SET status = 'active'"), /Only GradePath/);
  await assert.rejects(asOwner("UPDATE gradepath.schools SET review_note = 'fine'"), /Only GradePath/);
  assert.equal((await office("schools/" + made.id + "/decision", helper, { decision: "reject" })).status, 400, "a refusal needs a reason");
  assert.equal((await office("schools/" + made.id + "/decision", helper, { decision: "reject", note: "Add a phone number" })).status, 200);
  assert.equal((await portal("schools", person)).data.schools[0].reviewNote, "Add a phone number");
  assert.equal((await portal("schools/" + made.id + "/reapply", users["owner@school.example"], { name: "Taken over" })).status, 409);
  assert.equal((await portal("schools/" + made.id + "/reapply", person, { name: "Hope Academy", phone: "call me" })).status, 400);
  assert.equal((await portal("schools/" + made.id + "/reapply", person, { name: "Hope Academy", phone: "0803 111 2222", place: "Osogbo" })).data.school.status, "pending");
  const waiting = (await office("schools?status=pending", helper)).data; assert.deepEqual(waiting.schools.map(s => [s.name, s.place]), [["Hope Academy", "Osogbo"]]);
  assert.equal((await office("schools/" + made.id + "/decision", money, { decision: "approve" })).status, 403);
  assert.equal((await office("schools/" + made.id + "/decision", helper, { decision: "approve" })).status, 200);
  assert.equal((await office("schools/" + made.id + "/decision", helper, { decision: "approve" })).status, 409);
  assert.equal((await portal("schools/" + made.id + "/overview", person)).status, 200);
  // With checking switched off, a school opens at once.
  assert.equal((await office("settings", boss, { key: "schools.approval", on: false })).status, 200);
  assert.equal((await portal("schools", person, { name: "Quick School", slug: "quick" })).data.school.status, "active");
  assert.equal((await office("settings", boss, { key: "schools.approval", on: true })).status, 200);
});

test("one person checks a new school at a time; others can take over, and its owner sees only that it's being checked", async () => {
  const person = users["teacher@school.example"], made = (await portal("schools", person, { name: "Review College", slug: "review" })).data.school, at = "schools/" + made.id;
  const review = (who, step) => office(at + "/review", who, { step }), decide = (who, body) => office(at + "/decision", who, body), seen = async who => (await office(at, who)).data.school;
  assert.equal((await review(money, "start")).status, 403, "the Billing level can't review");
  assert.equal((await office(at + "/review", person, { step: "start" })).status, 401);
  assert.equal((await review(helper, "finish")).status, 400); assert.equal((await office("schools/made-up/review", helper, { step: "start" })).status, 404);
  assert.equal((await review(helper, "put_back")).status, 409, "nothing to put back yet");
  const both = await Promise.all([review(helper, "start"), review(boss, "start")]); assert.deepEqual(both.map(r => r.status).sort(), [200, 409], "two people starting together: one wins");
  const [first, other] = both[0].status === 200 ? [helper, boss] : [boss, helper];
  assert.equal((await review(first, "start")).status, 200, "starting twice changes nothing");
  assert.deepEqual([(await seen(first)).review.mine, (await seen(other)).review.mine, (await seen(other)).review.by], [true, false, first.email]);
  assert.deepEqual((await office("schools?status=reviewing", other)).data.schools.map(s => [s.name, s.checker]), [["Review College", first.email]]);
  assert.deepEqual([(await office("overview", first)).data, (await office("overview", other)).data].map(o => [o.waiting, o.reviewing, o.mine]), [[0, 1, 1], [0, 1, 0]]);
  // Its owner sees that it's being checked, never by whom, and can't move it on, even by direct SQL.
  const own = (await portal("schools", person)).data; assert.equal(own.schools.find(s => s.id === made.id).status, "reviewing"); assert.ok(!JSON.stringify(own).includes(first.email) && !JSON.stringify(own).includes(first.id));
  assert.ok((await portal(at + "/overview", person)).status >= 400, "a school under review can't be used"); assert.equal((await portal(at + "/reapply", person, { name: "Renamed" })).status, 409);
  const asOwner = sql => pg.transaction(async tx => { await tx.query("SELECT set_config('app.user_id', $1, true), set_config('app.school_id', $2, true)", [person.id, made.id]); return tx.query(sql); });
  for (const set of ["status = 'active', checking_by = NULL, checking_at = NULL", "status = 'pending', checking_by = NULL, checking_at = NULL", "checking_at = 5", "checking_by = '" + person.id + "'"]) await assert.rejects(asOwner("UPDATE gradepath.schools SET " + set), /Only GradePath/, set);
  // Nobody else decides behind the checker's back.
  for (const body of [{ decision: "approve" }, { decision: "reject", note: "Not yet" }]) { const r = await decide(other, body); assert.equal(r.status, 409); assert.ok(r.data.error.includes(first.email)); }
  assert.equal((await review(other, "put_back")).status, 409); assert.equal((await office(at + "/status", boss, { status: "suspended", reason: "x" })).status, 409);
  assert.equal((await review(other, "take_over")).status, 200); assert.equal((await decide(first, { decision: "approve" })).status, 409, "the first person no longer holds it");
  assert.equal((await review(other, "put_back")).status, 200); assert.equal((await seen(other)).status, "pending"); assert.equal((await seen(other)).review, null);
  // If the checker's account is deleted, the school isn't stuck.
  assert.equal((await review(first, "start")).status, 200); await owner("UPDATE gradepath.schools SET checking_by = NULL WHERE id = $1", [made.id]);
  assert.deepEqual((await seen(other)).review.by, ""); assert.equal((await review(other, "start")).status, 200);
  assert.equal((await decide(other, { decision: "reject", note: "Add a phone number" })).status, 200);
  const [row] = await owner("SELECT status, checking_by, checking_at, reviewed_by FROM gradepath.schools WHERE id = $1", [made.id]); assert.deepEqual(row, { status: "rejected", checking_by: null, checking_at: null, reviewed_by: other.id });
  assert.equal((await review(other, "start")).status, 409, "a refused school isn't waiting");
  assert.equal((await portal(at + "/reapply", person, { name: "Review College", phone: "0803 111 2222" })).data.school.status, "pending");
  assert.equal((await review(first, "start")).status, 200); assert.equal((await decide(first, { decision: "approve" })).status, 200); assert.equal((await portal(at + "/overview", person)).status, 200);
  // The school's own log says GradePath did it; GradePath's log says who.
  const log = await portal(at + "/activity", person); assert.equal(log.status, 200, JSON.stringify(log.data));
  const ours = log.data.entries.filter(e => /^school\.(review|approve|refuse)/.test(e.action)); assert.equal(ours.length, 8); assert.ok(ours.every(e => e.actor === "GradePath")); assert.ok(!JSON.stringify(log.data).includes("@gp.example"));
  assert.ok((await office("activity?area=school", boss)).data.entries.some(e => e.action === "school.review_taken" && e.by === other.email));
});

test("plans and per-school choices decide which modules a school has; JAMB practice never depends on them", async () => {
  const school = users.school, who = users["owner@school.example"], off = async () => (await portal("schools/" + school.id + "/overview", who)).data.modulesOff;
  assert.ok(!(await off()).includes("finance"));
  const plans = (await office("plans", money)).data, free = plans.plans.find(p => p.category === "school" && p.interval === "free");
  assert.equal((await office("plans/" + free.code + "/modules", money, { modulesOff: ["finance", "timetable"] })).status, 200);
  assert.ok((await off()).includes("finance"), "the free plan leaves finance out now");
  const refused = await portal("schools/" + school.id + "/invoices", who); assert.equal(refused.status, 403); assert.match(refused.data.error, /GradePath plan/);
  assert.equal((await portal("schools/" + school.id + "/modules/finance", who, { enabled: true })).status < 500, true); assert.ok((await off()).includes("finance"), "the school can't switch on what its plan leaves out");
  assert.equal((await office("schools/" + school.id + "/modules", money, { module: "finance", allowed: true })).status, 200);
  assert.ok(!(await off()).includes("finance")); assert.ok((await off()).includes("timetable"));
  await assert.rejects(pg.transaction(async tx => { await tx.query("SELECT set_config('app.user_id', $1, true), set_config('app.school_id', $2, true)", [who.id, school.id]); return tx.query("INSERT INTO gradepath.school_entitlements(school_id, module, allowed, updated_at) VALUES ($1, 'timetable', true, 0)", [school.id]); }), /row-level security/);
  assert.equal((await office("plans/" + free.code + "/modules", money, { modulesOff: ["jamb"] })).status, 400, "JAMB isn't a module a plan can leave out");
  assert.equal((await office("plans/" + free.code + "/modules", money, { modulesOff: [] })).status, 200);
  assert.ok(!(await off()).includes("timetable"));
});

test("a ticket is seen by its author and GradePath's staff only, and internal notes never leave", async () => {
  const pupil = users["pupil@home.example"], other = users["other@school.example"];
  const { ticket } = (await portal("support", pupil, { topic: "practice", subject: "My score is missing", message: "I finished a test." })).data;
  assert.match(ticket.number, /^GP-\d{5}$/);
  assert.equal((await portal("support", pupil, { topic: "school", subject: "About a school", message: "Hello there", schoolId: "not-mine" })).status, 403);
  assert.equal((await portal("support/" + ticket.id, other)).status, 404); assert.equal((await portal("support/" + ticket.id, other, { message: "Let me in" })).status, 404);
  assert.equal((await office("tickets", money)).status, 403);
  assert.equal((await office("tickets/" + ticket.id, helper, { message: "Looks like a sync fault", internal: true })).status, 200);
  assert.equal((await office("tickets/" + ticket.id, helper, { message: "Please open Practice again.", assignedTo: helper.id })).data.status, "answered");
  const seen = (await portal("support/" + ticket.id, pupil)).data; assert.deepEqual(seen.messages.map(m => [m.staff, m.body]), [[false, "I finished a test."], [true, "Please open Practice again."]]); assert.equal(seen.ticket.status, "answered");
  const direct = (sql, params = []) => pg.transaction(async tx => { await tx.query("SELECT set_config('app.user_id', $1, true)", [pupil.id]); return tx.query(sql, params); });
  assert.equal((await direct("SELECT count(*)::int AS n FROM gradepath.support_messages WHERE internal")).rows[0].n, 0);
  await assert.rejects(direct("INSERT INTO gradepath.support_messages(id, ticket_id, author_id, from_staff, body, at) VALUES ('fake', $1, $2, true, 'From GradePath', 0)", [ticket.id, pupil.id]), /row-level security/);
  await assert.rejects(direct("UPDATE gradepath.support_tickets SET priority = 'urgent'"), /permission denied/);
  assert.equal((await portal("support/" + ticket.id, pupil, { message: "It works, thanks" })).data.ticket.status, "open");
  assert.equal((await office("tickets?status=open", helper)).data.tickets[0].number, ticket.number);
  assert.equal((await portal("support/" + ticket.id, pupil, { close: true })).data.ticket.status, "closed");
});

test("accounts can be suspended and signed out, with a reason, and staff are protected", async () => {
  const pupil = users["pupil@home.example"], id = pupil.id;
  assert.equal((await office("users/" + id + "/suspend", helper, { suspended: true })).status, 400);
  assert.equal((await office("users/" + boss.id + "/suspend", helper, { suspended: true, reason: "because" })).status, 409);
  assert.equal((await office("users/" + id + "/suspend", helper, { suspended: true, reason: "Shared answers" })).data.suspended, true);
  assert.deepEqual((await office("users?status=suspended", helper)).data.users.map(u => u.email), [pupil.email]);
  assert.equal((await office("users/" + id + "/reset", helper, {})).status, 503, "no email is set up, and it says so");
  assert.equal((await office("users/" + id + "/suspend", helper, { suspended: false })).data.suspended, false);
  // The student site refuses a suspended account at sign-in and drops its sessions (its own store here is SQLite).
  const database = createDatabase(":memory:"), app = createApp({ ...settings({}), database: ":memory:" }), base = await listen(app.server);
  try {
    const made = await call(base, "/api/register", { method: "POST", body: { email: "s@example.com", password: PASSWORD } });
    await app.db.prepare("UPDATE users SET suspended_at=1, suspend_reason='Shared answers' WHERE email='s@example.com'").run();
    assert.equal((await call(base, "/api/status", { cookie: made.cookie })).data.account, null);
    const again = await call(base, "/api/login", { method: "POST", body: { email: "s@example.com", password: PASSWORD } }); assert.equal(again.status, 403); assert.match(again.data.error, /Shared answers/);
  } finally { database.close?.(); app.server.closeAllConnections(); await new Promise(resolve => app.server.close(resolve)); }
});

test("announcements reach the right people while they run, and settings close sign-ups and support", async () => {
  const visitor = async cookie => (await portal("announcements", { cookie })).data.announcements.map(a => a.title), day = 24 * HOUR;
  assert.equal((await office("announcements", helper, { title: "Maintenance tonight", body: "From 10 pm.", audience: "everyone", endsAt: clock + day })).status, 200);
  const staffOnly = (await office("announcements", helper, { title: "For schools", body: "New term guide.", audience: "schools", startsAt: clock - 1000, endsAt: clock + day })).data.id;
  assert.equal((await office("announcements", helper, { title: "Too late", body: "x", endsAt: clock - 1 })).status, 400);
  // The student site reads the real time, so move these to now.
  await owner("UPDATE gradepath.platform_announcements SET starts_at = $1, ends_at = $2", [Date.now() - 1000, Date.now() + day]);
  assert.deepEqual(await visitor(), ["Maintenance tonight"]); assert.deepEqual((await visitor(users["owner@school.example"].cookie)).sort(), ["For schools", "Maintenance tonight"]);
  assert.deepEqual(await visitor(users["parent@home.example"].cookie), ["Maintenance tonight"]);
  assert.equal((await office("announcements/" + staffOnly + "/withdraw", helper, {})).status, 200); assert.deepEqual(await visitor(users["owner@school.example"].cookie), ["Maintenance tonight"]);
  assert.equal((await office("settings", helper, { key: "signups.open", on: false })).status, 403);
  await confirmAgain(boss);
  for (const key of ["signups.open", "support.open"]) assert.equal((await office("settings", boss, { key, on: false })).status, 200);
  assert.equal((await call(siteBase, "/api/register", { method: "POST", body: { email: "late@example.com", password: PASSWORD } })).status, 403);
  assert.equal((await portal("support", users["parent@home.example"], { topic: "other", subject: "Hello there", message: "Anyone?" })).status, 503);
  for (const key of ["signups.open", "support.open"]) await office("settings", boss, { key, on: true });
  assert.equal((await office("settings", boss, { key: "made.up", on: true })).status, 400);
  assert.equal((await office("allowances", boss, { tier: "free", allowance: 4 })).status, 200); assert.equal((await office("allowances", boss)).data.allowances[0].allowance, 4);
});

test("everything done here is recorded, health tells the truth, and every read page answers", async () => {
  const got = await office("activity?area=school", boss); assert.equal(got.status, 200, JSON.stringify(got.data)); const { entries } = got.data; assert.ok(entries.some(e => e.action === "school.approve" && e.by === "helper@gp.example" && e.school === "Hope Academy"));
  const all = (await office("activity", boss)).data.entries.map(e => e.action); assert.ok(["platform.allowance", "platform.setting"].every(a => all.includes(a)));
  assert.equal((await office("activity", helper)).status, 403);
  const health = (await office("health", boss)).data.checks, state = Object.fromEntries(health.map(c => [c.name, c.state]));
  assert.equal(state["Database version"], "ok"); assert.equal(state.Email, "off"); assert.equal(state["Student site"], "off");
  const o = (await office("overview", boss)).data; assert.equal(o.schools, 4); assert.equal(o.users, 9);
  for (const path of ["growth", "schools", "schools/" + users.school.id, "centres", "users", "users/" + boss.id, "tickets", "announcements", "plans", "customers", "revenue", "settings", "allowances", "staff"]) { const r = await office(path, boss); assert.equal(r.status, 200, path + " " + r.data.error); }
  assert.ok(!JSON.stringify((await office("staff", boss)).data).match(/totp|secret|hash/));
});

test("too many tries are stopped", async () => {
  let last; for (let i = 0; i < 25; i++) last = await office("login", null, { email: "money@gp.example", password: "guess number " + i, code: "111111" });
  assert.equal(last.status, 429);
});

test("the app serves only its own files, with strict headers", async () => {
  for (const path of Object.keys(ADMIN_FILES)) { const r = await fetch(adminBase + path); assert.equal(r.status, 200, path); for (const [name, value] of Object.entries(ADMIN_HEADERS)) assert.equal(r.headers.get(name), value, path + " " + name); await r.arrayBuffer(); }
  const page = await readFile(new URL("../admin/index.html", import.meta.url), "utf8");
  assert.ok(!/<script(?![^>]*src=)|\son\w+=|style=/.test(page), "no inline code"); assert.match(page, /noindex/);
  const config = JSON.parse(await readFile(new URL("../admin/vercel.json", import.meta.url), "utf8")), sent = Object.fromEntries(config.headers.find(x => x.source === "/(.*)").headers.map(x => [x.key, x.value]));
  assert.deepEqual(sent, ADMIN_HEADERS, "Vercel sends the same headers for the static files");
});

test("the hosted app says it isn't set up, without details, until its settings are there", async () => {
  const { default: gateway } = await import("../admin/api/gateway.mjs"), { createServer } = await import("node:http"), saved = { ...process.env }, log = console.error, logged = [];
  delete process.env.DATABASE_URL; console.error = line => logged.push(line);
  const server = createServer(gateway), base = await listen(server);
  try { const r = await call(base, "/api/gateway?service=me"); assert.equal(r.status, 503); assert.deepEqual(r.data, { error: "Super Admin isn't set up yet." }); assert.match(logged[0], /admin_settings/); }
  finally { console.error = log; Object.assign(process.env, saved); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test("password-only sign-in works for the named account alone, and ends when it adds a phone or the setting goes", async () => {
  clock += 20 * 60_000;
  const email = "other@school.example", now = at();
  await owner("INSERT INTO gradepath.platform_staff(user_id, level, created_at, updated_at) VALUES ($1, 'super', 0, 0), ($2, 'support', 0, 0)", [users[email].id, users["parent@home.example"].id]);
  assert.deepEqual(adminSettings({}).passwordOnly, [], "off unless it is set"); assert.deepEqual(adminSettings({ GRADEPATH_ADMIN_PASSWORD_ONLY: "yes" }).passwordOnly, [], "it must name an account");
  const key = randomBytes(32).toString("base64url"), core = createDatabase(":memory:");
  const make = async only => { const app = createAdminApp({ ...adminSettings({ GRADEPATH_ADMIN_KEY: key, GRADEPATH_ADMIN_SETUP_CODE: SETUP, GRADEPATH_ADMIN_PASSWORD_ONLY: only }) }, { database: db, core, now: at }); return { app, base: await listen(app.server) }; };
  const open = await make("Other@School.example, pupil@home.example, " + boss.email), strict = await make("");
  const post = (base, path, body, cookie) => call(base, "/api/" + path, { method: "POST", body, cookie }), get = (base, path, cookie) => call(base, "/api/" + path, { cookie });
  try {
    assert.equal((await post(strict.base, "login", { email, password: PASSWORD })).status, 401, "off: the password alone is refused");
    assert.equal((await post(open.base, "login", { email, password: "not the password" })).status, 401);
    assert.equal((await post(open.base, "login", { email: "pupil@home.example", password: PASSWORD })).status, 401, "named, but not staff");
    assert.equal((await post(open.base, "login", { email: "parent@home.example", password: PASSWORD })).status, 401, "staff, but not named");
    assert.equal((await post(open.base, "login", { email: boss.email, password: PASSWORD })).status, 401, "named, but already uses a phone");
    const s = await post(open.base, "login", { email, password: PASSWORD, code: "" });
    assert.equal(s.status, 200, JSON.stringify(s.data)); assert.equal(s.data.stage, "full");
    assert.equal((await get(open.base, "me", s.cookie)).data.me.phone, false);
    assert.equal((await get(open.base, "overview", s.cookie)).status, 200); assert.equal((await get(open.base, "staff", s.cookie)).status, 200);
    assert.equal((await get(strict.base, "overview", s.cookie)).status, 401, "taking the setting away ends the session");
    clock += 16 * 60_000;
    assert.equal((await post(open.base, "staff", { email: "helper@gp.example", level: "support" }, s.cookie)).data.confirm, true, "sensitive actions still ask");
    assert.equal((await post(open.base, "confirm", { password: "wrong password!" }, s.cookie)).status, 400);
    assert.equal((await post(open.base, "confirm", { password: PASSWORD }, s.cookie)).status, 200);
    await owner("UPDATE gradepath.platform_staff SET enrolled_at = $2, totp_secret = $3 WHERE user_id = $1", [users[email].id, now, createVault(key).seal(randomBytes(20), users[email].id)]);
    assert.equal((await post(open.base, "login", { email, password: PASSWORD })).status, 401, "once a phone is added its codes are needed");
    assert.equal((await post(open.base, "confirm", { password: PASSWORD }, s.cookie)).status, 400);
  } finally { for (const x of [open, strict]) { x.app.server.closeAllConnections(); x.app.server.close(); } }
});
