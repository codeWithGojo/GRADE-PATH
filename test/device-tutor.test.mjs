// A linked School Box asks GradePath's tutor with its device secret. Limits are per box and for all boxes.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";
import { createTenancy } from "../server/tenancy.mjs";
import { migratedDatabase, addUser } from "./helpers/pglite.mjs";

let server, base, pg, asked = 0, sent = "", said = { answer: "Hello", source_ids: [], questions: [] };
before(async () => {
  const database = await migratedDatabase(); pg = database.pg;
  const config = settings({ OPENAI_API_KEY: "test-key", AI_BOX_LIMIT: "2" });
  config.database = ":memory:";
  const fetcher = async (url, options) => { asked += 1; sent = options.body; return { ok: true, status: 200, json: async () => ({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(said) }] }] }) }; };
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
  said = { ...said, result: { read: "3x = 9", unclear: "", steps: [{ do: "Divide by 3", math: "x = 3", why: "", simple: "" }], final: "x = 3", check: "", other: "", formulas: [], mistakes: [], similar: [] } };
  const image = "data:image/png;base64," + Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(150_000)]).toString("base64");
  const worked = await call("/api/device/tutor", { mode: "solve", question: "Solve the picture", image }, secret);
  assert.deepEqual([worked.status, worked.data.result?.final], [200, "x = 3"]);
  assert.ok(sent.includes(image), "the photo reaches the AI");
  assert.equal((await call("/api/device/tutor", question, secret)).status, 429);
  assert.equal(asked, 2);
});
