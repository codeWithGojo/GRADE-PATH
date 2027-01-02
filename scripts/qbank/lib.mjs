/* Shared helpers for the question-bank tools. */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

export const TARGET = 800;
export const bankDir = fileURLToPath(new URL("../../GradePath-Question-Bank/", import.meta.url));
export const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
export const readJson = path => JSON.parse(readFileSync(path, "utf8"));
export const catalogue = () => readJson(join(bankDir, "subjects", "catalogue.json"));
export const topicMap = id => readJson(join(bankDir, "topics", id + ".json"));

/* Every batch of one subject: [{ file, path, data }], in order. */
export function batches(id) {
  const dir = join(bankDir, "questions", id);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(f => /^batch-\d{3}\.json$/.test(f)).sort().map(file => ({ file, path: join(dir, file), data: readJson(join(dir, file)) }));
}

import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
export const Q = require("../../qbank.js");
export const Bank = require("../../bank.js");

/* Independent check of a calculated answer: arithmetic only, from a fixed list of names. */
const NAMES = {
  sqrt: Math.sqrt, abs: Math.abs, pi: Math.PI, log10: Math.log10, ln: Math.log, round: Math.round, floor: Math.floor,
  sin: d => Math.sin(d * Math.PI / 180), cos: d => Math.cos(d * Math.PI / 180), tan: d => Math.tan(d * Math.PI / 180),
  asin: x => Math.asin(x) * 180 / Math.PI, acos: x => Math.acos(x) * 180 / Math.PI, atan: x => Math.atan(x) * 180 / Math.PI,
  fact: n => { let v = 1; for (let i = 2; i <= n; i++) v *= i; return v; },
  ncr: (n, r) => NAMES.fact(n) / NAMES.fact(r) / NAMES.fact(n - r), npr: (n, r) => NAMES.fact(n) / NAMES.fact(n - r),
  base: (digits, b) => parseInt(String(digits), b), mod: (a, m) => ((a % m) + m) % m
};
export function calculate(expression) {
  if (/[^\w\s.,+\-*/%()]/.test(expression)) throw new Error("character not allowed in calculation");
  for (const name of expression.replace(/\d+(\.\d+)?e[+-]?\d+/gi, "0").match(/[A-Za-z_]\w*/g) || []) if (!Object.hasOwn(NAMES, name)) throw new Error("unknown name " + name);
  return Function(...Object.keys(NAMES), "return (" + expression + ")")(...Object.values(NAMES));
}

/* False when the app would show the text wrongly: it prints the bare name of a LaTeX command it does not know,
   and reads whatever stands between two dollar signs as maths (so a spreadsheet reference such as $B$1 loses them). */
const WORD_COMMANDS = ["\\log", "\\sin", "\\cos", "\\tan"];
export function displays(text) {
  const plain = String(text).replace(/\$[^$]+\$/g, "");
  if (/[$\\]/.test(plain) || /\$[A-Z]\$\d/.test(text)) return false;
  const commands = String(text).match(/\\[a-zA-Z]+/g) || [];
  return commands.every(c => WORD_COMMANDS.includes(c) || !Bank.richHtml("$" + c + "{1}{2}$").replace(/<[^>]*>/g, "").includes(c.slice(1)));
}

/* The number a numeric option states: "2.5 × 10^{-3} m", "$\frac{3}{4}$", "−4", "1,200 J", "₦450". */
export function optionNumber(option) {
  let s = option.replace(/\$/g, "").replace(/−/g, "-").replace(/(\d),(?=\d{3})/g, "$1").replace(/\\times/g, "×").trim();
  s = s.replace(/^[^\d\-.\\√]*(?=[-\d.\\√])/, "");
  const frac = /^(-?)(\d+)?\\frac\{(-?[\d.]+)\}\{([\d.]+)\}/.exec(s);
  if (frac) return (frac[1] ? -1 : 1) * (Number(frac[2] || 0) + frac[3] / frac[4]);
  const m = /^(-?\d*\.?\d+)(?:\s*×\s*10\^\{?(-?\d+)\}?)?(?:\/(\d+))?/.exec(s);
  return m ? Number(m[1]) * 10 ** Number(m[2] || 0) / Number(m[3] || 1) : NaN;
}

const words = text => String(text).toLowerCase().replace(/<\/?u>/g, "").replace(/[^\p{L}\p{N}.]+/gu, " ").trim();
export const fingerprint = q => words(q.question) + " | " + Q.LETTERS.map(l => words(q.options[l])).sort().join(" | ");
const tokens = q => new Set(fingerprint(q).split(/[ |]+/).filter(Boolean));

/* Problems in one record. An empty list means it passed every automatic check (not that a teacher agrees with it). */
export function checkItem(q, topics, passages) {
  const out = [], topic = topics.find(t => t.code === q.topic_code);
  for (const key of ["id", "subject", "topic", "subtopic", "question", "explanation", "learning_objective", "syllabus_reference"]) if (!q[key] || !String(q[key]).trim()) out.push(key + " is missing");
  if (!topic) out.push("topic code is not in the syllabus map");
  else if (topic.title !== q.topic) out.push("topic title does not match its code");
  const options = Q.LETTERS.map(l => String(q.options?.[l] ?? "").trim());
  if (Object.keys(q.options || {}).length !== 4 || options.some(o => !o)) out.push("needs exactly four options, A to D");
  if (new Set(options.map(o => o.toLowerCase())).size !== 4) out.push("options must be different");
  if (options.some(o => /\b(all|none|both|neither) of (the|these|them)|^both |\b[A-D] and [A-D]\b(?! (?:only )?blood)/i.test(o) && !/blood/i.test(q.question))) out.push("options cannot refer to other options (they are shuffled)");
  if (!Q.LETTERS.includes(q.correct_answer)) out.push("correct answer must be A, B, C or D");
  if (!["easy", "medium", "hard"].includes(q.difficulty)) out.push("difficulty must be easy, medium or hard");
  if (q.level !== undefined && !(Number.isInteger(q.level) && q.level >= 1 && q.level <= 6)) out.push("level must be 1 to 6");
  if (!Q.STATUSES.includes(q.verification?.status)) out.push("unknown status");
  if (["approved", "published"].includes(q.verification?.status) && !q.verification.reviewer) out.push("approved questions need a named reviewer");
  if (!Object.hasOwn(Q.ORIGINS, q.provenance?.origin)) out.push("unknown origin");
  if (q.provenance?.origin === "original" && (q.provenance.year || /\b(JAMB|UTME|UME)\s*(19|20)\d\d/.test(q.question))) out.push("an original question cannot carry an exam year");
  if (q.provenance?.origin === "verified_past" && !(q.provenance.year && q.provenance.licence)) out.push("a past question needs its year and licence");
  const answer = q.options?.[q.correct_answer] || "";
  if (String(q.explanation).length < 60 || words(q.explanation) === words(answer)) out.push("explanation is too thin");
  if (q.passage_id && !passages[q.passage_id]) out.push("passage is missing");
  for (const text of [q.question, q.explanation, ...options]) if (!displays(text)) out.push("maths the app cannot display");
  if (q.verification?.calculation) {
    try {
      const value = calculate(q.verification.calculation), near = o => { const n = optionNumber(o); return Number.isFinite(n) && Math.abs(n - value) <= Math.max(Math.abs(value) * 0.006, 1e-12); };
      if (!near(answer)) out.push(`calculation gives ${value}, but the answer reads ${answer}`);
      const others = Q.LETTERS.filter(l => l !== q.correct_answer && near(q.options[l]));
      if (others.length) out.push("option " + others.join(", ") + " also matches the calculation");
    } catch (error) { out.push("calculation: " + error.message); }
  }
  return out;
}

/* Things a teacher should look at before approving. Unlike checkItem these are not errors: a good question can raise one. */
export function concerns(q) {
  const out = [], options = Q.LETTERS.map(l => String(q.options?.[l] ?? "").trim()), answer = String(q.options?.[q.correct_answer] ?? ""), stem = String(q.question ?? "");
  const others = options.filter(o => o !== answer), mean = others.reduce((n, o) => n + o.length, 0) / (others.length || 1);
  if (answer.length > 40 && answer.length > mean * 1.8) out.push("the answer is much longer than the other options");
  if (/\b(not|except|least|never)\b/.test(stem.replace(/["'‘“][^"'’”]*["'’”]/g, "")) && /\bwhich\b/i.test(stem) && /\b(is|are|does|do) not\b|\bexcept\b/.test(stem)) out.push("a negative question should show the word in capitals");
  if (/\b(sometimes|may be|might|probably|could be)\b/i.test(answer) && !others.some(o => /\b(sometimes|may be|might|probably|could be)\b/i.test(o))) out.push("only the answer is hedged");
  if (others.filter(o => /\b(always|never|only|all|every)\b/i.test(o)).length === 3 && !/\b(always|never|only|all|every)\b/i.test(answer)) out.push("every wrong option uses an absolute word");
  const numbers = options.map(optionNumber), units = options.map(o => o.replace(/^[^a-zA-Zµμ°%Ω]*/, ""));
  if (numbers.every(Number.isFinite) && new Set(units).size === 1 && new Set(numbers.map(n => n.toPrecision(3))).size < 4 && /^[\d\s.,−-]+/.test(options[0]) && !/[×^⁻/√]/.test(options.join(""))) out.push("two options have the same value");
  if (q.level >= 5 && stem.length < 45 && !q.verification?.calculation) out.push("short for a Very Hard or Challenge question; check the level");
  if (q.level <= 2 && q.difficulty === "hard" || q.level >= 4 && q.difficulty === "easy") out.push("level and difficulty disagree");
  return out;
}

/* Exact repeats, number-only variants (same question with different figures) and close rewordings. */
export function duplicates(items) {
  const found = [], seen = new Map(), masked = new Map(), sets = items.map(q => ({ q, set: tokens(q) }));
  for (const q of items) {
    const key = fingerprint(q), mask = key.replace(/\d+(\.\d+)?/g, "#");
    if (seen.has(key)) found.push({ kind: "exact", a: seen.get(key), b: q.id });
    else if (masked.has(mask)) found.push({ kind: "number_variant", a: masked.get(mask), b: q.id });
    seen.set(key, q.id); if (!masked.has(mask)) masked.set(mask, q.id);
  }
  for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) {
    const [a, b] = [sets[i], sets[j]];
    if (a.set.size > b.set.size * 1.3 || b.set.size > a.set.size * 1.3) continue;
    let same = 0; for (const t of a.set) if (b.set.has(t)) same += 1;
    const score = same / (a.set.size + b.set.size - same);
    if (score >= 0.8 && !found.some(f => f.a === a.q.id && f.b === b.q.id)) found.push({ kind: "near", a: a.q.id, b: b.q.id, similarity: Math.round(score * 100) / 100 });
  }
  return found;
}

/* GradePath's older questions of a subject (bank-content.js, bank-jamb.js), so new batches never repeat them. */
export const legacy = subject => require("../../bank-content.js").questions.map(Bank.normalizeQuestion)
  .filter(q => q.subject === subject && q.type === "objective" && q.options.length === 4)
  .map(q => ({ id: "existing:" + q.id, subject, question: q.stem, options: Object.fromEntries(q.options.map((o, i) => [Q.LETTERS[i], o])) }));
