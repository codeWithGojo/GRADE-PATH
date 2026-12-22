// Copied PINs: what staff and students actually paste must sign them in, and nothing else may. Synthetic PINs only.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { scryptSync } from "node:crypto";
import { eq } from "drizzle-orm";
import { createServer } from "../src/server.js";
import { pinDigits, normalLoginId } from "../src/credentials.js";

let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); } catch { /* not installed: skip the browser test */ }
const STAFF_PIN = "135790", STUDENT_PIN = "4821", DEVICE = "dev-test-0001";

async function withBox(work) {
  const box = createServer();
  const adminId = box.service.addStaff({ loginId: "ADMIN-1", pin: STAFF_PIN, name: "Test Admin", role: "admin" });
  const studentId = box.service.addStudent({ loginId: "SS3-001", pin: STUDENT_PIN, name: "Test Student", className: "SS3" });
  const http = await box.listen(0, "127.0.0.1");
  const base = "http://127.0.0.1:" + http.address().port;
  const post = async (path, body, token) => {
    const response = await fetch(base + "/api" + path, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  const get = async (path, token) => { const r = await fetch(base + "/api" + path, { headers: { Authorization: "Bearer " + token } }); return { status: r.status, body: await r.json() }; };
  try { await work({ box, base, post, get, adminId, studentId, staff: (pin, loginId = "ADMIN-1") => post("/staff/login", { loginId, pin }), student: (pin, loginId = "SS3-001") => post("/login", { loginId, pin, device: DEVICE }) }); }
  finally { await box.close(); }
}

const around = pin => ({
  typed: pin, "trailing space (Windows double-click)": pin + " ", "leading space": " " + pin, "line break": pin + "\r\n", "tab from a table": pin + "\t",
  "no-break space": pin + " ", "zero-width space": "​" + pin, "byte-order mark": "﻿" + pin, "direction marks": "‪" + pin + "‬"
});

test("typed and pasted PINs sign in, for staff and students", async () => {
  await withBox(async ({ staff, student }) => {
    for (const [name, value] of Object.entries(around(STAFF_PIN))) assert.equal((await staff(value)).status, 200, "staff: " + name);
    for (const [name, value] of Object.entries(around(STUDENT_PIN))) assert.equal((await student(value)).status, 200, "student: " + name);
    assert.equal((await staff(STAFF_PIN, " admin-1 ")).status, 200, "a pasted login ID works too");
  });
});

test("anything that is not the PIN is still refused, with one message that reveals nothing", async () => {
  const wrong = ["135791", "13579", "1357900", "135 790", "135-790", "x135790", "１３５７９０", "", " ", null, ["135790"], { pin: "135790" }];
  const messages = new Set();
  for (const value of wrong) await withBox(async ({ staff }) => {
    const reply = await staff(value);
    assert.equal(reply.status, 401, JSON.stringify(value));
    messages.add(reply.body.error);
  });
  await withBox(async ({ staff }) => messages.add((await staff(STAFF_PIN, "NOBODY")).body.error));
  assert.equal(messages.size, 1, "wrong PIN and unknown ID read the same");
});

test("spaces in the PIN or the login ID give no extra tries", async () => {
  await withBox(async ({ staff }) => {
    for (let i = 0; i < 8; i++) assert.equal((await staff("99999" + i + " ", " ".repeat(i) + "ADMIN-1")).status, 401);
    assert.equal((await staff(STAFF_PIN, "​ADMIN-1")).status, 429, "locked even with the right PIN");
  });
});

test("accounts made before this change keep working: same scrypt format, no rehash", async () => {
  await withBox(async ({ box, staff, adminId }) => {
    const { db, schema } = box.box;
    const old = "00112233445566778899aabbccddeeff:" + scryptSync("24681357", "00112233445566778899aabbccddeeff", 32).toString("hex");
    db.update(schema.staff).set({ pinHash: old }).where(eq(schema.staff.id, adminId)).run();
    assert.equal((await staff("24681357")).status, 200);
    assert.equal((await staff("24681357 ")).status, 200);
    assert.equal(db.select().from(schema.staff).where(eq(schema.staff.id, adminId)).get().pinHash, old);
  });
});

test("a credential stored with a real space still matches exactly", async () => {
  await withBox(async ({ box, staff, adminId }) => {
    const salt = "ffeeddccbbaa99887766554433221100";
    box.box.db.update(box.box.schema.staff).set({ pinHash: salt + ":" + scryptSync("135790 ", salt, 32).toString("hex") }).where(eq(box.box.schema.staff.id, adminId)).run();
    assert.equal((await staff("135790 ")).status, 200);
    assert.equal((await staff("135790")).status, 401);
  });
});

test("reset and changed PINs: new works when pasted, old stops", async () => {
  await withBox(async ({ box, staff, student, post, get, adminId, studentId }) => {
    const reset = box.service.resetAdminPin(adminId);
    assert.equal((await staff(STAFF_PIN)).status, 401);
    const token = (await staff(reset.pin + " ")).body.token;
    assert.ok(token);
    const other = (await staff(reset.pin)).body.token;
    assert.equal((await post("/staff/me/pin", { currentPin: "000000", newPin: "864200" }, token)).status, 400);
    assert.equal((await post("/staff/me/pin", { currentPin: reset.pin, newPin: "12" }, token)).status, 400);
    assert.equal((await post("/staff/me/pin", { currentPin: reset.pin + " ", newPin: " 864200 " }, token)).status, 200);
    assert.equal((await get("/staff/overview", token)).status, 200, "this sign-in continues");
    assert.equal((await get("/staff/overview", other)).status, 401, "other sign-ins end");
    assert.equal((await staff("864200")).status, 200, "stored without the pasted spaces");
    const card = (await post("/staff/students/" + studentId + "/reset-pin", {}, token)).body;
    assert.equal((await student(card.pin + "\r\n")).status, 200);
  });
});

test("staff accounts: admin adds, resets and switches off; others can't", async () => {
  await withBox(async ({ staff, post, get, adminId }) => {
    const admin = (await staff(STAFF_PIN)).body.token;
    const made = await post("/staff/team", { loginId: "tch-1", name: "Test Teacher", role: "teacher" }, admin);
    assert.equal(made.status, 201);
    assert.match(made.body.pin, /^\d{8}$/);
    assert.equal((await post("/staff/team", { loginId: "TCH-1", name: "Twin", role: "teacher" }, admin)).status, 409);
    const teacher = (await staff(made.body.pin, "TCH-1")).body.token;
    assert.equal((await get("/staff/team", teacher)).status, 403);
    assert.equal((await post("/staff/team/" + adminId + "/disable", {}, teacher)).status, 403);
    assert.equal((await post("/staff/team/" + adminId + "/disable", {}, admin)).status, 409, "not yourself");
    assert.equal((await post("/staff/team/" + adminId + "/reset-pin", {}, admin)).status, 403, "admin PINs: server PC only");
    assert.ok(!JSON.stringify((await get("/staff/team", admin)).body).includes("pinHash"));
    assert.equal((await post("/staff/team/" + made.body.id + "/disable", {}, admin)).status, 200);
    assert.equal((await get("/staff/overview", teacher)).status, 401, "signed out at once");
    assert.equal((await staff(made.body.pin, "TCH-1")).status, 401);
    await post("/staff/team/" + made.body.id + "/enable", {}, admin);
    assert.equal((await staff(made.body.pin, "TCH-1")).status, 200);
    const log = (await get("/staff/changes", admin)).body;
    assert.ok(log.some(row => row.action === "staff.disable" && row.staffName === "Test Admin"));
    assert.ok(!JSON.stringify(log).includes(made.body.pin), "PINs are never logged");
  });
});

test("helpers", () => {
  assert.equal(pinDigits(" 135790 "), "135790");
  assert.equal(pinDigits("13 57 90"), null);
  assert.equal(normalLoginId("﻿ ss3-001 "), "SS3-001");
});

test("in a browser: copy a PIN out of a sentence by double-click, paste it, sign in", { skip: !chromium && "Playwright not installed" }, async () => {
  await withBox(async ({ base }) => {
    const browser = await chromium.launch();
    try {
      const context = await browser.newContext();
      const page = await context.newPage(), notes = await context.newPage();
      await notes.setContent("<p>New PIN for ADMIN-1: <b id=pin>" + STAFF_PIN + "</b> — write it down now</p>");
      await notes.dblclick("#pin");
      await notes.keyboard.press("Control+c");
      await page.goto(base + "/admin.html");
      await page.fill("#login-id", "admin-1");
      await page.focus("#login-pin");
      await page.keyboard.press("Control+v");
      assert.equal((await page.inputValue("#login-pin")).trim(), STAFF_PIN);
      await page.keyboard.press("Enter");
      await page.waitForSelector("#login", { state: "hidden", timeout: 5000 });
    } finally { await browser.close(); }
  });
});
