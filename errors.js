/* Sends uncaught browser errors to /api/client-error so they show up in the server logs.
   Loaded first and kept tiny. At most 5 reports per page, no duplicates, nothing sent while offline.
   Reports carry the error text and script location only; the server trims and redacts them again. */
(function () {
  "use strict";
  const seen = new Set();
  let sent = 0;
  function report(kind, message, source, line, column, stack) {
    const key = kind + message + source + line;
    if (sent >= 5 || seen.has(key) || !navigator.onLine || !window.fetch) return;
    seen.add(key);
    sent += 1;
    const body = JSON.stringify({ kind, message: String(message || "").slice(0, 300), source: source || "", line, column,
      stack: String(stack || "").slice(0, 600), page: location.pathname });
    fetch("/api/client-error", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(function () {});
  }
  window.addEventListener("error", function (event) {
    if (!event.message) return; // failed image/script loads have no message; the offline cache covers those
    report("error", event.message, event.filename, event.lineno, event.colno, event.error && event.error.stack);
  });
  window.addEventListener("unhandledrejection", function (event) {
    const reason = event.reason;
    report("rejection", reason && reason.message ? reason.message : String(reason), "", 0, 0, reason && reason.stack);
  });
})();
