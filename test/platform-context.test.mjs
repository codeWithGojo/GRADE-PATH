// The platform context sees every school, so each use of it was read and is listed here with its reason. A new use makes the
// first test fail until someone has checked it and added it.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createAcademics } from "../server/academics.mjs";
import { createGuardians } from "../server/guardians.mjs";
import { createSchoolFeatures } from "../server/school-routes.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const REVIEWED = {
  "admin-auth.mjs": [1, "Super Admin sign-in and staff list: ids come from the password check or the session, and staff changes check for a Super Admin again"],
  "admissions.mjs": [1, "the public form: the id and name of one active school, from its address"],
  "approval-timing.mjs": [1, "names of staff in this school who can approve money, for choosing a stand-in: read only after the person's own right to approve or set limits was checked"],
  "centres.mjs": [5, "a centre invite; the public page and booking of an approved centre; the exam behind a booking code"],
  "guardians.mjs": [3, "sending waiting emails: the email says something is ready, never the content; and leaving out staff who didn't ask for one"],
  "institution-billing.mjs": [1, "GradePath's own plans and invoices, after mayManage or a verified Paystack event"],
  "notices.mjs": [6, "after a member of staff's own permitted save, in that school only: who could decide on it, adding their notices, closing old ones, whether they reminded today, and both names of a stand-in; and the daily job, which finds money requests that are due in every school and returns only counts. Nothing read goes back to a person"],
  "organisations.mjs": [4, "totals of the schools that joined; a join code; an invite; the organisation's name"],
  "practice.mjs": [1, "the leaderboard's count: the school and class come from the student's own record, and only made-up names and totals go back"],
  "school-portal.mjs": [1, "a student's own login code: every id comes from the code's row"],
  "tenancy.mjs": [2, "asPlatform, which checks for a GradePath admin in the database; and who would be left without an owner"]
};

test("every use of the platform context has been reviewed", () => {
  const folder = new URL("../server/", import.meta.url), found = {};
  for (const name of readdirSync(folder).filter(n => n.endsWith(".mjs"))) {
    const n = readFileSync(new URL(name, folder), "utf8").split("platform: true").length - 1;
    if (n) found[name] = n;
  }
  assert.deepEqual(found, Object.fromEntries(Object.entries(REVIEWED).map(([name, [n]]) => [name, n])));
});

test("public and code-based steps give away nothing beyond the one record they are for", async () => {
  const owner = { id: "p-owner", email: "p-owner@example.com" }, kid = { id: "p-kid", email: "p-kid@example.com" }, sly = { id: "p-sly", email: "p-sly@example.com" };
  const { db } = await migratedDatabase({ users: [owner.id, kid.id, sly.id] });
  const tenancy = createTenancy(db), core = createSchoolCore(tenancy), academics = createAcademics(tenancy), guardians = createGuardians(tenancy, academics);
  const f = createSchoolFeatures(tenancy, { guardians, academics }).services;
  const school = await tenancy.createSchool(owner, { name: "Unity", slug: "unity" });
  assert.deepEqual(await f.admissions.publicForm("unity"), { school: "Unity", isOpen: false, intro: "", levels: [] });
  await assert.rejects(f.admissions.publicForm("nowhere"), { status: 404 });

  // A login code links one student once, to whoever holds it, and to nobody else after that.
  const { students: [ada, bola] } = await core.addStudents(owner, school.id, { students: [{ admissionNo: "U1", fullName: "Ada One" }, { admissionNo: "U2", fullName: "Bola Two" }] });
  const first = await f.portal.issueCode(owner, school.id, ada.id), second = await f.portal.issueCode(owner, school.id, ada.id);
  await assert.rejects(f.portal.linkStudent(sly, { code: first.code }), { status: 400 }, "a newer code replaces the old one");
  assert.equal((await f.portal.linkStudent(kid, { code: second.code, studentId: bola.id, schoolId: "other" })).studentId, ada.id, "ids sent by the browser are ignored");
  await assert.rejects(f.portal.linkStudent(sly, { code: second.code }), { status: 400 }, "a used code");
  await assert.rejects(f.portal.self(sly, ada.id), { status: 404 });

  // The context ends with its transaction, and a request can't turn it on.
  assert.equal((await tenancy.withContext({ userId: sly.id }, tx => tx.execute(sql`SELECT 1 FROM gradepath.students`))).rows.length, 0);
  await assert.rejects(tenancy.asPlatform(sly.id, () => null), { status: 403 });
  await assert.rejects(tenancy.asPlatform(owner.id, () => null), { status: 403 }, "a school owner isn't GradePath staff");

  // A suspended school's public pages and codes stop too.
  const third = await f.portal.issueCode(owner, school.id, bola.id);
  await tenancy.withContext({ platform: true }, tx => tx.execute(sql`UPDATE gradepath.schools SET status = 'suspended' WHERE id = ${school.id}`));
  await assert.rejects(f.admissions.publicForm("unity"), { status: 404 });
  await assert.rejects(f.portal.linkStudent(sly, { code: third.code }), { status: 403 });
});
