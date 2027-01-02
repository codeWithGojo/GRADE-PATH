// WAEC practice on the student site: published questions, saved papers, AI marking and writing, and reports of errors.
// Every statement on a student's rows is limited to the signed-in user's id. docs/WAEC.md.
import { createHash, randomUUID } from "node:crypto";
import { AppError, clean } from "./store.mjs";
import Core from "../waec-core.js";
import data from "./waec-data.json" with { type: "json" };
import { explainMark, markAnswers, writeQuestions } from "./waec-ai.mjs";

export const waecSubjects = new Map(data.subjects.map(s => [s.slug, s]));
export const waecFacts = data.facts;
const errorCode = error => error?.code ?? error?.cause?.code, ID = /^[\w-]{8,64}$/, PAGE = 400, MODES = ["mock", "topic", "timed", "hard", "revision"];
const OFF = "Saving WAEC practice to your account isn't switched on yet. Your work is safe on this device.";
const FAILED = "The AI could not finish this request. Try again in a moment.";
const subjectOf = slug => waecSubjects.get(String(slug)) || (() => { throw new AppError(400, "Choose a WAEC subject."); })();

/* Numbers for charts only, in the shape waec-core.js makes. Anything else is refused, so a page can't store free text here. */
function cleanAttempt(input = {}, latest = Date.now()) {
  const subject = subjectOf(input.subject), n = (v, max) => Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v * 10) / 10 : null, codes = new Set(subject.topics.map(t => t.code));
  const box = (from, ok) => Object.fromEntries(Object.entries(from && typeof from === "object" ? from : {}).slice(0, 80).flatMap(([k, v]) => ok(k) && Array.isArray(v) && v.length === 3 && v.every(x => n(x, 1000) !== null) && v[0] <= v[1] ? [[k, v.map(x => n(x, 1000))]] : []));
  const out = { id: String(input.id || ""), subject: subject.slug, paper: [0, 1, 2, 3, 4].includes(input.paper) ? input.paper : 0, mode: input.mode, label: clean(input.label, 120), got: n(input.got, 1000), max: n(input.max, 1000), percent: n(input.percent, 100), estimated: input.estimated === true, startedAt: n(input.startedAt, 1e13), submittedAt: n(input.submittedAt, 1e13), ms: n(input.ms, 1e9),
    topics: box(input.topics, k => codes.has(k)), skills: box(input.skills, k => Object.hasOwn(Core.SKILLS, k)), levels: box(input.levels, k => Object.hasOwn(Core.LEVELS, k)) };
  if (!ID.test(out.id) || !MODES.includes(out.mode) || [out.got, out.max, out.percent, out.submittedAt].includes(null) || !out.max || out.got > out.max) throw new AppError(400, "This paper could not be saved.");
  out.percent = Math.round(out.got / out.max * 100); out.submittedAt = Math.min(out.submittedAt, latest);
  return out;
}

export function createWaec(db, config, tutor, fetcher, { now = () => Date.now() } = {}) {
  const cache = new Map();
  /* Published questions only, for anyone. A page at a time; each page is kept for a minute. */
  async function bank(query) {
    const { slug } = subjectOf(query.get("subject")), after = clean(query.get("after") || "", 64), key = slug + "|" + after, held = cache.get(key);
    if (held && held.at > now() - 60_000) return held.page;
    let page;
    try {
      const list = await db.prepare("SELECT id, data, reviewer, reviewed_at, version FROM waec_questions WHERE subject=? AND status='published' AND id>? ORDER BY id LIMIT " + (PAGE + 1)).all(slug, after), shown = list.slice(0, PAGE);
      page = { questions: shown.map(r => ({ ...JSON.parse(r.data), id: r.id, review: "approved", version: r.version })), next: list.length > PAGE ? shown.at(-1).id : null, ai: Boolean(config.key) };
    } catch (error) { if (errorCode(error) !== "42P01") throw error; page = { questions: [], next: null, ai: Boolean(config.key) }; }
    if (cache.size > 300) cache.clear();
    cache.set(key, { at: now(), page });
    return page;
  }

  async function attempts(user, query) {
    const before = Number(query.get("before")) || Number.MAX_SAFE_INTEGER;
    const list = await db.prepare("SELECT data, submitted_at FROM waec_attempts WHERE user_id=? AND submitted_at<? ORDER BY submitted_at DESC, id LIMIT 101").all(user.id, before), shown = list.slice(0, 100);
    return { attempts: shown.map(r => JSON.parse(r.data)), next: list.length > 100 ? Number(shown.at(-1).submitted_at) : null };
  }
  /* The same paper sent twice is kept once. Only its estimated theory marks may change afterwards, never which paper it was. */
  async function saveAttempts(user, input) {
    if (!Array.isArray(input.attempts) || input.attempts.length > 50) throw new AppError(400, "This paper could not be saved.");
    const list = input.attempts.map(a => cleanAttempt(a, now()));
    for (const a of list) {
      const { changes } = await db.prepare("INSERT INTO waec_attempts(user_id, id, subject, mode, percent, data, submitted_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(user_id, id) DO NOTHING").run(user.id, a.id, a.subject, a.mode, a.percent, JSON.stringify(a), a.submittedAt);
      if (changes || !a.estimated) continue;
      const held = JSON.parse((await db.prepare("SELECT data FROM waec_attempts WHERE user_id=? AND id=?").get(user.id, a.id)).data);
      if (held.estimated && held.subject === a.subject && held.mode === a.mode && held.max === a.max) await db.prepare("UPDATE waec_attempts SET percent=?, data=? WHERE user_id=? AND id=?").run(a.percent, JSON.stringify({ ...a, submittedAt: held.submittedAt }), user.id, a.id);
    }
    return { saved: list.map(a => a.id) };
  }

  const needAi = () => { if (!config.key) throw new AppError(503, "AI marking isn't switched on. You can still use the marking guide."); };
  async function paid(user, work) {
    try { return await tutor.metered(user.id, work); }
    catch (error) { if (error.status && error.status !== 502) throw error; throw new AppError(502, FAILED); }
  }
  /* A published question is read from the database. A practice question made in the browser is checked in full first. */
  async function readQuestion(input) {
    const id = String(input?.id || "");
    if (!ID.test(id)) throw new AppError(400, "This question can't be marked.");
    let row = null;
    try { row = await db.prepare("SELECT data FROM waec_questions WHERE id=? AND status='published'").get(id); } catch (error) { if (errorCode(error) !== "42P01") throw error; }
    const q = row ? { ...JSON.parse(row.data), id } : input, subject = subjectOf(q.subject);
    if (q.type !== "theory" || Core.validate(q, subject).length || String(q.passage || "").length > 8000) throw new AppError(400, "This question can't be marked.");
    return q;
  }
  async function mark(user, input) {
    needAi();
    const question = await readQuestion(input.question), answers = question.parts.map((_, i) => clean(input.answers?.[i], 6000)), asked = clean(input.ask, 400);
    if (!answers.some(Boolean)) throw new AppError(400, "Write an answer first.");
    if (asked) return paid(user, () => explainMark(config, fetcher, question, answers, asked));
    const id = createHash("sha256").update(JSON.stringify([question.stem, question.passage || "", question.parts.map(p => [p.prompt, p.points, p.model]), answers])).digest("hex");
    const held = await db.prepare("SELECT data FROM waec_marks WHERE user_id=? AND id=?").get(user.id, id);
    if (held) return { result: JSON.parse(held.data), again: true };
    const made = await paid(user, () => markAnswers(config, fetcher, question, answers));
    const kept = JSON.stringify(made.result);
    if (kept.length <= 40000) await db.prepare("INSERT INTO waec_marks(user_id, id, data, created_at) VALUES (?,?,?,?) ON CONFLICT(user_id, id) DO NOTHING").run(user.id, id, kept, now());
    return made;
  }

  /* New questions for this student. They also wait for a reviewer, so good ones can be published for everyone later. */
  async function generate(user, input) {
    needAi();
    const subject = subjectOf(input.subject), topic = subject.topics.find(t => t.code === input.topic), level = Number(input.level), type = input.type === "theory" ? "theory" : "objective";
    if (!topic || !Core.LEVELS[level]) throw new AppError(400, "Choose a topic and a level.");
    const made = await paid(user, async () => { const out = await writeQuestions(config, fetcher, { subject, topic, subtopic: topic.subtopics.includes(input.subtopic) ? input.subtopic : "", type, level, count: type === "theory" ? 1 : Math.min(5, Math.max(1, Math.trunc(Number(input.count)) || 5)), marks: 10 }); if (!out.questions.length) throw new Error("None passed the checks"); return out; }); // nothing usable: the request is given back
    for (const q of made.questions) await db.prepare("INSERT INTO waec_questions(id, subject, topic, type, style, level, source, made_by, status, data, created_at, updated_at) VALUES (?,?,?,?,?,?,?,'ai','pending_review',?,?,?) ON CONFLICT(id) DO NOTHING").run(q.id, q.subject, q.topic, q.type, q.style, q.level, q.source, JSON.stringify(q), now(), now());
    return { questions: made.questions, dropped: made.dropped };
  }

  async function flag(user, input) {
    const q = input.question, id = String(q?.id || ""), subject = subjectOf(q?.subject);
    if (!ID.test(id) || !["answer", "wording", "syllabus", "marking", "other"].includes(input.reason)) throw new AppError(400, "Say what is wrong with the question.");
    const text = JSON.stringify(q);
    if (text.length > 40000) throw new AppError(400, "This question is too long to send.");
    await db.prepare("INSERT INTO waec_flags(id, user_id, question_id, subject, reason, note, question, created_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(user_id, question_id) DO UPDATE SET reason=excluded.reason, note=excluded.note, status='open', resolved_by='', resolved_at=NULL").run(randomUUID(), user.id, id, subject.slug, input.reason, clean(input.note, 500), text, now());
    return { sent: true };
  }

  async function route({ pathname, method, user, query, body, limit }) {
    const hour = 3_600_000, routes = {
      "GET attempts": async () => { await limit("waec-read-" + user.id, 120, 600_000); return attempts(user, query); },
      "POST attempts": async () => { await limit("waec-save-" + user.id, 60, hour); return saveAttempts(user, await body(400_000)); },
      "POST mark": async () => { await limit("waec-mark-" + user.id, 30, hour); return mark(user, await body(80_000)); },
      "POST generate": async () => { await limit("waec-generate-" + user.id, 20, hour); return generate(user, await body(2000)); },
      "POST flags": async () => { await limit("waec-flag-" + user.id, 20, hour); return flag(user, await body(50_000)); }
    }, key = method + " " + pathname.slice("/api/waec/".length);
    if (!Object.hasOwn(routes, key)) return null;
    try { return await routes[key](); }
    catch (error) { if (errorCode(error) === "42P01") throw new AppError(503, OFF); throw error; }
  }
  return { bank, route, attempts, saveAttempts, mark, generate, flag };
}

/* For the account download. */
export async function exportWaec(db, userId) {
  try {
    return { papers: (await db.prepare("SELECT data FROM waec_attempts WHERE user_id=? ORDER BY submitted_at").all(userId)).map(r => JSON.parse(r.data)),
      aiMarks: (await db.prepare("SELECT data, created_at FROM waec_marks WHERE user_id=? ORDER BY created_at").all(userId)).map(r => ({ at: Number(r.created_at), ...JSON.parse(r.data) })),
      reports: await db.prepare("SELECT question_id, reason, note, status, created_at FROM waec_flags WHERE user_id=? ORDER BY created_at").all(userId) };
  } catch (error) { if (errorCode(error) === "42P01") return null; throw error; }
}
