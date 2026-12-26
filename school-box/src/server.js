// School Box LAN server: serves the CBT API to students' phones and lab PCs on the school network.
// No internet needed. Bind 0.0.0.0:3000 so other devices on the Wi-Fi/LAN can reach it.
import express from "express";
import { randomBytes } from "node:crypto";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { openDatabase } from "./db.js";
import { normalLoginId } from "./credentials.js";
import { sharedPath, questionPack } from "./shared.js";
import { createAssistant } from "./assistant.js";
import { createStudy } from "./study.js";
import { createBrand } from "./brand.js";
import { createExamService, ExamError, TEMPLATES } from "./exam-service.js";
import { studentsFromCsv, studentsFromXlsx, questionsFromCsv, questionsFromXlsx } from "./import.js";
import { closeServer } from "./close-server.js";

const FAILED_LOGIN_LIMIT = 8;          // per login ID, per window
const FAILED_LOGIN_WINDOW_MS = 10 * 60_000;
const TOKEN_LIFETIME_MS = 12 * 60 * 60_000; // sign-ins expire after 12 hours (shared lab PCs)

/* withQuestionPack: load GradePath's built-in questions (the real box and desktop app do; tests start empty). */
export function createServer({ databasePath = ":memory:", schoolId = "school-1", clock = () => Date.now(), withQuestionPack = false, siteDir, fetch } = {}) {
  const box = openDatabase(databasePath);
  let service;
  try {
    service = createExamService({ ...box, schoolId, clock });
    if (withQuestionPack) service.loadQuestionPack(questionPack());
  } catch (error) { box.close(); throw error; }
  const assistant = createAssistant({ service, clock, fetch });
  const brand = createBrand({ service, clock });
  const study = createStudy({ service, assistant, brand, clock, siteDir });
  const tokens = new Map();   // token -> { studentId, device }
  const staffTokens = new Map(); // token -> { staffId, role, name }
  const failures = new Map(); // LOGINID -> [timestamps]

  const app = express();
  app.disable("x-powered-by");
  /* Small JSON bodies everywhere, except uploads (student lists, questions, the school's logo). */
  const small = express.json({ limit: "20kb" }), upload = express.json({ limit: "8mb" });
  app.use((request, response, next) => (["/api/staff/students/import", "/api/staff/questions/import", "/api/staff/brand"].includes(request.path) ? upload : small)(request, response, next));
  app.use((request, response, next) => {
    response.set({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" });
    next();
  });

  const auth = (request, response, next) => {
    const token = /^Bearer ([a-f0-9]{48})$/.exec(request.get("authorization") || "")?.[1];
    const who = token && tokens.get(token);
    if (!who || clock() - who.at > TOKEN_LIFETIME_MS) { if (who) tokens.delete(token); return response.status(401).json({ error: "Sign in again." }); }
    request.student = who;
    next();
  };

  app.get("/api/health", (request, response) => response.json({ ok: true, time: clock() }));

  app.post("/api/login", (request, response) => {
    const { loginId = "", pin = "", device = "" } = request.body || {};
    const key = normalLoginId(loginId);
    const now = clock();
    const recent = (failures.get(key) || []).filter(at => now - at < FAILED_LOGIN_WINDOW_MS);
    if (recent.length >= FAILED_LOGIN_LIMIT) return response.status(429).json({ error: "Too many wrong PINs. Ask the invigilator for help." });
    if (!/^[A-Za-z0-9-]{8,64}$/.test(String(device))) return response.status(400).json({ error: "Reload the page and try again." });
    try {
      const student = service.login(loginId, pin);
      failures.delete(key);
      const token = randomBytes(24).toString("hex");
      tokens.set(token, { studentId: student.id, student: { id: student.id, name: student.name, loginId: student.loginId }, device, at: clock() });
      response.json({ token, student });
    } catch (error) {
      failures.set(key, [...recent, now]);
      throw error;
    }
  });

  /* Wrong-PIN limit shared by students and staff (separate keys). */
  function guard(key) {
    const now = clock();
    const recent = (failures.get(key) || []).filter(at => now - at < FAILED_LOGIN_WINDOW_MS);
    if (recent.length >= FAILED_LOGIN_LIMIT) throw new ExamError(429, "Too many wrong PINs. Try again in 10 minutes.");
    return { ok: () => failures.delete(key), fail: () => failures.set(key, [...recent, now]) };
  }

  const ROLES = { invigilate: ["admin", "invigilator", "teacher"], teach: ["admin", "teacher"], admin: ["admin"] };
  const staffAuth = need => (request, response, next) => {
    const token = /^Bearer ([a-f0-9]{48})$/.exec(request.get("authorization") || "")?.[1];
    const who = token && staffTokens.get(token);
    if (!who || clock() - who.at > TOKEN_LIFETIME_MS) { if (who) staffTokens.delete(token); return response.status(401).json({ error: "Sign in again." }); }
    if (!ROLES[need].includes(who.role)) return response.status(403).json({ error: "Your role can't do that." });
    request.staff = who;
    next();
  };

  app.post("/api/staff/login", (request, response) => {
    const { loginId = "", pin = "" } = request.body || {};
    const attempt = guard("STAFF:" + normalLoginId(loginId));
    let who;
    try { who = service.staffLogin(loginId, pin); } catch (error) { attempt.fail(); throw error; }
    attempt.ok();
    const token = randomBytes(24).toString("hex");
    staffTokens.set(token, { staffId: who.id, role: who.role, name: who.name, at: clock() });
    response.json({ token, staff: who });
  });

  const examId = request => String(request.params.examId);
  app.get("/api/staff/exams", staffAuth("invigilate"), (request, response) => response.json(service.allExams()));
  app.get("/api/staff/bank", staffAuth("teach"), (request, response) => response.json({ subjects: service.subjectSummary(), templates: TEMPLATES }));
  app.post("/api/staff/exams", staffAuth("teach"), (request, response) => {
    const { title, template, minutes, subjects, subjectNames } = request.body || {};
    const clean = { title: String(title || "").trim().slice(0, 120), template, minutes: Number(minutes) };
    const id = Array.isArray(subjectNames)
      ? service.createExamFromBank({ ...clean, subjectNames }, request.staff.staffId)
      : service.createExam({ ...clean, subjects });
    response.status(201).json({ id });
  });
  app.get("/api/staff/exams/:examId/live", staffAuth("invigilate"), (request, response) => response.json(service.liveView(examId(request))));
  app.get("/api/staff/exams/:examId/results", staffAuth("teach"), (request, response) => response.json(service.results(examId(request))));
  app.get("/api/staff/exams/:examId/students/:studentId/corrections", staffAuth("teach"),
    (request, response) => response.json(service.corrections(examId(request), String(request.params.studentId))));
  const examActions = { open: "openExam", pause: "pauseExam", resume: "resumeExam", close: "closeExam" };
  app.post("/api/staff/exams/:examId/:action", staffAuth("invigilate"), (request, response, next) => {
    const action = request.params.action;
    if (action === "extend") {
      service.extend(examId(request), request.body?.studentId || null, Number(request.body?.minutes), request.staff.staffId);
      return response.json(service.liveView(examId(request)));
    }
    if (!examActions[action]) return next();
    service[examActions[action]](examId(request), request.staff.staffId);
    response.json(service.liveView(examId(request)));
  });
  const studentActions = { pause: "pauseStudent", resume: "resumeStudent", reset: "resetLogin" };
  app.post("/api/staff/exams/:examId/students/:studentId/:action", staffAuth("invigilate"), (request, response, next) => {
    const method = studentActions[request.params.action];
    if (!method) return next();
    service[method](examId(request), String(request.params.studentId), request.staff.staffId);
    response.json(service.liveView(examId(request)));
  });
  /* Body: { format: "csv", text } or { format: "xlsx", base64 } in the approved question format. */
  app.post("/api/staff/questions/import", staffAuth("teach"), async (request, response) => {
    const { format, text, base64 } = request.body || {};
    const parsed = format === "xlsx" ? await questionsFromXlsx(Buffer.from(String(base64 || ""), "base64"))
      : format === "csv" ? questionsFromCsv(String(text || "")) : null;
    if (!parsed) throw new ExamError(400, "Upload a .csv or .xlsx file.");
    if (parsed.problems.length) throw new ExamError(400, parsed.problems.slice(0, 10).join(" "));
    response.status(201).json(service.importQuestions(parsed.questions, request.staff.staffId));
  });
  app.get("/api/staff/students", staffAuth("teach"), (request, response) => response.json(service.listStudents()));
  /* Body: { format: "csv", text } or { format: "xlsx", base64 }. Returns login cards (PINs shown only now). */
  app.post("/api/staff/students/import", staffAuth("teach"), async (request, response) => {
    const { format, text, base64 } = request.body || {};
    const parsed = format === "xlsx" ? await studentsFromXlsx(Buffer.from(String(base64 || ""), "base64"))
      : format === "csv" ? studentsFromCsv(String(text || "")) : null;
    if (!parsed) throw new ExamError(400, "Upload a .csv or .xlsx file.");
    if (parsed.problems.length) throw new ExamError(400, parsed.problems.slice(0, 10).join(" "));
    response.status(201).json({ cards: service.importStudents(parsed.rows, request.staff.staffId) });
  });
  app.post("/api/staff/students/:studentId/reset-pin", staffAuth("invigilate"), (request, response) => {
    response.json(service.resetPin(String(request.params.studentId), request.staff.staffId));
  });
  app.post("/api/staff/students", staffAuth("teach"), (request, response) => {
    const { name, className, loginId } = request.body || {};
    response.status(201).json({ cards: service.importStudents([{ name, className, loginId }], request.staff.staffId) });
  });
  app.get("/api/staff/students/:studentId", staffAuth("teach"), (request, response) => response.json(service.studentProfile(String(request.params.studentId))));

  /* Overview for every role. systemStatus (backup, GradePath link) is supplied by the desktop app; null with `npm start`. */
  app.get("/api/staff/overview", staffAuth("invigilate"), (request, response) => {
    const overview = service.overview();
    if (!ROLES.teach.includes(request.staff.role)) overview.performance = []; // scores are for teachers and admins
    response.json({ ...overview, system: api.systemStatus?.() ?? null });
  });

  /* The signed-in person's own PIN. The wrong-PIN limit applies, and their other sign-ins end. */
  app.post("/api/staff/me/pin", staffAuth("invigilate"), (request, response) => {
    const attempt = guard("PIN:" + request.staff.staffId);
    try { service.changeOwnPin(request.staff.staffId, request.body?.currentPin, request.body?.newPin); }
    catch (error) { if (error.status === 401) { attempt.fail(); throw new ExamError(400, error.message); } throw error; }
    attempt.ok();
    for (const [token, who] of staffTokens) if (who.staffId === request.staff.staffId && who !== request.staff) staffTokens.delete(token);
    response.json({ ok: true });
  });

  /* Staff accounts: admins only. PINs are returned once and never stored in readable form. */
  app.get("/api/staff/team", staffAuth("admin"), (request, response) => response.json(service.listStaff()));
  app.post("/api/staff/team", staffAuth("admin"), (request, response) => {
    const { loginId, name, role } = request.body || {};
    response.status(201).json(service.createStaff({ loginId, name, role }, request.staff.staffId));
  });
  app.post("/api/staff/team/:staffId/:action", staffAuth("admin"), (request, response, next) => {
    const id = String(request.params.staffId), by = request.staff.staffId;
    if (request.params.action === "reset-pin") { const result = service.resetStaffPin(id, by); signOutStaff(id); return response.json(result); }
    if (!["disable", "enable"].includes(request.params.action)) return next();
    service.setStaffDisabled(id, request.params.action === "disable", by);
    signOutStaff(id);
    response.json(service.listStaff());
  });
  app.get("/api/staff/changes", staffAuth("admin"), (request, response) => response.json(service.changes()));

  /* Study room and assistant: switches for admins. The AI key is set only in the School Box window, never over the network. */
  app.get("/api/staff/study", staffAuth("admin"), (request, response) => response.json({ ...assistant.status(), state: study.state() }));
  app.post("/api/staff/study", staffAuth("admin"), (request, response) => {
    assistant.saveSettings(request.body || {}, request.staff.staffId);
    response.json({ ...assistant.status(), state: study.state() });
  });
  /* The school's own look. Public, because the sign-in page shows it: a name, a colour and a logo, nothing private. */
  app.get("/api/brand", (request, response) => response.json({ brand: brand.active() }));
  app.get("/api/staff/brand", staffAuth("admin"), (request, response) => response.json(brand.status()));
  app.post("/api/staff/brand", staffAuth("admin"), (request, response) => response.json(brand.save(request.body || {}, request.staff.staffId)));

  app.get("/api/study", auth, (request, response) => response.json({ state: study.state(), message: study.message(), assistant: assistant.settings().assistant }));
  app.post("/api/study/enter", auth, (request, response) => response.json(study.ticket(request.student.student)));

  app.get("/api/exams", auth, (request, response) => response.json(service.examsFor(request.student.studentId)));
  app.get("/api/exams/:examId/corrections", auth,
    (request, response) => response.json(service.corrections(String(request.params.examId), request.student.studentId, { asStudent: true })));
  app.post("/api/session/start", auth, (request, response) => {
    const chosen = Array.isArray(request.body?.subjects) ? request.body.subjects.slice(0, 20).map(String) : null;
    response.json(service.startSession(String(request.body?.examId || ""), request.student.studentId, request.student.device, chosen));
  });
  app.post("/api/session/answer", auth, (request, response) => {
    const { sessionId, questionId, choice } = request.body || {};
    response.json(service.answer(String(sessionId), request.student.studentId, String(questionId), choice ?? null));
  });
  app.post("/api/session/ping", auth, (request, response) => {
    const { sessionId, position, left } = request.body || {};
    response.json(service.reportActivity(String(sessionId), request.student.studentId, { position, left: left === true }));
  });
  app.post("/api/session/late", auth, (request, response) => {
    response.json(service.lateAnswers(String(request.body?.sessionId), request.student.studentId, request.body?.answers));
  });
  app.post("/api/session/submit", auth, (request, response) => {
    response.json(service.submit(String(request.body?.sessionId), request.student.studentId));
  });

  /* Student page and the two shared engines from the web app. Nothing is fetched from the internet. */
  const csp = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
  app.use((request, response, next) => { if (!request.path.startsWith("/api/")) response.set("Content-Security-Policy", csp); next(); });
  for (const name of ["bank.js", "cbt.js", "motion-lib.js", "motion-ui.js"]) app.get("/lib/" + name, (request, response) => response.sendFile(basename(sharedPath(name)), { root: dirname(sharedPath(name)) })); // root: works in folders like .apps too
  app.use(express.static(fileURLToPath(new URL("../public/", import.meta.url)), { index: "index.html", maxAge: 0 }));

  app.use((request, response) => response.status(404).json({ error: "Not found." }));
  // eslint-disable-next-line no-unused-vars
  app.use((error, request, response, next) => {
    if (error instanceof ExamError) return response.status(error.status).json({ error: error.message });
    if (error?.type === "entity.parse.failed") return response.status(400).json({ error: "Send valid JSON." });
    console.error(error);
    response.status(500).json({ error: "Something went wrong on the exam server." });
  });

  let beat = null, resting = true; // resting: the exam server is off, so exam time ended at the last heartbeat
  /* After a PIN reset, sign that staff member out everywhere (an old session may belong to whoever caused it). */
  function signOutStaff(staffId) {
    for (const [token, who] of staffTokens) if (who.staffId === staffId) staffTokens.delete(token);
  }

  const api = {
    app, service, box, assistant, study, brand, signOutStaff, systemStatus: null,
    listen(port = 3000, host = "0.0.0.0") {
      clearInterval(beat);
      service.startClock(); resting = false;
      beat = setInterval(() => service.heartbeat(), service.HEARTBEAT_MS);
      beat.unref?.();
      /* Express 5 passes listen errors (e.g. EADDRINUSE) to the callback: reject instead of pretending to run. */
      return new Promise((resolve, reject) => {
        const server = app.listen(port, host, error => {
          if (error) { this.rest(); this.http = null; reject(error); }
          else resolve(server);
        });
        this.http = server;
      });
    },
    /* The exam server was stopped but School Box is still open: exam time stops too. */
    rest() { clearInterval(beat); service.heartbeat(); resting = true; },
    async close() {
      clearInterval(beat);
      await study.close();
      if (this.http) await closeServer(this.http);
      try { if (!resting) service.heartbeat(); } finally { box.close(); }
    }
  };
  return api;
}

// Run directly (`npm start` / `node src/server.js`). Compare file paths, not a hand-built URL:
// on Windows import.meta.url is file:///C:/... while argv[1] is C:\..., so a string match never fires.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const box = createServer({ databasePath: process.env.SCHOOL_BOX_DB || "school-box.sqlite", withQuestionPack: true });
  const port = Number(process.env.PORT) || 3000;
  await box.listen(port);
  await box.study.listen(port + 1, "0.0.0.0", port);
  console.log("GradePath School Box exam server on port " + (Number(process.env.PORT) || 3000));
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, async () => { await box.close(); process.exit(0); });
}
