/* A named person's decision on questions, and the review sheet they work from.
   node scripts/qbank/review.mjs sheet   <subject-slug> <out.csv>
   node scripts/qbank/review.mjs approve <subject-slug> <all|batch-001|ID,ID> --reviewer "Full name"
   Also: publish, reject, archive, pending. Only approved questions can be published; only published ones reach students. */
import { writeFileSync } from "node:fs";
import { Q, batches, catalogue } from "./lib.mjs";

const NEXT = { approve: "approved", publish: "published", reject: "rejected", archive: "archived", pending: "pending_review" };

export function decide(questions, action, reviewer, date) {
  const status = NEXT[action], problems = [];
  if (!status) return ["Unknown action " + action];
  if (!reviewer) return ["Give the reviewer's name with --reviewer."];
  for (const q of questions) if (action === "publish" && !["approved", "published"].includes(q.verification.status)) problems.push(q.id + " is not approved yet");
  if (!problems.length) for (const q of questions) Object.assign(q.verification, { status, reviewer, reviewed_on: date });
  return problems;
}

const cell = value => { const s = String(value ?? ""); return '"' + (/^[=+@]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"'; };

if (process.argv[1] && /review\.mjs$/.test(process.argv[1])) {
  const [action, id, which, ...rest] = process.argv.slice(2);
  if (!catalogue().subjects.some(s => s.slug === id) || !which) { console.error("Usage: review.mjs <sheet|approve|publish|reject|archive|pending> <subject-slug> <file or questions> [--reviewer name]"); process.exit(1); }
  const files = batches(id);
  if (action === "sheet") {
    const head = ["id", "status", "topic_code", "topic", "subtopic", "learning_objective", "difficulty", "skill", "passage", "question", "a", "b", "c", "d", "answer", "explanation", "calculation", "syllabus_reference", "origin"];
    const rows = files.flatMap(f => f.data.questions.map(q => [q.id, q.verification.status, q.topic_code, q.topic, q.subtopic, q.learning_objective, q.difficulty, q.skill, f.data.passages[q.passage_id]?.text, q.question,
      ...Q.LETTERS.map(l => q.options[l]), q.correct_answer, q.explanation, q.verification.calculation, q.syllabus_reference, Q.ORIGINS[q.provenance.origin]]));
    writeFileSync(which, "\uFEFF" + [head, ...rows].map(r => r.map(cell).join(",")).join("\r\n") + "\r\n");
    console.log(rows.length + " questions written to " + which);
  } else {
    const reviewer = rest[rest.indexOf("--reviewer") + 1], wanted = new Set(which.split(","));
    const picked = files.flatMap(f => f.data.questions.filter(q => which === "all" || wanted.has(q.id) || which === f.file.replace(".json", "")));
    if (!picked.length) { console.error("No questions matched."); process.exit(1); }
    const problems = decide(picked, action, rest.includes("--reviewer") ? reviewer : "", new Date().toISOString().slice(0, 10));
    if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
    for (const f of files) writeFileSync(f.path, JSON.stringify(f.data, null, 1) + "\n");
    console.log(picked.length + " questions: " + NEXT[action] + " by " + reviewer);
  }
}
