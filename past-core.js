/* What a student's own collection of university past questions shows: repeats, topics, formats and changes over the years.
   It counts only what was added, says how much evidence there is, and never claims to know the next paper. */
(function (root) {
  "use strict";
  const EXAMS = ["Examination", "Test", "Quiz", "Assignment"], FORMATS = { theory: "Theory", objective: "Objective", calculation: "Calculation", practical: "Practical" };
  /* Where a lecturer's name came from. Hearsay is kept as a note but never used for patterns. */
  const EVIDENCE = { paper: "Printed on the paper", outline: "Course outline or timetable for that session", department: "Confirmed by the department", heard: "Someone told me" }, PROVEN = ["paper", "outline", "department"];
  const clean = (v, n) => String(v ?? "").trim().replace(/[ \t]+/g, " ").slice(0, n), key = t => t.toLowerCase().replace(/\s+/g, " ").replace(/\b(dr|prof|professor|mr|mrs|miss|ms|engr)\b\.?/g, "").replace(/[^a-z0-9 ]/g, "").trim();

  function guess(text) { return /\b(calculate|compute|evaluate|find the value|differentiate|integrate|solve|determine the)\b/i.test(text) ? "calculation" : /\(?\b[aA][.)]\s.*\(?\b[bB][.)]\s.*\(?\b[cC][.)]\s/s.test(text) ? "objective" : /\b(laboratory|experiment|apparatus|practical)\b/i.test(text) ? "practical" : "theory"; }

  /* A paper typed or pasted as text: each question starts with its number, or stands on its own line. [Topic] at the start names its topic. */
  function split(text) {
    const lines = String(text || "").replace(/\r/g, "").split("\n"), start = /^\s*(?:question\s+|q)?\d{1,2}\s*[.):]\s*/i, numbered = lines.some(l => start.test(l)), out = [];
    for (const line of lines) { if (!line.trim()) continue; if (!numbered || start.test(line) || !out.length) out.push(line.replace(start, "").trim()); else out[out.length - 1] += "\n" + line.trim(); }
    return out.filter(Boolean).slice(0, 60).map(q => { const m = /^\[([^\]]{2,80})\]\s*/.exec(q), body = m ? q.slice(m[0].length) : q; return { topic: m ? clean(m[1], 80) : "", text: clean(body, 3000), format: guess(body) }; }).filter(q => q.text.length >= 8);
  }
  function check(input) {
    const now = new Date().getFullYear(), course = clean(input.course, 24).toUpperCase().replace(/^([A-Z-]+)\s*(\d.*)$/, "$1 $2"), year = Number(input.year);
    if (!course) throw new Error("Enter the course code.");
    if (!Number.isInteger(year) || year < 1960 || year > now + 1) throw new Error("Enter the year as four digits, such as " + (now - 1) + ".");
    const lecturer = clean(input.lecturer, 80), evidence = EVIDENCE[input.evidence] ? input.evidence : "";
    if (lecturer && !evidence) throw new Error("Say how you know who set the paper, or leave the lecturer empty.");
    return { course, year, exam: EXAMS.includes(input.exam) ? input.exam : EXAMS[0], university: clean(input.university, 100), lecturer, evidence: lecturer ? evidence : "" };
  }
  const paperOf = q => [q.course, q.year, q.exam, q.university].join("|"), papers = list => new Set(list.map(paperOf)).size;
  /* From the number of papers behind a statement. */
  const confidence = (seen, all) => all < 3 ? "low" : seen >= 4 && seen / all >= .6 ? "high" : seen >= 2 ? "medium" : "low";
  const filter = (list, f = {}) => list.filter(q => (!f.course || q.course === f.course) && (!f.year || q.year === Number(f.year)) && (!f.exam || q.exam === f.exam) && (!f.university || q.university === f.university) && (!f.topic || q.topic === f.topic) && (!f.lecturer || key(q.lecturer) === key(f.lecturer)));
  const count = (list, get) => { const m = new Map(); for (const q of list) { const k = get(q); if (k) m.set(k, [...(m.get(k) || []), q]); } return [...m].map(([name, qs]) => ({ name, questions: qs.length, papers: papers(qs), years: [...new Set(qs.map(q => q.year))].sort() })).sort((a, b) => b.papers - a.papers || b.questions - a.questions); };

  function analyse(list, Frequency) {
    const total = papers(list), years = [...new Set(list.map(q => q.year))].sort((a, b) => a - b);
    const topics = count(list, q => q.topic).map(t => ({ ...t, confidence: confidence(t.papers, total) }));
    const repeats = Frequency ? Frequency.repeatGroups(list.map((q, i) => ({ id: String(i), subject: q.course, topic: q.topic, stem: q.text, source: { exam: q.exam + " " + q.university, year: q.year } })), { threshold: .55 }).map(g => ({ times: g.times, years: [...new Set(g.ids.map(i => list[i].year))].sort(), text: list[g.ids[0]].text, ids: g.ids.map(i => list[i].id) })) : [];
    const formats = count(list, q => FORMATS[q.format]);
    /* What moved between the older half and the newer half of the years. Needs two years on each side. */
    let changes = [];
    if (years.length >= 4) {
      const middle = years[Math.floor(years.length / 2)], old = list.filter(q => q.year < middle), recent = list.filter(q => q.year >= middle), po = papers(old), pr = papers(recent);
      const compare = (get, kind) => { const a = new Map(count(old, get).map(t => [t.name, t.papers / po])), b = new Map(count(recent, get).map(t => [t.name, t.papers / pr])); return [...new Set([...a.keys(), ...b.keys()])].map(name => ({ kind, name, before: Math.round(100 * (a.get(name) || 0)), after: Math.round(100 * (b.get(name) || 0)) })); };
      changes = [...compare(q => q.topic, "topic"), ...compare(q => FORMATS[q.format], "format")].filter(c => Math.abs(c.after - c.before) >= 40).sort((x, y) => Math.abs(y.after - y.before) - Math.abs(x.after - x.before)).slice(0, 6).map(c => ({ ...c, since: middle }));
    }
    const known = new Map(); for (const q of list) if (q.lecturer && PROVEN.includes(q.evidence)) { const k = key(q.lecturer); known.set(k, [...(known.get(k) || []), q]); }
    const lecturers = [...known.values()].map(qs => { const n = papers(qs); return { name: qs[0].lecturer, papers: n, years: [...new Set(qs.map(q => q.year))].sort(), evidence: [...new Set(qs.map(q => EVIDENCE[q.evidence]))], enough: n >= 2, topics: n >= 2 ? count(qs, q => q.topic).filter(t => t.papers >= 2).slice(0, 5).map(t => ({ ...t, confidence: confidence(t.papers, n) })) : [], formats: n >= 2 ? count(qs, q => FORMATS[q.format]).slice(0, 2) : [] }; }).sort((a, b) => b.papers - a.papers);
    const advice = topics.filter(t => t.papers >= 2).slice(0, 5).map(t => ({ topic: t.name, why: "In " + t.papers + " of the " + total + " papers you added (" + t.years.join(", ") + ").", confidence: t.confidence }));
    return { questions: list.length, papers: total, years, topics, repeats, formats, changes, lecturers, advice, untagged: list.filter(q => !q.topic).length, heard: list.filter(q => q.evidence === "heard").length };
  }
  const past = { EXAMS, FORMATS, EVIDENCE, split, check, filter, analyse, confidence };
  if (typeof module !== "undefined" && module.exports) module.exports = past;
  else root.GradePathPast = past;
})(globalThis);
