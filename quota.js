/* Free-tier limits (owner decision, 15 Dec 2026): 1 JAMB CBT mock per week and 3 practice sets per day.
   Plus (including the billing grace period) has no limit. Usage is logged when a mock or set STARTS,
   so abandoning one does not give it back. Pure functions; the browser stores the log in localStorage. */
(function (root) {
  "use strict";

  const LIMITS = { mock: { count: 1, per: "week" }, set: { count: 3, per: "day" } };
  const KEY = "gradepath-usage-v1";

  const pad = n => String(n).padStart(2, "0");
  const localDay = ms => { const d = new Date(ms); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
  /* Start of the local day / Monday-start week containing ms. */
  function periodStart(ms, per) {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    if (per === "week") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d.getTime();
  }
  function periodEnd(ms, per) {
    const d = new Date(periodStart(ms, per));
    d.setDate(d.getDate() + (per === "week" ? 7 : 1));
    return d.getTime();
  }

  /* log: [{ kind: "mock"|"set", at: ms }]. Returns { allowed, used, limit, per, resetsAt }. */
  function check(log, kind, { now = Date.now(), plus = false } = {}) {
    const rule = LIMITS[kind];
    if (!rule) throw new Error("Unknown usage kind: " + kind);
    if (plus) return { allowed: true, used: 0, limit: Infinity, per: rule.per, resetsAt: null };
    const start = periodStart(now, rule.per);
    const used = (Array.isArray(log) ? log : []).filter(entry => entry?.kind === kind && entry.at >= start && entry.at <= now).length;
    return { allowed: used < rule.count, used, limit: rule.count, per: rule.per, resetsAt: periodEnd(now, rule.per) };
  }

  /* Keeps the log small: only the current week matters for any rule. */
  function record(log, kind, now = Date.now()) {
    const keepFrom = periodStart(now, "week");
    return [...(Array.isArray(log) ? log : []).filter(entry => entry?.at >= keepFrom), { kind, at: now }];
  }

  function message(result) {
    if (result.allowed) return "";
    const when = new Date(result.resetsAt);
    const day = when.toLocaleDateString(undefined, { weekday: "long" });
    return result.per === "week"
      ? "Free accounts get 1 full JAMB mock a week. Your next free mock opens on " + day + ". Plus gives you unlimited mocks."
      : "Free accounts get 3 practice sets a day. More open tomorrow, or get unlimited practice with Plus.";
  }

  /* Browser helper: checks and, if allowed, records one use. storage = localStorage-like. */
  function tryUse(kind, { storage, plus = false, now = Date.now() } = {}) {
    let log = [];
    try { log = JSON.parse(storage?.getItem(KEY) || "[]"); } catch { log = []; }
    const result = check(log, kind, { now, plus });
    if (result.allowed && !plus) {
      try { storage?.setItem(KEY, JSON.stringify(record(log, kind, now))); } catch { /* storage full: allow, don't block study */ }
    }
    return { ...result, message: message(result) };
  }

  const quota = { LIMITS, KEY, check, record, message, localDay, periodStart, tryUse };
  if (typeof module !== "undefined" && module.exports) module.exports = quota;
  else root.GradePathQuota = quota;
})(globalThis);
