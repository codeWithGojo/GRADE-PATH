// A linked School Box asks GradePath's tutor with its device secret. Limits are per box and for all boxes.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";
import { createTenancy } from "../server/tenancy.mjs";
import { migratedDatabase, addUser } from "./helpers/pglite.mjs";

let server, base, pg, asked = 0;
before(async () => {
  const database = await migratedDatabase(); pg = database.pg;
  const config = settings({ OPENAI_API_KEY: "test-key", AI_BOX_LIMIT: "2" });
  config.database = ":memory:";
  const fetcher = async () => { asked += 1; return { ok: true, status: 200, json: async () => ({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ answer: "Hello", source_ids: [], questions: [] }) }] }] }) }; };
  ({ server } = createApp(config, fetcher, { tenancy: createTenancy(database.db) }));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  base = "http://127.0.0.1:" + server.address().port;
});
after(() => new Promise(resolve => server.close(resolve)));

async function call(path, body, headers = {}) {
  const response = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json", origin: base, ...headers }, body: JSON.stringify(body) });
  return { status: response.status, data: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
}

test("a linked box gets answers up to its daily limit; anyone else is refused", async () => {
  const owner = await call("/api/register", { email: "owner@school.example", password: "correct horse battery" });
  await addUser(pg, owner.data.account.id, "owner@school.example");
  const cookie = { cookie: owner.cookie };
  const school = (await call("/api/schools", { name: "Unity College", slug: "unity" }, cookie)).data.school;
  const code = (await call("/api/schools/" + school.id + "/devices", { name: "Lab PC" }, cookie)).data.code;
  const box = (await call("/api/device/register", { code, appVersion: "0.3.0" })).data;
  const secret = { authorization: "Device " + box.secret };
  const question = { mode: "explain", question: "What is force?" };
  assert.equal((await call("/api/device/tutor", question)).status, 401);
  assert.equal((await call("/api/device/tutor", { mode: "explain", question: "" }, secret)).status, 400);
  assert.equal(asked, 0);
  assert.equal((await call("/api/device/tutor", question, secret)).data.answer, "Hello");
  assert.equal((await call("/api/device/tutor", question, secret)).status, 200);
  assert.equal((await call("/api/device/tutor", question, secret)).status, 429);
  assert.equal(asked, 2);
});
