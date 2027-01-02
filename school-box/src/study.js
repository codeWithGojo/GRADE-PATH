// The Study room: GradePath's website, served from this computer with no internet, on its own port.
// Its own port keeps the site's addresses unchanged and its browser storage apart from the exam page.
// Students come in with a one-time ticket from the exam page. Everything is locked while any exam is open.
import express from "express";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { ExamError } from "./exam-service.js";
import { siteDir as defaultSite } from "./shared.js";
import { closeServer } from "./close-server.js";

const TICKET_MS = 60_000, SESSION_MS = 12 * 60 * 60_000, WORK_LIMIT = 2_000_000;
/* Pages that need the online service. On the box they lead back to the workspace. */
const ONLINE_ONLY = new Set(["schools", "parents", "myschool", "apply", "centres", "exam", "account", "download"]);
const POLICY = "default-src 'self'; script-src 'self'; style-src 'self'; worker-src 'self' blob:; frame-src 'self' about:; img-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const HOME = "/workspace";

export function createStudy({ service, assistant, brand = null, clock = () => Date.now(), siteDir = defaultSite() }) {
  const tickets = new Map(), sessions = new Map();
  const available = Boolean(siteDir && existsSync(join(siteDir, "index.html")));
  const own = name => fileURLToPath(new URL("../public/study/" + name, import.meta.url));
  let http = null, examPort = 0, shell = "", pages = [];
  if (available) {
    /* The box's own script must run first: it puts this student's saved work in place before the site reads it. */
    shell = readFileSync(join(siteDir, "index.html"), "utf8").replace("<head>", '<head>\n  <script src="/box-session.js"></script>\n  <link rel="stylesheet" href="/box-study.css">');
    pages = JSON.parse(readFileSync(join(siteDir, "pages.json"), "utf8"));
  }

  const state = () => !available || !http ? "unavailable" : !assistant.settings().room ? "off" : service.examOpen() ? "exam" : "open";
  const REASONS = { unavailable: "The Study room isn't available on this exam server.", off: "Your school has switched the Study room off.", exam: "The Study room is closed while an exam is open." };

  function ticket(student) {
    const now = state();
    if (now !== "open") throw new ExamError(423, REASONS[now]);
    for (const [key, item] of tickets) if (clock() - item.at > TICKET_MS) tickets.delete(key);
    const key = randomBytes(24).toString("hex");
    tickets.set(key, { student, at: clock() });
    return { port: http.address().port, ticket: key };
  }

  const app = express();
  app.disable("x-powered-by");
  app.use((request, response, next) => {
    response.set({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store", "Content-Security-Policy": POLICY });
    next();
  });
  app.get("/box-study.css", (request, response) => response.sendFile("box-study.css", { root: own("") }));
  app.get("/box-locked.js", (request, response) => response.sendFile("box-locked.js", { root: own("") }));

  const page = (response, status, message) => response.status(status).type("html").send(readFileSync(own("locked.html"), "utf8").replace("{{message}}", message).replace("{{exam}}", examPort));
  app.get("/enter", (request, response) => {
    const key = String(request.query.t || ""), item = tickets.get(key);
    tickets.delete(key);
    if (!item || clock() - item.at > TICKET_MS) return page(response, 401, "This link has been used already. Go back to the exam page and press Open the Study room again.");
    const token = randomBytes(24).toString("hex");
    sessions.set(token, { student: item.student, at: clock() });
    response.cookie("box_study", token, { httpOnly: true, sameSite: "lax", path: "/" });
    response.redirect(303, HOME);
  });

  app.use((request, response, next) => {
    const api = request.path.startsWith("/api/");
    const token = /(?:^|;\s*)box_study=([a-f0-9]{48})(?:;|$)/.exec(request.get("cookie") || "")?.[1];
    const session = token && sessions.get(token);
    const stop = (status, message) => api ? response.status(status).json({ error: message }) : page(response, status, message);
    if (!session || clock() - session.at > SESSION_MS) { if (session) sessions.delete(token); return stop(401, "Open the Study room from the exam page first."); }
    /* Another site open in the same browser must not be able to save or ask on the student's behalf. */
    if (!["GET", "HEAD"].includes(request.method) && request.get("origin") !== "http://" + request.get("host")) return stop(403, "Open the Study room from the exam page first.");
    request.token = token; request.student = session.student;
    const now = state();
    /* Saving is still allowed when an exam opens, so nobody loses the work on their screen. */
    if (now !== "open" && !["/api/box/work", "/api/box/leave"].includes(request.path)) return stop(423, REASONS[now]);
    next();
  });

  const workKey = student => "study-work-" + student.id;
  app.get("/box-session.js", (request, response) => {
    const work = service.setting(workKey(request.student));
    const session = { id: request.student.id, name: request.student.name, examPort, base: work?.at || 0, work: work?.data || null, brand: brand?.active() || null };
    response.type("js").send("window.GradePathBox = " + JSON.stringify(session).replace(/</g, "\\u003c") + ";\n" + readFileSync(own("../brand.js"), "utf8") + readFileSync(own("box-study.js"), "utf8"));
  });
  app.get("/api/box/state", (request, response) => response.json({ open: true }));
  /* Everything the site keeps in the browser, saved for this student so any device picks it up. */
  app.put("/api/box/work", express.json({ limit: WORK_LIMIT }), (request, response) => {
    const { base, data } = request.body || {};
    if (!data || typeof data !== "object" || Array.isArray(data) || Object.values(data).some(value => typeof value !== "string")) throw new ExamError(400, "Nothing to save.");
    const saved = service.setting(workKey(request.student));
    if ((saved?.at || 0) !== base) throw new ExamError(409, "You saved newer work on another device.");
    const at = Math.max(clock(), (saved?.at || 0) + 1);
    service.saveSetting(workKey(request.student), { at, data });
    response.json({ base: at });
  });
  app.post("/api/box/leave", (request, response) => { sessions.delete(request.token); response.clearCookie("box_study", { path: "/" }); response.json({ ok: true }); });

  /* The three online services the site's own pages ask for, answered by this box. */
  app.get("/api/status", (request, response) => {
    const { limit, remaining } = assistant.allowance(request.student.id);
    response.json({ online: true, workspaceBackup: false, mailConfigured: false, aiConfigured: assistant.settings().assistant, aiOffline: assistant.status().route === "offline", billingMode: "", billingPlans: [], inviteRequired: false,
      account: { id: request.student.id, email: request.student.loginId, name: request.student.name, role: "student", studyProfile: { mode: "secondary" }, emailVerified: false, billing: { active: false, history: [] }, tutorRemaining: remaining, tutorLimit: limit } });
  });
  app.get("/api/benchmark", (request, response) => response.json({ result: null }));
  app.post("/api/tutor", express.json({ limit: "1500kb" }), async (request, response) => response.json(await assistant.ask(request.student.id, request.body || {})));
  app.post("/api/client-error", (request, response) => response.status(204).end());

  app.get("/", (request, response) => response.redirect(302, HOME));
  for (const item of pages) app.get(item.path, (request, response) => ONLINE_ONLY.has(item.page) ? response.redirect(302, HOME) : response.type("html").send(shell));
  /* No service worker: a copy kept in the browser would still open during an exam. */
  app.get(["/sw.js", "/index.html", "/pages.json"], (request, response) => response.status(404).end());
  if (available) app.use(express.static(siteDir, { index: false, redirect: false, cacheControl: false }));
  app.use((request, response) => request.path.startsWith("/api/") ? response.status(404).json({ error: "This needs GradePath online." }) : page(response, 404, "That page isn't part of the Study room."));
  // eslint-disable-next-line no-unused-vars
  app.use((error, request, response, next) => {
    if (error instanceof ExamError) return response.status(error.status).json({ error: error.message });
    if (error?.type === "entity.too.large") return response.status(413).json({ error: "Your saved work is too big for this exam server. Export it, then delete old notes." });
    if (error?.type === "entity.parse.failed") return response.status(400).json({ error: "Send valid JSON." });
    console.error(error);
    response.status(500).json({ error: "Something went wrong on the exam server." });
  });

  return {
    app, state, ticket, message: () => REASONS[state()] || "",
    /* Never throws: exams must run even if the study port is taken. */
    listen(port, host, forExamPort) {
      examPort = forExamPort;
      if (!available) return Promise.resolve(null);
      return new Promise(resolve => { const server = app.listen(port, host, error => { http = error ? null : server; if (error) console.error("Study room could not start: " + error.message); resolve(http); }); });
    },
    async close() { const server = http; http = null; if (server) await closeServer(server); }
  };
}
