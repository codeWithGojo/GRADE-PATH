// Term results from raw scores: subject totals, grades, positions and class statistics. Pure functions, no database,
// so the arithmetic is tested on its own. Totals are out of 100 when the active components add up to 100.

/* WAEC-style bands, used when a school hasn't set its own. */
export const DEFAULT_BANDS = [
  { grade: "A1", minScore: 75, remark: "Excellent" }, { grade: "B2", minScore: 70, remark: "Very good" },
  { grade: "B3", minScore: 65, remark: "Good" }, { grade: "C4", minScore: 60, remark: "Credit" },
  { grade: "C5", minScore: 55, remark: "Credit" }, { grade: "C6", minScore: 50, remark: "Credit" },
  { grade: "D7", minScore: 45, remark: "Pass" }, { grade: "E8", minScore: 40, remark: "Pass" },
  { grade: "F9", minScore: 0, remark: "Fail" }
];

/* A common Nigerian split, offered as a one-click start. */
export const DEFAULT_COMPONENTS = [{ name: "1st CA", maxScore: 20 }, { name: "2nd CA", maxScore: 20 }, { name: "Exam", maxScore: 60 }];

export const round2 = value => Math.round((value + Number.EPSILON) * 100) / 100;

export function ordinal(n) {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return n + "th";
  return n + ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
}

export function gradeFor(total, bands = DEFAULT_BANDS) {
  const sorted = [...(bands.length ? bands : DEFAULT_BANDS)].sort((a, b) => Number(b.minScore) - Number(a.minScore));
  return sorted.find(band => total >= Number(band.minScore)) || { grade: "", remark: "" };
}

/* Bands must start at 0, have distinct grades and distinct minimums. Returns problems (empty = fine). */
export function checkBands(bands) {
  const problems = [];
  if (!bands.length) problems.push("Add at least one grade.");
  if (new Set(bands.map(b => b.grade.toUpperCase())).size !== bands.length) problems.push("Each grade can appear once.");
  if (new Set(bands.map(b => Number(b.minScore))).size !== bands.length) problems.push("Two grades start at the same score.");
  if (bands.some(b => !(Number(b.minScore) >= 0 && Number(b.minScore) <= 100))) problems.push("Grade minimums are between 0 and 100.");
  if (bands.length && !bands.some(b => Number(b.minScore) === 0)) problems.push("The lowest grade must start at 0.");
  return problems;
}

/* Competition ranking: equal values share a position and the next one skips (1, 1, 3). */
export function rank(items, value) {
  const sorted = items.filter(item => value(item) !== null).sort((a, b) => value(b) - value(a));
  const positions = new Map();
  sorted.forEach((item, index) => {
    const previous = sorted[index - 1];
    positions.set(item, previous && value(previous) === value(item) ? positions.get(previous) : index + 1);
  });
  return positions;
}

/**
 * components: [{ id, name, maxScore }] (active ones, in order)
 * subjects:   [{ id, name }] (the class's subjects)
 * students:   [{ id, admissionNo, fullName }]
 * scores:     [{ studentId, subjectId, componentId, score }]
 * Returns { subjects: [{ id, name, average, highest, lowest, entered }], students: [{ id, ..., subjects: { [subjectId]:
 *   { components: { [componentId]: score }, total, grade, remark, position } }, offered, total, average, position }] }
 * A subject counts for a student once any component has a score; missing components count as 0 in that total.
 */
export function computeResults({ components, subjects, students, scores, bands = [] }) {
  const componentIds = new Set(components.map(c => c.id));
  const cell = new Map();
  for (const row of scores) {
    if (!componentIds.has(row.componentId)) continue;
    const key = row.studentId + "|" + row.subjectId;
    if (!cell.has(key)) cell.set(key, {});
    cell.get(key)[row.componentId] = Number(row.score);
  }

  const people = students.map(student => {
    const bySubject = {};
    for (const subject of subjects) {
      const entered = cell.get(student.id + "|" + subject.id);
      if (!entered) continue;
      const total = round2(Object.values(entered).reduce((sum, score) => sum + score, 0));
      const { grade, remark } = gradeFor(total, bands);
      bySubject[subject.id] = { components: entered, total, grade, remark, position: null };
    }
    const totals = Object.values(bySubject).map(s => s.total);
    const total = round2(totals.reduce((sum, value) => sum + value, 0));
    return { ...student, subjects: bySubject, offered: totals.length, total, average: totals.length ? round2(total / totals.length) : null, position: null };
  });

  const subjectStats = subjects.map(subject => {
    const takers = people.filter(person => person.subjects[subject.id]);
    const positions = rank(takers, person => person.subjects[subject.id].total);
    for (const person of takers) person.subjects[subject.id].position = positions.get(person);
    const totals = takers.map(person => person.subjects[subject.id].total);
    return {
      id: subject.id, name: subject.name, entered: totals.length,
      average: totals.length ? round2(totals.reduce((sum, value) => sum + value, 0) / totals.length) : null,
      highest: totals.length ? Math.max(...totals) : null, lowest: totals.length ? Math.min(...totals) : null
    };
  });

  const overall = rank(people, person => person.average);
  for (const person of people) person.position = overall.get(person) ?? null;
  return { subjects: subjectStats, students: people, classSize: people.length };
}
