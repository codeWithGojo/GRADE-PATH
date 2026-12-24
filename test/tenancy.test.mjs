// Phase 1 tenancy: migrations and row-level security on a real Postgres engine (PGlite, in process).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq, sql } from "drizzle-orm";
import { migratePostgres, pendingFiles, migrationsFolder } from "../server/pg-migrations.mjs";
import { createTenancy } from "../server/tenancy.mjs";
import { tenancySchema, schools, schoolMemberships, auditLog } from "../server/tenancy-schema.mjs";

const runner = pg => ({ exec: script => pg.exec(script), query: async text => (await pg.query(text)).rows });
const users = [["u-owner-a", "a@example.com"], ["u-owner-b", "b@example.com"], ["u-both", "both@example.com"], ["u-staff", "staff@example.com"]];

async function freshDatabase({ appRole = true } = {}) {
  const pg = new PGlite();
  await migratePostgres(runner(pg));
  for (const [id, email] of users) {
    await pg.query("INSERT INTO gradepath.users(id, email, salt, password_hash, created) VALUES ($1, $2, 's', 'h', 0)", [id, email]);
  }
  await pg.query("UPDATE gradepath.users SET role = 'admin' WHERE id = 'u-staff'");
  await pg.query("UPDATE gradepath.platform_settings SET value = 'false' WHERE key = 'schools.approval'"); // schools open at once here; test/super-admin.test.mjs covers approval
  if (appRole) {
    // What production must use: a plain role, no superuser, no BYPASSRLS (docs/TENANCY.md).
    // The role and its grants come from migration 009, exactly as in production.
    await pg.exec("SET ROLE gradepath_app");
  }
  let n = 0;
  const db = drizzle(pg, { schema: tenancySchema });
  return { pg, db, tenancy: createTenancy(db, { newId: () => "id-" + ++n, now: () => 1_000 }) };
}

let ctx, schoolA, schoolB;
before(async () => {
  ctx = await freshDatabase();
  schoolA = await ctx.tenancy.createSchool({ id: "u-owner-a" }, { name: "Alpha College", slug: "alpha" });
  schoolB = await ctx.tenancy.createSchool({ id: "u-owner-b" }, { name: "Bravo Academy", slug: "bravo" });
});

test("migrations are numbered without gaps, apply once, and record each version", async () => {
  const files = await pendingFiles();
  assert.deepEqual(files.map(file => file.version), files.map((_, index) => index + 1));
  const pg = new PGlite();
  assert.deepEqual(await migratePostgres(runner(pg)), files.map(file => file.version));
  assert.deepEqual(await migratePostgres(runner(pg)), []);
  const recorded = (await pg.query("SELECT version FROM gradepath.schema_migrations ORDER BY version")).rows.map(row => row.version);
  assert.deepEqual(recorded, files.map(file => file.version));
});

test("every migration from 004 on rolls back newest-first and re-applies, leaving existing tables alone", async () => {
  const pg = new PGlite();
  await migratePostgres(runner(pg));
  await pg.query("INSERT INTO gradepath.users(id, email, salt, password_hash, created) VALUES ('keep', 'keep@example.com', 's', 'h', 0)");
  const later = (await pendingFiles()).filter(file => file.version >= 4).reverse();
  for (const file of later) await pg.exec(await readFile(migrationsFolder + file.name.replace(".up.sql", ".down.sql"), "utf8"));
  assert.equal((await pg.query("SELECT to_regclass('gradepath.schools') AS t")).rows[0].t, null);
  assert.equal((await pg.query("SELECT count(*)::int AS n FROM gradepath.users")).rows[0].n, 1);
  assert.deepEqual(await migratePostgres(runner(pg)), later.map(file => file.version).reverse());
});

test("refuses to run as a role that bypasses row-level security", async () => {
  const { tenancy } = await freshDatabase({ appRole: false });
  await assert.rejects(tenancy.schoolsFor("u-owner-a"), /without superuser or BYPASSRLS/);
});

test("creating a school makes the creator its owner and writes an audit entry", async () => {
  assert.deepEqual(schoolA, { id: schoolA.id, name: "Alpha College", slug: "alpha", status: "active", roles: ["owner"] });
  const entries = await ctx.tenancy.inSchool("u-owner-a", schoolA.id, ["owner"], tx => tx.select().from(auditLog));
  assert.deepEqual(entries.map(row => [row.action, row.actorId, row.schoolId]), [["school.create", "u-owner-a", schoolA.id]]);
});

test("school input is validated and a taken address is refused", async () => {
  await assert.rejects(ctx.tenancy.createSchool({ id: "u-owner-a" }, { name: "X", slug: "ok-slug" }), { status: 400 });
  await assert.rejects(ctx.tenancy.createSchool({ id: "u-owner-a" }, { name: "Good name", slug: "Bad Slug!" }), { status: 400 });
  await assert.rejects(ctx.tenancy.createSchool({ id: "u-owner-a" }, { name: "Copy", slug: "bravo" }), { status: 409 });
});

test("a user only sees schools they belong to", async () => {
  assert.deepEqual((await ctx.tenancy.schoolsFor("u-owner-a")).map(s => s.slug), ["alpha"]);
  assert.deepEqual((await ctx.tenancy.schoolsFor("u-owner-b")).map(s => s.slug), ["bravo"]);
  assert.deepEqual(await ctx.tenancy.schoolsFor("u-both"), []);
});

test("with no tenant context the tables look empty", async () => {
  assert.equal((await ctx.db.select().from(schools)).length, 0);
  assert.equal((await ctx.db.select().from(schoolMemberships)).length, 0);
  assert.equal((await ctx.db.select().from(auditLog)).length, 0);
  assert.equal((await ctx.tenancy.withContext({}, tx => tx.select().from(schools))).length, 0);
});

test("inside school A, school B's rows can't be read", async () => {
  const seen = await ctx.tenancy.inSchool("u-owner-a", schoolA.id, ["owner"], async tx => ({
    schools: (await tx.select().from(schools)).map(row => row.id),
    members: (await tx.select().from(schoolMemberships)).map(row => row.schoolId),
    audit: (await tx.select().from(auditLog)).map(row => row.schoolId),
    direct: await tx.select().from(schools).where(eq(schools.id, schoolB.id))
  }));
  assert.deepEqual(seen.schools, [schoolA.id]);
  assert.deepEqual([...new Set(seen.members)], [schoolA.id]);
  assert.deepEqual([...new Set(seen.audit)], [schoolA.id]);
  assert.deepEqual(seen.direct, []);
});

test("inside school A, writes to school B are blocked by the database", async () => {
  await assert.rejects(ctx.tenancy.inSchool("u-owner-a", schoolA.id, ["owner"], tx =>
    tx.insert(schoolMemberships).values({ schoolId: schoolB.id, userId: "u-owner-a", role: "admin", createdAt: 1, updatedAt: 1 })),
  error => /row-level security/.test(error.message + (error.cause?.message ?? "")));
  await assert.rejects(ctx.tenancy.inSchool("u-owner-a", schoolA.id, ["owner"], tx =>
    tx.insert(auditLog).values({ id: "forged", schoolId: schoolB.id, action: "x", at: 1 })),
  error => /row-level security/.test(error.message + (error.cause?.message ?? "")));
  const renamed = await ctx.tenancy.inSchool("u-owner-a", schoolA.id, ["owner"], tx =>
    tx.update(schools).set({ name: "Hijacked" }).where(eq(schools.id, schoolB.id)).returning());
  assert.deepEqual(renamed, []);
  const name = await ctx.tenancy.inSchool("u-owner-b", schoolB.id, ["owner"], async tx => (await tx.select().from(schools))[0].name);
  assert.equal(name, "Bravo Academy");
});

test("the audit log can't be edited or deleted", async () => {
  // No UPDATE/DELETE privilege for the app role (migration 009), on top of having no update/delete policy (004).
  const denied = error => /permission denied/.test(error.cause?.message ?? error.message);
  await assert.rejects(ctx.tenancy.inSchool("u-owner-a", schoolA.id, ["owner"], tx => tx.update(auditLog).set({ action: "changed" }).returning()), denied);
  await assert.rejects(ctx.tenancy.inSchool("u-owner-a", schoolA.id, ["owner"], tx => tx.delete(auditLog).returning()), denied);
  const kept = await ctx.tenancy.inSchool("u-owner-a", schoolA.id, ["owner"], tx => tx.select().from(auditLog));
  assert.ok(kept.length > 0 && kept.every(row => row.action !== "changed"));
});

test("membership and role are checked; a missing school looks the same as a forbidden one", async () => {
  await assert.rejects(ctx.tenancy.inSchool("u-owner-b", schoolA.id, ["owner", "admin", "teacher"], () => "no"), { status: 403 });
  await assert.rejects(ctx.tenancy.inSchool("u-owner-a", schoolA.id, ["teacher"], () => "no"), { status: 403 });
  await assert.rejects(ctx.tenancy.inSchool("u-owner-a", "no-such-school", ["owner"], () => "no"), { status: 403 });
  await assert.rejects(ctx.tenancy.inSchool("u-owner-a", "", ["owner"], () => "no"), { status: 403 });
});

test("platform access needs a GradePath admin and then sees every school", async () => {
  await assert.rejects(ctx.tenancy.asPlatform("u-owner-a", () => "no"), { status: 403 });
  const all = await ctx.tenancy.asPlatform("u-staff", tx => tx.select({ slug: schools.slug }).from(schools));
  assert.deepEqual(all.map(row => row.slug).sort(), ["alpha", "bravo"]);
});

test("someone in two schools sees both, each with its own role", async () => {
  // Staff join only by accepting an invite: even the owner can't write a staff membership directly.
  await assert.rejects(ctx.tenancy.inSchool("u-owner-a", schoolA.id, ["owner"], tx =>
    tx.insert(schoolMemberships).values({ schoolId: schoolA.id, userId: "u-both", role: "teacher", createdAt: 1, updatedAt: 1 })), { status: 403 });
  await ctx.tenancy.withContext({ schoolId: schoolA.id, platform: true }, tx =>
    tx.insert(schoolMemberships).values({ schoolId: schoolA.id, userId: "u-both", role: "teacher", createdAt: 1, updatedAt: 1 }));
  await ctx.tenancy.inSchool("u-owner-b", schoolB.id, ["owner"], tx =>
    tx.insert(schoolMemberships).values({ schoolId: schoolB.id, userId: "u-both", role: "parent", createdAt: 1, updatedAt: 1 }));
  const mine = await ctx.tenancy.schoolsFor("u-both");
  assert.deepEqual(mine.map(s => [s.slug, s.roles]), [["alpha", ["teacher"]], ["bravo", ["parent"]]]);
  const teacherView = await ctx.tenancy.inSchool("u-both", schoolA.id, ["teacher"], async (tx, roles) => ({
    roles, others: (await tx.execute(sql`SELECT count(*)::int AS n FROM gradepath.school_memberships WHERE school_id = ${schoolB.id}`)).rows[0].n
  }));
  // Their own row in school B is visible to them (school switcher), but no one else's.
  assert.deepEqual(teacherView, { roles: ["teacher"], others: 1 });
});
