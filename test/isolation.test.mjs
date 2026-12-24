// The permission matrix, asked of the database itself: one row in every school table, then every ready-made role, a student, a guardian
// and several kinds of outsider try to read, change, add and delete it as the app's own database role. Constraints and triggers are off
// here on purpose, so that only grants and row security can say no. A new table is covered the day it's added.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { migratedDatabase } from "./helpers/pglite.mjs";

let pg, tables, columns, roles;
const PEOPLE = {}, OUTSIDERS = ["stranger", "other-owner", "suspended", "left", "removed", "invited-guardian"];
/* What the app may show someone who isn't in the school, or that carries no personal data. */
const OPEN = new Set(["schools", "admission_forms", "roles", "role_permissions", "school_counters", "school_entitlements", "school_looks", "school_modules"]);
const literal = (c, id, who, school) => c.c === "school_id" ? `'${school}'` : /user_id|created_by|_by$|teacher_id|actor_id/.test(c.c) ? `'${who}'` : c.d === "text" ? (c.c === "status" ? "'active'" : `'${id}'`) : /int|numeric/.test(c.d) ? "1" : c.d === "boolean" ? "true"
  : c.d === "ARRAY" ? `'{}'::${c.u}` : c.d === "jsonb" ? "'{}'" : c.d === "date" ? "'2026-01-01'" : /timestamp/.test(c.d) ? "now()" : c.d === "bytea" ? "''" : /^time/.test(c.d) ? "'08:00'" : "NULL";
const row = (t, id, who = "victim", school = "S") => `INSERT INTO ${t}(${columns.get(t).map(c => '"' + c.c + '"').join()}) VALUES (${columns.get(t).map(c => t === "schools" && c.c === "id" ? `'${school}'` : literal(c, id, who, school)).join()})`;
/* Runs one statement as someone, always undone. Gives the number of rows, or 0 if refused. */
async function as(user, sql, school = "S") {
  await pg.exec(`BEGIN; SET LOCAL ROLE gradepath_app; SET LOCAL app.school_id = '${school}'; SET LOCAL app.user_id = '${user}'`);
  try { const r = await pg.query(sql); return r.rows[0]?.n ?? r.affectedRows ?? 0; }
  catch (error) { if (!/row-level security|permission denied/.test(error.message)) throw new Error(sql.slice(0, 80) + ": " + error.message); return 0; }
  finally { await pg.exec("ROLLBACK"); }
}

before(async () => {
  ({ pg } = await migratedDatabase({ users: ["victim"] }));
  await pg.exec("RESET ROLE; SET session_replication_role = replica; SET search_path = gradepath");
  for (const c of (await pg.query("SELECT c.conname, t.relname FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid WHERE c.connamespace = 'gradepath'::regnamespace AND c.contype IN ('c', 'x')")).rows) await pg.exec(`ALTER TABLE ${c.relname} DROP CONSTRAINT IF EXISTS "${c.conname}"`);
  const list = (await pg.query("SELECT c.table_name t, c.column_name c, c.data_type d, c.udt_name u FROM information_schema.columns c JOIN pg_tables p ON p.schemaname = 'gradepath' AND p.tablename = c.table_name WHERE c.table_schema = 'gradepath' AND c.is_generated = 'NEVER' AND c.is_identity = 'NO' ORDER BY 1, c.ordinal_position")).rows;
  columns = Map.groupBy(list, c => c.t); tables = [...columns].filter(([t, cs]) => t === "schools" || cs.some(c => c.c === "school_id")).map(([t]) => t);
  roles = (await pg.query("SELECT id FROM roles WHERE school_id IS NULL AND id <> 'owner' ORDER BY position")).rows.map(r => r.id);
  for (const t of tables) if (!["school_memberships", "role_assignments", "school_modules", "school_entitlements"].includes(t)) await pg.exec(row(t, "x") + " ON CONFLICT DO NOTHING");
  const member = (user, role, status = "active", school = "S") => pg.query("INSERT INTO school_memberships(school_id, user_id, role, status, created_at, updated_at) VALUES ($4, $1, $2, $3, 1, 1)", [user, role, status, school]);
  await member("owner", "owner"); await member("victim", "teacher"); await member("other-owner", "owner", "active", "T"); await pg.exec(row("schools", "t", "other-owner", "T"));
  for (const r of roles) { await member("r-" + r, "teacher"); if (r !== "teacher") await pg.query("INSERT INTO role_assignments(id, school_id, user_id, role_id, created_at) VALUES ($1, 'S', $1, $2, 1)", ["r-" + r, r]); }
  await member("suspended", "teacher", "suspended"); await member("left", "teacher", "removed"); await member("removed", "admin", "removed");
  await pg.exec(`INSERT INTO students(id, school_id, campus_id, admission_no, full_name, user_id, status, created_at, updated_at) VALUES ('mine', 'S', 'x', 'm', 'm', 'student', 'active', 1, 1);
    INSERT INTO guardians(id, school_id, user_id, full_name, email, status, created_at, updated_at) VALUES ('g', 'S', 'guardian', 'g', 'g', 'active', 1, 1), ('i', 'S', 'invited-guardian', 'i', 'i', 'invited', 1, 1);
    INSERT INTO guardian_links(school_id, guardian_id, student_id, relationship, status, created_at) VALUES ('S', 'g', 'mine', 'mother', 'active', 1)`);
  Object.assign(PEOPLE, { owner: "owner", ...Object.fromEntries(roles.map(r => [r, "r-" + r])), student: "student", guardian: "guardian" });
});

test("every school table has row security that even its owner can't skip", async () => {
  const off = (await pg.query("SELECT relname FROM pg_class WHERE relnamespace = 'gradepath'::regnamespace AND relkind = 'r' AND NOT (relrowsecurity AND relforcerowsecurity)")).rows.map(r => r.relname);
  assert.deepEqual(tables.filter(t => off.includes(t)), []); assert.ok(tables.length > 85, String(tables.length));
  for (const t of tables) if (!["school_modules", "school_entitlements", "role_assignments"].includes(t)) assert.ok((await pg.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n > 0, t + " has nothing in it, so it proves nothing");
});

test("an outsider who names the school reads and changes nothing", async () => {
  const read = [], wrote = [];
  for (const who of OUTSIDERS) for (const t of tables) {
    const first = (await pg.query("SELECT column_name AS c FROM information_schema.columns WHERE table_schema = 'gradepath' AND table_name = $1 AND is_generated = 'NEVER' AND has_column_privilege('gradepath_app', ('gradepath.' || table_name)::regclass, column_name, 'UPDATE') ORDER BY ordinal_position DESC LIMIT 1", [t])).rows[0]?.c;
    const own = who === "invited-guardian" ? ["guardians", "guardian_links"] : [];
    if (!OPEN.has(t) && !own.includes(t) && await as(who, `SELECT count(*)::int AS n FROM ${t} WHERE school_id = 'S'${t === "school_memberships" ? ` AND user_id <> '${who}'` : ""}`)) read.push(who + " reads " + t);
    if (own.includes(t)) continue;
    if (first && await as(who, `UPDATE ${t} SET "${first}" = "${first}" WHERE ${t === "schools" ? "id" : "school_id"} = 'S'`)) wrote.push(who + " changes " + t);
    if (await as(who, `DELETE FROM ${t} WHERE ${t === "schools" ? "id" : "school_id"} = 'S'`)) wrote.push(who + " deletes " + t);
    if (t !== "schools" && await as(who, row(t, "new", who))) wrote.push(who + " adds " + t);
  }
  assert.deepEqual({ read, wrote }, { read: [], wrote: [] });
});

/* Who the database lets read the tables that hold money, pay, staff records and private messages. Written out, so a change here is a decision. */
const MONEY = "owner bursar accountant", PAY = "owner payroll_officer";
const SENSITIVE = { audit_log: "owner principal administrator", applications: "owner principal vice_principal administrator registrar", staff_profiles: "owner principal vice_principal administrator payroll_officer",
  leave_requests: "owner principal administrator", staff_attendance: "owner principal vice_principal administrator attendance_officer", guardian_messages: "owner principal vice_principal administrator secretary",
  submissions: "owner principal vice_principal administrator", student_link_codes: "owner principal vice_principal administrator registrar", jamb_attempts: "owner principal vice_principal administrator hod",
  jamb_papers: "owner principal vice_principal administrator", staff_salaries: PAY, salary_structures: PAY, payroll_runs: PAY, payslips: PAY, invoices: MONEY, invoice_lines: MONEY, fee_payments: MONEY,
  budgets: MONEY, budget_lines: MONEY, finance_requests: MONEY, finance_categories: MONEY, other_income: MONEY, vendors: MONEY, support_tickets: "", billing_accounts: "", documents: "owner principal vice_principal administrator registrar" /* a student letter; transcripts, statements and staff letters are in documents.test.mjs */ };

test("each role reads the sensitive tables its permissions name, and no others", async () => {
  const found = {}; for (const t of Object.keys(SENSITIVE)) { found[t] = []; for (const [name, user] of Object.entries(PEOPLE)) if (await as(user, `SELECT count(*)::int AS n FROM ${t}`)) found[t].push(name); }
  assert.deepEqual(Object.fromEntries(Object.entries(found).map(([t, who]) => [t, who.sort().join(" ")])), Object.fromEntries(Object.entries(SENSITIVE).map(([t, who]) => [t, who.split(" ").sort().join(" ")])));
});

test("a student and a guardian don't reach another child's results, comments or family, or the school's own workings", async () => {
  const never = ["exam_results", "report_comments", "device_credentials", "guardian_access_log", "guardian_invites", "school_devices", "school_invites", "sync_batches", "sync_conflicts", "staff_profiles", "audit_log", "applications", "jamb_attempts", "submissions"];
  const read = []; for (const who of ["student", "guardian"]) for (const t of never) if (await as(who, `SELECT count(*)::int AS n FROM ${t}`)) read.push(who + " reads " + t);
  assert.deepEqual(read, []);
  assert.equal(await as("guardian", "SELECT count(*)::int AS n FROM guardian_links"), 1); assert.equal(await as("student", "SELECT count(*)::int AS n FROM guardians"), 0);
});
