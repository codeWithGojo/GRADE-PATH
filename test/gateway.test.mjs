import test from "node:test";
import assert from "node:assert/strict";
import { forward } from "../api/gateway.mjs";

test("gateway forwards the real client IP and download header, and allows account routes", async () => {
  let seen;
  const send = async (url, init) => {
    seen = { url: String(url), headers: init.headers };
    return new Response("{}", { headers: { "content-disposition": 'attachment; filename="gradepath-account.json"' } });
  };
  const env = { GRADEPATH_BACKEND_ORIGIN: "https://backend.example.test" };
  const request = new Request("https://gradepath.example.test/api/account/export?service=account/export", {
    headers: { "x-vercel-forwarded-for": "203.0.113.9, 10.0.0.1", "x-gradepath-client-ip": "spoofed" }
  });
  const result = await forward(request, env, send);
  assert.equal(seen.url, "https://backend.example.test/api/account/export");
  assert.equal(seen.headers.get("x-gradepath-client-ip"), "203.0.113.9");
  assert.match(result.headers.get("content-disposition"), /attachment/);
  assert.equal((await forward(new Request("https://gradepath.example.test/?service=nope"), env, send)).status, 404);
});

test("gateway passes school and School Box routes, with the device's Authorization header, and nothing similar", async () => {
  let seen;
  const send = async (url, init) => { seen = { url: String(url), headers: init.headers }; return new Response("{}"); };
  const env = { GRADEPATH_BACKEND_ORIGIN: "https://backend.example.test" };
  const call = service => forward(new Request("https://gradepath.example.test/?service=" + service, {
    headers: { authorization: "Device " + "a".repeat(43) } }), env, send);
  for (const service of ["schools", "schools/abc-123/devices", "schools/abc/devices/dev-1/revoke", "schools/abc/results", "schools/abc/sync-history", "device/status", "device/sync", "device/register", "device/roster", "invites/accept", "schools/abc/overview", "schools/abc/terms/t-1/current", "schools/abc/staff/u-1/remove",
    "guardian/preview", "guardian/accept", "guardian/preferences", "guardian/children", "guardian/children/s-1", "guardian/children/s-1/respond",
    "guardian/children/s-1/withdraw", "guardian/children/s-1/report-cards/t-1", "notifications", "notifications/read", "schools/abc/guardians/g-1/suspend"]) {
    assert.equal((await call(service)).status, 200, service);
  }
  assert.equal(seen.headers.get("authorization"), "Device " + "a".repeat(43));
  for (const service of ["schools/abc", "schools/abc/x", "schools/abc/OVERVIEW", "device/other", "schools/a/devices/b/c/d", "schools/../x/results", "invites/list", "guardian/other", "guardian/children/s-1/report-cards/t-1/x", "notifications/delete"]) {
    assert.equal((await call(service)).status, 404, service);
  }
});

test("the gateway keeps the rest of the query, and knows the help routes", async () => {
  const seen = [], send = async url => { seen.push(String(url)); return Response.json({}); }, env = { GRADEPATH_BACKEND_ORIGIN: "https://api.example.test" };
  const call = query => forward(new Request("https://gradepath.example.test/api/x?" + query), env, send).then(r => r.status);
  assert.equal(await call("service=practice/leaderboard&period=week&subject=physics"), 200);
  assert.equal(await call("service=support/abc-1"), 200); assert.equal(await call("service=announcements"), 200); assert.equal(await call("service=support/a/b"), 404);
  assert.deepEqual(seen, ["practice/leaderboard?period=week&subject=physics", "support/abc-1", "announcements"].map(path => "https://api.example.test/api/" + path));
});

test("every page the server answers under a school, a student and a guardian gets past the gateway", async () => {
  const { readFileSync } = await import("node:fs"), read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
  const env = { GRADEPATH_BACKEND_ORIGIN: "https://api.example.test" }, send = async () => Response.json({}), missing = [];
  const paths = new Set(["exam/view", "exam/start", "exam/save", "student/link"]);
  for (const file of ["server.mjs", "server/school-routes.mjs"]) for (const [, path] of read(file).matchAll(/^\s+"(?:GET|POST) ([a-z-]+(?:\/:id)?(?:\/[a-z-]+)?)":/gm)) paths.add("schools/s-1/" + path.replace(":id", "i-1"));
  for (const [, path] of read("server/institution-routes.mjs").matchAll(/"(?:GET|POST) ([a-z-]+(?:\/:id)?(?:\/[a-z-]+)?)":/g)) if (!/^(join|leave|trial|checkout|verify|change|invoices)/.test(path)) paths.add("centres/c-1/" + path.replace(":id", "i-1"));
  const areas = (source, start) => new RegExp(start + ".*?\\(([a-z|-]+)\\)\\(\\?:").exec(source)[1].split("|"), routes = read("server/school-routes.mjs");
  const mine = areas(routes, "const student = "), child = areas(routes, "const child = ");
  assert.deepEqual(mine, ["assignments", "files", "report-cards", "courses", "jamb", "documents"]); assert.deepEqual(child, ["record", "messages", "files", "courses", "documents"]); paths.add("student/s-1/documents"); paths.add("guardian/children/s-1/documents/i-1");
  for (const area of mine) paths.add("student/s-1/" + area + (area === "courses" ? "" : "/i-1"));
  for (const area of child) paths.add("guardian/children/s-1/" + area + (area === "files" ? "/i-1" : ""));
  assert.ok(paths.size > 150, "found " + paths.size);
  for (const path of paths) if ((await forward(new Request("https://gradepath.example.test/api/x?service=" + path), env, send)).status !== 200) missing.push(path);
  assert.deepEqual(missing, []);
});
