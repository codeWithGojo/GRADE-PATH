// Academic intelligence: weak topics, at-risk students and class trends. Pure functions, no database.
import { round2 } from "./results-calc.mjs";

/* Defaults until the owner decides otherwise. Change them here; the screen reads them from the API. */
export const RULES = {
  weakTopicBelow: 50,   // % of answers correct
  minAnswers: 10,       // fewer answers than this is too little to judge a topic
  riskAverageBelow: 40, // term average
  riskDrop: 10          // points lost since the previous term with marks
};

const mean = values => values.length ? round2(values.reduce((sum, v) => sum + v, 0) / values.length) : null;

/* results: [{ studentId, detail: { subjects: [{ name, topics: { [topic]: { correct, total } } }] } }]
   Returns every topic with enough answers, worst first. */
export function topicStats(results, rules = RULES) {
  const topics = new Map();
  for (const result of results) {
    for (const subject of Array.isArray(result.detail?.subjects) ? result.detail.subjects : []) {
      for (const [topic, tally] of Object.entries(subject?.topics || {})) {
        const correct = Number(tally?.correct), total = Number(tally?.total);
        if (!(total > 0 && correct >= 0 && correct <= total)) continue; // ignore damaged uploads
        const key = JSON.stringify([subject.name, topic]);
        const row = topics.get(key) || { subject: String(subject.name), topic, correct: 0, total: 0, students: new Set() };
        row.correct += correct;
        row.total += total;
        row.students.add(result.studentId);
        topics.set(key, row);
      }
    }
  }
  return [...topics.values()].filter(row => row.total >= rules.minAnswers)
    .map(row => {
      const percent = round2(row.correct / row.total * 100);
      return { ...row, students: row.students.size, percent, weak: percent < rules.weakTopicBelow };
    })
    .sort((a, b) => a.percent - b.percent || b.total - a.total);
}

/* One student's subject totals per term. A subject counts only when every active assessment is entered, so a term that
   is half marked (CA in, exam not yet) doesn't look like failure.
   scores: [{ studentId, termId, subjectId, componentId, score }] */
export function termAverages(scores, componentIds) {
  const wanted = new Set(componentIds);
  const cells = new Map();
  for (const row of scores) {
    if (!wanted.has(row.componentId)) continue;
    const key = JSON.stringify([row.studentId, row.termId, row.subjectId]);
    const cell = cells.get(key) || { ...row, total: 0, parts: new Set() };
    cell.total += Number(row.score);
    cell.parts.add(row.componentId);
    cells.set(key, cell);
  }
  const terms = new Map(); // termId → studentId → { subjectId: total }
  for (const cell of cells.values()) {
    if (!wanted.size || cell.parts.size !== wanted.size) continue;
    if (!terms.has(cell.termId)) terms.set(cell.termId, new Map());
    const students = terms.get(cell.termId);
    if (!students.has(cell.studentId)) students.set(cell.studentId, {});
    students.get(cell.studentId)[cell.subjectId] = round2(cell.total);
  }
  return terms;
}

/* students: [{ id, admissionNo, fullName }]; termIds: oldest first, ending at the term being looked at. */
export function atRisk(students, termIds, averages, rules = RULES) {
  const current = termIds.at(-1);
  const averageOf = (termId, studentId) => mean(Object.values(averages.get(termId)?.get(studentId) || {}));
  return students.map(student => {
    const average = averageOf(current, student.id);
    if (average === null) return null;
    const previous = termIds.slice(0, -1).reverse().map(id => averageOf(id, student.id)).find(v => v !== null) ?? null;
    const change = previous === null ? null : round2(average - previous);
    const reasons = [];
    if (average < rules.riskAverageBelow) reasons.push("low-average");
    if (change !== null && -change >= rules.riskDrop) reasons.push("dropping");
    return reasons.length ? { ...student, average, previous, change, reasons } : null;
  }).filter(Boolean).sort((a, b) => b.reasons.length - a.reasons.length || a.average - b.average);
}

/* terms: [{ id, label }] oldest first; studentIds: who to include. Only terms with marks are returned. */
export function classTrend(terms, studentIds, averages) {
  return terms.map(term => {
    const values = studentIds.map(id => mean(Object.values(averages.get(term.id)?.get(id) || {}))).filter(v => v !== null);
    return values.length ? { termId: term.id, label: term.label, average: mean(values), students: values.length } : null;
  }).filter(Boolean).map((row, i, all) => ({ ...row, change: i ? round2(row.average - all[i - 1].average) : null }));
}
