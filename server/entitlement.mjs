// Plus access rules, kept pure so they can be tested without a database or Paystack.
// A failed renewal (Paystack invoice.payment_failed → status "attention") does not cut access at once:
// the student keeps access for `graceDays` after the paid period ends while Paystack retries the card.
const DAY = 86_400_000;

export function entitlement({ paidUntil = null, status = "", now = Date.now(), graceDays = 3 } = {}) {
  if (!Number.isFinite(paidUntil)) return { state: "none", active: false, graceUntil: null };
  if (paidUntil > now) return { state: "active", active: true, graceUntil: null };
  const graceUntil = paidUntil + Math.max(0, graceDays) * DAY;
  if (status === "attention" && now < graceUntil) return { state: "grace", active: true, graceUntil };
  return { state: "expired", active: false, graceUntil: null };
}

export function graceDaysFrom(value, fallback = 3) {
  if (value === undefined || value === "") return fallback;
  const days = Number(value);
  if (!Number.isInteger(days) || days < 0 || days > 14) throw new Error("BILLING_GRACE_DAYS must be a whole number from 0 to 14.");
  return days;
}
