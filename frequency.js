/* Topic-frequency engine. Works on any list of questions that carry source.exam and source.year
   (licensed past questions, or clearly labelled sample papers). Pure functions; no DOM. */
(function (root) {
  "use strict";

  const examOf = q => q.source?.exam || q.exam;
  const yearOf = q => q.source?.year;
  const dated = questions => questions.filter(q => yearOf(q) && examOf(q) && q.review?.status !== "retired");
  const key = (subject, topic) => subject + "\u0000" + topic;

  /* One row per subject+topic: how often, in how many distinct papers (exam-year), how recently. */
  function topicStats(questions, { subject, exam, now } = {}) {
    const pool = dated(questions).filter(q => (!subject || q.subject === subject) && (!exam || examOf(q) === exam));
    const papers = new Set(pool.map(q => examOf(q) + ":" + yearOf(q)));
    /* Coverage is measured against papers of the same subject: a Maths topic is judged by Maths papers. */
    const subjectPapers = new Map();
    for (const q of pool) subjectPapers.set(q.subject, (subjectPapers.get(q.subject) || new Set()).add(examOf(q) + ":" + yearOf(q)));
    const latest = now || Math.max(0, ...pool.map(yearOf));
    const map = new Map();
    for (const q of pool) {
      const k = key(q.subject, q.topic);
      const row = map.get(k) || { subject: q.subject, topic: q.topic, count: 0, papers: new Set(), years: new Set(), exams: new Set(), lastYear: 0, firstYear: Infinity };
      row.count += 1;
      row.papers.add(examOf(q) + ":" + yearOf(q));
      row.years.add(yearOf(q));
      row.exams.add(examOf(q));
      row.lastYear = Math.max(row.lastYear, yearOf(q));
      row.firstYear = Math.min(row.firstYear, yearOf(q));
      map.set(k, row);
    }
    return [...map.values()].map(row => {
      const total = subjectPapers.get(row.subject)?.size || 0;
      const coverage = total ? row.papers.size / total : 0;
      const yearsSince = latest - row.lastYear;
      /* Recency weight halves every 3 years without an appearance. */
      const recency = Math.pow(0.5, yearsSince / 3);
      return {
        subject: row.subject, topic: row.topic, count: row.count,
        paperCount: row.papers.size, totalPapers: total, coverage,
        years: [...row.years].sort((a, b) => a - b), exams: [...row.exams].sort(),
        firstYear: row.firstYear, lastYear: row.lastYear, recency,
        score: coverage * recency,
        hot: total >= 2 && coverage >= 0.6 && yearsSince <= 2
      };
    }).sort((a, b) => b.score - a.score || b.count - a.count || a.topic.localeCompare(b.topic));
  }

  /* Topic × year grid for one subject: cells are question counts (0 when absent). */
  function heatStrip(questions, { subject, exam } = {}) {
    const pool = dated(questions).filter(q => q.subject === subject && (!exam || examOf(q) === exam));
    const years = [...new Set(pool.map(yearOf))].sort((a, b) => a - b);
    const stats = topicStats(pool);
    const rows = stats.map(stat => {
      const cells = years.map(y => pool.filter(q => q.topic === stat.topic && yearOf(q) === y).length);
      return { topic: stat.topic, hot: stat.hot, cells };
    });
    const peak = Math.max(1, ...rows.flatMap(row => row.cells));
    return { years, rows, peak };
  }

  /* Normalised word set for near-repeat detection. Maths markup and punctuation are stripped. */
  const STOP = new Set("the a an of to is in and or for on with by as at be its it this that which what are from".split(" "));
  function tokens(stem) {
    return new Set(String(stem).toLowerCase().replace(/<[^>]+>/g, " ").replace(/\\[a-z]+/g, " ").replace(/[^a-z0-9]+/g, " ")
      .split(" ").filter(word => word && !STOP.has(word)));
  }
  function similarity(a, b) {
    const x = tokens(a), y = tokens(b);
    if (!x.size || !y.size) return 0;
    let shared = 0;
    for (const word of x) if (y.has(word)) shared += 1;
    return shared / (x.size + y.size - shared);
  }

  /* Groups identical or very similar questions (same subject) across papers.
     Only groups spanning 2+ papers are returned: "asked N times since YEAR". */
  function repeatGroups(questions, { threshold = 0.6 } = {}) {
    const pool = dated(questions);
    const parent = pool.map((_, i) => i);
    const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
    for (let i = 0; i < pool.length; i++) {
      for (let j = i + 1; j < pool.length; j++) {
        if (pool[i].subject !== pool[j].subject) continue;
        if (similarity(pool[i].stem, pool[j].stem) >= threshold) parent[find(j)] = find(i);
      }
    }
    const groups = new Map();
    pool.forEach((q, i) => groups.set(find(i), [...(groups.get(find(i)) || []), q]));
    return [...groups.values()]
      .filter(group => new Set(group.map(q => examOf(q) + ":" + yearOf(q))).size >= 2)
      .map(group => {
        const since = Math.min(...group.map(yearOf));
        return {
          subject: group[0].subject, topic: group[0].topic, ids: group.map(q => q.id),
          times: group.length, since, exams: [...new Set(group.map(examOf))].sort(),
          label: "Asked " + group.length + " times since " + since
        };
      })
      .sort((a, b) => b.times - a.times);
  }

  /* Topics that appear in JAMB and in WAEC or NECO: one revision covers two exams. */
  function crossExam(questions, { subject } = {}) {
    return topicStats(questions, { subject })
      .filter(stat => stat.exams.includes("JAMB") && (stat.exams.includes("WAEC") || stat.exams.includes("NECO")));
  }

  /* weakness: map of topic -> 0 (mastered) … 1 (weak). Unknown topics default to 0.5.
     Priority = frequency score × (0.25 + weakness), so a hot topic you already know still ranks,
     but a hot topic you are weak in ranks first. */
  function priorityList(questions, weakness = {}, { subject, exam, limit = 20 } = {}) {
    return topicStats(questions, { subject, exam }).map(stat => {
      const weak = Number.isFinite(weakness[stat.topic]) ? Math.min(1, Math.max(0, weakness[stat.topic])) : 0.5;
      return { ...stat, weakness: weak, priority: stat.score * (0.25 + weak) };
    }).sort((a, b) => b.priority - a.priority || a.topic.localeCompare(b.topic)).slice(0, limit);
  }

  /* Weakness per topic from answered attempts: share wrong, with a light prior so one miss is not "100% weak". */
  function weaknessFromAttempts(attempts) {
    const tally = {};
    for (const { topic, correct } of attempts) {
      if (!topic) continue;
      tally[topic] = tally[topic] || { wrong: 0, total: 0 };
      tally[topic].total += 1;
      if (!correct) tally[topic].wrong += 1;
    }
    return Object.fromEntries(Object.entries(tally).map(([topic, t]) => [topic, (t.wrong + 1) / (t.total + 2)]));
  }


  /* Weakness engine → planner. Builds revision tasks for the week starting `weekStart` (YYYY-MM-DD, a Monday):
     weak topics only (weakness above `threshold`), hot topics first, then by priority. Spread one per day
     from Monday, skipping topics already planned that week. Returns plain task objects; the caller adds ids. */
  function revisionTasks(questions, weakness, { weekStart, existing = [], limit = 4, threshold = 0.5, minutes = 30 } = {}) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart || "")) throw new Error("weekStart must be YYYY-MM-DD");
    const day = offset => {
      const date = new Date(weekStart + "T12:00:00Z");
      date.setUTCDate(date.getUTCDate() + offset);
      return date.toISOString().slice(0, 10);
    };
    const end = day(6);
    const inWeek = existing.filter(task => task.date >= weekStart && task.date <= end);
    const planned = new Set(inWeek.map(task => task.title));
    /* Put each new task on the least-busy day of that week (earliest day wins a tie). */
    const load = Array.from({ length: 7 }, (_, i) => inWeek.filter(task => task.date === day(i)).length);
    const nextDay = () => {
      const i = load.indexOf(Math.min(...load));
      load[i] += 1;
      return day(i);
    };
    const ranked = priorityList(questions, weakness, { limit: Infinity })
      .filter(item => Object.hasOwn(weakness, item.topic) && item.weakness > threshold)
      .sort((a, b) => Number(b.hot) - Number(a.hot) || b.priority - a.priority || a.topic.localeCompare(b.topic));
    const tasks = [];
    for (const item of ranked) {
      if (tasks.length >= limit) break;
      const title = "Revise " + item.topic + " (" + item.subject + ")" + (item.hot ? " · hot topic" : "");
      if (planned.has(title)) continue;
      tasks.push({ title: title.slice(0, 120), subject: item.subject, topic: item.topic, hot: item.hot, date: nextDay(), minutes, completed: "" });
    }
    return tasks;
  }

  const frequency = { topicStats, heatStrip, similarity, repeatGroups, crossExam, priorityList, weaknessFromAttempts, revisionTasks };
  if (typeof module !== "undefined" && module.exports) module.exports = frequency;
  else root.GradePathFrequency = frequency;
})(globalThis);
