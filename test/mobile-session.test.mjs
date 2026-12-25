// GradePath Mobile signs in with a token instead of a cookie. What a browser may do must not change because of it.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";
import { forward } from "../api/gateway.mjs";
import { createTenancy } from "../server/tenancy.mjs";
import { migratedDatabase } from "./helpers/pglite.mjs";

async function start(env = {}, options = {}) {
  const config = settings(env); config.database = ":memory:";
  const { server, db } = createApp(config, async () => { throw new Error("no internet"); }, options);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const send = async (path, { method = "GET", body, headers = {} } = {}) => {
    const response = await fetch(base + "/api" + path, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, cookie: response.headers.get("set-cookie"), cors: response.headers.get("access-control-allow-origin"), data: await response.json().catch(() => ({})) };
  };
  return { base, db, send, stop: () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }) };
}
const APP = { "x-gradepath-client": "mobile" }, who = { email: "ada@example.test", password: "correct horse battery" };
const bearer = token => ({ ...APP, authorization: "Bearer " + token });

test("the app signs in with a token, never a cookie, and signing out ends it", async () => {
  const s = await start();
  try {
    const made = await s.send("/register", { method: "POST", body: who, headers: APP });
    assert.equal(made.status, 201); assert.equal(made.cookie, null); assert.equal(made.cors, null);
    const { token, expires } = made.data.session;
    assert.match(token, /^[\w-]{43}$/); assert.ok(expires > Date.now() + 86_400_000);
    assert.equal((await s.send("/status", { headers: bearer(token) })).data.account.email, who.email);
    assert.equal((await s.send("/account/profile", { method: "PUT", body: { name: "Ada" }, headers: bearer(token) })).data.account.name, "Ada");
    const stored = await s.db.prepare("SELECT hash FROM sessions").all();
    assert.ok(stored.every(row => row.hash !== token), "only a digest is stored");
    assert.equal((await s.send("/logout", { method: "POST", body: {}, headers: bearer(token) })).status, 200);
    assert.equal((await s.send("/practice", { headers: bearer(token) })).status, 401);
  } finally { await s.stop(); }
});

test("a browser keeps its rules: same origin, cookies, and no token handed to a page", async () => {
  const s = await start();
  try {
    assert.equal((await s.send("/register", { method: "POST", body: who })).status, 403, "no Origin");
    const web = await s.send("/register", { method: "POST", body: who, headers: { origin: s.base } });
    assert.equal(web.status, 201); assert.match(web.cookie, /HttpOnly/); assert.equal(web.data.session, undefined);
    const cookie = web.cookie.split(";")[0], token = cookie.split("=")[1];
    assert.equal((await s.send("/status", { headers: { ...APP, cookie } })).data.account, null, "adding the app's header doesn't borrow the cookie");
    assert.equal((await s.send("/account/profile", { method: "PUT", body: { name: "x" }, headers: { ...APP, cookie } })).status, 401);
    assert.equal((await s.send("/account/profile", { method: "PUT", body: { name: "x" }, headers: { cookie, origin: "https://evil.example" } })).status, 403);
    assert.equal((await s.send("/status", { headers: { authorization: "Bearer " + token } })).data.account, null, "a token needs the app's header");
    const preflight = await fetch(s.base + "/api/login", { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "POST", "access-control-request-headers": "x-gradepath-client" } });
    assert.equal(preflight.headers.get("access-control-allow-origin"), null, "another site can't send the header");
  } finally { await s.stop(); }
});

test("expired and made-up tokens are refused, and signing out everywhere ends every device", async () => {
  const s = await start();
  try {
    const phone = (await s.send("/register", { method: "POST", body: who, headers: APP })).data.session.token;
    const tablet = (await s.send("/login", { method: "POST", body: who, headers: APP })).data.session.token;
    const cookie = (await s.send("/login", { method: "POST", body: who, headers: { origin: s.base } })).cookie.split(";")[0];
    assert.equal((await s.send("/practice", { headers: bearer("x".repeat(43)) })).status, 401);
    assert.equal((await s.send("/practice", { headers: bearer("' OR 1=1 --") })).status, 401);
    assert.equal((await s.send("/account/sign-out-everywhere", { method: "POST", body: {}, headers: bearer(phone) })).status, 200);
    for (const headers of [bearer(phone), bearer(tablet), { cookie }]) assert.equal((await s.send("/practice", { headers })).status, 401);
    const again = (await s.send("/login", { method: "POST", body: who, headers: APP })).data.session.token;
    await s.db.prepare("UPDATE sessions SET expires=?").run(Date.now() - 1);
    assert.equal((await s.send("/practice", { headers: bearer(again) })).status, 401);
  } finally { await s.stop(); }
});

test("the app may look up a centre booking but not write a centre's exam", async () => {
  const { db } = await migratedDatabase(), s = await start({}, { tenancy: createTenancy(db) });
  try {
    for (const step of ["start", "save"]) {
      const refused = await s.send("/exam/" + step, { method: "POST", body: { code: "ABCDE" }, headers: APP });
      assert.equal(refused.status, 403); assert.match(refused.data.error, /centre's computers/);
    }
    assert.equal((await s.send("/exam/view", { method: "POST", body: { code: "ABCDE" }, headers: APP })).status, 404);
    assert.equal((await s.send("/exam/start", { method: "POST", body: { code: "ABCDE" }, headers: { origin: s.base } })).status, 404, "a browser is answered as before");
  } finally { await s.stop(); }
});

test("version notices appear only when they are set, and must be real versions", async () => {
  const quiet = await start(), told = await start({ GRADEPATH_MOBILE_LATEST: "1.2.0", GRADEPATH_MOBILE_MINIMUM: "1.0.0" });
  try {
    assert.equal((await quiet.send("/status")).data.mobileApp, undefined);
    assert.deepEqual((await told.send("/status")).data.mobileApp, { latest: "1.2.0", minimum: "1.0.0" });
    assert.throws(() => settings({ GRADEPATH_MOBILE_LATEST: "soon" }), /GRADEPATH_MOBILE_LATEST/);
  } finally { await quiet.stop(); await told.stop(); }
});

test("the gateway passes the app's header on", async () => {
  let seen;
  const send = async (url, options) => { seen = options.headers; return Response.json({ ok: true }); };
  const request = new Request("https://site.example/api/gateway?service=account/sign-out-everywhere", { method: "POST", headers: { ...bearer("t".repeat(43)), "content-type": "application/json" }, body: "{}" });
  assert.equal((await forward(request, { GRADEPATH_BACKEND_ORIGIN: "https://backend.example" }, send)).status, 200);
  assert.equal(seen.get("x-gradepath-client"), "mobile"); assert.equal(seen.get("authorization"), "Bearer " + "t".repeat(43));
});
