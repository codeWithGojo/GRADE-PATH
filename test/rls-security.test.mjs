// Database security boundary, tested below the app: raw SQL as the restricted gradepath_app role (migration 009),
// with tenant context set the way server/tenancy.mjs sets it. Each case must fail in Postgres itself.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const USERS = ["owner-a", "owner-b", "t-maths", "t-eng", "t-gone", "parent", "outsider", "staff"];
let pg, db, tenancy;

const rowsOf = async (ctx, query) => (await tenancy.withContext(ctx, tx => tx.execute(query))).rows;
const changed = async (ctx, query) => (await rowsOf(ctx, query)).length; // queries below end in RETURNING 1
const rlsDenied = error => /row-level security|permission denied/.test(error.cause?.message ?? error.message);
const A = { schoolId: "school-a" };

before(async () => {
  ({ pg, db } = await migratedDatabase({ users: USERS, admins: ["staff"] }));
  tenancy = createTenancy(db, { now: () => 1000 });
  // Seed as platform (GradePath staff context), the only context allowed to write anywhere.
  const P = { userId: "staff", platform: true };
  const seed = async query => tenancy.withContext(P, tx => tx.execute(query));
  for (const [id, owner] of [["school-a", "owner-a"], ["school-b", "owner-b"]]) {
    await seed(sql`INSERT INTO gradepath.schools(id, name, slug, created_at, updated_at) VALUES (${id}, ${id}, ${id}, 0, 0)`);
    await seed(sql`INSERT INTO gradepath.school_memberships(school_id, user_id, role, created_at, updated_at) VALUES (${id}, ${owner}, 'owner', 0, 0)`);
    await seed(sql`INSERT INTO gradepath.academic_sessions(id, school_id, name, created_at) VALUES (${id + "-ses"}, ${id}, '2026/2027', 0)`);
    await seed(sql`INSERT INTO gradepath.terms(id, school_id, session_id, number, is_current, created_at) VALUES (${id + "-t1"}, ${id}, ${id + "-ses"}, 1, true, 0)`);
    await seed(sql`INSERT INTO gradepath.classes(id, school_id, name, level, created_at, updated_at) VALUES (${id + "-jss1"}, ${id}, 'JSS1A', 'JSS1', 0, 0)`);
    await seed(sql`INSERT INTO gradepath.students(id, school_id, admission_no, full_name, created_at, updated_at) VALUES (${id + "-s1"}, ${id}, 'GP/001', 'Ada Obi', 0, 0)`);
    await seed(sql`INSERT INTO gradepath.enrolments(school_id, student_id, session_id, class_id, created_at, updated_at) VALUES (${id}, ${id + "-s1"}, ${id + "-ses"}, ${id + "-jss1"}, 0, 0)`);
    await seed(sql`INSERT INTO gradepath.assessment_components(id, school_id, name, max_score, created_at) VALUES (${id + "-ca1"}, ${id}, 'CA1', 40, 0)`);
    for (const subject of ["maths", "eng", "phy"]) {
      await seed(sql`INSERT INTO gradepath.subjects(id, school_id, name, created_at) VALUES (${id + "-" + subject}, ${id}, ${subject}, 0)`);
    }
  }
  for (const [user, role, status] of [["t-maths", "teacher", "active"], ["t-eng", "teacher", "active"], ["t-gone", "teacher", "removed"], ["parent", "parent", "active"]]) {
    await seed(sql`INSERT INTO gradepath.school_memberships(school_id, user_id, role, status, created_at, updated_at) VALUES ('school-a', ${user}, ${role}, ${status}, 0, 0)`);
  }
  for (const [subject, teacher] of [["maths", "t-maths"], ["eng", "t-eng"], ["phy", "t-gone"]]) {
    await seed(sql`INSERT INTO gradepath.class_subjects(school_id, class_id, subject_id, teacher_id, created_at) VALUES ('school-a', 'school-a-jss1', ${"school-a-" + subject}, ${teacher}, 0)`);
  }
  await seed(sql`UPDATE gradepath.classes SET form_teacher_id = 't-eng' WHERE id = 'school-a-jss1'`);
  await seed(sql`INSERT INTO gradepath.guardians(id, school_id, user_id, full_name, email, status, created_at, updated_at) VALUES ('g1', 'school-a', 'parent', 'Mrs Obi', 'parent@example.com', 'active', 0, 0)`);
});

const score = (subject, value = 10) => sql`INSERT INTO gradepath.scores(school_id, term_id, class_id, subject_id, student_id, component_id, score, updated_at)
  VALUES ('school-a', 'school-a-t1', 'school-a-jss1', ${"school-a-" + subject}, 'school-a-s1', 'school-a-ca1', ${value}, 0)
  ON CONFLICT (term_id, subject_id, student_id, component_id) DO UPDATE SET score = EXCLUDED.score RETURNING 1`;

test("the app role is least-privilege and every school table has forced RLS", async () => {
  const role = (await pg.query(`SELECT rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolreplication, rolinherit FROM pg_roles WHERE rolname = 'gradepath_app'`)).rows[0];
  assert.deepEqual(role, { rolsuper: false, rolbypassrls: false, rolcreatedb: false, rolcreaterole: false, rolreplication: false, rolinherit: false });
  const tables = (await pg.query(`SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'school_id' AND NOT a.attisdropped
    WHERE n.nspname = 'gradepath' AND c.relkind = 'r'`)).rows;
  assert.ok(tables.length >= 25, "found the school tables");
  const exposed = tables.filter(t => !t.relrowsecurity || !t.relforcerowsecurity).map(t => t.relname);
  assert.deepEqual(exposed, [], "every table with a school_id has RLS enabled and forced");
  assert.ok((await pg.query(`SELECT relrowsecurity AND relforcerowsecurity AS ok FROM pg_class WHERE oid = 'gradepath.schools'::regclass`)).rows[0].ok);
  const priv = async (table, kind) => (await pg.query(`SELECT has_table_privilege('gradepath_app', $1, $2) AS ok`, ["gradepath." + table, kind])).rows[0].ok;
  for (const table of ["audit_log", "guardian_access_log", "exam_results"]) {
    assert.equal(await priv(table, "UPDATE"), false, table + " not updatable");
    assert.equal(await priv(table, "DELETE"), false, table + " not deletable");
    assert.equal(await priv(table, "INSERT"), true, table + " insertable");
  }
  assert.equal(await priv("schema_migrations", "INSERT"), false);
  assert.equal(await priv("users", "TRUNCATE"), false);
  assert.equal((await pg.query(`SELECT has_schema_privilege('gradepath_app', 'gradepath', 'CREATE') AS ok`)).rows[0].ok, false);
  const definer = (await pg.query(`SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'gradepath' AND p.prosecdef`)).rows;
  assert.deepEqual(definer, [], "no SECURITY DEFINER functions that could bypass RLS");
  const owned = (await pg.query(`SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'gradepath' AND pg_get_userbyid(c.relowner) = 'gradepath_app'`)).rows[0].n;
  assert.equal(owned, 0, "the app role owns nothing (an owner could disable RLS)");
});

test("missing tenant context: nothing visible, nothing writable", async () => {
  for (const table of ["schools", "students", "scores", "classes", "guardians", "exam_results", "audit_log"]) {
    assert.equal((await rowsOf({}, sql.raw(`SELECT 1 FROM gradepath.${table}`))).length, 0, table);
  }
  await assert.rejects(rowsOf({ userId: "owner-a" }, sql`INSERT INTO gradepath.classes(id, school_id, name, level, created_at, updated_at) VALUES ('x', 'school-a', 'X', 'JSS1', 0, 0) RETURNING 1`), rlsDenied);
  assert.equal(await changed({ userId: "owner-a" }, sql`UPDATE gradepath.students SET full_name = 'Changed' RETURNING 1`), 0);
});

test("cross-school SELECT, INSERT, UPDATE and DELETE fail inside the database", async () => {
  const ownerA = { userId: "owner-a", ...A };
  assert.deepEqual((await rowsOf(ownerA, sql`SELECT DISTINCT school_id FROM gradepath.students`)).map(r => r.school_id), ["school-a"]);
  assert.equal((await rowsOf(ownerA, sql`SELECT 1 FROM gradepath.students WHERE id = 'school-b-s1'`)).length, 0);
  await assert.rejects(rowsOf(ownerA, sql`INSERT INTO gradepath.students(id, school_id, admission_no, full_name, created_at, updated_at) VALUES ('evil', 'school-b', 'GP/666', 'Planted', 0, 0) RETURNING 1`), rlsDenied);
  assert.equal(await changed(ownerA, sql`UPDATE gradepath.students SET full_name = 'Hacked' WHERE school_id = 'school-b' RETURNING 1`), 0);
  assert.equal(await changed(ownerA, sql`DELETE FROM gradepath.enrolments WHERE school_id = 'school-b' RETURNING 1`), 0);
  // Moving a row to another school is refused too (WITH CHECK).
  await assert.rejects(rowsOf(ownerA, sql`UPDATE gradepath.classes SET school_id = 'school-b' WHERE id = 'school-a-jss1' RETURNING 1`), error => rlsDenied(error) || /foreign key/.test(error.cause?.message ?? ""));
  const stillB = await rowsOf({ userId: "owner-b", schoolId: "school-b" }, sql`SELECT full_name FROM gradepath.students`);
  assert.deepEqual(stillB.map(r => r.full_name), ["Ada Obi"]);
});

test("a forged school id without membership can't write that school's records", async () => {
  // owner-b claims school A in context (e.g. a bug passing a client-supplied id straight through).
  const forged = { userId: "owner-b", schoolId: "school-a" };
  await assert.rejects(rowsOf(forged, sql`INSERT INTO gradepath.classes(id, school_id, name, level, created_at, updated_at) VALUES ('f', 'school-a', 'Forged', 'JSS1', 0, 0) RETURNING 1`), rlsDenied);
  await assert.rejects(rowsOf(forged, score("maths", 99)), rlsDenied);
  assert.equal(await changed(forged, sql`UPDATE gradepath.students SET full_name = 'Forged' RETURNING 1`), 0);
  assert.equal(await changed(forged, sql`DELETE FROM gradepath.terms RETURNING 1`), 0);
  // The service layer refuses the forged id before any query (403), as before.
  await assert.rejects(tenancy.inSchool("owner-b", "school-a", ["owner", "admin", "teacher"], () => "no"), { status: 403 });
});

test("teachers write scores only for the class subjects they are assigned; never school records", async () => {
  const maths = { userId: "t-maths", ...A };
  assert.equal(await changed(maths, score("maths", 30)), 1);
  await assert.rejects(rowsOf(maths, score("eng", 30)), rlsDenied, "maths teacher can't enter English scores");
  await assert.rejects(rowsOf(maths, sql`INSERT INTO gradepath.students(id, school_id, admission_no, full_name, created_at, updated_at) VALUES ('t1', 'school-a', 'GP/777', 'New Kid', 0, 0) RETURNING 1`), rlsDenied);
  assert.equal(await changed(maths, sql`UPDATE gradepath.classes SET name = 'Renamed' RETURNING 1`), 0);
  assert.equal(await changed(maths, sql`DELETE FROM gradepath.enrolments RETURNING 1`), 0);
  await assert.rejects(rowsOf(maths, sql`INSERT INTO gradepath.result_locks(school_id, term_id, class_id, status, locked_at) VALUES ('school-a', 'school-a-t1', 'school-a-jss1', 'published', 0) RETURNING 1`), rlsDenied);
  assert.equal(await changed({ userId: "t-eng", ...A }, sql`UPDATE gradepath.scores SET score = 0 WHERE subject_id = 'school-a-maths' RETURNING 1`), 0, "English teacher can't touch maths scores");
  assert.equal(await changed({ userId: "owner-a", ...A }, score("eng", 25)), 1, "owner/admin may enter any subject");
});

test("removed memberships stop writes at once, even with a class assignment left behind", async () => {
  await assert.rejects(rowsOf({ userId: "t-gone", ...A }, score("phy", 40)), rlsDenied);
  await assert.rejects(tenancy.inSchool("t-gone", "school-a", ["teacher"], () => "no"), { status: 403 });
});

test("parents can't write academic records or post to the school", async () => {
  const parent = { userId: "parent", ...A };
  await assert.rejects(rowsOf(parent, score("maths", 40)), rlsDenied);
  assert.equal(await changed(parent, sql`UPDATE gradepath.students SET full_name = 'Changed by parent' RETURNING 1`), 0);
  assert.equal(await changed(parent, sql`UPDATE gradepath.scores SET score = 40 RETURNING 1`), 0);
  await assert.rejects(rowsOf(parent, sql`INSERT INTO gradepath.announcements(id, school_id, title, body, created_at) VALUES ('an1', 'school-a', 'Fake notice', 'School closed', 0) RETURNING 1`), rlsDenied);
  // Without school context a parent sees only their own guardian rows, in no other school.
  assert.deepEqual((await rowsOf({ userId: "parent" }, sql`SELECT id FROM gradepath.guardians`)).map(r => r.id), ["g1"]);
  assert.equal((await rowsOf({ userId: "parent" }, sql`SELECT 1 FROM gradepath.students`)).length, 0);
});

test("only the form teacher (or an admin) writes report comments", async () => {
  const comment = sql`INSERT INTO gradepath.report_comments(school_id, term_id, student_id, form_comment, updated_at) VALUES ('school-a', 'school-a-t1', 'school-a-s1', 'Good term', 0)
    ON CONFLICT (term_id, student_id) DO UPDATE SET form_comment = EXCLUDED.form_comment RETURNING 1`;
  assert.equal(await changed({ userId: "t-eng", ...A }, comment), 1, "form teacher");
  await assert.rejects(rowsOf({ userId: "t-maths", ...A }, comment), rlsDenied, "subject teacher who isn't the form teacher");
  assert.equal(await changed({ userId: "owner-a", ...A }, comment), 1, "owner");
});

test("locked results can't be changed even by the owner; the lock itself is admin-only", async () => {
  const owner = { userId: "owner-a", ...A };
  assert.equal(await changed(owner, sql`INSERT INTO gradepath.result_locks(school_id, term_id, class_id, status, locked_at) VALUES ('school-a', 'school-a-t1', 'school-a-jss1', 'locked', 0) RETURNING 1`), 1);
  await assert.rejects(rowsOf(owner, score("maths", 1)), error => /locked/.test(error.cause?.message ?? error.message));
  await assert.rejects(rowsOf({ userId: "t-maths", ...A }, score("maths", 1)), error => /locked|row-level/.test(error.cause?.message ?? error.message));
  assert.equal(await changed({ userId: "t-maths", ...A }, sql`DELETE FROM gradepath.result_locks RETURNING 1`), 0, "a teacher can't unlock");
  assert.equal(await changed(owner, sql`DELETE FROM gradepath.result_locks RETURNING 1`), 1);
});

test("tenant context never outlives its transaction (pooled connections can't leak it)", async () => {
  await tenancy.withContext({ userId: "owner-a", ...A }, async () => {});
  const after = (await pg.query(`SELECT coalesce(current_setting('app.school_id', true), '') AS school, coalesce(current_setting('app.user_id', true), '') AS who, current_setting('statement_timeout') AS timeout`)).rows[0];
  assert.deepEqual([after.school, after.who], ["", ""]);
  assert.notEqual(after.timeout, "15s", "the statement timeout was transaction-local too");
  // A failed transaction leaves nothing behind either.
  await assert.rejects(tenancy.withContext({ userId: "owner-a", ...A }, async () => { throw new Error("boom"); }), /boom/);
  assert.equal((await pg.query(`SELECT coalesce(current_setting('app.school_id', true), '') AS s`)).rows[0].s, "");
});

test("background jobs: platform context reads across schools; a plain job context sees nothing", async () => {
  const both = await rowsOf({ userId: "staff", platform: true }, sql`SELECT DISTINCT school_id FROM gradepath.students ORDER BY 1`);
  assert.deepEqual(both.map(r => r.school_id), ["school-a", "school-b"]);
  assert.equal((await rowsOf({ userId: "outsider" }, sql`SELECT 1 FROM gradepath.notifications`)).length, 0);
  await assert.rejects(tenancy.asPlatform("outsider", () => "no"), { status: 403 });
});
