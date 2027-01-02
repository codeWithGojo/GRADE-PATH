/* Optional GradePath server. The browser can run the local study tools without it. */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { parseArgs } from "node:util";
import Core from "./core.js";
import { settings } from "./server/config.mjs";
import { postgres } from "./server/postgres.mjs";
import {
  AppError, clean, createDatabase, createUser, verifyUser, issueSession, issueAppSession, endAllSessions, fromApp, userFromSession,
  clearSession, saveBenchmark, getBenchmark, digest, setPassword, transaction
} from "./server/store.mjs";
import { createTutor } from "./server/ai.mjs";
import { prepareQuestion, answerQuestion, IMAGE_LIMIT } from "./server/tutor-core.mjs";
import { createDownloads } from "./server/downloads.mjs";
import { createBillingPlans } from "./server/billing.mjs";
import { createMailer } from "./server/mailer.mjs";
import { issueToken, consumeToken, markVerified, exportAccount, deleteAccount } from "./server/account.mjs";

const root = fileURLToPath(new URL(".", import.meta.url));
import Routes from "./routes.js";
import { cleanClientReport, logEvent, serverFailure } from "./server/errors.mjs";
import { createTenancyFromPool } from "./server/tenancy-pg.mjs";
import { createDevices } from "./server/devices.mjs";
import { createSchoolCore } from "./server/school-core.mjs";
import { createAcademics } from "./server/academics.mjs";
import { createIntelligence } from "./server/intelligence.mjs";
import { createPlatform } from "./server/platform.mjs";
import { createSupport } from "./server/support.mjs";
import { createGuardians } from "./server/guardians.mjs";
import { createChannels } from "./server/digest.mjs";
import { createSchoolFeatures } from "./server/school-routes.mjs";
import { createInstitutions, PUBLIC_INSTITUTION, SIGNED_INSTITUTION } from "./server/institution-routes.mjs";
import { createInstitutionBilling } from "./server/institution-billing.mjs";
import { createPractice } from "./server/practice.mjs";
import { createWaec } from "./server/waec.mjs";
export const staticFiles = new Map([
  ...Routes.routes.map(route => [route.path, "index.html"]),
  ...Routes.demos.map(route => [route.path, "demo.html"]), ["/demo.css", "demo.css"], ["/demo-data.js", "demo-data.js"], ["/demo.js", "demo.js"],
  ["/school", "school.html"], ["/school-app.css", "school-app.css"], ["/404.html", "404.html"], ["/404.css", "404.css"], ["/", "index.html"], ["/index.html", "index.html"], ["/sw.js","sw.js"], ["/surfaces.js","surfaces.js"], ["/pal-mascot.js","pal-mascot.js"],
  ...["tokens", "styles", "feedback", "surfaces", "learn", "landing", "cbt", "practice", "notes", "waec", "study-tools"].map(name => ["/" + name + ".css", name + ".css"]),
  ...["motion-lib", "motion-ui", "routes", "core", "catalog", "learn-core", "learn-content", "history-study", "history-extra", "history-peoples", "history-modern", "history-diagrams", "formulas-more", "languages-content", "course-catalogue", "roadmap-ui", "solver-core", "solver-ui", "diagram-core", "diagrams-ui", "illustrations", "illustrations-ui", "past-core", "past-ui", "learn", "landing", "account-lifecycle-ui", "app", "grades", "study", "exams", "ai-lab", "ai-lab-ui", "online", "school", "project-ideas", "projects", "experience", "appearance",
    "errors", "bank", "bank-jamb", "bank-content", "bank-challenge", "adaptive", "qbank", "frequency", "waec-core", "waec-calc", "waec-generate", "waec-ui", "cbt", "cbt-ui", "library-ui", "practice-centre-core", "practice-centre-ui", "notes-ui", "retention", "quota", "schools", "schools-ui", "school-admin-ui", "academics-ui", "insights-ui", "platform-ui", "settings-ui", "university-ui", "parents-ui", "workspace-kit", "study-kit", "school-brand", "school-parts", "school-app", "school-start", "finance-ui", "accounting-ui", "people-ui", "support-ui", "approvals-ui", "programmes-ui", "documents-ui", "sheets", "import-ui", "finder", "search-core", "trends-ui", "notices-ui", "school-setup-ui", "school-ops-ui", "plans-ui", "exam-screen", "jamb-ui", "student-ui", "centre-ui"].map(name => ["/" + name + ".js", name + ".js"]),
  ...["fraunces.woff2", "fraunces-italic.woff2", "inter.woff"].map(name => ["/vendor/fonts/" + name, "vendor/fonts/" + name]), ...["favicon.svg", "favicon.ico", "site.webmanifest", "brand/app-icon.svg", "brand/icon-192.png", "brand/icon-512.png", "brand/icon-maskable-512.png", "brand/apple-touch-icon.png", "brand/og-image.png"].map(name => ["/" + name, name]), ["/vendor/pdf.min.mjs", "vendor/pdf.min.mjs"],
  ...["school-results", "school-report-card", "school-fees", "parent-phone", "cbt", "student", "mock-phone"].map(name => ["/brand/site/" + name + ".webp", "brand/site/" + name + ".webp"]),
  ["/vendor/pdf.worker.min.mjs", "vendor/pdf.worker.min.mjs"]
]);
const contentTypes = { woff: "font/woff", woff2: "font/woff2", txt: "text/plain; charset=utf-8", xml: "application/xml; charset=utf-8", svg: "image/svg+xml", png: "image/png", webp: "image/webp", ico: "image/x-icon", webmanifest: "application/manifest+json", html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8" };
const mainPolicy = "default-src 'self'; script-src 'self'; style-src 'self'; worker-src 'self' blob:; "
  + "frame-src 'self' about:; img-src 'self' blob: data:; connect-src 'self'; "
  + "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

async function body(request, limit) {
  if (Number(request.headers["content-length"]) > limit) throw new AppError(413, "This request is too large.");
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new AppError(413, "This request is too large.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function jsonBody(request, limit = 50_000) {
  if (request.headers["content-type"]?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    throw new AppError(415, "Send JSON to this endpoint.");
  }
  try {
    const parsed = JSON.parse((await body(request, limit)).toString("utf8"));
    if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") throw new Error();
    return parsed;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(400, "The request contained invalid JSON.");
  }
}

function json(response, code, payload) {
  response.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(payload));
}

function sameOrigin(request, publicOrigin) {
  const raw = request.headers.origin;
  try {
    const origin = new URL(raw);
    if (publicOrigin ? origin.origin === publicOrigin
      : ["http:", "https:"].includes(origin.protocol) && origin.host === request.headers.host) return origin.origin;
  } catch {}
  throw new AppError(403, "Open the GradePath site before making this request.");
}

function limiter() {
  const limits = new Map();
  let lastClean = 0;
  return function limit(key, maximum, span) {
    const now = Date.now();
    if (now - lastClean > 60_000) {
      for (const [id, entry] of limits) if (entry.until <= now) limits.delete(id);
      lastClean = now;
    }
    const entry = limits.get(key);
    if (!entry || entry.until <= now) limits.set(key, { count: 1, until: now + span });
    else if (entry.count >= maximum) throw new AppError(429, "Too many requests. Wait a few minutes and try again.");
    else entry.count += 1;
  };
}

function emailOf(input) {
  const email = clean(input.email, 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError(400, "Enter a valid email address.");
  return email;
}

function passwordOf(value) {
  const password = typeof value === "string" ? value : "";
  if (password.length < 10 || password.length > 128) throw new AppError(400, "Use a password between 10 and 128 characters.");
  return password;
}

function credentials(input) {
  const email = clean(input.email, 120).toLowerCase();
  const password = typeof input.password === "string" ? input.password : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 10 || password.length > 128) {
    throw new AppError(400, "Enter an email address and a password between 10 and 128 characters.");
  }
  return { email, password };
}

export function createApp(config, fetcher = globalThis.fetch, options = {}) {
  const db = config.databaseUrl ? postgres(config.databaseUrl) : createDatabase(config.database);
  /* School features (Phase 1+) need Postgres row-level security; tests inject a PGlite-backed tenancy. */
  const tenancy = options.tenancy ?? (config.databaseUrl && config.schools ? createTenancyFromPool(db.pool) : null);
  /* Help, announcements and the sign-up switch are for everyone, with or without school accounts. */
  const helpTenancy = tenancy ?? (config.databaseUrl ? createTenancyFromPool(db.pool) : null);
  const support = helpTenancy ? createSupport(helpTenancy) : null;
  const academics = tenancy ? createAcademics(tenancy) : null;
  const intelligence = tenancy ? createIntelligence(tenancy) : null;
  const platform = tenancy ? createPlatform(tenancy) : null;
  const needSchools = () => { if (!tenancy) throw new AppError(503, "School accounts aren't switched on for this GradePath server yet."); };
  const billing = createBillingPlans(db, config.payment, fetcher);
  const tutor = createTutor(db, config.ai, billing, fetcher);
  const downloads = createDownloads(fetcher, { code: config.schoolBoxCode });
  const localBuild = Date.now().toString(36);
  const localLimit = limiter();
  async function limit(key, maximum, span) {
    if (!config.databaseUrl) return localLimit(key, maximum, span);
    const now = Date.now();
    await db.prepare("DELETE FROM rate_limits WHERE until_ms<=?").run(now);
    const row = await db.prepare(`INSERT INTO rate_limits VALUES (?,1,?)
      ON CONFLICT(key) DO UPDATE SET count=rate_limits.count+1 RETURNING count`).get(digest(key), now + span);
    if (row.count > maximum) throw new AppError(429, "Too many requests. Try again later.");
  }
  const mailer = createMailer(config.mail ?? {}, fetcher);
  /* Phase 6: guardians need a verified email wherever email is set up; notices go by email first (WhatsApp/SMS stubs). */
  const guardians = tenancy ? createGuardians(tenancy, academics, { channels: createChannels({ mailer }), publicOrigin: config.publicOrigin, requireVerifiedEmail: mailer.enabled }) : null;
  /* Institutional plans decide what a school or centre may add (students, staff, storage, labs…). */
  const plans = tenancy ? createInstitutionBilling(tenancy, config.payment, fetcher, { mailer }) : null;
  const limits = plans?.limits ?? null;
  const devices = tenancy ? createDevices(tenancy, { ...options.deviceOptions, limits }) : null;
  const schoolCore = tenancy ? createSchoolCore(tenancy, { limits }) : null;
  const features = tenancy ? createSchoolFeatures(tenancy, { guardians, academics, limits }) : null;
  const institutions = tenancy ? createInstitutions(features.kit, plans) : null;
  const practice = createPractice(db, tenancy);
  const waec = createWaec(db, config.ai, tutor, fetcher);
  const clientIp = request => (config.trustProxy && String(request.headers["x-gradepath-client-ip"] || "").slice(0, 64))
    || request.socket.remoteAddress || "unknown";

  async function sendLink(user, purpose, origin) {
    const token = await issueToken(db, user.id, purpose);
    const base = (config.publicOrigin || origin) + "/#";
    const verify = purpose === "verify";
    return mailer.send({
      to: user.email,
      subject: verify ? "Confirm your GradePath email" : "Reset your GradePath password",
      text: (verify ? "Confirm your email for GradePath (valid for 24 hours):\n\n" + base + "verify=" + token
        : "Reset your GradePath password (valid for 30 minutes):\n\n" + base + "reset=" + token)
        + "\n\nIf you did not request this, you can ignore this email."
    });
  }

  async function serviceStatus(user) {
    const profile = user && await db.prepare("SELECT display_name,role,email_verified,study_profile FROM users WHERE id=?").get(user.id);
    const allowance = user ? await tutor.allowance(user.id) : null;
    return {
      online: true, workspaceBackup: true, mailConfigured: mailer.enabled, aiConfigured: Boolean(config.ai.key), billingMode: config.payment.enabled ? config.payment.mode : "", billingPlans: config.payment.enabled ? config.payment.plans.map(({ key, amount, interval }) => ({ key, amount, interval })) : [],
      inviteRequired: Boolean(config.inviteCode), helpOpen: Boolean(support), schoolsOpen: Boolean(tenancy), siteAdmin: Boolean(config.siteAdmin), ...(config.thisComputer ? { thisComputer: true } : {}), ...(config.mobileApp?.latest || config.mobileApp?.minimum ? { mobileApp: config.mobileApp } : {}),
      account: user ? {
        id: user.id, email: user.email, name: profile.display_name, role: profile.role, studyProfile: JSON.parse(profile.study_profile), emailVerified: Boolean(profile.email_verified),
        billing: allowance.access,
        tutorRemaining: allowance.remaining, tutorLimit: allowance.limit
      } : null
    };
  }

  async function handle(request, response) {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    const { pathname } = new URL(request.url, "http://localhost");
    const { method } = request;
    if (staticFiles.has(pathname) && ["GET", "HEAD"].includes(method)) {
      const file = staticFiles.get(pathname);
      let data = await readFile(resolve(root, file));
      if (["index.html", "school.html"].includes(file)) data = Buffer.from((await import("./scripts/bundles.mjs")).bundlePage(data.toString("utf8")).html);
      if (["index.html", "demo.html"].includes(file)) { 
        const { pageHtml, pageAt } = await import("./scripts/pages.mjs"), route = pageAt(pathname);
        /* School Box's copy of this server comes without the public pages' text. */
        const reading = existsSync(resolve(root, "scripts/page-content.mjs")) ? (await import("./scripts/page-content.mjs")).contentFor(route) : "";
        data = Buffer.from(pageHtml(data.toString("utf8"), route, reading));
      }
      if (file === "sw.js") {
        const { bundlePage, bundleWorker } = await import("./scripts/bundles.mjs");
        data = Buffer.from(bundleWorker(data.toString("utf8"), bundlePage(await readFile(resolve(root, "index.html"), "utf8")).bundles).replace("__BUILD__", localBuild));
      }
      const type = file.split(".").at(-1);
      response.writeHead(200, {
        "Content-Type": contentTypes[type], "Content-Security-Policy": mainPolicy,
        "Cache-Control": "no-cache", "Content-Length": data.length
      });
      response.end(method === "HEAD" ? undefined : data);
      return;
    }
    if (["/robots.txt", "/sitemap.xml"].includes(pathname) && ["GET", "HEAD"].includes(method)) {
      const pages = await import("./scripts/pages.mjs"), data = Buffer.from(pathname === "/robots.txt" ? pages.robotsTxt() : pages.sitemapXml());
      response.writeHead(200, { "Content-Type": contentTypes[pathname.split(".").at(-1)], "Cache-Control": "no-cache", "Content-Length": data.length });
      response.end(method === "HEAD" ? undefined : data);
      return;
    }
    /* The page's scripts and stylesheets, joined as the build joins them. */
    const bundle = /^\/((?:app|school)-(?:start|tools|reading|styles)\.(?:js|css))$/.exec(pathname)?.[1];
    if (bundle && !staticFiles.has(pathname) && ["GET", "HEAD"].includes(method)) {
      const { bundlePage, joinSources } = await import("./scripts/bundles.mjs"), read = name => readFile(resolve(root, name), "utf8");
      const parts = bundlePage(await read(bundle.startsWith("app-") ? "index.html" : "school.html")).bundles.get(bundle);
      if (!parts) throw new AppError(404, "Page not found.");
      const data = Buffer.from(joinSources(bundle, await Promise.all(parts.map(async part => [part, await read(part)]))));
      response.writeHead(200, { "Content-Type": contentTypes[bundle.split(".").at(-1)], "Content-Security-Policy": mainPolicy, "Cache-Control": "no-cache", "Content-Length": data.length });
      response.end(method === "HEAD" ? undefined : data);
      return;
    }
    const waecPack = /^\/waec\/([a-z0-9-]+)\.json$/.exec(pathname);
    if (waecPack && method === "GET") {
      const found = (await import("./scripts/waec/pack.mjs")).packFile(waecPack[1], { drafts: config.waecDrafts });
      if (!found) throw new AppError(404, "Page not found.");
      json(response, 200, found);
      return;
    }
    if (pathname === "/api/waec/bank" && method === "GET") {
      await limit("waec-bank-" + clientIp(request), 300, 600_000);
      json(response, 200, await waec.bank(new URL(request.url, "http://localhost").searchParams));
      return;
    }
    const pack = /^\/(qbank|notes)\/([a-z0-9-]+)\.json$/.exec(pathname);
    if (pack && method === "GET") {
      const found = pack[1] === "notes" ? (await import("./scripts/notes.mjs")).notesFile(pack[2]) : (await import("./scripts/qbank/pack.mjs")).packFile(pack[2]);
      if (!found) throw new AppError(404, "Page not found.");
      json(response, 200, found);
      return;
    }
    if (!pathname.startsWith("/api/")) {
      if (method !== "GET" || !String(request.headers.accept || "").includes("text/html")) throw new AppError(404, "Page not found.");
      const page = await readFile(resolve(root, "404.html"));
      response.writeHead(404, { "Content-Type": contentTypes.html, "Content-Security-Policy": mainPolicy, "Cache-Control": "no-cache", "Content-Length": page.length });
      return response.end(page);
    }

    if (pathname === "/api/webhooks/paystack" && method === "POST") {
      const raw = await body(request, 250_000), signature = request.headers["x-paystack-signature"];
      if (!await plans?.webhook(raw, signature)) await billing.webhook(raw, signature);
      json(response, 200, { received: true });
      return;
    }

    /* Once a day, from the "crons" in vercel.json: reminders for plans that are ending and for money approvals that are due or late. Each goes out once. */
    if (pathname === "/api/jobs/daily" && method === "GET") {
      const sent = /^Bearer (.{1,300})$/.exec(request.headers.authorization || "")?.[1] || "";
      if (!config.jobSecret || !timingSafeEqual(Buffer.from(digest(sent), "hex"), Buffer.from(digest(config.jobSecret), "hex"))) throw new AppError(404, "Page not found.");
      // One kind failing never stops the other; the job then says so, and tries again tomorrow.
      const [ending, due] = await Promise.allSettled([plans ? plans.remind() : { sent: 0 }, features ? features.services.notices.remindDue() : { sent: 0 }]);
      for (const r of [ending, due]) if (r.status === "rejected") console.error("Daily reminders failed:", r.reason?.message);
      json(response, [ending, due].some(r => r.status === "rejected") ? 500 : 200, { reminders: ending.value?.sent ?? null, approvals: due.value?.sent ?? null });
      return;
    }

    /* School Box devices are programs, not browsers: no cookie and no Origin. They prove themselves with the
       secret issued at registration (Authorization: Device <secret>); the school comes from that secret. */
    if (pathname.startsWith("/api/device/")) {
      needSchools();
      const secret = /^Device ([\w-]{43})$/.exec(request.headers.authorization || "")?.[1] || "";
      if (pathname === "/api/device/register" && method === "POST") {
        await limit("device-register-" + clientIp(request), 10, 600_000);
        json(response, 201, await devices.register(await jsonBody(request, 2000)));
        return;
      }
      if (pathname === "/api/device/status" && method === "GET") {
        await limit("device-status-" + clientIp(request), 60, 60_000);
        json(response, 200, await devices.status(secret));
        return;
      }
      if (pathname === "/api/device/roster" && method === "GET") {
        await limit("device-roster-" + clientIp(request), 30, 60_000);
        json(response, 200, await devices.roster(secret));
        return;
      }
      if (pathname === "/api/device/sync" && method === "POST") {
        await limit("device-sync-" + clientIp(request), 60, 60_000);
        json(response, 200, await devices.sync(secret, await jsonBody(request, 2_500_000)));
        return;
      }
      /* A linked box's study assistant. The box sends the question only, never who asked it. */
      if (pathname === "/api/device/tutor" && method === "POST") {
        const { device } = await devices.status(secret);
        if (!config.ai.key || !config.ai.boxLimit || !config.ai.boxTotalLimit) throw new AppError(503, "The AI tutor is unavailable right now.");
        const prepared = prepareQuestion(await jsonBody(request, IMAGE_LIMIT + 50_000));
        const day = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10);
        await limit("box-tutor-" + device.id + "-" + day, config.ai.boxLimit, 86_400_000);
        await limit("box-tutor-all-" + day, config.ai.boxTotalLimit, 86_400_000);
        let answer;
        try { answer = await answerQuestion(prepared, config.ai, fetcher); }
        catch { throw new AppError(502, "The tutor could not finish this request. Try again in a moment."); }
        json(response, 200, { answer: answer.answer, sources: answer.sources, questions: answer.questions, ...(answer.result ? { result: answer.result } : {}) });
        return;
      }
      throw new AppError(404, "Page not found.");
    }

    const app = fromApp(request);
    /* The app has no page, so no Origin: its header and token stand in for one (server/store.mjs). Links in emails still need the site's address. */
    const origin = !["POST", "DELETE", "PUT"].includes(method) ? "" : !app ? sameOrigin(request, config.publicOrigin)
      : config.publicOrigin || (config.trustProxy ? "https://" : "http://") + request.headers.host;
    /* Browser errors (errors.js). Limited per IP; logged as one JSON line; nothing stored in the database. */
    if (pathname === "/api/client-error" && method === "POST") {
      await limit("client-error-" + clientIp(request), 30, 600_000);
      const report = cleanClientReport(await jsonBody(request, 4000), origin);
      if (report) logEvent("error", "client_error", report);
      response.writeHead(204, { "Cache-Control": "no-store" });
      response.end();
      return;
    }
    /* Applying to a school needs no account (server/school-routes.mjs). */
    /* So does booking a CBT seat and sitting the exam (server/institution-routes.mjs). */
    if (pathname.startsWith("/api/admissions/") || pathname.startsWith("/api/applications/") || PUBLIC_INSTITUTION.test(pathname)) {
      needSchools();
      /* A CBT centre's exam is watched by an invigilator on the centre's own computers. A phone can't give that, so the app may not sit one. */
      if (app && /^\/api\/exam\/(start|save)$/.test(pathname)) throw new AppError(403, "This exam is written on the centre's computers, not in the GradePath app.");
      const result = await (PUBLIC_INSTITUTION.test(pathname) ? institutions : features).publicRoute({ pathname, method, ip: clientIp(request), body: size => jsonBody(request, size), limit });
      if (!result) throw new AppError(404, "Page not found.");
      json(response, ...result);
      return;
    }
    if (pathname === "/api/download/apps" && method === "GET") {
      json(response, 200, await downloads.list());
      return;
    }
    /* The exam server's installer needs the owner's code. Few tries, so a short code can't be guessed here. */
    if (pathname === "/api/download/school-box" && method === "POST") {
      await limit("download-code-" + clientIp(request), 10, 3_600_000);
      json(response, 200, await downloads.withCode((await jsonBody(request, 500)).code));
      return;
    }
    const user = await userFromSession(db, request);
    if (pathname === "/api/status" && method === "GET") {
      json(response, 200, await serviceStatus(user));
      return;
    }
    if (pathname === "/api/announcements" && method === "GET") {
      json(response, 200, support ? await support.announcements(user?.id) : { announcements: [] });
      return;
    }
    if (["/api/register", "/api/login"].includes(pathname) && method === "POST") {
      const register = pathname === "/api/register";
      const ip = clientIp(request);
      await limit((register ? "register-" : "login-") + ip, register ? 8 : 20, 600_000);
      const input = await jsonBody(request, 3000);
      const { email, password } = credentials(input);
      /* Also limit per account, so guessing one student's password from many IP addresses is slow too. */
      if (!register) await limit("login-account-" + email, 10, 600_000);
      if (register && config.inviteCode) {
        const code = clean(input.invite, 120);
        if (!timingSafeEqual(Buffer.from(digest(code), "hex"), Buffer.from(digest(config.inviteCode), "hex"))) {
          throw new AppError(403, "Enter the invite code for this workspace.");
        }
      }
      if (register && support && !await support.signupsOpen()) throw new AppError(403, "GradePath isn't taking new accounts right now. Please try again later.");
      const signedIn = register ? await createUser(db, email, password) : await verifyUser(db, email, password);
      if (register && mailer.enabled) await sendLink(signedIn, "verify", origin).catch(() => {});
      if (user) await clearSession(db, request, origin.startsWith("https:"));
      if (app) { json(response, register ? 201 : 200, { ...await serviceStatus(signedIn), session: await issueAppSession(db, signedIn) }); return; }
      response.setHeader("Set-Cookie", await issueSession(db, signedIn, origin.startsWith("https:")));
      json(response, register ? 201 : 200, await serviceStatus(signedIn));
      return;
    }
    if (pathname === "/api/password/forgot" && method === "POST") {
      await limit("forgot-" + clientIp(request), 10, 600_000);
      if (!mailer.enabled) throw new AppError(503, "Password reset email is not set up yet.");
      const email = emailOf(await jsonBody(request, 1000));
      await limit("forgot-email-" + email, 3, 3_600_000);
      const account = await db.prepare("SELECT id, email FROM users WHERE email=?").get(email);
      if (account) await sendLink(account, "reset", origin);
      json(response, 200, { sent: true });
      return;
    }
    if (pathname === "/api/password/reset" && method === "POST") {
      await limit("reset-" + clientIp(request), 10, 600_000);
      const input = await jsonBody(request, 1000);
      const password = passwordOf(input.password);
      const userId = await consumeToken(db, input.token, "reset");
      await setPassword(db, userId, password);
      await markVerified(db, userId);
      json(response, 200, { reset: true });
      return;
    }
    if (pathname === "/api/account/verify" && method === "POST") {
      await limit("verify-email-" + clientIp(request), 20, 600_000);
      await markVerified(db, await consumeToken(db, (await jsonBody(request, 1000)).token, "verify"));
      json(response, 200, { verified: true });
      return;
    }
    if (pathname === "/api/account/email/confirm" && method === "POST") {
      await limit("email-confirm-" + clientIp(request), 12, 600000);
      const { token } = await jsonBody(request, 500);
      if (typeof token !== "string" || !/^[\w-]{43}$/.test(token)) throw new AppError(400, "Request a fresh email-change link.");
      await transaction(db, async () => {
        const pending = await db.prepare("SELECT user_id,email FROM email_changes WHERE hash=? AND expires>?").get(digest(token),Date.now());
        if (!pending) throw new AppError(400, "This link expired or was already used. Request a fresh link in Settings.");
        const updated = await db.prepare("UPDATE users SET email=?, email_verified=1 WHERE id=? AND NOT EXISTS (SELECT 1 FROM users other WHERE other.email=? AND other.id<>?)").run(pending.email,pending.user_id,pending.email,pending.user_id);
        if (!updated.changes) throw new AppError(409, "Choose another email address.");
        for (const table of ["sessions","auth_tokens","email_changes"]) await db.prepare("DELETE FROM " + table + " WHERE user_id=?").run(pending.user_id);
      });
      json(response, 200, { changed: true });
      return;
    }
    if (!user) throw new AppError(401, "Sign in to use this feature.");
    /* Audit finding 6: GradePath's own tools aren't on the student site unless this server says so. */
    if (/^\/api\/(platform|admin)(\/|$)/.test(pathname) && !config.siteAdmin) throw new AppError(404, "Page not found.");
    const ticket = /^\/api\/support(?:\/([\w-]{1,64}))?$/.exec(pathname);
    if (ticket && ["GET", "POST"].includes(method)) {
      if (!support) throw new AppError(503, "Support messages aren't switched on for this GradePath server yet.");
      if (method === "GET") { json(response, 200, ticket[1] ? await support.read(user, ticket[1]) : await support.list(user)); return; }
      await limit("support-" + user.id, 20, 3_600_000);
      const input = await jsonBody(request, 20_000);
      json(response, ticket[1] ? 200 : 201, ticket[1] ? await support.reply(user, ticket[1], input) : await support.create(user, input));
      return;
    }
    if (pathname === "/api/account/verify/request" && method === "POST") {
      await limit("verify-request-" + user.id, 3, 3_600_000);
      if (!mailer.enabled) throw new AppError(503, "Verification email is not set up yet.");
      if ((await db.prepare("SELECT email_verified AS v FROM users WHERE id=?").get(user.id))?.v) { json(response, 200, { sent: false, verified: true }); return; }
      if (!await sendLink(user, "verify", origin)) throw new AppError(503, "Verification email could not be sent. Please retry.");
      json(response, 200, { sent: true });
      return;
    }
    if (pathname === "/api/account/email" && method === "POST") {
      await limit("change-email-" + user.id, 3, 3600000);
      if (!mailer.enabled) throw new AppError(503, "Email delivery is unavailable. Your current address still works.");
      const input = await jsonBody(request, 1000);
      await verifyUser(db,user.email,passwordOf(input.password));
      const email = emailOf(input);
      if (email === user.email) throw new AppError(400, "Enter a different email address.");
      if ((await billing.summary(user.id)).hasSubscription) throw new AppError(409, "Manage your active subscription before changing your billing email.");
      const token = randomBytes(32).toString("base64url");
      await db.prepare("INSERT INTO email_changes VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,hash=excluded.hash,expires=excluded.expires").run(user.id,email,digest(token),Date.now()+1800000);
      const sent = await mailer.send({ to: email, subject: "Confirm your new GradePath email", text: "Confirm this change within 30 minutes: " + (config.publicOrigin || origin) + "/#email=" + token });
      if (!sent) throw new AppError(503, "Email delivery failed. Try again.");
      json(response, 200, { sent: true });
      return;
    }
    if (pathname === "/api/account/study-profile" && method === "PUT") {
      const input = await jsonBody(request, 1000);
      if (!["secondary","university"].includes(input.mode)) throw new AppError(400, "Choose your study path.");
      const current = JSON.parse((await db.prepare("SELECT study_profile FROM users WHERE id=?").get(user.id))?.study_profile || "{}");
      /* Each mode keeps its own school and course. Sending only the mode switches to what was saved for it. */
      const paths = { ...(current.paths || {}), ...(current.mode ? { [current.mode]: { school: current.school || "", course: current.course || "" } } : {}) };
      const own = input.school === undefined && input.course === undefined ? paths[input.mode] || { school: "", course: "" } : { school: clean(input.school, 90), course: clean(input.course, 80) };
      const profile = { mode: input.mode, ...own, paths: { ...paths, [input.mode]: own }, ...(current.weekAhead === true ? { weekAhead: true } : {}) };
      await db.prepare("UPDATE users SET study_profile=? WHERE id=?").run(JSON.stringify(profile), user.id);
      json(response, 200, await serviceStatus(user));
      return;
    }
    if (pathname === "/api/account/week-ahead" && method === "PUT") {
      const input = await jsonBody(request, 200);
      if (typeof input.enabled !== "boolean") throw new AppError(400, "Choose on or off.");
      const current = JSON.parse((await db.prepare("SELECT study_profile FROM users WHERE id=?").get(user.id))?.study_profile || "{}");
      const profile = { ...current };
      if (input.enabled) profile.weekAhead = true; else delete profile.weekAhead;
      await db.prepare("UPDATE users SET study_profile=? WHERE id=?").run(JSON.stringify(profile), user.id);
      json(response, 200, await serviceStatus(user));
      return;
    }
    if (pathname === "/api/admin/allowance" && method === "PUT") {
      const actor = await db.prepare("SELECT role FROM users WHERE id=?").get(user.id);
      if (actor?.role !== "admin") throw new AppError(403, "Administrator access required.");
      const { tier, allowance } = await jsonBody(request, 500);
      if (!["free","plus","admin"].includes(tier) || !Number.isInteger(allowance) || allowance < 0 || allowance > 10000) throw new AppError(400, "Choose a valid tier and allowance.");
      await db.prepare("INSERT INTO ai_limits VALUES (?,?) ON CONFLICT(tier) DO UPDATE SET allowance=excluded.allowance").run(tier, allowance);
      json(response, 200, { tier, allowance });
      return;
    }
    if (pathname === "/api/account/profile" && method === "PUT") {
      const input = await jsonBody(request, 500);
      if (typeof input.name !== "string" || input.name.length > 60) throw new AppError(400, "Use a name of up to 60 characters.");
      await db.prepare("UPDATE users SET display_name=? WHERE id=?").run(clean(input.name, 60), user.id);
      json(response, 200, await serviceStatus(user));
      return;
    }
    if (pathname === "/api/account/export" && method === "GET") {
      await limit("export-" + user.id, 5, 600_000);
      response.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
        "Content-Disposition": 'attachment; filename="gradepath-account.json"' });
      response.end(JSON.stringify(await exportAccount(db, user), null, 2));
      return;
    }
    if (pathname === "/api/account" && method === "DELETE") {
      await limit("delete-" + user.id, 5, 600_000);
      const input = await jsonBody(request, 1000);
      if (input.confirm !== true) throw new AppError(400, "Confirm that you want to permanently delete your account.");
      await verifyUser(db, user.email, typeof input.password === "string" ? input.password : "");
      if ((await billing.summary(user.id)).hasSubscription) {
        throw new AppError(409, "Cancel your GradePath Plus subscription from Manage subscription first, then delete your account.");
      }
      const owned = tenancy ? await tenancy.onlyOwnerOf(user.id) : [];
      if (owned.length) throw new AppError(409, "You're the only owner of " + owned.slice(0, 3).join(", ") + ". Ask GradePath to pass it to someone else, then delete your account.");
      await deleteAccount(db, user.id);
      response.setHeader("Set-Cookie", await clearSession(db, request, origin.startsWith("https:")));
      json(response, 200, await serviceStatus(null));
      return;
    }
    /* For a lost phone: ends every session of this account, on every device, this one included. */
    if (pathname === "/api/account/sign-out-everywhere" && method === "POST") {
      await limit("sign-out-all-" + user.id, 10, 3_600_000);
      await endAllSessions(db, user.id);
      if (!app) response.setHeader("Set-Cookie", await clearSession(db, request, origin.startsWith("https:")));
      json(response, 200, await serviceStatus(null));
      return;
    }
    if (pathname === "/api/logout" && method === "POST") {
      response.setHeader("Set-Cookie", await clearSession(db, request, origin.startsWith("https:")));
      json(response, 200, await serviceStatus(null));
      return;
    }
    if (pathname === "/api/workspace") {
      if (method === "GET") {
        const saved = await db.prepare("SELECT data, updated FROM workspace_backups WHERE user_id=?").get(user.id);
        json(response, 200, { owner: user.id, backup: saved ? JSON.parse(saved.data) : null, updated: saved?.updated ?? null });
        return;
      }
      if (method === "PUT") {
        await limit("workspace-" + user.id, 20, 60_000);
        const input = await jsonBody(request, 3_500_000);
        let data;
        try {
          /* An older page, still open somewhere, doesn't know University courses or separate Study Rooms: keep the saved ones. */
          const kept = input.backup?.version === 4 && Array.isArray(input.backup.saved) ? null : await db.prepare("SELECT data FROM workspace_backups WHERE user_id=?").get(user.id);
          data = Core.normalizeState(Core.keepFromOlder(kept && JSON.parse(kept.data), input.backup));
        } catch { throw new AppError(400, "Choose a valid GradePath backup."); }
        if (input.owner !== undefined && input.owner !== user.id) throw new AppError(409, "The signed-in account changed. Reload before syncing.");
        const base = input.base ?? null;
        if (base !== null && (!Number.isSafeInteger(base) || base < 1)) throw new AppError(400, "Invalid workspace revision.");
        const updated = Math.max(Date.now(), (base || 0) + 1);
        const snapshot = JSON.stringify(data);
        const result = base === null
          ? await db.prepare("INSERT INTO workspace_backups VALUES (?, ?, ?) ON CONFLICT(user_id) DO NOTHING").run(user.id, snapshot, updated)
          : await db.prepare("UPDATE workspace_backups SET data=?,updated=? WHERE user_id=? AND updated=?").run(snapshot, updated, user.id, base);
        if (!result.changes) throw new AppError(409, "Another device saved newer work. Export your local copy, then choose which workspace to keep.");
        json(response, 200, { updated });
        return;
      }
    }
    if (pathname === "/api/benchmark") {
      if (method === "GET") { json(response, 200, { result: await getBenchmark(db, user.id) }); return; }
      if (method === "PUT") {
        await limit("benchmark-" + user.id, 12, 60_000);
        const result = await saveBenchmark(db, user.id, await jsonBody(request, 3500));
        json(response, 200, { result });
        return;
      }
      if (method === "DELETE") {
        await db.prepare("DELETE FROM benchmarks WHERE user_id=?").run(user.id);
        json(response, 200, { result: null });
        return;
      }
    }
    /* Self-Practice Centre: every route works on the signed-in user's own records only. */
    if (pathname === "/api/practice" || pathname.startsWith("/api/practice/")) {
      const result = await practice.route({ pathname, method, user, query: new URL(request.url, "http://localhost").searchParams, body: size => jsonBody(request, size), limit });
      if (!result) throw new AppError(404, "Page not found.");
      json(response, 200, result);
      return;
    }
    if (pathname.startsWith("/api/waec/")) {
      const result = await waec.route({ pathname, method, user, query: new URL(request.url, "http://localhost").searchParams, body: size => jsonBody(request, size), limit });
      if (!result) throw new AppError(404, "Page not found.");
      json(response, 200, result);
      return;
    }
    if (pathname === "/api/tutor" && method === "POST") {
      await limit("tutor-" + user.id, 8, 60_000);
      const input = await jsonBody(request, IMAGE_LIMIT + 50_000);
      const stream = request.headers.accept === "application/x-ndjson";
      const emit = message => {
        if (!response.headersSent) response.writeHead(200, { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" });
        response.write(JSON.stringify(message) + "\n");
      };
      try {
        const result = await tutor.ask(user, input, stream ? delta => emit({ delta }) : undefined);
        const answer = { ...result, remaining: (await tutor.allowance(user.id)).remaining };
        if (stream) { emit({ result: answer }); response.end(); }
        else json(response, 200, answer);
      } catch (error) {
        if (!response.headersSent) throw error;
        emit({ error: "The tutor response was interrupted. Please try again." });
        response.end();
      }
      return;
    }
    /* Schools. Every route below checks the signed-in user's membership and role in the database (inSchool). */
    if (pathname === "/api/schools") {
      needSchools();
      if (method === "GET") { json(response, 200, { schools: await tenancy.schoolsFor(user.id) }); return; }
      if (method === "POST") {
        await limit("school-create-" + user.id, 5, 3_600_000);
        json(response, 201, { school: await tenancy.createSchool(user, await jsonBody(request, 4000)) });
        return;
      }
    }
    if (SIGNED_INSTITUTION.test(pathname)) {
      needSchools();
      const result = await institutions.signedRoute({ pathname, method, user, query: new URL(request.url, "http://localhost").searchParams, body: size => jsonBody(request, size), limit, origin: config.publicOrigin || origin });
      if (!result) throw new AppError(404, "Page not found.");
      json(response, 200, result);
      return;
    }
    /* Phase 8: GradePath admins only (checked in the database by asPlatform). */
    if (pathname === "/api/platform/schools" && method === "GET") {
      needSchools();
      json(response, 200, { schools: await platform.listSchools(user) });
      return;
    }
    const platformRoute = /^\/api\/platform\/schools\/([\w-]{1,64})\/status$/.exec(pathname);
    if (platformRoute && method === "POST") {
      needSchools();
      await limit("platform-status-" + user.id, 60, 3_600_000);
      json(response, 200, await platform.setStatus(user, platformRoute[1], await jsonBody(request, 1000)));
      return;
    }
    if (pathname === "/api/invites/accept" && method === "POST") {
      needSchools();
      await limit("invite-accept-" + user.id, 10, 600_000);
      json(response, 200, await schoolCore.acceptInvite(user, await jsonBody(request, 500)));
      return;
    }
    if (/^\/api\/(student($|\/)|guardian\/children\/[\w-]+\/(record|messages|files|courses|documents))/.test(pathname)) {
      needSchools();
      const result = await features.personalRoute({ pathname, method, user, body: size => jsonBody(request, size), limit });
      if (!result) throw new AppError(404, "Page not found.");
      json(response, 200, result);
      return;
    }
    /* Phase 6, guardian side: only the signed-in user's own consented links reach any student (server/guardians.mjs). */
    const guardianRoute = /^\/api\/guardian\/(preview|accept|preferences|children)(?:\/([\w-]{1,64})(?:\/(respond|withdraw|report-cards)(?:\/([\w-]{1,64}))?)?)?$/.exec(pathname);
    if (guardianRoute || pathname === "/api/notifications" || pathname === "/api/notifications/read") {
      needSchools();
      const [, area = "", itemId = "", action = "", termId = ""] = guardianRoute || [];
      const body = size => jsonBody(request, size);
      let result;
      if (pathname === "/api/notifications" && method === "GET") result = await guardians.notifications(user);
      else if (pathname === "/api/notifications/read" && method === "POST") result = await guardians.markRead(user, await body(5000));
      else if (area === "preview" && method === "POST" && !itemId) { await limit("guardian-code-" + user.id, 20, 3_600_000); result = await guardians.previewInvite(user, await body(500)); }
      else if (area === "accept" && method === "POST" && !itemId) { await limit("guardian-code-" + user.id, 20, 3_600_000); result = await guardians.acceptInvite(user, await body(500)); }
      else if (area === "preferences" && method === "POST" && !itemId) result = await guardians.setPreferences(user, await body(200));
      else if (area === "children" && method === "GET" && !itemId) result = await guardians.children(user);
      else if (area === "children" && method === "GET" && itemId && !action) result = await guardians.child(user, itemId);
      else if (area === "children" && method === "GET" && action === "report-cards" && termId) result = await guardians.childReportCard(user, itemId, termId);
      else if (area === "children" && method === "POST" && action === "respond" && !termId) result = await guardians.respondToLink(user, itemId, await body(200));
      else if (area === "children" && method === "POST" && action === "withdraw" && !termId) result = await guardians.withdrawConsent(user, itemId, await body(500));
      if (result) { json(response, 200, result); return; }
    }
    /* /api/schools/:schoolId/:area[/:itemId[/:action]]. Each handler checks role and school in Postgres. */
    const schoolRoute = /^\/api\/schools\/([\w-]{1,64})\/([a-z-]{3,20})(?:\/([\w-]{1,64})(?:\/([a-z-]{3,20}))?)?$/.exec(pathname);
    if (schoolRoute) {
      needSchools();
      const [, schoolId, area, itemId = "", action = ""] = schoolRoute;
      const key = method + " " + area + (itemId ? "/:id" : "") + (action ? "/" + action : "");
      const body = size => jsonBody(request, size);
      const query = new URL(request.url, "http://localhost").searchParams;
      const routes = {
        ...features.schoolRoutes({ user, schoolId, itemId, query, body, limit }),
        "GET devices": async () => ({ devices: await devices.list(user, schoolId) }),
        "POST devices": async () => { await limit("device-issue-" + user.id, 20, 3_600_000); return [201, await devices.issue(user, schoolId, await body(1000))]; },
        "POST devices/:id/revoke": async () => ({ device: await devices.revoke(user, schoolId, itemId) }),
        "POST reapply": async () => { await limit("school-create-" + user.id, 5, 3_600_000); return { school: await tenancy.reapply(user, schoolId, await body(4000)) }; },
        "GET results": async () => ({ results: await devices.results(user, schoolId) }),
        "GET sync-history": () => devices.history(user, schoolId),
        "GET overview": () => schoolCore.overview(user, schoolId),
        "POST sessions": async () => [201, { session: await schoolCore.addSession(user, schoolId, await body(200)) }],
        "POST terms": async () => [201, { term: await schoolCore.addTerm(user, schoolId, await body(500)) }],
        "POST terms/:id/current": async () => ({ currentTerm: await schoolCore.setCurrentTerm(user, schoolId, itemId) }),
        "POST classes": async () => [201, { class: await schoolCore.addClass(user, schoolId, await body(500)) }],
        "POST classes/:id": async () => ({ class: await schoolCore.updateClass(user, schoolId, itemId, await body(500)) }),
        "POST classes/:id/subjects": async () => ({ subjects: await schoolCore.setClassSubjects(user, schoolId, itemId, await body(10_000)) }),
        "POST subjects": async () => [201, { subject: await schoolCore.addSubject(user, schoolId, await body(300)) }],
        "GET students": async () => ({ students: await schoolCore.listStudents(user, schoolId, { classId: query.get("classId") || "", status: query.get("status") || "active" }) }),
        "POST students": async () => { await limit("student-add-" + user.id, 60, 3_600_000); return [201, await schoolCore.addStudents(user, schoolId, await body(600_000))]; },
        "POST students/:id": async () => ({ student: await schoolCore.updateStudent(user, schoolId, itemId, await body(1000)) }),
        "GET invites": async () => ({ invites: await schoolCore.listInvites(user, schoolId) }),
        "POST invites": async () => { await limit("invite-create-" + user.id, 30, 3_600_000); return [201, await schoolCore.invite(user, schoolId, await body(500))]; },
        "POST invites/:id/revoke": async () => schoolCore.revokeInvite(user, schoolId, itemId),
        "POST staff/:id/remove": async () => schoolCore.removeStaff(user, schoolId, itemId, await body(200)),
        // Phase 4: assessment scheme, scores, results and report cards (server/academics.mjs).
        "GET assessment": () => academics.scheme(user, schoolId),
        "POST assessment": async () => ({ components: await academics.setComponents(user, schoolId, await body(2000)) }),
        "POST grading": async () => academics.setBands(user, schoolId, await body(3000)),
        "GET my-sheets": async () => ({ sheets: await academics.mySheets(user, schoolId) }),
        "GET scores": () => academics.scoreSheet(user, schoolId, { classId: query.get("classId") || "", subjectId: query.get("subjectId") || "", termId: query.get("termId") || "" }),
        "POST scores": async () => { await limit("scores-save-" + user.id, 300, 3_600_000); return academics.saveScores(user, schoolId, await body(400_000)); },
        "GET box-exams": async () => ({ exams: await academics.boxExams(user, schoolId, { classId: query.get("classId") || "", termId: query.get("termId") || "" }) }),
        "POST box-exams": async () => academics.importBoxScores(user, schoolId, await body(1000)),
        "GET broadsheet": () => academics.broadsheet(user, schoolId, { classId: query.get("classId") || "", termId: query.get("termId") || "" }),
        "POST result-locks": async () => {
          const lock = await academics.setLock(user, schoolId, await body(500));
          const notified = lock.status === "published" ? (await guardians.resultsPublished(user, schoolId, { classId: lock.classId, termId: lock.termId })).notified : 0;
          return { lock, notified };
        },
        "GET report-cards/:id": () => academics.reportCard(user, schoolId, { studentId: itemId, termId: query.get("termId") || "" }),
        "POST report-cards/:id": async () => ({ comments: await academics.saveComments(user, schoolId, { ...(await body(3000)), studentId: itemId }) }),
        // Phase 7: weak topics, at-risk students and class trends (server/intelligence.mjs).
        "GET insights": () => intelligence.classInsights(user, schoolId, { classId: query.get("classId") || "", termId: query.get("termId") || "" }),
        // Phase 6: guardians, announcements and notices (server/guardians.mjs).
        "GET guardians": async () => ({ guardians: await guardians.listGuardians(user, schoolId) }),
        "POST guardians": async () => { await limit("guardian-add-" + user.id, 200, 3_600_000); return [201, await guardians.addGuardian(user, schoolId, await body(5000))]; },
        "POST guardians/:id/invite": () => guardians.reinvite(user, schoolId, itemId),
        "POST guardians/:id/suspend": async () => ({ guardian: await guardians.setGuardianStatus(user, schoolId, itemId, "suspended") }),
        "POST guardians/:id/reactivate": async () => ({ guardian: await guardians.setGuardianStatus(user, schoolId, itemId, "active") }),
        "POST guardian-unlink": async () => guardians.revokeLink(user, schoolId, await body(1000)),
        "GET guardian-log": async () => ({ log: await guardians.accessLog(user, schoolId, { guardianId: query.get("guardianId") || "" }) }),
        "GET announcements": async () => ({ announcements: await guardians.listAnnouncements(user, schoolId) }),
        "POST announcements": async () => { await limit("announce-" + user.id, 30, 3_600_000); return [201, await guardians.postAnnouncement(user, schoolId, await body(5000))]; },
        "POST announcements/:id/withdraw": () => guardians.withdrawAnnouncement(user, schoolId, itemId),
        "POST notices": async () => { await limit("notice-" + user.id, 100, 3_600_000); return guardians.sendNotice(user, schoolId, await body(5000)); }
      };
      if (routes[key]) {
        const result = await routes[key]();
        let [status, data] = Array.isArray(result) ? result : [200, result];
        /* A school kept on one computer (School Box): people added there join at once, and no code is sent. */
        if (options.joinNow && ["POST invites", "POST import-staff"].includes(key)) {
          const invited = data.token ? [{ email: data.invite.email, token: data.token }] : (data.invites ?? []).map(i => ({ email: i.email, token: i.code }));
          for (const person of invited) await options.joinNow(person, schoolCore.acceptInvite);
          data = data.token ? { joined: true } : data.invites ? { ...data, invites: [], joined: true } : data;
        }
        json(response, status, data);
        return;
      }
    }
    if (pathname === "/api/billing/start" && method === "POST") {
      await limit("checkout-" + user.id, 8, 60_000);
      const input = await jsonBody(request, 500).catch(() => ({}));
      const plan = input?.plan === undefined ? undefined : String(input.plan);
      json(response, 200, await billing.start(user, config.publicOrigin || origin, plan));
      return;
    }
    if (pathname === "/api/billing/verify" && method === "POST") {
      await limit("verify-" + user.id, 15, 60_000);
      const { reference } = await jsonBody(request, 2500);
      json(response, 200, await billing.verify(user, reference));
      return;
    }
    if (pathname === "/api/billing/manage" && method === "POST") {
      await limit("manage-" + user.id, 8, 60_000);
      json(response, 200, await billing.manage(user));
      return;
    }
    throw new AppError(404, "Page not found.");
  }

  let localQueue = Promise.resolve();
  const server = createServer({ requestTimeout: 40_000, headersTimeout: 15_000 }, (request, response) => {
    // SQLite shares one connection. Keep asynchronous statements from interleaving
    // with another local request inside an open transaction.
    const started = Date.now();
    const pending = config.databaseUrl ? handle(request, response) : localQueue.then(() => handle(request, response));
    if (!config.databaseUrl) localQueue = pending.catch(() => {});
    pending.catch(error => {
      if (response.headersSent || response.destroyed) return;
      if (error instanceof AppError) json(response, error.status, error.reason ? { error: error.message, reason: error.reason } : { error: error.message });
      else {
        logEvent("error", "server_error", { ...serverFailure(error, request, new URL(request.url, "http://localhost").pathname), ms: Date.now() - started });
        json(response, 500, { error: "GradePath could not complete this request." });
      }
    });
  });
  server.on("close", () => db.close());
  return { server, db };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const envFile = resolve(root, ".env");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const { values } = parseArgs({ options: { host: { type: "string" }, port: { type: "string" }, strictPort: { type: "boolean" } } });
  const config = settings({ ...process.env, PORT: values.port || process.env.PORT, BIND_HOST: values.host || process.env.BIND_HOST });
  const { server } = createApp(config);
  server.listen(config.port, config.host, () => console.log("GradePath is ready at http://" + config.host + ":" + config.port));
}
