const paths = new Set([
  "status", "register", "login", "logout", "workspace", "benchmark",
  "account/email", "account/email/confirm", "account/study-profile", "admin/allowance", "account/profile", "password/forgot", "password/reset", "account", "account/verify", "account/verify/request", "account/export", "account/sign-out-everywhere",
  "support", "announcements", "tutor", "client-error", "download/apps", "download/school-box", "billing/start", "billing/verify", "billing/manage", "webhooks/paystack", "jobs/daily"
]);
/* School and School Box routes carry ids, so they are matched by shape rather than listed. */
const schoolPaths = /^(schools(\/[\w-]{1,64}\/[a-z-]{3,20}(\/[\w-]{1,64}(\/[a-z-]{3,20})?)?)?|platform\/schools(\/[\w-]{1,64}\/status)?|device\/(register|status|sync|roster|tutor)|invites\/accept|guardian\/(preview|accept|preferences|children(\/[\w-]{1,64}(\/(respond|withdraw|report-cards(\/[\w-]{1,64})?))?)?)|guardian\/children\/[\w-]{1,64}\/(record|courses|messages|files\/[\w-]{1,64}|documents(\/[\w-]{1,64})?)|student(\/[\w-]{1,64}(\/(courses|documents(\/[\w-]{1,64})?|(assignments|files|report-cards|jamb)\/[\w-]{1,64}))?)?|admissions\/[a-z0-9-]{3,40}|applications\/(status|documents)|centre-page\/[a-z0-9-]{3,40}|exam\/(view|start|save)|centres(\/[\w-]{1,64}(\/[a-z-]{3,20}(\/[\w-]{1,64}(\/[a-z-]{3,20})?)?)?)?|(centre|organisation)-invites\/accept|organisations(\/[\w-]{1,64}\/[a-z-]{3,20}(\/[\w-]{1,64}\/remove)?)?|school-organisation\/[\w-]{1,64}(\/(join|leave))?|plan\/(school|organisation|centre)\/[\w-]{1,64}(\/(trial|checkout|verify|change|invoices)(\/[\w-]{1,64})?)?|platform\/(centres|plans|customers|revenue|reminders)(\/[\w-]{1,64})?|notifications(\/read)?)$/;
const practicePaths = /^practice(\/(sync|leaderboard|sessions(\/[\w-]{8,64}(\/submit)?)?))?$/;
const waecPaths = /^waec\/(bank|attempts|mark|generate|flags)$/;
const supportPaths = /^support\/[\w-]{1,64}$/;
const known = path => paths.has(path) || supportPaths.test(path) || schoolPaths.test(path) || practicePaths.test(path) || waecPaths.test(path);
const unavailable = { online: false, aiConfigured: false, billingMode: "", account: null };

function json(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

/* The rewrite in vercel.json adds ?service=…; everything else in the query belongs to the request. */
function queryOf(url) {
  const query = new URLSearchParams(url.searchParams);
  query.delete("service");
  return query.size ? "?" + query : "";
}

export async function forward(request, environment = process.env, send = fetch) {
  const url = new URL(request.url);
  const path = url.searchParams.get("service") || "";
  if (!known(path)) return json({ error: "Page not found." }, 404);
  const configured = environment.GRADEPATH_BACKEND_ORIGIN;
  const billing = environment.GRADEPATH_ENABLE_HOSTED_CHECKOUT === "true";
  if (!configured || (!billing && (path.startsWith("billing/") || path.startsWith("webhooks/") || /^plan\/.+\/(checkout|verify)$/.test(path)))) {
    return path === "status" ? json(unavailable) : json({ error: "This service is not available yet." }, 503);
  }
  try {
    const upstream = new URL(configured);
    if (upstream.protocol !== "https:" || upstream.origin === url.origin || upstream.username || upstream.password) throw new Error();
    const headers = new Headers();
    for (const name of ["content-type", "accept", "origin", "cookie", "x-paystack-signature", "authorization", "x-gradepath-client"]) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    const client = (request.headers.get("x-vercel-forwarded-for") || request.headers.get("x-forwarded-for") || "").split(",")[0].trim();
    if (client) headers.set("x-gradepath-client-ip", client);
    const body = ["GET", "HEAD"].includes(request.method) ? undefined : await request.arrayBuffer();
    if (body && body.byteLength > 3_500_000) return json({ error: "This request is too large." }, 413);
    const result = await send(new URL("/api/" + path + queryOf(url), upstream), {
      method: request.method, headers, body, redirect: "error", signal: AbortSignal.timeout(39_000)
    });
    const output = new Headers({ "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" });
    if (result.headers.get("content-type")?.includes("application/x-ndjson")) output.set("Content-Type", "application/x-ndjson");
    const disposition = result.headers.get("content-disposition");
    if (disposition && /^attachment; filename="[\w.-]+"$/.test(disposition)) output.set("Content-Disposition", disposition);
    for (const cookie of result.headers.getSetCookie()) output.append("Set-Cookie", cookie);
    if (!billing && ["status", "register", "login", "logout"].includes(path) && result.ok) {
      const session = await result.json();
      session.billingMode = "";
      return new Response(JSON.stringify(session), { status: result.status, headers: output });
    }
    return new Response(result.body, { status: result.status, headers: output });
  } catch {
    return json({ error: "The GradePath service is temporarily unavailable." }, 503);
  }
}

let application;
export default async function gateway(req, res) {
  const origin = "https://" + req.headers.host;
  const url = new URL(req.url, origin);
  const path = url.searchParams.get("service") || url.pathname.replace(/^\/api\//, "");
  if (process.env.DATABASE_URL && known(path)) {
    const [{ createApp }, { settings }] = await Promise.all([import("../server.mjs"), import("../server/config.mjs")]);
    if (!application) {
      const config = settings(process.env);
      config.trustProxy = true;
      config.payment.enabled &&= config.payment.mode === "test" && process.env.GRADEPATH_ENABLE_HOSTED_CHECKOUT === "true";
      /* Schools and centres pay through the same switch: hosted payments stay off until the owner turns them on. */
      config.payment.institutions &&= config.payment.mode === "test" && process.env.GRADEPATH_ENABLE_HOSTED_CHECKOUT === "true";
      application = createApp(config);
    }
    req.url = "/api/" + path + queryOf(url);
    req.headers["x-gradepath-client-ip"] = String(req.headers["x-vercel-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
    application.server.emit("request", req, res);
    return;
  }
  url.searchParams.set("service", path);
  const request = new Request(url, { method: req.method, headers: req.headers,
    ...(["GET","HEAD"].includes(req.method) ? {} : { body: req, duplex: "half" }) });
  const result = await forward(request);
  res.statusCode = result.status;
  for (const [key, value] of result.headers) if (key !== "set-cookie") res.setHeader(key, value);
  if (result.headers.getSetCookie().length) res.setHeader("Set-Cookie", result.headers.getSetCookie());
  res.end(Buffer.from(await result.arrayBuffer()));
}
