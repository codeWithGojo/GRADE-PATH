// Who works at a school, and whose account is whose, asked of the database itself as the app's own role (migration 024).
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const USERS = ["owner-a", "teacher-a", "gone-a", "mum-a", "pupil-a", "owner-b", "teacher-b", "stranger", "helper", "idle-helper", "chair", "clerk", "centre-boss"];
let pg, tenancy;
const ask = async (ctx, query) => (await tenancy.withContext(ctx, tx => tx.execute(query))).rows;
const at = (userId, schoolId = "a") => ({ userId, schoolId });
const members = async ctx => (await ask(ctx, sql`SELECT user_id FROM gradepath.school_memberships ORDER BY user_id`)).map(r => r.user_id);
const people = async ctx => (await ask(ctx, sql`SELECT id FROM gradepath.users ORDER BY id`)).map(r => r.id);
const refused = error => /row-level security|permission denied/.test(error.cause?.message ?? error.message);

before(async () => {
  let db; ({ pg, db } = await migratedDatabase({ users: USERS })); tenancy = createTenancy(db, { now: () => 1000 });
  await pg.exec(`RESET ROLE; SET search_path = gradepath; SET app.platform = 'on';
    INSERT INTO schools(id, name, slug, created_by, created_at, updated_at) VALUES ('a', 'School A', 'school-a', 'owner-a', 1, 1), ('b', 'School B', 'school-b', 'owner-b', 1, 1);
    INSERT INTO school_memberships(school_id, user_id, role, status, created_at, updated_at) VALUES ('a', 'owner-a', 'owner', 'active', 1, 1), ('a', 'teacher-a', 'teacher', 'active', 1, 1),
      ('a', 'gone-a', 'teacher', 'removed', 1, 1), ('b', 'owner-b', 'owner', 'active', 1, 1), ('b', 'teacher-b', 'teacher', 'active', 1, 1);
    INSERT INTO students(id, school_id, admission_no, full_name, user_id, created_at, updated_at) VALUES ('s', 'a', 'GP/001', 'Pupil', 'pupil-a', 1, 1);
    INSERT INTO guardians(id, school_id, user_id, full_name, email, status, created_at, updated_at) VALUES ('g', 'a', 'mum-a', 'Mum', 'mum@example.com', 'active', 1, 1);
    INSERT INTO platform_staff(user_id, level, created_at, updated_at) VALUES ('helper', 'super', 1, 1), ('idle-helper', 'super', 1, 1);
    INSERT INTO audit_log(id, school_id, actor_id, action, target, detail, at) VALUES ('1', 'a', 'helper', 'school.review', 'a', '{}', 1);
    INSERT INTO organisations(id, name, slug, created_by, created_at, updated_at) VALUES ('org', 'Group', 'group', 'chair', 1, 1);
    INSERT INTO organisation_members(organisation_id, user_id, role, created_at, updated_at) VALUES ('org', 'chair', 'owner', 1, 1), ('org', 'clerk', 'viewer', 1, 1);
    RESET app.platform; SET ROLE gradepath_app`);
});

test("only people who work at a school see who else does", async () => {
  assert.deepEqual(await members(at("teacher-a")), ["gone-a", "owner-a", "teacher-a"]);
  assert.deepEqual(await members(at("owner-b", "b")), ["owner-b", "teacher-b"]);
  for (const who of ["stranger", "mum-a", "pupil-a"]) assert.deepEqual(await members(at(who)), [], who);
  // Someone from another school, or who has left, sees only their own line.
  assert.deepEqual(await members(at("owner-b")), ["owner-b"]); assert.deepEqual(await members(at("gone-a")), ["gone-a"]);
  assert.deepEqual(await members({ schoolId: "a" }), [], "a session with no person in it"); assert.deepEqual(await members({ schoolId: "a", credentialHash: "made-up" }), []);
});

test("an account is seen by its owner and the people it has to do with", async () => {
  assert.deepEqual(await people(at("teacher-a")), ["gone-a", "helper", "mum-a", "owner-a", "pupil-a", "teacher-a"]);
  for (const who of ["mum-a", "pupil-a"]) assert.deepEqual(await people(at(who)), ["gone-a", "owner-a", "teacher-a", who].sort(), who + " sees the staff");
  for (const who of ["stranger", "gone-a", "owner-b"]) assert.deepEqual(await people(at(who)), [who]);
  assert.deepEqual(await people({ userId: "teacher-a" }), ["teacher-a"], "no school named");
  assert.deepEqual(await people({ userId: "clerk", orgId: "org" }), ["chair", "clerk"]); assert.deepEqual(await people({ userId: "stranger", orgId: "org" }), ["stranger"]);
  assert.deepEqual(await people({ schoolId: "a" }), []); assert.deepEqual(await people({ credentialHash: "made-up" }), []);
  assert.ok((await people({ userId: "helper", platform: true })).length >= USERS.length, "GradePath staff"); assert.ok((await people({})).length >= USERS.length, "signing in, before anyone is known");
});

test("nobody changes an account from inside a school, even their own", async () => {
  for (const who of ["owner-a", "teacher-a", "stranger"]) {
    assert.equal((await ask(at(who), sql`UPDATE gradepath.users SET role = 'admin' RETURNING id`)).length, 0, who);
    assert.equal((await ask(at(who), sql`DELETE FROM gradepath.users RETURNING id`)).length, 0, who);
    await assert.rejects(ask(at(who), sql`INSERT INTO gradepath.users(id, email, salt, password_hash, created) VALUES ('new', 'new@example.com', 's', 'h', 1)`), refused);
  }
});

test("hiding the members of a school doesn't make it look new, so no outsider can take it", async () => {
  for (const who of ["stranger", "owner-b", "mum-a", "gone-a"]) {
    assert.equal((await ask(at(who), sql`SELECT gradepath.school_is_new() AS yes`))[0].yes, false, who);
    for (const role of ["owner", "admin", "teacher", "parent", "student"]) await assert.rejects(ask(at(who), sql`INSERT INTO gradepath.school_memberships(school_id, user_id, role, created_at, updated_at) VALUES ('a', ${who}, ${role}, 1, 1)`), refused, who + " as " + role);
  }
  assert.equal((await ask(at("stranger"), sql`SELECT gradepath.is_owner('owner-a') AS yes`))[0].yes, true);
  assert.equal((await tenancy.createSchool({ id: "stranger" }, { name: "A new school", slug: "a-new-school" })).status, "active");
});

test("a locked record can't be changed by pretending its author's account is gone", async () => {
  const gone = (before, after) => sql`SELECT gradepath.only_account_gone(${JSON.stringify(before)}::jsonb, ${JSON.stringify(after)}::jsonb, 'updated_by') AS yes`;
  assert.equal((await ask(at("teacher-a"), gone({ score: 1, updated_by: "owner-b" }, { score: 1, updated_by: null })))[0].yes, false);
  assert.equal((await ask(at("teacher-a"), gone({ score: 1, updated_by: "never-was" }, { score: 1, updated_by: null })))[0].yes, true);
});

test("the lookups leave the session as they found it", async () => {
  const [row] = await ask(at("teacher-a"), sql`SELECT gradepath.works_here() AS works, (SELECT count(*)::int FROM gradepath.staff_here()) AS staff, (SELECT count(*)::int FROM gradepath.people_here()) AS people, gradepath.school_is_new() AS new, gradepath.account_exists('owner-b') AS there, coalesce(current_setting('app.platform', true), '') AS platform`);
  assert.deepEqual(row, { works: true, staff: 3, people: 3, new: false, there: true, platform: "" });
  assert.deepEqual((await ask(at("teacher-a"), sql`WITH x AS (SELECT gradepath.works_here()) SELECT DISTINCT school_id FROM gradepath.school_memberships, x`)).map(r => r.school_id), ["a"]);
});
