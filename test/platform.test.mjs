// Phase 8: the platform view on PGlite with the restricted role.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createTenancy } from "../server/tenancy.mjs";
import { createSchoolCore } from "../server/school-core.mjs";
import { createDevices } from "../server/devices.mjs";
import { createPlatform } from "../server/platform.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

const staff = { id: "u-staff", email: "u-staff@example.com" };   // GradePath admin
const owner = { id: "u-owner", email: "u-owner@example.com" };
let tenancy, core, devices, platform, school, secret;

before(async () => {
  const { db } = await migratedDatabase({ users: ["u-staff", "u-owner"], admins: ["u-staff"] });
  tenancy = createTenancy(db);
  core = createSchoolCore(tenancy);
  devices = createDevices(tenancy);
  platform = createPlatform(tenancy);
  school = await tenancy.createSchool(owner, { name: "Unity College", slug: "unity" });
  await core.addStudents(owner, school.id, { students: [{ admissionNo: "U/001", fullName: "Ada Obi" }] });
  const { code } = await devices.issue(owner, school.id, { name: "Lab" });
  ({ secret } = await devices.register({ code }));
});

test("GradePath admins see every school with counts; a school owner can't", async () => {
  const [row] = await platform.listSchools(staff);
  assert.deepEqual([row.name, row.ownerEmail, row.students, row.staff, row.boxes, row.status], ["Unity College", owner.email, 1, 1, 1, "active"]);
  await assert.rejects(platform.listSchools(owner), { status: 403 });
  await assert.rejects(platform.setStatus(owner, school.id, { status: "suspended", reason: "x" }), { status: 403 });
});

test("suspending locks out staff and School Boxes; reactivating lets them back", async () => {
  await assert.rejects(platform.setStatus(staff, school.id, { status: "suspended" }), /why/);
  await assert.rejects(platform.setStatus(staff, "nope", { status: "active" }), { status: 404 });
  await platform.setStatus(staff, school.id, { status: "suspended", reason: "Unpaid" });
  await assert.rejects(core.overview(owner, school.id), { status: 403 });
  await assert.rejects(devices.status(secret), { status: 403 });
  await platform.setStatus(staff, school.id, { status: "active" });
  assert.ok(await core.overview(owner, school.id));
  assert.ok(await devices.status(secret));
});
