/* Re-validates the whole bank and rewrites the tracker, coverage, quality and duplicate reports. Exit code 1 if anything fails. */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Q, TARGET, Bank, bankDir, batches, catalogue, checkItem, duplicates, topicMap } from "./lib.mjs";
import { createRequire } from "node:module";

export function audit() {
  const legacy = createRequire(import.meta.url)("../../bank-content.js").questions.map(Bank.normalizeQuestion).filter(q => q.type === "objective" && q.options.length === 4)
    .map(q => ({ id: "existing:" + q.id, subject: q.subject, question: q.stem, options: Object.fromEntries(q.options.map((o, i) => [Q.LETTERS[i], o])) }));
  const ids = new Set();
  return catalogue().subjects.map(subject => {
    const map = topicMap(subject.slug), all = batches(subject.slug), passages = Object.assign({}, ...all.map(b => b.data.passages));
    const items = all.flatMap(b => b.data.questions), problems = [];
    for (const q of items) {
      if (ids.has(q.id)) problems.push(q.id + ": id used twice"); ids.add(q.id);
      if (q.subject !== subject.name) problems.push(q.id + ": wrong subject");
      problems.push(...checkItem(q, map.topics, passages).map(p => q.id + ": " + p));
    }
    const live = items.filter(q => !["rejected", "archived"].includes(q.verification.status));
    const repeats = duplicates([...legacy.filter(q => q.subject === subject.name), ...live]).filter(d => ids.has(d.b));
    const tally = (list, key) => list.reduce((o, q) => (o[key(q)] = (o[key(q)] || 0) + 1, o), {});
    const longest = live.filter(q => { const n = Q.LETTERS.map(l => q.options[l].length), c = q.options[q.correct_answer].length; return c === Math.max(...n) && n.filter(x => x === c).length === 1; }).length;
    const status = tally(items, q => q.verification.status), topicCount = tally(live, q => q.topic_code);
    return { ...subject, items, problems, repeats, status, live: live.length, approved: (status.approved || 0) + (status.published || 0),
      letters: tally(live, q => q.correct_answer), difficulty: tally(live, q => q.difficulty), skills: tally(live, q => q.skill),
      calculated: live.filter(q => q.verification.calculation).length, longest,
      topics: map.topics.map(t => ({ ...t, written: topicCount[t.code] || 0 })) };
  });
}

if (process.argv[1] && /report\.mjs$/.test(process.argv[1])) {
  const subjects = audit(), today = new Date().toISOString().slice(0, 10), sum = key => subjects.reduce((n, s) => n + s[key], 0);
  const state = s => s.approved === TARGET ? "Complete" : s.live ? "In progress" : "Not started";
  const write = (path, text) => writeFileSync(join(bankDir, path), text);
  write("reports/tracker.md", `# Generation tracker (${today})\n\n"Written" means drafted and passed every automatic check. "Approved" needs a named person's review. A subject is complete only at ${TARGET} approved.\n\n| Subject | Target | Written | Approved | Still to write | Status |\n|---|---|---|---|---|---|\n`
    + subjects.map(s => `| ${s.name} | ${TARGET} | ${s.live} | ${s.approved} | ${TARGET - s.live} | ${state(s)} |`).join("\n") + `\n| **Total** | **${TARGET * subjects.length}** | **${sum("live")}** | **${sum("approved")}** | **${TARGET * subjects.length - sum("live")}** | |\n`);
  for (const s of subjects) write(`reports/coverage-${s.slug}.md`, `# ${s.name}: syllabus coverage (${today})\n\nEach topic heading was found in JAMB's 2027 syllabus PDF at the page shown.\n\n| Code | Topic | PDF page | Target | Written |\n|---|---|---|---|---|\n`
    + s.topics.map(t => `| ${t.code} | ${t.title} | ${t.syllabus_pdf_page} | ${t.target} | ${t.written} |`).join("\n") + `\n| | **Total** | | **${TARGET}** | **${s.live}** |\n`);
  const active = subjects.filter(s => s.items.length), show = o => Object.entries(o).sort().map(([k, v]) => k + " " + v).join(", ");
  write("reports/quality.md", `# Quality-control report (${today})\n\nAutomatic checks only: format, syllabus topic, four different options, answer key, explanation length, displayable maths, repeated calculation, answer-letter balance. They cannot prove a fact or a reading of a passage is right; that is the reviewer's job.\n\n| Subject | Questions | Failing | Answers recalculated | Answer letters | Difficulty | Skills | Correct option is the longest |\n|---|---|---|---|---|---|---|---|\n`
    + active.map(s => `| ${s.name} | ${s.live} | ${s.problems.length} | ${s.calculated} | ${show(s.letters)} | ${show(s.difficulty)} | ${show(s.skills)} | ${Math.round(s.longest / s.live * 100)}% |`).join("\n") + "\n");
  write("reports/duplicates.md", `# Duplicate detection report (${today})\n\nCompares every question with the rest of its subject and with GradePath's older questions: exact repeats, the same question with different numbers, and close rewordings (80% shared words or more).\n\n`
    + active.map(s => `- ${s.name}: ${s.repeats.length ? s.repeats.map(d => `${d.b} is a ${d.kind} match for ${d.a}`).join("; ") : "none"}`).join("\n") + "\n");
  const failures = subjects.flatMap(s => [...s.problems, ...s.repeats.map(d => `${d.b}: ${d.kind} duplicate of ${d.a}`)]);
  write("validation/latest.json", JSON.stringify({ date: today, target: TARGET, failures, subjects: subjects.map(({ slug, live, approved, status }) => ({ slug, written: live, approved, status })) }, null, 1) + "\n");
  if (failures.length) console.error(failures.join("\n"));
  console.log(`${sum("live")} written, ${sum("approved")} approved, ${failures.length} failures.`);
  process.exit(failures.length ? 1 : 0);
}
