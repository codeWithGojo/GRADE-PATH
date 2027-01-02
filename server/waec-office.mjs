// WAEC questions in Super Admin: make, check, edit, approve, publish, archive, and answer reports of errors.
// Automatic checks only ever get a question as far as "waiting for review". Approving puts the reviewer's own email on it, and
// the database refuses an approved or published question without one. Any edit sends it back for review. docs/WAEC.md.
import { randomInt, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";
import { guarded, inList, num, one, page, rows } from "./school-kit.mjs";
import { waecFacts, waecSubjects } from "./waec.mjs";
import Core from "../waec-core.js";
import Generate from "../waec-generate.js";

const like = value => "%" + clean(value, 60).replace(/[%_\\]/g, "\\$&") + "%";
const SAID = { pending_review: "sent back for review", approved: "approved", published: "published", rejected: "rejected", archived: "archived" };

export function createWaecOffice(tenancy, { now = () => Date.now() } = {}) {
  const as = (user, work) => guarded(() => tenancy.asPlatform(user.id, work), { duplicate: "That question is already saved." });
  const log = (tx, user, action, target, detail = {}) => tenancy.audit(tx, { schoolId: null, actorId: user.id, action, target, detail });
  const subjectOf = slug => waecSubjects.get(String(slug)) || (() => { throw new AppError(400, "Choose a WAEC subject."); })();
  const view = r => ({ ...JSON.parse(r.data), id: r.id, status: r.status, madeBy: r.made_by, version: r.version, reviewer: r.reviewer, reviewedAt: num(r.reviewed_at), createdAt: num(r.created_at), updatedAt: num(r.updated_at) });

  /* Subjects with their topics, and how many questions each has at every stage. */
  const overview = user => as(user, async tx => {
    const counts = await rows(tx, sql`SELECT subject, status, count(*)::int AS n FROM gradepath.waec_questions GROUP BY 1, 2`), flags = await one(tx, sql`SELECT count(*)::int AS n FROM gradepath.waec_flags WHERE status = 'open'`);
    const made = await rows(tx, sql`SELECT made_by, status, count(*)::int AS n FROM gradepath.waec_questions GROUP BY 1, 2`), of = (who, ...statuses) => made.filter(m => m.made_by === who && statuses.includes(m.status)).reduce((s, m) => s + m.n, 0);
    return { flags: flags.n, levels: Core.LEVELS, sources: Core.SOURCES, quality: ["templates", "ai", "person"].map(who => ({ who, passed: of(who, "approved", "published", "archived"), rejected: of(who, "rejected"), waiting: of(who, "pending_review", "draft") })),
      subjects: [...waecSubjects.values()].map(s => ({ slug: s.slug, name: s.name, category: s.category, facts: Boolean(waecFacts[s.slug]?.length), topics: s.topics.map(t => ({ code: t.code, title: t.title })), styles: [...new Set(s.papers.flatMap(p => p.sections.map(x => x.style)))], counts: Object.fromEntries(counts.filter(c => c.subject === s.slug).map(c => [c.status, c.n])) })) };
  });

  const list = (user, query = {}) => as(user, async tx => {
    const { limit, offset } = page(query), status = clean(query.status, 20), subject = clean(query.subject, 60), topic = clean(query.topic, 20), type = clean(query.type, 12), q = like(query.q);
    const found = await rows(tx, sql`SELECT *, count(*) OVER ()::int AS total FROM gradepath.waec_questions WHERE (${status} = '' OR status = ${status}) AND (${subject} = '' OR subject = ${subject}) AND (${topic} = '' OR topic = ${topic}) AND (${type} = '' OR type = ${type}) AND (data ILIKE ${q} OR id ILIKE ${q}) ORDER BY created_at DESC, id LIMIT ${limit} OFFSET ${offset}`);
    return { total: found[0]?.total ?? 0, questions: found.map(view) };
  });
  const detail = (user, id) => as(user, async tx => {
    const r = await one(tx, sql`SELECT * FROM gradepath.waec_questions WHERE id = ${String(id)}`);
    if (!r) throw new AppError(404, "Question not found.");
    const question = view(r), versions = await rows(tx, sql`SELECT version, changed_by, note, created_at FROM gradepath.waec_question_versions WHERE question_id = ${r.id} ORDER BY version DESC`);
    const flags = await rows(tx, sql`SELECT id, reason, note, status, created_at FROM gradepath.waec_flags WHERE question_id = ${r.id} ORDER BY created_at DESC LIMIT 50`);
    return { question, problems: Core.validate(question, subjectOf(r.subject)), moves: Core.MOVES[r.status], versions: versions.map(v => ({ version: v.version, by: v.changed_by, note: v.note, at: num(v.created_at) })), flags: flags.map(f => ({ id: f.id, reason: f.reason, note: f.note, status: f.status, at: num(f.created_at) })) };
  });

  async function insert(tx, user, q, madeBy, note) {
    const { status, madeBy: _, version, reviewer, reviewedAt, createdAt, updatedAt, ...data } = q, at = now();
    const done = await one(tx, sql`INSERT INTO gradepath.waec_questions(id, subject, topic, type, style, level, source, year, made_by, status, data, created_at, updated_at)
      VALUES (${q.id}, ${q.subject}, ${q.topic}, ${q.type}, ${q.style}, ${q.level}, ${q.source}, ${q.year ?? null}, ${madeBy}, 'pending_review', ${JSON.stringify(data)}, ${at}, ${at}) ON CONFLICT (id) DO NOTHING RETURNING id`);
    if (done) await tx.execute(sql`INSERT INTO gradepath.waec_question_versions(question_id, version, data, changed_by, note, created_at) VALUES (${q.id}, 1, ${JSON.stringify(data)}, ${user.email}, ${note}, ${at})`);
    return Boolean(done);
  }
  const others = async (tx, subject, topic) => (await rows(tx, sql`SELECT id, data FROM gradepath.waec_questions WHERE subject = ${subject} AND topic = ${topic} AND status NOT IN ('rejected', 'archived') ORDER BY created_at DESC LIMIT 1000`)).map(r => ({ ...JSON.parse(r.data), id: r.id }));

  /* Makes up to 50 at once from the study facts and calculation templates. Failures and copies are counted, never kept. */
  const generate = (user, input = {}) => as(user, async tx => {
    const s = subjectOf(input.subject), facts = waecFacts[s.slug] || [], count = Math.min(50, Math.max(1, Math.trunc(Number(input.count)) || 10)), level = Number(input.level) || 0, topic = s.topics.some(t => t.code === input.topic) ? input.topic : "";
    if (level && !Core.LEVELS[level]) throw new AppError(400, "Choose a level from 1 to 7.");
    const seed = randomInt(1, 2 ** 31), style = clean(input.style, 20) || "objective";
    if (!Core.STYLES[style]) throw new AppError(400, "Choose a kind of question.");
    const marks = Math.min(60, Math.max(2, Math.trunc(Number(input.marks)) || 10));
    const made = style === "objective" ? Generate.objectiveSet(s, facts, { topic, level, count, seed }) : Generate.theorySet(s, facts, { topic, level, count, style, marks, seed });
    if (!made.length) throw new AppError(400, "There isn't enough study material for this choice yet. Try another topic or kind.");
    const near = new Map(), out = { saved: 0, failed: 0, copies: 0, asked: count };
    for (const q of made) {
      if (Core.validate(q, s).length) { out.failed++; continue; }
      if (!near.has(q.topic)) near.set(q.topic, await others(tx, s.slug, q.topic));
      const same = near.get(q.topic);
      if (Core.duplicateOf(q, same) || !await insert(tx, user, q, "templates", "Made from GradePath study facts")) { out.copies++; continue; }
      same.push(q); out.saved++;
    }
    await log(tx, user, "waec.generate", s.slug, { ...out, level, style });
    return out;
  });

  /* One question as the form sends it. Only known fields are kept. */
  function readQuestion(input, id) {
    const s = subjectOf(input.subject), type = input.type === "theory" ? "theory" : "objective", source = clean(input.source, 12), level = Number(input.level), official = source === "past" || source === "historical", text = (v, max) => clean(v, max);
    const q = { id, subject: s.slug, topic: text(input.topic, 20), type, format: type === "objective" ? "mcq" : "structured", style: type === "objective" ? "objective" : Core.STYLES[input.style] ? input.style : "essay", level, skill: text(input.skill, 20), source, stem: text(input.stem, 4000), passage: text(input.passage, 8000), explanation: text(input.explanation, 3000),
      mistakes: text(input.mistakes, 1500).split("\n").map(x => x.trim()).filter(Boolean).slice(0, 5), alternative: text(input.alternative, 1500), syllabus: s.syllabus.version, ...(official ? { year: Number(input.year), licence: text(input.licence, 300) } : {}) };
    if (type === "objective") Object.assign(q, { marks: 1, options: Object.fromEntries(Core.LETTERS.map(l => [l, text(input[l], 500)])), answer: text(input.answer, 1) });
    else {
      /* One part on each line: question | point:marks; point:marks | model answer */
      q.parts = text(input.parts, 15000).split("\n").map(x => x.trim()).filter(Boolean).map((line, i, all) => { const [prompt = "", points = "", model = ""] = line.split("|").map(x => x.trim()), list = points.split(";").map(x => x.trim()).filter(Boolean).map(x => { const at = x.lastIndexOf(":"); return { text: x.slice(0, at).trim(), marks: Number(x.slice(at + 1)), kind: "answer" }; }); return { label: all.length > 1 ? "(" + "abcdefghij"[i] + ")" : "", prompt, points: list, model, marks: list.reduce((n, p) => n + (p.marks || 0), 0) }; });
      q.marks = q.parts.reduce((n, p) => n + p.marks, 0);
    }
    const problems = Core.validate(q, s);
    if (problems.length) throw new AppError(400, problems.join(" "));
    return q;
  }
  const add = (user, input = {}) => as(user, async tx => {
    const q = readQuestion(input, "wp-" + randomUUID()), copy = Core.duplicateOf(q, await others(tx, q.subject, q.topic));
    if (copy) throw new AppError(409, "This is almost the same as question " + copy.id + ".");
    await insert(tx, user, q, "person", "Written by hand"); await log(tx, user, "waec.add", q.id, { subject: q.subject });
    return { id: q.id };
  });
  const edit = (user, id, input = {}) => as(user, async tx => {
    const r = await one(tx, sql`SELECT * FROM gradepath.waec_questions WHERE id = ${String(id)} FOR UPDATE`);
    if (!r) throw new AppError(404, "Question not found.");
    if (Number(input.version) !== r.version) throw new AppError(409, "Someone else changed this question. Open it again.");
    const q = readQuestion({ ...input, subject: r.subject, type: r.type }, r.id), version = r.version + 1, at = now(), before = JSON.parse(r.data), flat = p => JSON.stringify(p.points.map(x => [x.text.replace(/[;|]/g, ",").trim(), x.marks]));
    /* The form shows only the text and marks of a point. A part whose points were not touched keeps the rest of its marking guide. */
    q.parts?.forEach((p, i) => { const old = before.parts?.[i]; if (old && flat(old) === flat(p)) q.parts[i] = { ...old, prompt: p.prompt, model: p.model }; });
    if (r.source !== q.source && [r.source, q.source].some(x => ["past", "historical"].includes(x)) && r.made_by !== "person") throw new AppError(400, "A question GradePath made can't be labelled a past question.");
    await tx.execute(sql`INSERT INTO gradepath.waec_question_versions(question_id, version, data, changed_by, note, created_at) VALUES (${r.id}, 1, ${r.data}, 'GradePath', 'First version', ${r.created_at}) ON CONFLICT DO NOTHING`);
    await tx.execute(sql`UPDATE gradepath.waec_questions SET topic = ${q.topic}, style = ${q.style}, level = ${q.level}, source = ${q.source}, year = ${q.year ?? null}, data = ${JSON.stringify(q)}, version = ${version}, status = 'pending_review', reviewer = '', reviewed_at = NULL, updated_at = ${at} WHERE id = ${r.id}`);
    await tx.execute(sql`INSERT INTO gradepath.waec_question_versions(question_id, version, data, changed_by, note, created_at) VALUES (${r.id}, ${version}, ${JSON.stringify(q)}, ${user.email}, ${clean(input.note, 300)}, ${at})`);
    await log(tx, user, "waec.edit", r.id, { version });
    return { id: r.id, version };
  });

  /* Up to 50 at once. Each one is checked again; those that fail or can't make this move are left as they are and counted. */
  const decide = (user, input = {}) => as(user, async tx => {
    const ids = [...new Set((Array.isArray(input.ids) ? input.ids : []).map(String))].slice(0, 50), status = clean(input.status, 20);
    if (!ids.length || !SAID[status]) throw new AppError(400, "Choose questions and what to do with them.");
    const found = await rows(tx, sql`SELECT * FROM gradepath.waec_questions WHERE id IN (${inList(ids)}) FOR UPDATE`), at = now(), out = { changed: 0, left: [] };
    for (const r of found) {
      const problems = status === "approved" || status === "published" ? Core.validate(JSON.parse(r.data), subjectOf(r.subject)) : [];
      if (!Core.MOVES[r.status].includes(status)) { out.left.push({ id: r.id, why: "It is " + r.status.replace("_", " ") + "." }); continue; }
      if (problems.length) { out.left.push({ id: r.id, why: problems[0] }); continue; }
      if (status === "approved") await tx.execute(sql`UPDATE gradepath.waec_questions SET status = 'approved', reviewer = ${user.email}, reviewed_at = ${at}, updated_at = ${at} WHERE id = ${r.id}`);
      else if (status === "pending_review") await tx.execute(sql`UPDATE gradepath.waec_questions SET status = 'pending_review', reviewer = '', reviewed_at = NULL, updated_at = ${at} WHERE id = ${r.id}`);
      else await tx.execute(sql`UPDATE gradepath.waec_questions SET status = ${status}, updated_at = ${at} WHERE id = ${r.id}`);
      out.changed++;
    }
    if (out.changed) await log(tx, user, "waec." + status, found.length === 1 ? found[0].id : out.changed + " questions", { ids: found.filter(r => !out.left.some(l => l.id === r.id)).map(r => r.id), note: clean(input.note, 300) });
    return { ...out, said: SAID[status] };
  });

  const flags = (user, query = {}) => as(user, async tx => {
    const { limit, offset } = page(query), status = clean(query.status, 12) || "open";
    const found = await rows(tx, sql`SELECT f.*, EXISTS (SELECT 1 FROM gradepath.waec_questions q WHERE q.id = f.question_id) AS saved, count(*) OVER ()::int AS total FROM gradepath.waec_flags f WHERE f.status = ${status} ORDER BY f.created_at DESC, f.id LIMIT ${limit} OFFSET ${offset}`);
    return { total: found[0]?.total ?? 0, flags: found.map(f => ({ id: f.id, questionId: f.question_id, saved: f.saved, subject: f.subject, reason: f.reason, note: f.note, stem: clean(JSON.parse(f.question).stem, 300), status: f.status, at: num(f.created_at) })) };
  });
  const closeFlag = (user, id, input = {}) => as(user, async tx => {
    if (!["fixed", "dismissed"].includes(input.status)) throw new AppError(400, "Choose fixed or no change needed.");
    const done = await one(tx, sql`UPDATE gradepath.waec_flags SET status = ${input.status}, resolved_by = ${user.email}, resolved_at = ${now()} WHERE id = ${String(id)} AND status = 'open' RETURNING question_id`);
    if (!done) throw new AppError(404, "This report is already closed.");
    await log(tx, user, "waec.flag_" + input.status, done.question_id); return { closed: true };
  });
  return { overview, list, detail, generate, add, edit, decide, flags, closeFlag };
}
