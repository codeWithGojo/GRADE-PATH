// The questions this server may put in a paper: the site's own, plus any syllabus questions a teacher has approved and published.
// All are GradePath practice questions, never presented as official past papers.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Bank = require("../bank.js"), QB = require("../qbank.js");

let own;
export const siteQuestions = () => own ||= (({ questions, passages }) => questions.map(q => Bank.normalizeQuestion({ ...q, passage: q.passage ?? passages[q.passageId]?.text })).filter(q => q.type === "objective" && !Bank.validateQuestion(q).length))(require("../bank-content.js"));

/* The UTME subjects, and the published questions of one of them. A server without the question folder still has the site's own. */
let packs;
const packModule = () => packs ||= import("../scripts/qbank/pack.mjs").catch(() => null);
let known;
export async function jambSubjects() {
  if (known) return known;
  const pack = await packModule(), names = new Set(siteQuestions().filter(q => q.exam === "JAMB" || q.exam === undefined || q.exam === "").map(q => q.subject));
  try { for (const s of pack.packFile("index").subjects) names.add(s.name); } catch { /* the site's own subjects are enough to work with */ }
  return known = [...names].sort();
}
const bySubject = new Map();
export async function questionsIn(subject) {
  if (bySubject.has(subject)) return bySubject.get(subject);
  const list = siteQuestions().filter(q => q.subject === subject), seen = new Set(list.map(q => q.id)), pack = await packModule();
  try {
    const found = pack.packFile(QB.slugOf(subject));
    for (const q of found?.questions ?? []) { const n = Bank.normalizeQuestion({ ...q, passage: found.passages[q.passageId]?.text }); if (!seen.has(n.id) && !Bank.validateQuestion(n).length) list.push(n); }
  } catch { /* no published pack */ }
  bySubject.set(subject, list);
  return list;
}
