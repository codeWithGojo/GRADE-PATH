/* Six question levels, what a student's answers say about them, and what to practise next.
   Pure functions over plain attempts: { id, subject, topic, level, correct, ms, at }. No DOM, no network. */
(function (root) {
  "use strict";

  /* seconds: GradePath's recommended thinking time. It is study advice, not a JAMB rule. */
  const LEVELS = [
    { level: 1, name: "Beginner", seconds: 30, about: "One fact or one step" },
    { level: 2, name: "Intermediate", seconds: 45, about: "A usual exam question" },
    { level: 3, name: "Advanced", seconds: 60, about: "Two ideas, or a less familiar setting" },
    { level: 4, name: "Hard", seconds: 80, about: "Several steps, or close options" },
    { level: 5, name: "Very Hard", seconds: 110, about: "Several topics or a long calculation" },
    { level: 6, name: "JAMB Challenge", seconds: 140, about: "The hardest reasoning on the syllabus" }
  ];
  const MIN_EVIDENCE = 4; // fewer answers than this say too little to move a student up or down
  const FROM_DIFFICULTY = { 1: 1, 2: 2, 3: 4 };

  const levelInfo = level => LEVELS[Math.min(6, Math.max(1, Math.round(level) || 1)) - 1];
  /* Older questions have only three steps (easy, medium, hard), so their level is an estimate and says so. */
  function levelOf(q) {
    if (Number.isInteger(q?.level) && q.level >= 1 && q.level <= 6) return { level: q.level, estimated: false };
    return { level: FROM_DIFFICULTY[q?.difficulty] || 2, estimated: true };
  }
  const secondsFor = q => Number.isInteger(q?.seconds) && q.seconds > 0 ? q.seconds : levelInfo(levelOf(q).level).seconds;

  const median = list => {
    const sorted = list.filter(n => Number.isFinite(n) && n > 0).sort((a, b) => a - b), mid = sorted.length >> 1;
    return !sorted.length ? null : sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  };
  /* A light prior keeps one lucky or unlucky answer from reading as 100% or 0%. */
  const mastery = (correct, total) => (correct + 1) / (total + 2);

  function group(attempts, keyOf, extra) {
    const map = new Map();
    for (const a of attempts) {
      const key = keyOf(a);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(a);
    }
    return [...map.values()].map(list => {
      const correct = list.filter(a => a.correct).length, half = Math.floor(list.length / 2);
      const share = part => part.filter(a => a.correct).length / part.length;
      return {
        ...extra(list[0]), total: list.length, correct, accuracy: correct / list.length, mastery: mastery(correct, list.length), medianMs: median(list.map(a => a.ms)),
        /* Later half against earlier half; null until there is enough to compare. */
        change: list.length >= MIN_EVIDENCE * 2 ? share(list.slice(-half)) - share(list.slice(0, half)) : null
      };
    });
  }

  function profile(attempts) {
    const list = (Array.isArray(attempts) ? attempts : []).filter(a => a && a.subject && a.topic)
      .map(a => ({ ...a, correct: a.correct === true, level: levelInfo(a.level || 2).level, at: Number(a.at) || 0 })).sort((a, b) => a.at - b.at);
    const byId = new Map();
    for (const a of list) if (a.id) byId.set(a.id, [...(byId.get(a.id) || []), a]);
    return {
      total: list.length, correct: list.filter(a => a.correct).length,
      subjects: group(list, a => a.subject, a => ({ subject: a.subject })).sort((a, b) => a.mastery - b.mastery),
      topics: group(list, a => a.subject + "\u0000" + a.topic, a => ({ subject: a.subject, topic: a.topic })).sort((a, b) => a.mastery - b.mastery || b.total - a.total),
      levels: group(list, a => a.level, a => ({ level: a.level, name: levelInfo(a.level).name })).sort((a, b) => a.level - b.level),
      /* Missed at least twice and not answered correctly since. */
      repeated: [...byId].filter(([, tries]) => tries.filter(a => !a.correct).length >= 2 && !tries.at(-1).correct)
        .map(([id, tries]) => ({ id, subject: tries[0].subject, topic: tries[0].topic, times: tries.filter(a => !a.correct).length })).sort((a, b) => b.times - a.times),
      attempts: list
    };
  }

  /* The level to try next in a topic (or a subject when no topic is given), with the reason in words. */
  function nextLevel(p, { subject, topic } = {}) {
    const list = p.attempts.filter(a => (!subject || a.subject === subject) && (!topic || a.topic === topic));
    if (!list.length) return { level: 2, move: "start", reason: "No answers here yet, so start in the middle." };
    const recent = list.slice(-10), current = Math.round(recent.reduce((n, a) => n + a.level, 0) / recent.length);
    const at = recent.filter(a => a.level >= current), right = recent.filter(a => a.correct).length, name = levelInfo(current).name;
    const said = right + " of your last " + recent.length + " correct around " + name + " level.";
    if (recent.length < MIN_EVIDENCE) return { level: current, move: "stay", reason: said + " Answer a few more to be sure." };
    if (right / recent.length >= 0.8 && at.length >= 2 && current < 6) return { level: current + 1, move: "up", reason: said + " Try harder questions." };
    if (right / recent.length < 0.5) return current > 1 ? { level: current - 1, move: "down", reason: said + " Go back a level and rebuild the basics." } : { level: 1, move: "notes", reason: said + " Read the notes first, then try again." };
    return { level: current, move: "stay", reason: said + " Stay here until most answers are right." };
  }

  /* Topics to revise first: weak ones, with more say given to weakness shown by more answers. */
  function priorities(p, { limit = 5, subject } = {}) {
    return p.topics.filter(t => (!subject || t.subject === subject) && t.mastery < 0.7)
      .map(t => ({ ...t, weight: (1 - t.mastery) * Math.min(1, 0.4 + t.total / 10), next: nextLevel(p, t) }))
      .sort((a, b) => b.weight - a.weight || a.topic.localeCompare(b.topic)).slice(0, limit);
  }

  /* Chooses questions for a set. levels: allowed levels. focus "weak" puts weak topics and repeated mistakes first;
     "adaptive" also leans to each topic's next level. rank must be a seeded random function so a set can be rebuilt. */
  function pick(questions, p, { subjects = [], levels = [], count = 10, focus = "mixed", random = Math.random } = {}) {
    const seen = new Map(), missed = new Set(p.repeated.map(r => r.id)), topic = new Map(p.topics.map(t => [t.subject + "\u0000" + t.topic, t]));
    for (const a of p.attempts) if (a.id) seen.set(a.id, a);
    const pool = questions.filter(q => q.type === "objective" && q.review?.status !== "retired" && (!subjects.length || subjects.includes(q.subject)) && (!levels.length || levels.includes(levelOf(q).level)));
    const score = q => {
      let value = random();
      if (!seen.has(q.id)) value += 1; else if (!seen.get(q.id).correct) value += 0.6;
      if (focus !== "mixed") {
        value += 2 * (1 - (topic.get(q.subject + "\u0000" + q.topic)?.mastery ?? 0.5)) + (missed.has(q.id) ? 1.5 : 0);
        if (focus === "adaptive") value -= 0.7 * Math.abs(levelOf(q).level - nextLevel(p, q).level);
      }
      return value;
    };
    return pool.map(q => [score(q), q]).sort((a, b) => b[0] - a[0] || a[1].id.localeCompare(b[1].id)).slice(0, count).map(([, q]) => q);
  }

  /* How many questions exist at each level, so a screen can say when a level is thin. */
  function supply(questions, subjects = []) {
    const counts = Object.fromEntries(LEVELS.map(l => [l.level, 0]));
    for (const q of questions) if (q.type === "objective" && (!subjects.length || subjects.includes(q.subject))) counts[levelOf(q).level] += 1;
    return counts;
  }

  /* Results of one finished set. items: [{ q, given, ms }] */
  function analyse(items) {
    const rows = items.map(({ q, given, ms }) => ({ q, given, correct: given === q.answer, level: levelOf(q).level, ms: Number(ms) || 0, allowed: secondsFor(q) * 1000 }));
    const table = (keyOf, extra) => {
      const map = new Map();
      for (const r of rows) { const k = keyOf(r), row = map.get(k) || { ...extra(r), total: 0, correct: 0, ms: 0 }; row.total += 1; row.ms += r.ms; if (r.correct) row.correct += 1; map.set(k, row); }
      return [...map.values()];
    };
    const answered = rows.filter(r => r.given !== undefined), timed = rows.filter(r => r.ms > 0);
    return {
      total: rows.length, answered: answered.length, correct: rows.filter(r => r.correct).length,
      levels: table(r => r.level, r => ({ level: r.level, name: levelInfo(r.level).name })).sort((a, b) => a.level - b.level),
      topics: table(r => r.q.subject + "\u0000" + r.q.topic, r => ({ subject: r.q.subject, topic: r.q.topic })).sort((a, b) => a.correct / a.total - b.correct / b.total || b.total - a.total),
      averageMs: timed.length ? Math.round(timed.reduce((n, r) => n + r.ms, 0) / timed.length) : 0,
      slow: rows.filter(r => r.ms > r.allowed * 1.5).map(r => r.q.id),
      rushed: answered.filter(r => !r.correct && r.ms > 0 && r.ms < r.allowed * 0.3).map(r => r.q.id)
    };
  }

  const adaptive = { LEVELS, MIN_EVIDENCE, levelInfo, levelOf, secondsFor, profile, nextLevel, priorities, pick, supply, analyse };
  if (typeof module !== "undefined" && module.exports) module.exports = adaptive;
  else root.GradePathAdaptive = adaptive;
})(globalThis);
