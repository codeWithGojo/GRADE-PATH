/* Turns an authoring sheet (plain text) or a CSV into the next batch file for a subject. Nothing is saved if any check fails.
   Usage: node scripts/qbank/compile.mjs <subject-slug> <file.txt|file.csv> [--dry]
   Text format:  @topic | subtopic | learning objective     applies to the questions below it
                 %id | title    then the passage, ended by a blank line;  ~id  uses it for the questions below;  ~  stops
                 EK question    E/M/H difficulty, then K knowledge, C concept, A application, N calculation, I interpretation, S reasoning
                 = correct option   - wrong option (three)   > explanation   ? calculation that must equal the correct option
   CSV columns:  topic_code, subtopic, learning_objective, difficulty, skill, question, a, b, c, d, answer, explanation, calculation */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Q, bankDir, batches, catalogue, checkItem, duplicates, legacy, topicMap } from "./lib.mjs";

const LEVELS = { E: "easy", M: "medium", H: "hard" };
const SKILLS = { K: "knowledge", C: "concept", A: "application", N: "calculation", I: "interpretation", S: "reasoning" };

export function parseSheet(text) {
  const rows = [], passages = {};
  let head = null, passage = "", q = null, open = null;
  text.split(/\r?\n/).forEach((line, n) => {
    const at = "line " + (n + 1);
    if (open) { if (line.trim()) passages[open].text += (passages[open].text ? "\n" : "") + line.trim(); else open = null; return; }
    if (!line.trim() || line.startsWith("#")) return;
    const mark = line[0], rest = line.slice(1).trim();
    if (mark === "@") { const [code, subtopic, objective] = rest.split("|").map(x => x.trim()); head = { code, subtopic, objective }; }
    else if (mark === "%") { const [id, title] = rest.split("|").map(x => x.trim()); passages[id] = { title, text: "" }; open = id; }
    else if (mark === "~") passage = rest;
    else if (mark === "=" && q) q.correct = rest;
    else if (mark === "-" && q) q.wrong.push(rest);
    else if (mark === ">" && q) q.explanation = rest;
    else if (mark === "?" && q) q.calculation = rest;
    else {
      const m = /^([EMH])([KCANIS]) (.+)$/.exec(line);
      if (!m || !head) throw new Error(at + ": not understood: " + line);
      q = { ...head, passage, difficulty: LEVELS[m[1]], skill: SKILLS[m[2]], question: m[3].trim(), wrong: [] };
      rows.push(q);
    }
  });
  return { rows, passages };
}

export function parseCsv(text) {
  const table = []; let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"' && text[i + 1] === '"') { field += c; i++; } else if (c === '"') quoted = false; else field += c; }
    else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field.replace(/\r$/, "")); table.push(row); row = []; field = ""; }
    else field += c;
  }
  if (field || row.length) { row.push(field); table.push(row); }
  const [header, ...body] = table, at = Object.fromEntries(header.map((h, i) => [h.replace(/^\uFEFF/, "").trim().toLowerCase(), i]));
  const rows = body.filter(r => r.some(c => c.trim())).map(r => {
    const get = k => (r[at[k]] ?? "").trim(), letter = get("answer").toLowerCase(), all = ["a", "b", "c", "d"];
    return { code: get("topic_code"), subtopic: get("subtopic"), objective: get("learning_objective"), difficulty: get("difficulty").toLowerCase(), skill: get("skill") || "knowledge",
      question: get("question"), correct: get(letter), wrong: all.filter(l => l !== letter).map(get), explanation: get("explanation"), calculation: get("calculation") };
  });
  return { rows, passages: {} };
}

/* Answer letters are dealt evenly (as many A as B, C, D), then shuffled with a fixed seed, so no letter is a safe guess. */
function deal(count, seed) {
  let s = seed >>> 0; const random = () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const list = Array.from({ length: count }, (_, i) => i % 4);
  for (let i = count - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}

export function build(id, sheet, existing = batches(id)) {
  const map = topicMap(id), old = existing.flatMap(b => b.data.questions), batch = existing.length + 1;
  const count = {}; for (const q of old) count[q.topic_code] = Math.max(count[q.topic_code] || 0, Number(q.id.slice(-4)));
  const spots = deal(sheet.rows.length, batch * 7919 + map.code.charCodeAt(0) * 131 + map.code.charCodeAt(1));
  const questions = sheet.rows.map((row, i) => {
    const code = row.code.startsWith(map.code + "-") ? row.code : map.code + "-" + row.code, topic = map.topics.find(t => t.code === code);
    count[code] = (count[code] || 0) + 1;
    const order = [...row.wrong]; order.splice(spots[i], 0, row.correct);
    return {
      id: code + "-" + String(count[code]).padStart(4, "0"), subject: map.subject, topic_code: code, topic: topic?.title || "", subtopic: row.subtopic,
      question: row.question, options: Object.fromEntries(order.map((o, k) => [Q.LETTERS[k] ?? "extra" + k, o])), correct_answer: Q.LETTERS[spots[i]],
      explanation: row.explanation, difficulty: row.difficulty, skill: row.skill, learning_objective: row.objective,
      syllabus_reference: `JAMB 2027 ${map.subject} syllabus: ${topic?.syllabus_heading} (PDF page ${topic?.syllabus_pdf_page})`,
      ...(row.passage ? { passage_id: `${map.code}-B${batch}-${row.passage}` } : {}),
      provenance: { origin: "original", author: "GradePath (AI-drafted)", created: new Date().toISOString().slice(0, 10) },
      verification: { status: "pending_review", ...(row.calculation ? { calculation: row.calculation } : {}) }
    };
  });
  const passages = Object.fromEntries(Object.entries(sheet.passages).map(([k, v]) => [`${map.code}-B${batch}-${k}`, v]));
  const problems = questions.flatMap(q => checkItem(q, map.topics, passages).map(p => q.id + ": " + p + "  «" + q.question.slice(0, 60) + "»"));
  const fresh = new Set(questions.map(q => q.id));
  problems.push(...duplicates([...legacy(map.subject), ...old, ...questions]).filter(d => fresh.has(d.b)).map(d => `${d.b}: ${d.kind} duplicate of ${d.a}`));
  /* If the right answer is usually the longest option, a student can score without knowing anything (chance is about 25%). */
  for (const r of sheet.rows) if (/\b(first|second|third|fourth|last) (option|answer|choice|formula)\b/i.test(r.explanation)) problems.push(`explanation refers to the position of an option (they are shuffled)  «${r.question.slice(0, 60)}»`);
  const longest = sheet.rows.filter(r => r.wrong.every(w => w.length < r.correct.length)).length;
  if (questions.length >= 20 && longest / questions.length > 0.4) problems.push(`${longest} of ${questions.length} correct options are the longest one; the limit is 40%`);
  return { data: { subject: map.subject, batch, passages, questions }, problems };
}

if (process.argv[1] && /compile\.mjs$/.test(process.argv[1])) {
  const [id, file, flag] = process.argv.slice(2);
  if (!catalogue().subjects.some(s => s.slug === id) || !file) { console.error("Usage: compile.mjs <subject-slug> <file.txt|file.csv> [--dry]"); process.exit(1); }
  const text = readFileSync(file, "utf8");
  const { data, problems } = build(id, file.endsWith(".csv") ? parseCsv(text) : parseSheet(text));
  if (problems.length) { console.error(problems.join("\n") + `\n${problems.length} problems. Nothing saved.`); process.exit(1); }
  const dir = join(bankDir, "questions", id), out = join(dir, `batch-${String(data.batch).padStart(3, "0")}.json`);
  if (flag !== "--dry") { mkdirSync(dir, { recursive: true }); writeFileSync(out, JSON.stringify(data, null, 1) + "\n"); }
  console.log(`${data.subject} batch ${data.batch}: ${data.questions.length} questions passed every automatic check${flag === "--dry" ? " (not saved)" : ""}.`);
}
