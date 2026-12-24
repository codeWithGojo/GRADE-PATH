// Error logging without a paid service: one JSON line per event on stdout/stderr, which the host
// (Vercel/Render/a VPS) keeps in its log viewer. No personal data: reports are trimmed and redacted.
const REDACT = [
  [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]"],
  [/\b\d{6,}\b/g, "[number]"],
  [/\b(?:token|key|password|pin|secret)=[^\s&]+/gi, "[secret]"]
];

export function redact(value, max = 300) {
  let text = String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  for (const [pattern, mask] of REDACT) text = text.replace(pattern, mask);
  return text;
}

/* Keeps only the path of a same-site script URL: drops query strings, fragments and other sites. */
function pathOf(value, origin) {
  try {
    const url = new URL(String(value || ""), origin);
    return url.origin === origin ? url.pathname.slice(0, 120) : "(other site)";
  } catch { return ""; }
}

const whole = value => Number.isSafeInteger(value) && value >= 0 && value < 1e7 ? value : undefined;

/* Turns a browser report into a safe log record, or null if it is not a report. */
export function cleanClientReport(input, origin) {
  if (!input || typeof input !== "object" || !["error", "rejection"].includes(input.kind)) return null;
  return {
    kind: input.kind, message: redact(input.message), source: pathOf(input.source, origin),
    line: whole(input.line), column: whole(input.column), page: pathOf(input.page, origin),
    stack: redact(input.stack, 600), build: redact(input.build, 40)
  };
}

export function logEvent(level, event, fields = {}, out = console) {
  const record = JSON.stringify({ at: new Date().toISOString(), level, event, ...fields });
  (level === "error" ? out.error : out.log).call(out, record);
}

/* Server failures: the error type and where it was thrown, never request bodies or messages with user data. */
export function serverFailure(error, request, pathname) {
  const frame = String(error?.stack || "").split("\n").find(line => line.includes("/server")) || "";
  return { method: request.method, path: pathname.slice(0, 120), error: error?.code || error?.cause?.code || error?.name || "Error", at_frame: redact(frame.trim(), 200) };
}
