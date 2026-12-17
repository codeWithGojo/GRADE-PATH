import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Q = require("../quota.js");
const at = (day, hour = 10) => new Date(day + "T" + String(hour).padStart(2, "0") + ":00:00").getTime(); // local time
// 2026-12-16 is a Wednesday.

test("free accounts get one mock per Monday-start week", () => {
  const now = at("2026-12-16");
  assert.deepEqual({ ...Q.check([], "mock", { now }), resetsAt: undefined }, { allowed: true, used: 0, limit: 1, per: "week", resetsAt: undefined });
  const log = Q.record([], "mock", at("2026-12-14", 9));
  const blocked = Q.check(log, "mock", { now });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.resetsAt, at("2026-12-21", 0), "opens again next Monday at midnight");
  assert.match(Q.message(blocked), /1 full JAMB mock a week.*Monday/);
  assert.equal(Q.check(Q.record([], "mock", at("2026-12-13", 23)), "mock", { now }).allowed, true, "last Sunday's mock does not count");
});

test("free accounts get three practice sets per local day", () => {
  let log = [];
  const now = at("2026-12-16", 18);
  for (const hour of [8, 12, 15]) log = Q.record(log, "set", at("2026-12-16", hour));
  const result = Q.check(log, "set", { now });
  assert.deepEqual([result.allowed, result.used, result.limit], [false, 3, 3]);
  assert.match(Q.message(result), /3 practice sets a day/);
  assert.equal(Q.check(log, "set", { now: at("2026-12-17", 0) + 1 }).allowed, true, "resets at local midnight");
  assert.equal(Q.check(log, "mock", { now }).allowed, true, "sets and mocks are counted separately");
});

test("Plus is unlimited and the log stays small", () => {
  const log = Q.record(Q.record([], "mock", at("2026-12-14")), "mock", at("2026-12-15"));
  assert.equal(Q.check(log, "mock", { now: at("2026-12-16"), plus: true }).allowed, true);
  const trimmed = Q.record([{ kind: "set", at: at("2026-12-01") }, { kind: "set", at: at("2026-12-14") }], "set", at("2026-12-16"));
  assert.equal(trimmed.length, 2, "entries from earlier weeks are dropped");
  assert.equal(Q.check(null, "set").allowed, true, "missing log is treated as empty");
  assert.throws(() => Q.check([], "essay"), /Unknown usage kind/);
});
