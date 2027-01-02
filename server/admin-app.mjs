// GradePath Super Admin: a separate program from the student site, with its own address, cookie, pages and routes.
// It never reads the student site's session, and the student site has none of these routes. docs/SUPER_ADMIN.md.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { settings } from "./config.mjs";
import { AppError } from "./store.mjs";
import { logEvent, serverFailure } from "./errors.mjs";
import { createTenancy } from "./tenancy.mjs";
import { createKit } from "./school-kit.mjs";
import { createCentres } from "./centres.mjs";
import { createInstitutionBilling } from "./institution-billing.mjs";
import { createMailer } from "./mailer.mjs";
import { createPlatform } from "./platform.mjs";
import { createSupport } from "./support.mjs";
import { createAdminAuth, staffCheck } from "./admin-auth.mjs";
import { createOffice } from "./admin-office.mjs";
import { createWaecOffice } from "./waec-office.mjs";

const root = new URL("../", import.meta.url);
export const ADMIN_FILES = { "/": "admin/index.html", "/admin.css": "admin/admin.css", "/feedback.css": "feedback.css", "/404.html": "admin/404.html", "/favicon.svg": "favicon.svg", "/favicon.ico": "favicon.ico", "/admin.js": "admin/admin.js", "/bank.js": "bank.js", "/workspace-kit.js": "workspace-kit.js", "/motion-lib.js": "motion-lib.js", "/motion-ui.js": "motion-ui.js", "/fonts/inter.woff": "vendor/fonts/inter.woff" };
const TYPES = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", woff: "font/woff", svg: "image/svg+xml", ico: "image/x-icon" };
export const ADMIN_HEADERS = {
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store", "Cross-Origin-Opener-Policy": "same-origin", "Strict-Transport-Security": "max-age=31536000"
};
/* What each level may open. Super Admins may do everything. */
export const LEVELS = {
  support: ["overview", "schools", "decide", "users", "support", "announcements", "centres", "health"],
  billing: ["overview", "schools", "billing"]
};
const allowed = (person, part) => person.level === "super" || Boolean(LEVELS[person.level]?.includes(part));

export function adminSettings(env = process.env) {
  const base = settings(env), url = env.GRADEPATH_ADMIN_URL ? new URL(env.GRADEPATH_ADMIN_URL).origin : "";
  if (url && !url.startsWith("https://") && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url)) throw new Error("GRADEPATH_ADMIN_URL must use https.");
  if (url && url === base.publicOrigin) throw new Error("Super Admin needs its own address, not the student site's.");
  return { ...base, adminOrigin: url, adminKey: env.GRADEPATH_ADMIN_KEY?.trim() || "", setupCode: env.GRADEPATH_ADMIN_SETUP_CODE?.trim() || "",
    passwordOnly: (env.GRADEPATH_ADMIN_PASSWORD_ONLY || "").toLowerCase().split(",").map(e => e.trim()).filter(e => e.includes("@")), siteUrl: base.publicOrigin };
}

async function readJson(request, limit = 20_000) {
  if (request.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json") throw new AppError(415, "Send JSON to this endpoint.");
  const chunks = []; let size = 0;
  for await (const chunk of request) { size += chunk.length; if (size > limit) throw new AppError(413, "This request is too large."); chunks.push(chunk); }
  try { const data = JSON.parse(Buffer.concat(chunks).toString("utf8")); if (data && typeof data === "object" && !Array.isArray(data)) return data; } catch { /* below */ }
  throw new AppError(400, "The request contained invalid JSON.");
}

/* database: a Drizzle Postgres database as the restricted app role. core: the same database for one-time links (postgres.mjs). */
export function createAdminApp(config, { database, core, fetcher = globalThis.fetch, now = () => Date.now() }) {
  const tenancy = createTenancy(database, { now, isPlatform: staffCheck(config.passwordOnly) }), kit = createKit(tenancy, { now }), mailer = createMailer(config.mail ?? {}, fetcher);
  const auth = createAdminAuth(tenancy, { key: config.adminKey, setupCode: config.setupCode, passwordOnly: config.passwordOnly, now });
  const billing = createInstitutionBilling(tenancy, config.payment, fetcher, { mailer, now }), centres = createCentres(kit, { limits: billing.limits });
  const office = createOffice(tenancy, { mailer, siteUrl: config.siteUrl, fetcher, payment: config.payment, now }), platform = createPlatform(tenancy, { now }), support = createSupport(tenancy, { now }), waec = createWaecOffice(tenancy, { now });

  /* "METHOD path": [part, handler, needs the password and code again]. Anything missing here is a 404. */
  const ROUTES = {
    "GET overview": ["overview", p => office.overview(p)], "GET growth": ["growth", p => office.growth(p)],
    "GET schools": ["schools", (p, id, q) => office.schools(p, q)], "GET schools/:id": ["schools", (p, id) => office.school(p, id)],
    "POST schools/:id/decision": ["decide", (p, id, q, input) => office.decide(p, id, input)],
    "POST schools/:id/review": ["decide", (p, id, q, input) => office.review(p, id, input)],
    "POST schools/:id/status": ["decide", (p, id, q, input) => platform.setStatus(p, id, input), true],
    "POST schools/:id/modules": ["billing", (p, id, q, input) => office.setModule(p, id, input)],
    "GET centres": ["centres", (p, id, q) => centres.listForReview(p, q)], "POST centres/:id": ["centres", (p, id, q, input) => centres.review(p, id, input), true],
    "GET users": ["users", (p, id, q) => office.users(p, q)], "GET users/:id": ["users", (p, id) => office.person(p, id)],
    "POST users/:id/suspend": ["users", (p, id, q, input) => office.suspendUser(p, id, input), true],
    "POST users/:id/sign-out": ["users", (p, id) => office.signOutUser(p, id)], "POST users/:id/reset": ["users", (p, id) => office.sendReset(p, id, core)],
    "GET tickets": ["support", (p, id, q) => support.queue(p, q)], "GET tickets/:id": ["support", (p, id) => support.detail(p, id)],
    "POST tickets/:id": ["support", async (p, id, q, input) => {
      const { notify, ...result } = await support.answer(p, id, input);
      const emailed = notify ? await mailer.send({ to: notify.to, subject: "GradePath replied to " + notify.number, text: "There's a reply to your message \"" + notify.subject + "\".\n\nSign in to GradePath and open Your account, Help, to read it." }) : false;
      return { ...result, emailed };
    }],
    "GET announcements": ["announcements", p => office.announcements(p)], "POST announcements": ["announcements", (p, id, q, input) => office.announce(p, input)], "POST announcements/:id/withdraw": ["announcements", (p, id) => office.withdraw(p, id)],
    "GET plans": ["billing", async p => { const [list, parts] = await Promise.all([billing.listPlans(p), office.planParts(p)]); return { ...list, modules: office.moduleNames, plans: list.plans.map(x => ({ ...x, modulesOff: parts[x.code] ?? null })) }; }],
    "POST plans/:id": ["billing", (p, id, q, input) => billing.savePlan(p, id, input), true], "POST plans/:id/modules": ["billing", (p, id, q, input) => office.planModules(p, id, input), true],
    "GET customers": ["billing", (p, id, q) => billing.customers(p, q)], "POST customers/:id": ["billing", (p, id, q, input) => billing.suspendAccount(p, id, input), true],
    "GET revenue": ["billing", p => billing.revenue(p)], "POST reminders": ["billing", () => billing.remind()],
    "GET allowances": ["settings", p => office.allowances(p, config.ai)], "POST allowances": ["settings", (p, id, q, input) => office.saveAllowance(p, input), true],
    "GET activity": ["activity", (p, id, q) => office.activity(p, q)], "GET health": ["health", p => office.health(p)],
    "GET settings": ["settings", p => office.settings(p)], "POST settings": ["settings", (p, id, q, input) => office.saveSetting(p, input), true],
    /* WAEC questions. Approving and publishing put the person's own email on each question. */
    "GET waec": ["questions", p => waec.overview(p)], "GET questions": ["questions", (p, id, q) => waec.list(p, q)], "GET questions/:id": ["questions", (p, id) => waec.detail(p, id)],
    "POST questions": ["questions", (p, id, q, input) => waec.add(p, input)], "POST questions/:id": ["questions", (p, id, q, input) => waec.edit(p, id, input)],
    "POST generate": ["questions", (p, id, q, input) => waec.generate(p, input)], "POST decisions": ["questions", (p, id, q, input) => waec.decide(p, input)],
    "GET flags": ["questions", (p, id, q) => waec.flags(p, q)], "POST flags/:id": ["questions", (p, id, q, input) => waec.closeFlag(p, id, input)],
    "GET staff": ["staff", p => auth.staff.list(p)], "POST staff": ["staff", (p, id, q, input) => auth.staff.add(p, input), true], "POST staff/:id": ["staff", (p, id, q, input) => auth.staff.change(p, id, input), true]
  };

  function originOf(request) {
    try {
      const origin = new URL(request.headers.origin);
      if (config.adminOrigin ? origin.origin === config.adminOrigin : origin.host === request.headers.host) return origin.origin;
    } catch { /* below */ }
    throw new AppError(403, "Open GradePath Super Admin before making this request.");
  }
  /* __Host- cookies can't be set for another address or sent without https. Plain http is only for this computer. */
  const cookieName = secure => secure ? "__Host-gp_admin" : "gp_admin";
  const cookie = (token, secure) => cookieName(secure) + "=" + token + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + (token ? 8 * 3600 : 0) + (secure ? "; Secure" : "");
  const tokenOf = request => (request.headers.cookie || "").split(";").map(c => c.trim()).find(c => /^(__Host-)?gp_admin=/.test(c))?.split("=")[1] || "";
  const me = p => ({ email: p.email, level: p.level, phone: p.phone, parts: ["overview", "growth", "schools", "decide", "users", "support", "announcements", "centres", "billing", "questions", "activity", "health", "settings", "staff"].filter(part => allowed(p, part)), expiresAt: p.expiresAt });

  async function handle(request, response) {
    for (const [name, value] of Object.entries(ADMIN_HEADERS)) response.setHeader(name, value);
    const url = new URL(request.url, "http://localhost"), { method } = request, path = url.pathname;
    const send = (code, data) => { response.writeHead(code, { "Content-Type": "application/json; charset=utf-8" }); response.end(JSON.stringify(data)); };
    if (Object.hasOwn(ADMIN_FILES, path) && ["GET", "HEAD"].includes(method)) {
      const file = ADMIN_FILES[path], data = await readFile(fileURLToPath(new URL(file, root)));
      response.writeHead(200, { "Content-Type": TYPES[file.split(".").pop()], "Content-Length": data.length });
      response.end(method === "HEAD" ? undefined : data);
      return;
    }
    if (!path.startsWith("/api/")) {
      if (!["GET", "HEAD"].includes(method)) throw new AppError(404, "Page not found.");
      const data = await readFile(fileURLToPath(new URL("admin/404.html", root)));
      response.writeHead(404, { "Content-Type": TYPES.html, "Content-Length": data.length }); response.end(method === "HEAD" ? undefined : data); return;
    }
    const origin = method === "GET" ? "" : originOf(request), secure = origin.startsWith("https:"), name = path.slice(5), token = tokenOf(request);
    const ip = (config.trustProxy && String(request.headers["x-gradepath-client-ip"] || "").slice(0, 64)) || request.socket.remoteAddress || "unknown";

    if (name === "login" && method === "POST") {
      const { token: fresh, ...result } = await auth.login(await readJson(request, 2000), ip);
      response.setHeader("Set-Cookie", cookie(fresh, secure));
      return send(200, result);
    }
    if (name === "setup" && method === "POST") {
      const { token: fresh, ...result } = await auth.finishSetup(token, await readJson(request, 500));
      response.setHeader("Set-Cookie", cookie(fresh, secure));
      return send(200, result);
    }
    const person = await auth.session(token);
    if (name === "me" && method === "GET") return send(200, { me: person && me(person) });
    if (!person) throw new AppError(401, "Sign in to GradePath Super Admin.");
    if (name === "logout" && method === "POST") { await auth.logout(person); response.setHeader("Set-Cookie", cookie("", secure)); return send(200, { signedOut: true }); }
    if (name === "confirm" && method === "POST") return send(200, await auth.confirm(person, await readJson(request, 1000)));

    const match = /^([a-z]{3,20})(?:\/([\w-]{1,64})(?:\/([a-z-]{3,20}))?)?$/.exec(name);
    const key = match && method + " " + match[1] + (match[2] ? "/:id" : "") + (match[3] ? "/" + match[3] : "");
    if (!key || !Object.hasOwn(ROUTES, key)) throw new AppError(404, "Page not found.");
    const [part, work, sensitive] = ROUTES[key];
    if (!allowed(person, part)) throw new AppError(403, "Your access doesn't include this. Ask a Super Admin.");
    if (sensitive && !person.confirmed) return send(403, { error: "Enter your password and code to continue.", confirm: true });
    await auth.limit((method === "GET" ? "read-" : "write-") + person.id, method === "GET" ? 1500 : 300, 3_600_000);
    const input = method === "GET" ? {} : await readJson(request);
    return send(200, await work({ id: person.id, email: person.email }, match[2] || "", Object.fromEntries(url.searchParams), input));
  }

  const server = createServer(async (request, response) => {
    try { await handle(request, response); }
    catch (error) {
      if (response.headersSent) return response.end();
      const known = error instanceof AppError;
      if (!known) logEvent("error", "admin_error", serverFailure(error, request, new URL(request.url, "http://localhost").pathname));
      response.writeHead(known ? error.status : 500, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: known ? error.message : "Something went wrong. Try again." }));
    }
  });
  return { server, tenancy, auth, office, support, ROUTES };
}
