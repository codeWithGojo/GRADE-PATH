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

/* ---------- grade points and cumulative averages ---------- */

const POINT_BANDS = [
  { grade: "A", minScore: 70, points: 5, remark: "Excellent" }, { grade: "B", minScore: 60, points: 4, remark: "Very good" },
  { grade: "C", minScore: 50, points: 3, remark: "Good" }, { grade: "D", minScore: 45, points: 2, remark: "Fair" },
  { grade: "E", minScore: 40, points: 1, remark: "Pass" }, { grade: "F", minScore: 0, points: 0, remark: "Fail" }
];
const POLYTECHNIC_BANDS = [
  { grade: "A", minScore: 75, points: 4, remark: "Excellent" }, { grade: "AB", minScore: 70, points: 3.5, remark: "Very good" },
  { grade: "B", minScore: 65, points: 3.25, remark: "Good" }, { grade: "BC", minScore: 60, points: 3, remark: "Good" },
  { grade: "C", minScore: 55, points: 2.75, remark: "Fair" }, { grade: "CD", minScore: 50, points: 2.5, remark: "Fair" },
  { grade: "D", minScore: 45, points: 2.25, remark: "Pass" }, { grade: "E", minScore: 40, points: 2, remark: "Pass" },
  { grade: "F", minScore: 0, points: 0, remark: "Fail" }
];
/* Starting points only: a school can change its grades, points and award classes to match its own handbook. */
export const defaultBands = kind => kind === "polytechnic" ? POLYTECHNIC_BANDS : ["university", "college_of_education"].includes(kind) ? POINT_BANDS : DEFAULT_BANDS;
export const defaultAwards = kind => kind === "polytechnic"
  ? [{ name: "Distinction", min: 3.5 }, { name: "Upper credit", min: 3 }, { name: "Lower credit", min: 2.5 }, { name: "Pass", min: 2 }]
  : kind === "college_of_education" ? [{ name: "Distinction", min: 4.5 }, { name: "Credit", min: 3.5 }, { name: "Merit", min: 2.4 }, { name: "Pass", min: 1.5 }]
  : [{ name: "First class", min: 4.5 }, { name: "Second class upper", min: 3.5 }, { name: "Second class lower", min: 2.4 }, { name: "Third class", min: 1.5 }, { name: "Pass", min: 1 }];
export const REPEAT_RULES = ["all", "latest", "best"];

const average = list => {
  const units = list.reduce((sum, r) => sum + r.units, 0), earned = list.reduce((sum, r) => sum + r.units * r.points, 0);
  return { units, points: round2(earned), gpa: units ? round2(earned / units) : null };
};

/**
 * results: [{ courseId, termId, units, points, ... }] in the order the terms were taken. A grade worth 0 points is a fail.
 * repeatRule: which attempts at a repeated course count towards the cumulative average: all, the latest, or the best.
 * Returns { terms: [{ termId, results, units, points, gpa, cgpa, passedUnits }], units, points, cgpa, passedUnits, passed: [courseId] }.
 */
export function transcript(results, repeatRule = "all") {
  const counted = upTo => {
    if (repeatRule === "all") return upTo;
    const kept = new Map();
    for (const r of upTo) { const before = kept.get(r.courseId); if (!before || repeatRule === "latest" || r.points > before.points) kept.set(r.courseId, r); }
    return [...kept.values()];
  };
  const passed = list => new Map(list.filter(r => r.points > 0).map(r => [r.courseId, r.units]));
  const units = map => [...map.values()].reduce((sum, u) => sum + u, 0);
  const terms = [], soFar = [];
  for (const id of new Set(results.map(r => r.termId))) {
    const here = results.filter(r => r.termId === id);
    soFar.push(...here);
    terms.push({ termId: id, results: here, ...average(here), cgpa: average(counted(soFar)).gpa, passedUnits: units(passed(here)) });
  }
  const all = average(counted(soFar)), done = passed(soFar);
  return { terms, units: all.units, points: all.points, cgpa: all.gpa, passedUnits: units(done), passed: [...done.keys()] };
}
export const awardFor = (cgpa, awards) => cgpa === null ? "" : [...awards].sort((a, b) => b.min - a.min).find(a => cgpa >= a.min)?.name ?? "";
