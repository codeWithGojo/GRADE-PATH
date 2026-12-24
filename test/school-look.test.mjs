// The school's badge, colour and menu (migration 021), and what waits for each person on Today.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createAcademics } from "../server/academics.mjs";
import { createGuardians } from "../server/guardians.mjs";
import { createSchoolFeatures } from "../server/school-routes.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const who = id => ({ id: "u-" + id, email: "u-" + id + "@example.com" });
const owner = who("owner"), principal = who("principal"), ada = who("ada"), rival = who("rival"), pupil = who("pupil");
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
let tenancy, core, services, S, R, plan = null, student;
const status = code => error => { assert.equal(error.status, code, error.message); return true; };
const route = (user, schoolId, key, body, itemId) => services.schoolRoutes({ user, schoolId, itemId, query: new URLSearchParams(), body: async () => body, limit: async () => {} })[key]();
const raw = (user, query) => tenancy.withContext({ userId: user.id, schoolId: S }, async tx => (await tx.execute(query)).rows);

before(async () => {
  const { db } = await migratedDatabase({ users: [owner, principal, ada, rival, pupil].map(u => u.id) });
  tenancy = createTenancy(db); core = createSchoolCore(tenancy);
  const academics = createAcademics(tenancy), guardians = createGuardians(tenancy, academics);
  services = createSchoolFeatures(tenancy, { guardians, academics, limits: { check: async () => {}, brandingUntil: async () => plan } });
  S = (await tenancy.createSchool(owner, { name: "Valencia College", slug: "valencia" })).id; R = (await tenancy.createSchool(rival, { name: "Rival", slug: "rival" })).id;
  for (const [person, roleId] of [[principal, "principal"], [ada, ""]]) { const { token } = await core.invite(owner, S, { email: person.email, role: "teacher", roleId }); await core.acceptInvite(person, { token }); }
});

test("a school sets its own badge; staff see it, and only people who manage settings change it", async () => {
  assert.deepEqual(await route(ada, S, "GET look"), { design: null, menu: { hidden: [], start: "today" } });
  const saved = await route(owner, S, "POST look", { colour: "#AA1122", shape: "shield", letters: "", logo: "" });
  assert.deepEqual(saved.design, { name: "Valencia College", colour: "#aa1122", shape: "shield", letters: "V", logo: "", shown: true });
  assert.deepEqual((await route(ada, S, "GET look")).design, saved.design);
  assert.equal((await route(owner, S, "POST look", { colour: "#aa1122", shape: "tile", letters: "vc", logo: PNG })).design.logo, PNG);
  for (const person of [ada, principal]) await assert.rejects(route(person, S, "POST look", { colour: "#000000" }), status(403));
  await assert.rejects(route(rival, S, "GET look"), status(403)); await assert.rejects(route(rival, S, "POST look", { colour: "#000000" }), status(403));
  assert.equal((await route(rival, R, "GET look")).design, null);
});

test("a logo must be a small picture, and is checked by its contents", async () => {
  const svg = "data:image/svg+xml;base64," + Buffer.from("<svg onload='x'/>").toString("base64"), fake = "data:image/png;base64," + Buffer.from("<script>1</script>").toString("base64");
  for (const logo of [svg, fake, "https://example.com/a.png", "data:image/png;base64," + "A".repeat(140_004)]) await assert.rejects(route(owner, S, "POST look", { colour: "#aa1122", logo }), status(400));
  for (const colour of ["red", "#12", "url(x)"]) await assert.rejects(route(owner, S, "POST look", { colour }), status(400));
  await assert.rejects(route(owner, S, "POST look", { colour: "#aa1122", letters: "ABCD" }), status(400));
  assert.equal((await route(owner, S, "GET look")).design.logo, PNG, "refused changes leave the badge as it was");
});

test("the menu can be tidied for everyone, without changing what anyone may do", async () => {
  const { menu } = await route(owner, S, "POST menu", { hidden: ["leave", "today", "setup", "leave"], start: "scores" });
  assert.deepEqual(menu, { hidden: ["leave"], start: "scores" }, "Today and School setup always stay");
  assert.deepEqual((await route(ada, S, "GET look")).menu, menu); assert.equal((await route(owner, S, "GET look")).design.logo, PNG);
  assert.ok((await route(ada, S, "GET leave")).types, "a hidden page still works for those allowed to use it");
  await assert.rejects(route(ada, S, "POST menu", { hidden: [] }), status(403));
  for (const bad of [{ hidden: ["<b>"] }, { start: "a b" }, { hidden: ["scores"], start: "scores" }, { hidden: Array.from({ length: 61 }, (_, i) => "x-" + "abcdefghij"[i % 10] + "abcdefg"[Math.floor(i / 10)]) }]) await assert.rejects(route(owner, S, "POST menu", bad), status(400));
});

test("raw SQL: teachers can read the badge but not change it, and nobody reaches another school's", async () => {
  assert.equal((await raw(ada, sql`SELECT colour FROM gradepath.school_looks`)).length, 1);
  assert.equal((await raw(ada, sql`UPDATE gradepath.school_looks SET colour = '#000000' RETURNING 1 AS x`)).length, 0);
  await assert.rejects(raw(ada, sql`INSERT INTO gradepath.school_looks(school_id, updated_at) VALUES (${R}, 0)`));
  await assert.rejects(raw(owner, sql`INSERT INTO gradepath.school_looks(school_id, updated_at) VALUES (${R}, 0)`));
  assert.equal((await raw(owner, sql`DELETE FROM gradepath.school_looks RETURNING 1 AS x`)).length, 0, "no policy allows deleting");
});

test("students see the badge only while the school's plan is active", async () => {
  student = (await core.addStudents(owner, S, { students: [{ admissionNo: "V/1", fullName: "Chi Eze" }] })).students?.[0]?.id ?? (await core.listStudents(owner, S, {}))[0].id;
  const [, { code }] = await route(owner, S, "POST students/:id/code", {}, student); await services.services.portal.linkStudent(pupil, { code });
  assert.equal((await services.services.portal.self(pupil, student)).look, null);
  plan = Date.now() + 86_400_000; assert.equal((await services.services.portal.self(pupil, student)).look.colour, "#aa1122");
  plan = Date.now() - 1; assert.equal((await services.services.portal.self(pupil, student)).look, null);
  plan = Date.now() + 86_400_000; await route(owner, S, "POST look", { colour: "#aa1122", shown: false }); assert.equal((await services.services.portal.self(pupil, student)).look, null);
});

test("Today counts what waits for each person, and nothing they may not see", async () => {
  const { types } = await services.services.leave.addTypes(owner, S, { name: "Annual leave", days: 10 }) ?? {}, type = (types ?? (await services.services.leave.overview(ada, S)).types)[0].id;
  const from = new Date(Date.now() + 14 * 86_400_000), monday = new Date(from.getTime() + ((8 - from.getUTCDay()) % 7) * 86_400_000).toISOString().slice(0, 10);
  await services.services.leave.ask(ada, S, { typeId: type, startsOn: monday, endsOn: monday, reason: "Private" });
  assert.equal((await route(principal, S, "GET dashboard")).waiting.leave, 1); assert.equal((await route(owner, S, "GET dashboard")).waiting.payroll, 0);
  const mine = (await route(ada, S, "GET dashboard")).waiting; assert.equal(mine.leave, undefined); assert.equal(mine.payroll, undefined);
  assert.equal((await route(principal, S, "GET dashboard")).waiting.payroll, undefined);
});
