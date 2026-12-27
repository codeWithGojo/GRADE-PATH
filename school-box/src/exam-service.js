// Exam logic for School Box on top of the shared schema. Timing and scoring reuse the web app's cbt.js engine,
// so a mock scores the same way on a phone at home and in a school lab.
import { randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { ulid } from "ulid";

import { CBT, Bank } from "./shared.js";
import { normalLoginId, pinDigits } from "./credentials.js";

export class ExamError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function hashPin(pin) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + scryptSync(String(pin), salt, 32).toString("hex");
}
export function checkPin(pin, stored) {
  const [salt, hash] = String(stored).split(":");
  if (!salt || !hash) return false;
  const given = scryptSync(String(pin), salt, 32);
  return timingSafeEqual(given, Buffer.from(hash, "hex"));
}

/* The exact input first; only if that fails, the same PIN without the white space that copying adds. */
export function pinMatches(input, stored) {
  if (typeof input !== "string" && typeof input !== "number") return false;
  if (String(input).length > 64) return false;
  if (checkPin(input, stored)) return true;
  const digits = pinDigits(input);
  return digits !== null && digits !== String(input) && checkPin(digits, stored);
}

const parse = text => JSON.parse(text);

/* Outage-aware exam clock. While the box runs, every second counts (students can't stop the clock by not clicking).
   When the box was off (power cut, crash), that time is not charged. The server writes a heartbeat every few
   seconds; on start, the gap since the last heartbeat becomes an outage window. */
const HEARTBEAT_MS = 5000;
const OUTAGE_AFTER_MS = 2 * HEARTBEAT_MS;

/* Merges overlapping windows (a power cut during a pause must not be refunded twice). */
export function merge(windows) {
  const sorted = windows.filter(([a, b]) => b > a).map(([a, b]) => [a, b]).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const window of sorted) {
    const last = out[out.length - 1];
    if (last && window[0] <= last[1]) last[1] = Math.max(last[1], window[1]);
    else out.push(window);
  }
  return out;
}

export function overlap(windows, from, to) {
  let total = 0;
  for (const [start, end] of merge(windows)) total += Math.max(0, Math.min(end, to) - Math.max(start, from));
  return total;
}

const STAFF_ROLES = ["admin", "teacher", "invigilator"];

/* Exam templates from the roadmap. perSubject caps how many bank questions each subject gets.
   studentChoice: when the teacher offers more than `subjects`, each student picks their own combination
   (firstSubject plus subjects - 1 others) before starting, as in the real JAMB UTME. */
export const TEMPLATES = {
  jamb: { label: "JAMB mock", subjects: 4, minutes: 120, perSubject: { "Use of English": 60, default: 40 }, firstSubject: "Use of English", studentChoice: true },
  "waec-objective": { label: "WAEC objectives", subjects: 1, minutes: 60, perSubject: { default: 50 } },
  term: { label: "Term exam", subjects: null, minutes: 60, perSubject: { default: 40 } },
  weekly: { label: "Weekly test", subjects: null, minutes: 20, perSubject: { default: 15 } }
};
const ONLINE_MS = 30_000;

export function createExamService({ db, schema, schoolId, clock = () => Date.now() }) {
  const { students, staff, questions, exams, sessions, answers, outbox, meta, changeLog } = schema;

  const readMeta = key => { const row = db.select().from(meta).where(eq(meta.key, key)).get(); return row ? JSON.parse(row.value) : null; };
  const writeMeta = (key, value) => db.insert(meta).values({ key, value: JSON.stringify(value) })
    .onConflictDoUpdate({ target: meta.key, set: { value: JSON.stringify(value) } }).run();

  let outages = readMeta("outages") || [];
  /* Called when School Box opens and each time the exam server starts: the time since the last heartbeat wasn't exam time. */
  function startClock() {
    const now = clock(), lastBeat = readMeta("heartbeat");
    if (Number.isFinite(lastBeat) && now - lastBeat > OUTAGE_AFTER_MS) {
      outages = [...outages, [lastBeat, now]].slice(-100);
      writeMeta("outages", outages);
    }
    writeMeta("heartbeat", now);
  }
  startClock();

  function heartbeat() { writeMeta("heartbeat", clock()); }

  /* Time not charged to a session: box outages, whole-exam pauses and this student's own pauses (open ones run to now). */
  function windowsFor(row, exam, now) {
    const list = [...outages, ...parse(exam?.pauses || "[]"), ...parse(row?.pauses || "[]")];
    if (exam?.pausedAt) list.push([exam.pausedAt, now]);
    if (row?.pausedAt) list.push([row.pausedAt, now]);
    return list;
  }

  /* Charges real time since the session's last tick, minus every window above. */
  function advance(state, now, windows = outages) {
    if (state.submitted) return state;
    const lost = overlap(windows, state.lastTick, now);
    return CBT.tick({ ...state, lastTick: Math.min(now, state.lastTick + lost) }, now, Infinity);
  }

  const examRow = examId => db.select().from(exams).where(eq(exams.id, examId)).get();
  const paused = (row, exam) => Boolean(exam?.pausedAt || row?.pausedAt);

  /* passages: { id: { title, text } }. A question's passage is stored with it, so each question row is self-contained. */
  function addQuestions(list, passages = {}, { pack = false } = {}) {
    const now = clock();
    /* The pack is loaded at every start, so only what is new or changed is written: rewriting thousands of questions kept a hall waiting. */
    const saved = new Map(pack ? db.select().from(questions).where(isNull(questions.schoolId)).all().map(row => [row.id, row]) : []);
    const value = name => sql.placeholder(name), changed = { subject: value("subject"), topic: value("topic"), type: value("type"), data: value("data"), updatedAt: value("updatedAt") };
    const save = db.insert(questions).values({ id: value("id"), schoolId: value("schoolId"), ...changed })
      .onConflictDoUpdate({ target: questions.id, set: Object.fromEntries(Object.keys(changed).map(name => [name, sql.raw("excluded." + questions[name].name)])) }).prepare();
    for (const raw of list) {
      const q = Bank.normalizeQuestion(raw);
      const problems = Bank.validateQuestion(q);
      if (q.passageId && !passages[q.passageId]) problems.push("passage " + q.passageId + " is missing");
      if (problems.length) throw new ExamError(400, "Question " + (q.id || "?") + ": " + problems.join(", "));
      const data = JSON.stringify(q.passageId ? { ...q, passage: { title: String(passages[q.passageId].title), text: String(passages[q.passageId].text) } } : q);
      const old = saved.get(q.id);
      if (old && old.data === data && old.subject === q.subject && old.topic === q.topic && old.type === q.type) continue;
      save.run({ id: q.id, schoolId: pack ? null : schoolId, subject: q.subject, topic: q.topic, type: q.type, data, updatedAt: now });
    }
  }

  /* GradePath's built-in questions (schoolId null = "question pack"). Loaded every time the box starts, so a new
     box can run a mock without importing anything, and app updates refresh the pack. A question dropped from the pack (say, a teacher rejected it) is retired: no new exam uses it,
     while exams already made with it still work. School questions are untouched. */
  function loadQuestionPack(content) {
    const current = new Set(content.questions.map(q => q.id));
    db.transaction(() => {
      addQuestions(content.questions, content.passages, { pack: true });
      for (const row of db.select({ id: questions.id, type: questions.type }).from(questions).where(isNull(questions.schoolId)).all()) {
        if (!current.has(row.id) && row.type !== "retired") db.update(questions).set({ type: "retired", updatedAt: clock() }).where(eq(questions.id, row.id)).run();
      }
    });
    return content.questions.length;
  }

  function addStudent({ loginId, pin, name, className = "" }) {
    if (!/^[A-Za-z0-9-]{3,20}$/.test(loginId || "")) throw new ExamError(400, "Login IDs use 3–20 letters, digits or dashes.");
    if (!/^\d{4,8}$/.test(String(pin || ""))) throw new ExamError(400, "PINs are 4–8 digits.");
    const now = clock();
    const id = ulid();
    db.insert(students).values({ id, schoolId, loginId: loginId.toUpperCase(), pinHash: hashPin(pin), name: String(name).trim().slice(0, 80), className, updatedAt: now }).run();
    return id;
  }

  /* Teachers' own questions from a sheet (see import.js). Labelled "Set by your school". All-or-nothing. */
  function importQuestions(rows, staffId = null) {
    if (!Array.isArray(rows) || !rows.length) throw new ExamError(400, "No questions to import.");
    if (rows.length > 5000) throw new ExamError(400, "Import at most 5,000 questions at a time.");
    const list = rows.map(row => Bank.normalizeQuestion({
      id: "sch-" + ulid().toLowerCase(), subject: row.subject, topic: row.topic, objective: row.topic, type: "objective",
      stem: row.stem, options: row.options, answer: row.answer, difficulty: row.difficulty, exam: row.exam,
      explanation: row.explanation || "No explanation was given by the teacher.", source: { kind: "school" }
    }));
    const problems = list.map((q, i) => [i, Bank.validateQuestion(q)]).filter(([, p]) => p.length)
      .map(([i, p]) => "Question " + (i + 1) + ": " + p.join(", ") + ".");
    if (problems.length) throw new ExamError(400, problems.slice(0, 10).join(" "));
    db.transaction(() => addQuestions(list));
    log(staffId, "questions.import", { count: list.length, subjects: [...new Set(list.map(q => q.subject))] });
    return { count: list.length, subjects: subjectSummary() };
  }

  /* Bulk import: rows [{ name, className, loginId? }]. Missing login IDs are generated from the class
     (e.g. "SS3 Gold" → SS3GOLD-001), every student gets a random 4-digit PIN. All-or-nothing.
     Returns login cards; PINs exist only in this return value (stored hashed), so print the cards now. */
  function importStudents(rows, staffId = null) {
    if (!Array.isArray(rows) || !rows.length) throw new ExamError(400, "No students to import.");
    if (rows.length > 3000) throw new ExamError(400, "Import at most 3,000 students at a time.");
    const taken = new Set(db.select({ loginId: students.loginId }).from(students).where(eq(students.schoolId, schoolId)).all().map(row => row.loginId));
    const problems = [];
    const cards = rows.map((row, i) => {
      const name = String(row.name || "").trim().slice(0, 80);
      const className = String(row.className || "").trim().slice(0, 40);
      let loginId = String(row.loginId || "").trim().toUpperCase();
      if (!name) problems.push("Row " + (i + 1) + ": no name.");
      if (loginId) {
        if (!/^[A-Z0-9-]{3,20}$/.test(loginId)) problems.push("Row " + (i + 1) + ": login ID " + loginId + " must be 3–20 letters, digits or dashes.");
        else if (taken.has(loginId)) problems.push("Row " + (i + 1) + ": login ID " + loginId + " is already used.");
      } else {
        const prefix = (className.toUpperCase().replace(/[^A-Z0-9]/g, "") || "STU").slice(0, 12);
        let n = 1;
        while (taken.has(prefix + "-" + String(n).padStart(3, "0"))) n++;
        loginId = prefix + "-" + String(n).padStart(3, "0");
      }
      taken.add(loginId);
      return { name, className, loginId, pin: String(randomInt(0, 10000)).padStart(4, "0") };
    });
    if (problems.length) throw new ExamError(400, problems.slice(0, 10).join(" ") + (problems.length > 10 ? " …and " + (problems.length - 10) + " more." : ""));
    const now = clock();
    db.transaction(tx => {
      for (const card of cards) {
        tx.insert(students).values({ id: ulid(), schoolId, loginId: card.loginId, pinHash: hashPin(card.pin), name: card.name, className: card.className, updatedAt: now }).run();
      }
    });
    log(staffId, "students.import", { count: cards.length });
    return cards;
  }

  /* Invigilator/admin: new PIN for a student who forgot theirs. Returns the new PIN once. */
  function resetPin(studentId, staffId = null) {
    const row = db.select().from(students).where(and(eq(students.id, studentId), eq(students.schoolId, schoolId))).get();
    if (!row) throw new ExamError(404, "Student not found.");
    const pin = String(randomInt(0, 10000)).padStart(4, "0");
    db.update(students).set({ pinHash: hashPin(pin), updatedAt: clock() }).where(eq(students.id, studentId)).run();
    log(staffId, "student.reset-pin", { studentId });
    return { name: row.name, className: row.className, loginId: row.loginId, pin };
  }

  function listStudents() {
    return db.select({ id: students.id, name: students.name, className: students.className, loginId: students.loginId })
      .from(students).where(eq(students.schoolId, schoolId)).all()
      .sort((a, b) => a.className.localeCompare(b.className) || a.name.localeCompare(b.name));
  }

  function login(loginId, pin) {
    const student = db.select().from(students).where(and(eq(students.schoolId, schoolId), eq(students.loginId, normalLoginId(loginId)))).get();
    if (!student || !pinMatches(pin, student.pinHash)) throw new ExamError(401, "Check your login ID and PIN. Staff sign in on the staff page (/admin.html).");
    return { id: student.id, loginId: student.loginId, name: student.name, className: student.className };
  }

  function createExam({ title, template = "jamb", minutes = CBT.JAMB_MINUTES, subjects, status = "draft" }) {
    if (!title) throw new ExamError(400, "Give the exam a title.");
    if (!Array.isArray(subjects) || !subjects.length) throw new ExamError(400, "Add at least one subject.");
    if (template === "jamb" && subjects.length < 4) throw new ExamError(400, "A JAMB mock needs at least four subjects.");
    for (const subject of subjects) for (const id of subject.questionIds) {
      if (!db.select({ id: questions.id }).from(questions).where(eq(questions.id, id)).get()) throw new ExamError(400, "Unknown question " + id);
    }
    const id = ulid();
    db.insert(exams).values({ id, schoolId, title, template, minutes, subjects: JSON.stringify(subjects), status, updatedAt: clock() }).run();
    return id;
  }

  /* Exams a student can open right now, plus any they have already started (to resume). */
  function examsFor(studentId) {
    const mine = new Map(db.select().from(sessions).where(eq(sessions.studentId, studentId)).all().map(row => [row.examId, row.status]));
    return db.select().from(exams).where(eq(exams.schoolId, schoolId)).all()
      .filter(exam => exam.status === "open" || mine.has(exam.id))
      .map(exam => ({ id: exam.id, title: exam.title, minutes: exam.minutes, status: exam.status, subjects: JSON.parse(exam.subjects).map(subject => subject.name),
        choice: choiceFor(exam), session: mine.get(exam.id) || null, corrections: exam.status === "closed" && mine.get(exam.id) === "submitted" }));
  }

  /* Whether students pick their own subjects for this exam: { required, pick, options } or null (fixed subjects). */
  function choiceFor(exam) {
    const rules = TEMPLATES[exam.template];
    const names = parse(exam.subjects).map(subject => subject.name);
    if (!rules?.studentChoice || names.length <= rules.subjects) return null;
    return { required: rules.firstSubject, pick: rules.subjects - 1, options: names.filter(name => name !== rules.firstSubject) };
  }

  /* unreviewed: GradePath's own questions that no teacher has checked yet (a school's own questions are its business). */
  function subjectSummary() {
    const counts = new Map();
    const review = sql`json_extract(${questions.data}, '$.review.status')`;
    for (const row of db.select({ subject: questions.subject, type: questions.type, schoolId: questions.schoolId, review }).from(questions).all()) {
      if (row.type !== "objective") continue;
      const entry = counts.get(row.subject) || { subject: row.subject, count: 0, unreviewed: 0 };
      entry.count += 1;
      if (row.schoolId === null && row.review !== "reviewed") entry.unreviewed += 1;
      counts.set(row.subject, entry);
    }
    return [...counts.values()].sort((a, b) => a.subject.localeCompare(b.subject));
  }

  /* Builds an exam from the question bank using a template's rules. */
  function createExamFromBank({ title, template, subjectNames, minutes }, staffId = null) {
    const rules = TEMPLATES[template];
    if (!rules) throw new ExamError(400, "Choose a template.");
    let names = [...new Set((subjectNames || []).map(String))];
    /* Student-choice templates with nothing ticked offer every subject that has questions. */
    if (rules.studentChoice && !names.length) names = subjectSummary().map(row => row.subject);
    if (rules.studentChoice) {
      if (names.length < rules.subjects) throw new ExamError(400, rules.label + " needs " + rules.firstSubject + " and at least " + (rules.subjects - 1) + " other subjects.");
    } else if (rules.subjects && names.length !== rules.subjects) throw new ExamError(400, rules.label + " needs " + rules.subjects + (rules.subjects === 1 ? " subject." : " subjects."));
    if (!names.length) throw new ExamError(400, "Choose at least one subject.");
    if (rules.firstSubject && !names.includes(rules.firstSubject)) throw new ExamError(400, rules.label + " must include " + rules.firstSubject + ".");
    const ordered = rules.firstSubject ? [rules.firstSubject, ...names.filter(name => name !== rules.firstSubject)] : names;
    const subjects = ordered.map(name => {
      const pool = db.select({ id: questions.id, type: questions.type }).from(questions).where(eq(questions.subject, name)).all().filter(row => row.type === "objective").map(row => row.id);
      if (!pool.length) throw new ExamError(400, "No questions for " + name + " yet. Import some, or untick it.");
      const cap = rules.perSubject[name] ?? rules.perSubject.default;
      return { name, questionIds: Bank.shuffle(pool, clock() % 2147483647).slice(0, cap) };
    });
    const time = Number.isInteger(minutes) && minutes >= 5 && minutes <= 300 ? minutes : rules.minutes;
    const id = createExam({ title, template, minutes: time, subjects });
    log(staffId, "exam.create", { examId: id, title, template });
    return id;
  }

  /* While true, the Study room and its assistant stay closed for everyone. */
  function examOpen() { return Boolean(db.select({ id: exams.id }).from(exams).where(and(eq(exams.schoolId, schoolId), inArray(exams.status, ["open", "paused"]))).get()); }

  function allExams() {
    return db.select().from(exams).where(eq(exams.schoolId, schoolId)).all().sort((a, b) => b.updatedAt - a.updatedAt)
      .map(exam => ({ id: exam.id, title: exam.title, template: exam.template, templateLabel: TEMPLATES[exam.template]?.label || exam.template,
        minutes: exam.minutes, status: exam.status, paused: Boolean(exam.pausedAt), choice: choiceFor(exam),
        subjects: parse(exam.subjects).map(subject => ({ name: subject.name, count: subject.questionIds.length })) }));
  }

  function openExam(examId, staffId) {
    const exam = examRow(examId);
    if (!exam) throw new ExamError(404, "Exam not found.");
    if (exam.status === "closed") throw new ExamError(409, "A closed exam can't be reopened. Create a new one.");
    db.update(exams).set({ status: "open", updatedAt: clock() }).where(eq(exams.id, examId)).run();
    log(staffId, "exam.open", { examId });
  }

  function setExamStatus(examId, status) {
    db.update(exams).set({ status, updatedAt: clock() }).where(eq(exams.id, examId)).run();
  }

  function questionMap(ids) {
    const map = {};
    for (const id of ids) {
      const row = db.select().from(questions).where(eq(questions.id, id)).get();
      if (row) map[id] = parse(row.data);
    }
    return map;
  }

  /* Student-safe view of a question: no answer key or explanation. */
  function publicQuestion(q) {
    return { id: q.id, subject: q.subject, topic: q.topic, stem: q.stem, options: q.options, passage: q.passage, image: q.image, source: Bank.sourceLabel(q.source) };
  }

  /* Per-student question order, so neighbours do not see the same question at the same time. */
  function seedFor(studentId, examId) {
    let h = 2166136261;
    for (const ch of studentId + examId) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return h >>> 0;
  }

  function loadSession(row, now) {
    const state = advance(parse(row.state), now, windowsFor(row, examRow(row.examId), now));
    if (state.submitted && row.status !== "submitted") return finish(row, state, now);
    db.update(sessions).set({ state: JSON.stringify(state), lastSeen: now, updatedAt: now }).where(eq(sessions.id, row.id)).run();
    return { ...row, state };
  }

  /* A student's own combination for a student-choice exam: the required subject first, then their picks
     in the exam's order. `chosen` may include or leave out the required subject. */
  function chosenSubjects(exam, choice, chosen) {
    const picks = [...new Set((Array.isArray(chosen) ? chosen : []).map(String))].filter(name => name !== choice.required);
    const wrong = picks.filter(name => !choice.options.includes(name));
    if (wrong.length) throw new ExamError(400, wrong[0] + " isn't offered in this exam.");
    if (picks.length !== choice.pick) throw new ExamError(400, "Choose " + choice.pick + " subjects to write with " + choice.required + ".");
    const keep = new Set([choice.required, ...picks]);
    return parse(exam.subjects).map((subject, index) => ({ ...subject, index })).filter(subject => keep.has(subject.name));
  }

  /* Start, or resume after refresh / power cut. One session per student; a second device is refused.
     `chosen` is only read for a new session of a student-choice exam (see choiceFor). */
  function startSession(examId, studentId, device, chosen = null) {
    const now = clock();
    const exam = db.select().from(exams).where(eq(exams.id, examId)).get();
    if (!exam || exam.schoolId !== schoolId) throw new ExamError(404, "Exam not found.");
    const existing = db.select().from(sessions).where(and(eq(sessions.examId, examId), eq(sessions.studentId, studentId))).get();
    if (existing) {
      if (existing.status === "submitted") throw new ExamError(409, "You have already submitted this exam.");
      if (existing.device && device && existing.device !== device) throw new ExamError(409, "You're signed in on another device. Ask the invigilator to reset your login.");
      if (!existing.device) db.update(sessions).set({ device }).where(eq(sessions.id, existing.id)).run();
      return view(loadSession({ ...existing, device: existing.device || device }, now), exam);
    }
    if (exam.status !== "open" || exam.pausedAt) throw new ExamError(409, exam.pausedAt ? "This exam is paused. Wait for the invigilator." : exam.status === "closed" ? "This exam has closed." : "This exam isn't open yet.");
    const seed = seedFor(studentId, examId);
    const choice = choiceFor(exam);
    const offered = choice ? chosenSubjects(exam, choice, chosen) : parse(exam.subjects).map((subject, index) => ({ ...subject, index }));
    const subjects = offered.map(({ name, questionIds, index }) => ({
      name,
      questionIds: exam.shuffle ? Bank.shuffle(questionIds, seed + index) : questionIds.slice()
    }));
    const state = CBT.createSession({ subjects, minutes: exam.minutes, now, mode: exam.template === "jamb" ? "jamb" : "practice", label: exam.title });
    const row = { id: ulid(), schoolId, examId, studentId, state: JSON.stringify(state), status: "active", device: device || "", startedAt: now, lastSeen: now, updatedAt: now };
    db.insert(sessions).values(row).run();
    return view({ ...row, state });
  }

  function getSession(sessionId, studentId) {
    const row = db.select().from(sessions).where(eq(sessions.id, sessionId)).get();
    if (!row || row.studentId !== studentId) throw new ExamError(404, "Session not found.");
    return row;
  }

  function view(row, exam = examRow(row.examId)) {
    const state = typeof row.state === "string" ? parse(row.state) : row.state;
    const ids = state.subjects.flatMap(subject => subject.questionIds);
    const map = questionMap(ids);
    return {
      sessionId: row.id, status: row.status === "submitted" || state.submitted ? "submitted" : "active", paused: paused(row, exam),
      remainingMs: CBT.remaining(state), subjects: state.subjects, answers: state.answers, flags: state.flags,
      questions: Object.values(map).map(publicQuestion), score: row.score ?? null, maxScore: row.maxScore ?? null
    };
  }

  /* Each answer is committed before the response: a power cut a second later loses nothing. */
  function answer(sessionId, studentId, questionId, choice) {
    const now = clock();
    const row = getSession(sessionId, studentId);
    if (row.status === "submitted") throw new ExamError(409, "This exam has been submitted.");
    const exam = examRow(row.examId);
    if (paused(row, exam)) throw new ExamError(409, "The exam is paused. Your answers so far are saved.");
    let state = advance(parse(row.state), now, windowsFor(row, exam, now));
    if (state.submitted) return view(finish(row, state, now));
    const position = state.subjects.map((subject, s) => [s, subject.questionIds.indexOf(questionId)]).find(([, i]) => i >= 0);
    if (!position) throw new ExamError(400, "That question isn't in your exam.");
    if (choice !== null && !(Number.isInteger(choice) && choice >= 0 && choice <= 4)) throw new ExamError(400, "Choose an option.");
    state = CBT.answer(CBT.goTo(state, position[0], position[1], now), choice, now);
    db.transaction(tx => {
      if (choice === null) tx.delete(answers).where(and(eq(answers.sessionId, sessionId), eq(answers.questionId, questionId))).run();
      else tx.insert(answers).values({ sessionId, questionId, choice, answeredAt: now })
        .onConflictDoUpdate({ target: [answers.sessionId, answers.questionId], set: { choice, answeredAt: now } }).run();
      tx.update(sessions).set({ state: JSON.stringify(state), lastSeen: now, updatedAt: now }).where(eq(sessions.id, sessionId)).run();
    });
    return { ok: true, remainingMs: CBT.remaining(state) };
  }

  function finish(row, state, now) {
    const ids = state.subjects.flatMap(subject => subject.questionIds);
    const result = CBT.score(state, questionMap(ids));
    db.transaction(tx => {
      tx.update(sessions).set({ state: JSON.stringify(state), status: "submitted", submittedAt: now, score: result.total, maxScore: result.max, lastSeen: now, updatedAt: now })
        .where(eq(sessions.id, row.id)).run();
      tx.insert(outbox).values({ id: ulid(), entity: "result", entityId: row.id, payload: JSON.stringify({ examId: row.examId, studentId: row.studentId, result }), createdAt: now }).run();
    });
    return { ...row, state, status: "submitted", score: result.total, maxScore: result.max };
  }

  function submit(sessionId, studentId) {
    const now = clock();
    const row = getSession(sessionId, studentId);
    if (row.status === "submitted") return view(row);
    const exam = examRow(row.examId);
    return view(finish(row, CBT.submit(advance(parse(row.state), now, windowsFor(row, exam, now)), now), now), exam);
  }

  const lateRecords = () => db.select({ detail: changeLog.detail }).from(changeLog).where(and(eq(changeLog.schoolId, schoolId), eq(changeLog.action, "answers.late"))).all().map(row => parse(row.detail));

  /* Answers a device still held when its paper ended. They change no mark: the device's word is the only proof of when they were chosen.
     What differs from the marked paper goes in the activity log, once, so a teacher can look into it. */
  function lateAnswers(sessionId, studentId, list) {
    const row = getSession(sessionId, studentId);
    if (row.status !== "submitted") return { status: "active", late: 0 };
    const state = parse(row.state), known = new Set(state.subjects.flatMap(subject => subject.questionIds)), late = {};
    for (const item of (Array.isArray(list) ? list : []).slice(0, 400)) {
      const { questionId, choice = null } = item || {};
      if (known.has(questionId) && (choice === null || (Number.isInteger(choice) && choice >= 0 && choice <= 4)) && (state.answers[questionId] ?? null) !== choice) late[questionId] = choice;
    }
    const count = Object.keys(late).length, detail = { examId: row.examId, studentId, sessionId, count, answers: late };
    // Sent again after a lost reply is already written down, and one paper can't fill the log.
    const before = count ? lateRecords().filter(entry => entry.sessionId === sessionId) : [];
    if (count && before.length < 5 && !before.some(entry => JSON.stringify(entry) === JSON.stringify(detail))) log(null, "answers.late", detail);
    return { status: "submitted", late: count };
  }

  /* ---------- Staff ---------- */

  function addStaff({ loginId, pin, name, role }) {
    if (!STAFF_ROLES.includes(role)) throw new ExamError(400, "Choose admin, teacher or invigilator.");
    const login = normalLoginId(loginId), digits = pinDigits(pin), fullName = String(name ?? "").trim().slice(0, 80);
    if (!/^[A-Z0-9-]{3,20}$/.test(login)) throw new ExamError(400, "Login IDs use 3–20 letters, digits or dashes.");
    if (!digits || digits.length < 6) throw new ExamError(400, "Staff PINs are 6–8 digits.");
    if (!fullName) throw new ExamError(400, "Enter the staff member's name.");
    if (db.select({ id: staff.id }).from(staff).where(and(eq(staff.schoolId, schoolId), eq(staff.loginId, login))).get()) throw new ExamError(409, "Staff ID " + login + " is already used.");
    const id = ulid();
    db.insert(staff).values({ id, schoolId, loginId: login, pinHash: hashPin(digits), name: fullName, role, updatedAt: clock() }).run();
    return id;
  }

  /* ---- Staff accounts, managed by an admin on the staff page ---- */
  const newStaffPin = () => String(randomInt(0, 100_000_000)).padStart(8, "0");
  const staffRow = staffId => {
    const row = db.select().from(staff).where(and(eq(staff.id, String(staffId || "")), eq(staff.schoolId, schoolId))).get();
    if (!row) throw new ExamError(404, "Staff member not found.");
    return row;
  };

  function listStaff() {
    return db.select({ id: staff.id, name: staff.name, loginId: staff.loginId, role: staff.role, disabledAt: staff.disabledAt })
      .from(staff).where(eq(staff.schoolId, schoolId)).all().sort((a, b) => a.name.localeCompare(b.name));
  }

  /* New staff get a random 8-digit PIN, returned once. */
  function createStaff({ loginId, name, role }, byStaffId) {
    const pin = newStaffPin();
    const id = addStaff({ loginId, name, role, pin });
    const row = staffRow(id);
    log(byStaffId, "staff.create", { staffId: id, loginId: row.loginId, role });
    return { id, name: row.name, loginId: row.loginId, role, pin };
  }

  /* Admin PINs are reset on the server PC only (see resetAdminPin), so a stolen admin sign-in can't lock out the others. */
  function resetStaffPin(staffId, byStaffId) {
    const row = staffRow(staffId);
    if (row.role === "admin") throw new ExamError(403, "Reset an admin's PIN in the School Box window on the exam server computer.");
    const pin = newStaffPin();
    db.update(staff).set({ pinHash: hashPin(pin), updatedAt: clock() }).where(eq(staff.id, row.id)).run();
    log(byStaffId, "staff.reset-pin", { staffId: row.id, loginId: row.loginId });
    return { id: row.id, name: row.name, loginId: row.loginId, role: row.role, pin };
  }

  function setStaffDisabled(staffId, disabled, byStaffId) {
    const row = staffRow(staffId);
    if (row.id === byStaffId) throw new ExamError(409, "You can't switch off your own account.");
    db.update(staff).set({ disabledAt: disabled ? clock() : null, updatedAt: clock() }).where(eq(staff.id, row.id)).run();
    log(byStaffId, disabled ? "staff.disable" : "staff.enable", { staffId: row.id, loginId: row.loginId });
  }

  function changeOwnPin(staffId, currentPin, newPin) {
    const row = staffRow(staffId);
    if (!pinMatches(currentPin, row.pinHash)) throw new ExamError(401, "Your current PIN is not right.");
    const digits = pinDigits(newPin);
    if (!digits || digits.length < 6) throw new ExamError(400, "Staff PINs are 6–8 digits.");
    if (checkPin(digits, row.pinHash)) throw new ExamError(400, "Choose a PIN different from your current one.");
    db.update(staff).set({ pinHash: hashPin(digits), updatedAt: clock() }).where(eq(staff.id, row.id)).run();
    log(row.id, "staff.change-pin", {});
  }

  /* ---- Overview and student profile: counts of what is in the database, nothing estimated ---- */
  const percent = (score, max) => max ? Math.round(score / max * 1000) / 10 : null;

  function overview() {
    const list = allExams();
    const people = listStudents(), bank = subjectSummary();
    const averages = db.select({ examId: sessions.examId, score: sessions.score, maxScore: sessions.maxScore, submittedAt: sessions.submittedAt })
      .from(sessions).where(and(eq(sessions.schoolId, schoolId), eq(sessions.status, "submitted"))).all();
    const byExam = new Map();
    for (const row of averages) {
      const entry = byExam.get(row.examId) || { sum: 0, count: 0, last: 0 };
      if (row.maxScore) { entry.sum += row.score / row.maxScore * 100; entry.count++; }
      entry.last = Math.max(entry.last, row.submittedAt || 0);
      byExam.set(row.examId, entry);
    }
    const performance = list.filter(exam => byExam.get(exam.id)?.count)
      .map(exam => { const e = byExam.get(exam.id); return { examId: exam.id, title: exam.title, papers: e.count, average: Math.round(e.sum / e.count * 10) / 10, last: e.last }; })
      .sort((a, b) => b.last - a.last).slice(0, 6);
    return {
      students: people.length, classes: new Set(people.map(row => row.className).filter(Boolean)).size,
      questions: bank.reduce((sum, row) => sum + row.count, 0), unreviewed: bank.reduce((sum, row) => sum + row.unreviewed, 0),
      exams: { draft: list.filter(e => e.status === "draft").length, open: list.filter(e => e.status === "open").length, closed: list.filter(e => e.status === "closed").length },
      papers: averages.length, ...health(), current: list.filter(exam => exam.status === "open"), performance, cloud: cloudCounts()
    };
  }

  function studentProfile(studentId) {
    const row = db.select({ id: students.id, name: students.name, className: students.className, loginId: students.loginId, cloudId: students.cloudId })
      .from(students).where(and(eq(students.id, studentId), eq(students.schoolId, schoolId))).get();
    if (!row) throw new ExamError(404, "Student not found.");
    const history = db.select({ examId: sessions.examId, title: exams.title, status: sessions.status, score: sessions.score, maxScore: sessions.maxScore, startedAt: sessions.startedAt, submittedAt: sessions.submittedAt, warnings: sessions.warnings })
      .from(sessions).innerJoin(exams, eq(exams.id, sessions.examId)).where(eq(sessions.studentId, studentId)).all()
      .sort((a, b) => b.startedAt - a.startedAt).map(item => ({ ...item, percent: item.score === null ? null : percent(item.score, item.maxScore) }));
    const { cloudId, ...student } = row;
    return { ...student, onGradePath: Boolean(cloudId), history };
  }

  /* Desktop-only recovery: lists admins so the person at the server PC can pick one to reset. */
  function listAdmins() {
    return db.select({ id: staff.id, loginId: staff.loginId, name: staff.name }).from(staff)
      .where(and(eq(staff.schoolId, schoolId), eq(staff.role, "admin"))).all();
  }

  /* Forgotten admin PIN: only reachable from the desktop window on the server PC (never over the LAN).
     Physical access to that PC is the proof of authority. Returns the new 8-digit PIN once; it is logged. */
  function resetAdminPin(staffId) {
    const row = db.select().from(staff).where(and(eq(staff.id, String(staffId || "")), eq(staff.schoolId, schoolId), eq(staff.role, "admin"))).get();
    if (!row) throw new ExamError(404, "Admin not found.");
    const pin = String(randomInt(0, 100_000_000)).padStart(8, "0");
    db.update(staff).set({ pinHash: hashPin(pin), updatedAt: clock() }).where(eq(staff.id, row.id)).run();
    log(null, "staff.admin-pin-reset-on-server-pc", { staffId: row.id, loginId: row.loginId });
    return { id: row.id, loginId: row.loginId, name: row.name, pin };
  }

  function staffCount() { return db.select({ id: staff.id }).from(staff).where(eq(staff.schoolId, schoolId)).all().length; }

  /* For the desktop health panel: devices seen in the last 30 s and papers still being written. */
  function health() {
    const now = clock();
    const active = db.select({ lastSeen: sessions.lastSeen }).from(sessions).where(eq(sessions.status, "active")).all();
    return { online: active.filter(row => now - row.lastSeen < ONLINE_MS).length, writing: active.length };
  }

  function staffLogin(loginId, pin) {
    const row = db.select().from(staff).where(and(eq(staff.schoolId, schoolId), eq(staff.loginId, normalLoginId(loginId)))).get();
    if (!row || row.disabledAt || !pinMatches(pin, row.pinHash)) throw new ExamError(401, "Check your staff ID and PIN.");
    return { id: row.id, name: row.name, role: row.role, loginId: row.loginId };
  }

  /* Every staff action that changes an exam or a student's session is logged. */
  function log(staffId, action, detail = {}) {
    db.insert(changeLog).values({ id: ulid(), schoolId, staffId, action, detail: JSON.stringify(detail), at: clock() }).run();
  }

  function changes(limit = 200) {
    const names = new Map(listStaff().map(row => [row.id, row.name]));
    return db.select().from(changeLog).where(eq(changeLog.schoolId, schoolId)).all()
      .sort((a, b) => b.at - a.at).slice(0, limit).map(row => ({ ...row, staffName: names.get(row.staffId) || "", detail: parse(row.detail) }));
  }

  /* ---------- Invigilation ---------- */

  const activeRows = examId => db.select().from(sessions).where(and(eq(sessions.examId, examId), eq(sessions.status, "active"))).all();
  const sessionRow = (examId, studentId) => db.select().from(sessions).where(and(eq(sessions.examId, examId), eq(sessions.studentId, studentId))).get();

  function pauseExam(examId, staffId) {
    const exam = examRow(examId);
    if (!exam || exam.status !== "open") throw new ExamError(409, "Only an open exam can be paused.");
    if (exam.pausedAt) return;
    db.update(exams).set({ pausedAt: clock(), updatedAt: clock() }).where(eq(exams.id, examId)).run();
    log(staffId, "exam.pause", { examId });
  }

  function resumeExam(examId, staffId) {
    const exam = examRow(examId);
    if (!exam?.pausedAt) return;
    const now = clock();
    db.update(exams).set({ pausedAt: null, pauses: JSON.stringify([...parse(exam.pauses), [exam.pausedAt, now]]), updatedAt: now }).where(eq(exams.id, examId)).run();
    log(staffId, "exam.resume", { examId, pausedMs: now - exam.pausedAt });
  }

  function pauseStudent(examId, studentId, staffId) {
    const row = sessionRow(examId, studentId);
    if (!row || row.status !== "active") throw new ExamError(404, "No exam in progress for that student.");
    if (row.pausedAt) return;
    db.update(sessions).set({ pausedAt: clock(), updatedAt: clock() }).where(eq(sessions.id, row.id)).run();
    log(staffId, "student.pause", { examId, studentId });
  }

  function resumeStudent(examId, studentId, staffId) {
    const row = sessionRow(examId, studentId);
    if (!row?.pausedAt) return;
    const now = clock();
    db.update(sessions).set({ pausedAt: null, pauses: JSON.stringify([...parse(row.pauses), [row.pausedAt, now]]), updatedAt: now }).where(eq(sessions.id, row.id)).run();
    log(staffId, "student.resume", { examId, studentId });
  }

  /* Adds minutes for one student (studentId) or everyone still writing (studentId null). */
  function extend(examId, studentId, minutes, staffId) {
    if (!(Number.isInteger(minutes) && minutes >= 1 && minutes <= 120)) throw new ExamError(400, "Extend by 1–120 minutes.");
    const now = clock();
    const exam = examRow(examId);
    const rows = studentId ? [sessionRow(examId, studentId)].filter(row => row?.status === "active") : activeRows(examId);
    if (!rows.length) throw new ExamError(404, "Nobody is writing this exam.");
    for (const row of rows) {
      const state = advance(parse(row.state), now, windowsFor(row, exam, now));
      if (state.submitted) { finish(row, state, now); continue; }
      state.remainingMs += minutes * 60_000;
      db.update(sessions).set({ state: JSON.stringify(state), extraMs: row.extraMs + minutes * 60_000, updatedAt: now }).where(eq(sessions.id, row.id)).run();
    }
    log(staffId, "exam.extend", { examId, studentId: studentId || "all", minutes });
  }

  /* Closing submits every paper still open, scored with whatever was answered. */
  function closeExam(examId, staffId) {
    const now = clock();
    const exam = examRow(examId);
    if (!exam) throw new ExamError(404, "Exam not found.");
    for (const row of activeRows(examId)) finish(row, CBT.submit(advance(parse(row.state), now, windowsFor(row, exam, now)), now), now);
    db.update(exams).set({ status: "closed", pausedAt: null, pauses: exam.pausedAt ? JSON.stringify([...parse(exam.pauses), [exam.pausedAt, now]]) : exam.pauses, updatedAt: now })
      .where(eq(exams.id, examId)).run();
    log(staffId, "exam.close", { examId });
  }

  /* Sent by the student page every few seconds: where they are, and whether they left the exam screen. */
  function reportActivity(sessionId, studentId, { position = "", left = false } = {}) {
    const row = getSession(sessionId, studentId);
    if (row.status !== "active") return { status: "submitted" };
    const now = clock();
    db.update(sessions).set({ lastSeen: now, position: String(position).slice(0, 20), warnings: row.warnings + (left ? 1 : 0) }).where(eq(sessions.id, row.id)).run();
    const exam = examRow(row.examId);
    const state = advance(parse(row.state), now, windowsFor(row, exam, now));
    return { status: "active", paused: paused(row, exam), remainingMs: CBT.remaining(state) };
  }

  /* "1:4" (subject index : question number) → "Mathematics · Q4" for the invigilator. */
  function positionLabel(state, position) {
    const match = /^(\d+):(\d+)$/.exec(position || "");
    const subject = match && state.subjects[Number(match[1])];
    return subject ? subject.name + " · Q" + match[2] : "";
  }

  /* Invigilator screen: one row per student who has started, read-only (nothing is saved). */
  function liveView(examId) {
    const now = clock();
    const exam = examRow(examId);
    if (!exam) throw new ExamError(404, "Exam not found.");
    const rows = db.select({ session: sessions, name: students.name, loginId: students.loginId, className: students.className })
      .from(sessions).innerJoin(students, eq(students.id, sessions.studentId)).where(eq(sessions.examId, examId)).all();
    return {
      exam: { id: exam.id, title: exam.title, status: exam.status, paused: Boolean(exam.pausedAt), minutes: exam.minutes },
      students: rows.map(({ session: row, name, loginId, className }) => {
        const state = row.status === "active" ? advance(parse(row.state), now, windowsFor(row, exam, now)) : parse(row.state);
        const total = state.subjects.reduce((sum, subject) => sum + subject.questionIds.length, 0);
        return {
          studentId: row.studentId, name, loginId, className, status: row.status === "submitted" || state.submitted ? "submitted" : "active",
          online: row.status === "active" && now - row.lastSeen < ONLINE_MS, paused: Boolean(row.pausedAt),
          answered: Object.keys(state.answers).length, total, position: row.position, positionLabel: positionLabel(state, row.position), warnings: row.warnings,
          remainingMs: CBT.remaining(state), extraMinutes: Math.round(row.extraMs / 60_000), score: row.score, maxScore: row.maxScore
        };
      }).sort((a, b) => a.name.localeCompare(b.name))
    };
  }

  /* Invigilator: lets a student sign in on a new device (e.g. after a phone dies). */
  function resetLogin(examId, studentId, staffId = null) {
    db.update(sessions).set({ device: "", updatedAt: clock() }).where(and(eq(sessions.examId, examId), eq(sessions.studentId, studentId))).run();
    log(staffId, "student.reset-login", { examId, studentId });
  }

  /* Re-scores a submitted paper from its saved state (the same CBT.score used at submission), with each subject's
     mark out of 100. The cache keeps one parsed copy of each question across a whole class. */
  function scorePaper(state, cache = {}) {
    const ids = state.subjects.flatMap(subject => subject.questionIds);
    const missing = ids.filter(id => !(id in cache));
    Object.assign(cache, questionMap(missing));
    for (const id of missing) if (!(id in cache)) cache[id] = null;
    return CBT.score(state, cache);
  }

  function results(examId) {
    const cache = {}, late = new Map();
    for (const entry of lateRecords()) if (entry.examId === examId) late.set(entry.studentId, Math.max(entry.count, late.get(entry.studentId) || 0));
    const rows = db.select({ studentId: sessions.studentId, score: sessions.score, maxScore: sessions.maxScore, state: sessions.state, name: students.name, loginId: students.loginId })
      .from(sessions).innerJoin(students, eq(students.id, sessions.studentId))
      .where(and(eq(sessions.examId, examId), eq(sessions.status, "submitted"))).all()
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    /* Standard competition ranking: ties share a position (1, 2, 2, 4). */
    let position = 0;
    return rows.map(({ state, ...row }, i) => {
      if (i === 0 || rows[i - 1].score !== row.score) position = i + 1;
      const subjects = scorePaper(parse(state), cache).subjects.map(({ name, score, correct, answered, total }) => ({ name, score, correct, answered, total }));
      return { ...row, position, subjects, late: late.get(row.studentId) || 0 };
    });
  }

  /* One student's marked paper: every question with their answer, the right answer and the explanation.
     Staff (teachers, admins) can open it once the paper is submitted; the student only after the exam closes,
     so no answer key reaches the room while anyone is still writing. */
  function corrections(examId, studentId, { asStudent = false } = {}) {
    const exam = examRow(examId);
    const row = exam && db.select().from(sessions).where(and(eq(sessions.examId, examId), eq(sessions.studentId, studentId))).get();
    if (!row || row.status !== "submitted") throw new ExamError(404, asStudent ? "You haven't submitted this exam." : "This student hasn't submitted this exam.");
    if (asStudent && exam.status !== "closed") throw new ExamError(409, "Corrections open when your teacher closes the exam for everyone.");
    const student = db.select().from(students).where(eq(students.id, studentId)).get();
    const state = parse(row.state);
    const cache = {};
    const marked = scorePaper(state, cache);
    return {
      exam: { id: exam.id, title: exam.title }, student: { name: student?.name ?? "", loginId: student?.loginId ?? "" },
      score: row.score, maxScore: row.maxScore, submittedAt: row.submittedAt,
      subjects: state.subjects.map((subject, s) => ({
        name: subject.name, score: marked.subjects[s].score, correct: marked.subjects[s].correct, answered: marked.subjects[s].answered, total: marked.subjects[s].total,
        questions: subject.questionIds.map((id, i) => {
          const q = cache[id];
          const given = state.answers[id] ?? null;
          if (!q) return { number: i + 1, id, missing: true, given, answer: null, correct: false };
          return { number: i + 1, ...publicQuestion(q), given, answer: q.answer, correct: given === q.answer, explanation: q.explanation || "" };
        })
      }))
    };
  }

  /* ---- Cloud sync queue (Phase 3). The outbox is filled by finish(); these read and mark it, never delete. ---- */

  /* Results waiting to go up: not sent, not rejected by GradePath. Each item is self-contained, so the cloud
     needs nothing else from the box. The session ULID is the result id, so a resend is recognised. */
  function cloudQueue(limit = 200) {
    const rows = db.select().from(outbox).where(and(eq(outbox.entity, "result"), isNull(outbox.sentAt), isNull(outbox.failedAt)))
      .orderBy(asc(outbox.createdAt)).limit(limit).all();
    const queue = [], broken = [];
    for (const entry of rows) {
      const session = db.select().from(sessions).where(eq(sessions.id, entry.entityId)).get();
      const student = session && db.select().from(students).where(eq(students.id, session.studentId)).get();
      const exam = session && db.select().from(exams).where(eq(exams.id, session.examId)).get();
      if (!session || !student || !exam || session.status !== "submitted") { broken.push(entry.id); continue; }
      const { result } = JSON.parse(entry.payload);
      queue.push({ outboxId: entry.id, item: {
        id: session.id, examId: exam.id, examTitle: exam.title, template: exam.template, studentRef: student.id,
        studentLoginId: student.loginId, studentName: student.name, className: student.className, studentCloudId: student.cloudId || undefined,
        score: session.score, maxScore: session.maxScore, submittedAt: session.submittedAt,
        detail: { subjects: result?.subjects ?? [] }
      } });
    }
    if (broken.length) markCloud(broken.map(outboxId => ({ outboxId, status: "rejected", reason: "The exam, student or session for this result is missing on this box." })));
    return queue;
  }

  /* Phase 2 down-sync: brings GradePath's class lists onto the box. For each cloud student: update the box student
     already linked to it; else link a box student with the same login ID (admission number); else add one with a new
     4-digit PIN. Login IDs and PINs of existing students never change, and no box student is deleted.
     Returns { added, updated, linked, cards } where cards hold the new students' PINs (shown once, never stored). */
  function applyRoster(list) {
    if (!Array.isArray(list)) throw new ExamError(400, "The roster from GradePath is not a list.");
    const rows = db.select().from(students).where(eq(students.schoolId, schoolId)).all();
    const byCloud = new Map(rows.filter(row => row.cloudId).map(row => [row.cloudId, row]));
    const byLogin = new Map(rows.map(row => [row.loginId, row]));
    const result = { added: 0, updated: 0, linked: 0, unchanged: 0, cards: [] };
    const now = clock();
    db.transaction(tx => {
      for (const item of list) {
        const cloudId = String(item?.id || "").slice(0, 64);
        const name = String(item?.fullName || "").trim().slice(0, 80);
        const className = String(item?.className || "").trim().slice(0, 40);
        if (!cloudId || !name) continue;
        const wanted = String(item.admissionNo || "").toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 20);
        let row = byCloud.get(cloudId);
        if (!row && wanted.length >= 3 && byLogin.get(wanted) && !byLogin.get(wanted).cloudId) {
          row = byLogin.get(wanted);
          tx.update(students).set({ cloudId, name, className, updatedAt: now }).where(eq(students.id, row.id)).run();
          byCloud.set(cloudId, { ...row, cloudId });
          result.linked++;
          continue;
        }
        if (row) {
          if (row.name === name && row.className === className) { result.unchanged++; continue; }
          tx.update(students).set({ name, className, updatedAt: now }).where(eq(students.id, row.id)).run();
          result.updated++;
          continue;
        }
        let loginId = wanted.length >= 3 && !byLogin.has(wanted) ? wanted : "";
        for (let n = 1; !loginId; n++) {
          const candidate = (wanted || "STU").slice(0, 15) + "-" + n;
          if (!byLogin.has(candidate)) loginId = candidate;
        }
        const pin = String(randomInt(0, 10000)).padStart(4, "0");
        const id = ulid();
        tx.insert(students).values({ id, schoolId, loginId, pinHash: hashPin(pin), name, className, cloudId, updatedAt: now }).run();
        byLogin.set(loginId, { id, loginId, cloudId });
        byCloud.set(cloudId, { id, loginId, cloudId, name, className });
        result.cards.push({ name, className, loginId, pin });
        result.added++;
      }
    });
    if (result.added || result.updated || result.linked) log(null, "students.roster", { added: result.added, updated: result.updated, linked: result.linked });
    return result;
  }

  /* outcomes: [{ outboxId, status: accepted|duplicate|conflict|rejected, reason? }] from one upload. */
  function markCloud(outcomes, at = clock()) {
    db.transaction(tx => {
      for (const { outboxId, status, reason = "" } of outcomes) {
        const row = tx.select({ attempts: outbox.attempts }).from(outbox).where(eq(outbox.id, outboxId)).get();
        if (!row) continue;
        const set = status === "rejected"
          ? { failedAt: at, lastError: String(reason).slice(0, 300), attempts: row.attempts + 1 }
          : { sentAt: at, cloudStatus: status, lastError: String(reason).slice(0, 300), attempts: row.attempts + 1 };
        tx.update(outbox).set(set).where(eq(outbox.id, outboxId)).run();
      }
    });
  }

  /* A whole upload failed (no connection, server error): count the try, keep everything queued. */
  function noteCloudAttempt(outboxIds, error) {
    db.transaction(tx => {
      for (const id of outboxIds) {
        const row = tx.select({ attempts: outbox.attempts }).from(outbox).where(eq(outbox.id, id)).get();
        if (row) tx.update(outbox).set({ attempts: row.attempts + 1, lastError: String(error).slice(0, 300) }).where(eq(outbox.id, id)).run();
      }
    });
  }

  function cloudCounts() {
    const rows = db.select({ sentAt: outbox.sentAt, failedAt: outbox.failedAt, cloudStatus: outbox.cloudStatus }).from(outbox).where(eq(outbox.entity, "result")).all();
    return {
      pending: rows.filter(row => !row.sentAt && !row.failedAt).length,
      failed: rows.filter(row => row.failedAt).length,
      sent: rows.filter(row => row.sentAt).length,
      conflicts: rows.filter(row => row.cloudStatus === "conflict").length
    };
  }

  /* Rejected uploads with the reason, newest first, for the desktop window. */
  function failedUploads(limit = 20) {
    return db.select().from(outbox).where(and(eq(outbox.entity, "result"), isNotNull(outbox.failedAt))).orderBy(desc(outbox.failedAt)).limit(limit).all()
      .map(row => {
        const session = db.select().from(sessions).where(eq(sessions.id, row.entityId)).get();
        const student = session && db.select().from(students).where(eq(students.id, session.studentId)).get();
        const exam = session && db.select().from(exams).where(eq(exams.id, session.examId)).get();
        return { id: row.id, failedAt: row.failedAt, reason: row.lastError, student: student?.name ?? "", exam: exam?.title ?? "" };
      });
  }

  function retryFailedUploads() {
    return db.update(outbox).set({ failedAt: null, lastError: "" }).where(and(eq(outbox.entity, "result"), isNotNull(outbox.failedAt))).run().changes;
  }

  return {
    applyRoster, cloudQueue, markCloud, noteCloudAttempt, cloudCounts, failedUploads, retryFailedUploads, setting: readMeta, saveSetting: writeMeta, examOpen, log,
    heartbeat, startClock, HEARTBEAT_MS, addQuestions, loadQuestionPack, addStudent, login, examsFor, createExam, setExamStatus, startSession, answer, submit, lateAnswers, resetLogin, results, corrections, view, publicQuestion,
    addStaff, listStaff, createStaff, resetStaffPin, setStaffDisabled, changeOwnPin, overview, studentProfile, staffLogin, staffCount, listAdmins, resetAdminPin, health, changes, allExams, openExam, subjectSummary, createExamFromBank, importQuestions, importStudents, resetPin, listStudents, pauseExam, resumeExam, pauseStudent, resumeStudent, extend, closeExam, reportActivity, liveView
  };
}
