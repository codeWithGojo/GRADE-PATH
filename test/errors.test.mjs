import test from "node:test";
import assert from "node:assert/strict";
import { cleanClientReport, redact, logEvent, serverFailure } from "../server/errors.mjs";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";

test("client error reports are trimmed and redacted before logging", () => {
  const origin = "https://gradepath.example";
  assert.equal(cleanClientReport({ kind: "other" }, origin), null);
  const r = cleanClientReport({ kind: "error", message: "Failed for ada@example.com code 08031234567 token=abc123", source: origin + "/app.js?x=1#y",
    line: 12, column: -4, page: "https://evil.example/p", stack: "x".repeat(2000) }, origin);
  assert.equal(r.message, "Failed for [email] code [number] [secret]");
  assert.equal(r.source, "/app.js");
  assert.equal(r.page, "(other site)");
  assert.equal(r.line, 12);
  assert.equal(r.column, undefined);
  assert.equal(r.stack.length, 600);
  assert.equal(redact("a\n\n b"), "a b");
});

test("log lines are single JSON records, and server failures hide request data", () => {
  const lines = [];
  logEvent("error", "server_error", { path: "/api/x" }, { error: line => lines.push(line), log: () => {} });
  assert.equal(JSON.parse(lines[0]).event, "server_error");
  const failure = serverFailure(Object.assign(new Error("password=hunter2 for ada@example.com"), { code: "EBAD" }), { method: "POST" }, "/api/login");
  assert.deepEqual([failure.error, failure.path, failure.method], ["EBAD", "/api/login", "POST"]);
  assert.doesNotMatch(JSON.stringify(failure), /hunter2|ada@/);
});

test("POST /api/client-error logs a cleaned report and returns 204", async () => {
  const config = settings({});
  config.database = ":memory:";
  const { server } = createApp(config);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  const logged = [];
  const original = console.error;
  console.error = line => logged.push(line);
  try {
    const send = (body, from = origin) => fetch(origin + "/api/client-error", { method: "POST", headers: { Origin: from, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    assert.equal((await send({ kind: "error", message: "boom for ada@example.com", source: origin + "/app.js", line: 3, column: 1, page: "/practice" })).status, 204);
    assert.equal((await send({ kind: "nonsense" })).status, 204);
    assert.equal((await send({ kind: "error", message: "x" }, "https://elsewhere.test")).status, 403);
    const records = logged.map(line => JSON.parse(line)).filter(r => r.event === "client_error");
    assert.equal(records.length, 1);
    assert.deepEqual([records[0].message, records[0].source, records[0].page], ["boom for [email]", "/app.js", "/practice"]);
  } finally {
    console.error = original;
    await new Promise(resolve => server.close(resolve));
  }
});
