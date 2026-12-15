import test from "node:test";
import assert from "node:assert/strict";
import { entitlement, graceDaysFrom } from "../server/entitlement.mjs";
const DAY = 86_400_000, now = Date.UTC(2026, 11, 16);

test("paid period gives access", () => {
  assert.deepEqual(entitlement({ paidUntil: now + DAY, status: "active", now }), { state: "active", active: true, graceUntil: null });
  assert.deepEqual(entitlement({ now }), { state: "none", active: false, graceUntil: null });
});

test("a failed renewal keeps access for the grace period only", () => {
  const ended = now - DAY;
  assert.deepEqual(entitlement({ paidUntil: ended, status: "attention", now, graceDays: 3 }), { state: "grace", active: true, graceUntil: ended + 3 * DAY });
  assert.equal(entitlement({ paidUntil: now - 3 * DAY, status: "attention", now, graceDays: 3 }).state, "expired", "grace ends exactly at the limit");
  assert.equal(entitlement({ paidUntil: ended, status: "attention", now, graceDays: 0 }).state, "expired");
  assert.equal(entitlement({ paidUntil: ended, status: "active", now }).state, "expired", "no grace without a failed charge");
  assert.equal(entitlement({ paidUntil: ended, status: "cancelled", now }).state, "expired", "cancelled plans get no grace");
});

test("grace days configuration is validated", () => {
  assert.equal(graceDaysFrom(undefined), 3);
  assert.equal(graceDaysFrom(""), 3);
  assert.equal(graceDaysFrom("5"), 5);
  for (const bad of ["-1", "15", "2.5", "three"]) assert.throws(() => graceDaysFrom(bad), /BILLING_GRACE_DAYS/);
});
