// GradePath Student: the study site, on the student's own computer, with no internet and no account.
// Kept free of Electron so it can be tested: respond(request) answers every address the window asks for.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Brand } from "../src/brand-rules.js";
import { createOfflineHelper } from "../src/offline-helper.js";
import { sharedPath, siteDir as defaultSite, studyLibrary, tutorCore } from "../src/shared.js";

const POLICY = "default-src 'self'; script-src 'self'; style-src 'self'; worker-src 'self' blob:; frame-src 'self' about:; img-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff", ".webmanifest": "application/manifest+json", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml" };
/* Pages for staff, parents and accounts need GradePath online, so here they lead back to the workspace. */
const ONLINE_ONLY = new Set(["schools", "parents", "myschool", "apply", "centres", "exam", "account", "download"]);
const HOME = "/workspace", LOOK_DAYS = 90, DAY = 86_400_000;
const own = path => fileURLToPath(new URL(path, import.meta.url));

/* The exam server's address, as shown on the School Box screen. Only computers on the school's own network are accepted. */
export function schoolAddress(text) {
  const typed = String(text || "").trim().replace(/\/+$/, "");
  let url;
  try { url = new URL(/^https?:\/\//i.test(typed) ? typed : "http://" + typed); } catch { return null; }
  const host = url.hostname;
  const near = /^(127\.0\.0\.1|localhost|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/.test(host) || /^[a-z0-9-]+(\.local)?$/i.test(host);
  if (!typed || url.protocol !== "http:" || !near || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
  return "http://" + host + ":" + (url.port || (/:80$/.test(typed) ? 80 : 3000));
}

/* What the app remembers about the school. Everything else a student does is kept by the window's own storage. */
export function fileStore(path) {
  let data = {};
  try { data = JSON.parse(readFileSync(path, "utf8")) || {}; } catch { /* first run, or a damaged file: start again */ }
  return { get: key => data[key] ?? null, set(key, value) { data = { ...data, [key]: value }; writeFileSync(path, JSON.stringify(data)); } };
}

/* bankDir: every syllabus question, as School Box has them. Those no teacher has reviewed yet say so on screen; the website leaves them out. */
export function createStudentApp({ store, siteDir = defaultSite(), bankDir = sharedPath("qbank"), library = studyLibrary, fetch = globalThis.fetch, clock = () => Date.now(), openExam = () => {}, openOnline = () => {}, updates = null, version = "" }) {
  if (!siteDir || !existsSync(join(siteDir, "index.html"))) throw new Error("The study site is missing from this copy of GradePath Student. Install it again.");
  const pages = new Map(JSON.parse(readFileSync(join(siteDir, "pages.json"), "utf8")).map(item => [item.path, item.page]));
  const shell = readFileSync(join(siteDir, "index.html"), "utf8").replace("<head>", '<head>\n  <script src="/app-session.js"></script>\n  <link rel="stylesheet" href="/app.css">');
  let helper = null;

  const send = (body, status = 200, type = TYPES[".html"], extra = {}) => new Response(body, { status, headers: { "content-type": type, "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "no-store", "content-security-policy": POLICY, ...extra } });
  const json = (value, status = 200) => send(JSON.stringify(value), status, TYPES[".json"]);
  const home = () => send(null, 302, TYPES[".html"], { location: HOME });

  /* ---------- the student's school ---------- */
  const school = () => store.get("school");
  /* The school's look is kept for days at home, but not for ever: the school's plan may have ended. */
  const look = () => { const saved = school(); return saved?.brand && clock() - saved.seenAt < LOOK_DAYS * DAY ? saved.brand : null; };
  const view = () => ({ school: school() ? { address: school().address, name: look()?.name || "" } : null, brand: look(), update: updates?.state() || null, version });
  async function ask(address) {
    const get = async path => { const response = await fetch(address + path, { signal: AbortSignal.timeout(6000), redirect: "error" }); return response.ok ? response.json() : null; };
    const health = await get("/api/health").catch(() => null);
    if (health?.ok !== true || !Number.isFinite(health.time)) return null;
    const answer = await get("/api/brand").catch(() => null); // School Box before 0.3.2 has no school look
    return { address, seenAt: clock(), brand: answer?.brand ? Brand.check(answer.brand).brand || null : null };
  }
  async function joinSchool(address) {
    const found = await ask(address);
    if (!found) return json({ error: "No School Box answered at that address. Check that this computer is on your school's Wi-Fi and that the address is the one your teacher shows." }, 502);
    store.set("school", found);
    openExam(address);
    return json(view());
  }
  /* Called when the app opens: a new logo is picked up quietly whenever the school is in reach. */
  async function refresh() { const saved = school(), found = saved && await ask(saved.address); if (found) store.set("school", found); return Boolean(found); }

  async function api(method, path, body) {
    if (method === "GET") {
      if (path === "/api/app/state") return json(view());
      if (path === "/api/status") return json({ online: true, workspaceBackup: false, mailConfigured: false, aiConfigured: true, aiOffline: true, billingMode: "", billingPlans: [], inviteRequired: false,
        account: { id: "this-computer", email: "student@this.computer", name: "Student", role: "student", studyProfile: { mode: "secondary" }, emailVerified: false, billing: { active: false, history: [] }, tutorRemaining: 1000, tutorLimit: 1000 } });
      if (path === "/api/benchmark") return json({ result: null });
    }
    if (method === "POST") {
      if (path === "/api/app/school") { const address = schoolAddress(body?.address); return address ? joinSchool(address) : json({ error: "Type the address on your school's screen, for example 192.168.1.20:3000." }, 400); }
      if (path === "/api/app/leave") { store.set("school", null); return json(view()); }
      if (path === "/api/app/online") { openOnline(); return json({ ok: true }); }
      if (path === "/api/app/check-update") return json({ update: updates ? await updates.check() : null });
      if (path === "/api/app/update") { try { return json({ update: updates.install() }); } catch (error) { return json({ error: error.message }, 409); } }
      if (path === "/api/client-error") return send(null, 204);
      if (path === "/api/tutor") {
        let question;
        try { question = tutorCore.prepareQuestion(body || {}); } catch (error) { return json({ error: error.message }, error.status || 400); }
        if (["solve", "diagram"].includes(question.mode)) return json({ error: "This needs the AI tutor on the GradePath website." }, 503);
        helper ??= createOfflineHelper(library());
        return json({ ...helper(question), remaining: 1000 });
      }
    }
    return json({ error: "This needs GradePath online." }, 404);
  }

  /* request: a fetch Request for gradepath://app/... */
  async function respond(request) {
    const path = decodeURIComponent(new URL(request.url).pathname), method = request.method;
    if (path.startsWith("/api/")) {
      let body = null;
      if (method === "POST") { const text = await request.text(); if (text.length > 100_000) return json({ error: "That's too long." }, 413); try { body = text ? JSON.parse(text) : null; } catch { return json({ error: "Send valid JSON." }, 400); } }
      return api(method, path, body);
    }
    if (!["GET", "HEAD"].includes(method)) return json({ error: "Not allowed." }, 405);
    if (path === "/") return home();
    if (path === "/app-session.js") return send("window.GradePathApp = " + JSON.stringify(view()).replace(/</g, "\\u003c") + ";\n" + readFileSync(own("../public/brand.js"), "utf8") + readFileSync(own("bar.js"), "utf8"), 200, TYPES[".js"]);
    if (path === "/app.css") return send(readFileSync(own("../public/study/box-study.css"), "utf8") + readFileSync(own("bar.css"), "utf8"), 200, TYPES[".css"]);
    if (pages.has(path)) return ONLINE_ONLY.has(pages.get(path)) ? home() : send(shell);
    const pack = /^\/qbank\/([a-z-]+\.json)$/.exec(path)?.[1];
    if (pack && existsSync(join(bankDir, pack))) return send(readFileSync(join(bankDir, pack)), 200, TYPES[".json"]);
    const file = normalize(join(siteDir, path));
    if (!file.startsWith(normalize(siteDir) + sep) || ["/sw.js", "/index.html", "/pages.json"].includes(path) || !TYPES[extname(file)] || !existsSync(file)) return send("Not found", 404, TYPES[".txt"]);
    return send(readFileSync(file), 200, TYPES[extname(file)]);
  }
  return { respond, refresh, view };
}
