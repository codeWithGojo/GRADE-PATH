/* WAEC practice: levels, formats, checks, marking, results over time and what to study next. Pure logic, shared by the
   website, the server and the tests. The timed session itself is cbt.js, the same engine as the JAMB mock. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const CBT = node ? require("./cbt.js") : root.GradePathCBT;
  const LETTERS = ["A", "B", "C", "D"];

  const LEVELS = { 1: "Beginner", 2: "Intermediate", 3: "Standard WAEC", 4: "Advanced", 5: "Hard", 6: "Very hard", 7: "WAEC challenge" };
  const SKILLS = { recall: "Recall", understanding: "Understanding", application: "Application", analysis: "Analysis", interpretation: "Interpretation", calculation: "Calculation", reasoning: "Reasoning", practical: "Practical" };
  const STYLES = { objective: "Objective", short: "Short answer", long: "Long answer", essay: "Essay", structured: "Structured", passage: "Passage", calculation: "Calculation", practical: "Practical", drawing: "Drawing", oral: "Oral" };
  const CATEGORIES = { core: "Core", sciences: "Sciences", commercial: "Commercial", arts: "Arts and humanities", languages: "Languages", technical: "Technical", vocational: "Vocational" };
  /* Four kinds of source that are never mixed. Only the first two may name an exam year. */
  const SOURCES = { past: "Official past question, used with permission", historical: "Older exam question, approved for use", original: "GradePath practice question", challenge: "GradePath challenge question" };
  const STATUSES = ["draft", "pending_review", "approved", "published", "rejected", "archived"];
  const MOVES = { draft: ["pending_review", "archived"], pending_review: ["approved", "rejected"], approved: ["published", "pending_review", "archived"], published: ["archived"], rejected: ["pending_review", "archived"], archived: ["pending_review"] };
  const REVIEW = { unreviewed: "Not yet checked by a teacher", approved: "Checked by a teacher" };
  const ESTIMATE = "This is a practice estimate from GradePath. It is not a WAEC result.";
  const half = v => Math.round(v * 2) / 2;
  const words = text => String(text ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/<[^>]*>/g, " ").replace(/(\d),(?=\d{3})/g, "$1").replace(/[−–]/g, "-").replace(/[^\p{L}\p{N}.%/=+-]+/gu, " ").trim();

  /* ---------- quality checks ---------- */
  /* Problems that stop a question from going forward. An empty list means it passed the automatic checks, not that it is right. */
  function validate(q, subject) {
    const out = [], text = v => typeof v === "string" && v.trim().length > 0;
    if (!q || typeof q !== "object") return ["This is not a question."];
    if (!text(q.stem) || q.stem.length > 4000) out.push("The question needs a clear text of up to 4,000 characters.");
    if (!subject?.topics.some(t => t.code === q.topic)) out.push("The topic is not in the syllabus for this subject.");
    if (!Number.isInteger(q.level) || !LEVELS[q.level]) out.push("Choose a level from 1 to 7.");
    if (!SKILLS[q.skill]) out.push("Choose the skill it tests.");
    if (!SOURCES[q.source]) out.push("Say where the question comes from.");
    const official = q.source === "past" || q.source === "historical";
    if (official && !(Number.isInteger(q.year) && text(q.licence))) out.push("A past question needs its year and the permission to use it.");
    if (!official && (q.year || /\b(WAEC|WASSCE|SSCE|GCE)\b[^.?!]{0,20}\b(19|20)\d\d\b/i.test([q.stem, q.explanation].join(" ")))) out.push("A practice question cannot carry an exam year.");
    if (q.type === "objective") {
      const options = LETTERS.map(l => q.options?.[l]);
      if (!options.every(text) || Object.keys(q.options || {}).length !== 4) out.push("It needs four options, A to D.");
      else {
        if (new Set(options.map(words)).size !== 4 && new Set(options.map(o => o.toLowerCase().replace(/\s/g, ""))).size !== 4) out.push("Two options are the same.");
        if (options.some(o => /\b(all|none|both|neither) of (the above|these|them)\b/i.test(o))) out.push("“All of the above” and similar options are not allowed.");
        const right = options[LETTERS.indexOf(q.answer)] || "", longest = Math.max(...options.filter(o => o !== right).map(o => o.length));
        if (right.length > 40 && right.length > longest * 2.5) out.push("The right option is much longer than the others, which gives it away.");
      }
      if (!LETTERS.includes(q.answer)) out.push("Mark one option as the answer.");
      if (!text(q.explanation) || q.explanation.length < 20) out.push("Add an explanation that shows why the answer is right.");
    } else if (q.type === "theory") {
      if (!Array.isArray(q.parts) || !q.parts.length || q.parts.length > 10) out.push("It needs between one and ten parts.");
      else {
        for (const p of q.parts) if (!text(p?.prompt) || !text(p?.model) || !Array.isArray(p.points) || !p.points.length || p.points.length > 20 || p.points.some(x => !text(x?.text) || !(x.marks > 0) || half(x.marks) !== x.marks)) { out.push("Each part needs a question, a model answer and marking points worth half a mark or more."); break; }
        const total = q.parts.reduce((s, p) => s + (p.points || []).reduce((a, x) => a + (Number(x.marks) || 0), 0), 0);
        if (Math.abs(total - q.marks) > 0.01) out.push(`The marking points add up to ${total}, not ${q.marks}.`);
      }
    } else out.push("Choose objective or theory.");
    return [...new Set(out)];
  }
  const shape = q => words([q.stem, q.type === "objective" ? Object.values(q.options || {}).map(words).sort().join(" ") : (q.parts || []).map(p => p.prompt).join(" ")].join(" "));
  /* Exact and near copies: the share of words two questions have in common. Numbers count, so two sums with new figures are different. */
  function similar(a, b) {
    const x = new Set(shape(a).split(" ")), y = new Set(shape(b).split(" ")); let both = 0;
    for (const w of x) if (y.has(w)) both++;
    return both / (x.size + y.size - both || 1);
  }
  const duplicateOf = (q, list, limit = 0.9) => list.find(o => o.id !== q.id && o.type === q.type && similar(q, o) >= limit) || null;

  /* ---------- sessions ---------- */
  const KEY = "gradepath-waec-v1";
  /* cbt.js always writes to one name; this gives WAEC its own, so a JAMB mock and a WAEC paper never overwrite each other. */
  const box = (storage, key) => ({ getItem: () => storage.getItem(key), setItem: (_, v) => storage.setItem(key, v), removeItem: () => storage.removeItem(key) });
  function start(paper, { minutes = paper.minutes, mode = "waec-mock", label = "", now = Date.now() } = {}) {
    return CBT.createSession({ subjects: paper.sections.map(s => ({ name: s.name, questionIds: s.questions.map(q => q.id) })), minutes, now, mode, label });
  }
  function save(storage, session, paper) { CBT.save(box(storage, KEY), session); storage.setItem(KEY + "-paper", JSON.stringify({ id: session.id, paper })); }
  function load(storage) {
    try {
      const session = CBT.load(box(storage, KEY)), held = JSON.parse(storage.getItem(KEY + "-paper") || "null");
      return session && held?.id === session.id && held.paper?.sections?.length ? { session, paper: held.paper } : null;
    } catch { return null; }
  }
  function clear(storage) { CBT.clear(box(storage, KEY)); storage.removeItem(KEY + "-paper"); }
  const answered = value => typeof value === "string" ? value.trim() !== "" : Array.isArray(value) && value.some(v => String(v || "").trim());

  /* ---------- marking ---------- */
  const STOP = new Set("a an the of to in on at by for from with and or is are was were be been it its this that these those as which who whom whose what when where into than then so if not no do does did has have had will would can could may might must should there their they them he she his her you your we our i such like any some each more most other others about between through during per also very only but one two uses used using use make makes made give gives given called known example".split(" "));
  const stem = w => w.length > 4 ? w.replace(/(ations?|ings?|edly|ed|es|s|ly)$/, "") : w;
  const keys = text => [...new Set(words(text).split(" ").map(w => w.replace(/^[.\-+=/]+|[.\-+=/]+$/g, "")).filter(w => w && !STOP.has(w) && (w.length > 2 || /\d/.test(w))).map(stem))];
  const numbers = text => (words(text).match(/-?\d+(?:\.\d+)?(?:\/\d+)?/g) || []);
  const negated = (answer, key) => new RegExp("\\b(not|never|no|isn t|doesn t|without)\\s+(\\p{L}+\\s+){0,2}" + key, "u").test(answer);

  /* How much of one marking point an answer seems to hold. Words can only suggest that a point is there, so this is a first
     estimate that the student or the AI marker can correct. A number must match exactly. */
  function pointShare(answer, point) {
    const given = words(answer), have = new Set(keys(answer)), want = keys(point.text), nums = point.kind === "answer" || point.kind === "method" ? numbers(point.text.replace(/\$[^$]*\$/g, " ")) : [];
    if (!given) return 0;
    if (point.final) return matches(answer, point.final) ? 1 : 0;
    if (nums.length && point.kind === "method") return nums.filter(n => numbers(answer).includes(n)).length / nums.length;
    if (!want.length) return 0;
    const hits = want.filter(k => have.has(k) && !negated(given, k)).length / want.length;
    return hits;
  }
  /* A final answer such as "₦4,500", "2.5 g" or "$\frac{3}{4}$" against what was typed. Units are checked apart. */
  const value = text => { const s = String(text).replace(/\$/g, "").replace(/\\frac\{(-?[^}]*)\}\{([^}]*)\}/g, "$1/$2").replace(/[−–]/g, "-").replace(/(\d),(?=\d{3})/g, "$1"), m = s.match(/-?\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?/g); return (m || []).map(x => { const [a, b] = x.split("/").map(Number); return b ? a / b : a; }); };
  function matches(answer, final) {
    const want = value(final), got = value(answer);
    if (!want.length) return words(answer).replace(/ /g, "").includes(words(final).replace(/ /g, ""));
    return want.every(v => got.some(g => Math.abs(g - v) <= Math.max(Math.abs(v) * 0.006, 1e-9)));
  }

  /* An estimate for one theory question. answers: one text for each part. Each point: { text, marks, got, sure }. */
  function markTheory(q, answers = []) {
    const parts = q.parts.map((p, i) => {
      const answer = String(answers[i] ?? "").slice(0, 6000), right = p.final && matches(answer, p.final);
      const points = p.points.map((x, j) => {
        const last = p.final && j === p.points.length - 1;
        if (last) return { text: x.text, marks: x.marks, got: right ? x.marks : 0, sure: true, kind: x.kind };
        const share = pointShare(answer, x), got = share >= 0.6 ? x.marks : share >= 0.35 ? half(x.marks / 2) : 0;
        return { text: x.text, marks: x.marks, got: Math.min(x.marks, got), sure: share >= 0.8 || share === 0, kind: x.kind };
      });
      /* Points the rubric accepts besides the ones listed first ("State two…" when four are right). */
      if (p.any && p.also?.length) for (const extra of p.also) {
        const free = points.find(x => !x.got); if (!free) break;
        if (pointShare(answer, { text: extra, kind: "answer" }) >= 0.6) { free.got = free.marks; free.text = extra; free.sure = false; }
      }
      const got = points.reduce((s, x) => s + x.got, 0);
      const notes = [];
      if (answer.trim() && p.final && right && points.slice(0, -1).some(x => !x.got)) notes.push("Your final answer is right, but not all the working is shown. In the exam, method marks need the steps.");
      if (answer.trim() && p.final && !right) notes.push(numbers(answer).length ? "Your final answer does not match. Compare each step with the solution below." : "Show a final answer with its unit.");
      if (p.final && right && /[a-zµμΩ°%₦]/i.test(p.final.replace(/\\frac|\$/g, "")) && !unitGiven(answer, p.final)) notes.push("Add the unit. Marks are lost when it is missing.");
      return { label: p.label || "", prompt: p.prompt, answer, marks: points.reduce((s, x) => s + x.marks, 0), got, points, model: p.model, notes, blank: !answer.trim() };
    });
    return { by: "keywords", got: half(parts.reduce((s, p) => s + p.got, 0)), marks: q.marks, parts, note: ESTIMATE };
  }
  const unitGiven = (answer, final) => { const unit = String(final).replace(/\$[^$]*\$/g, "").replace(/[−\-\d.,\s:]/g, "").toLowerCase(); return !unit || String(answer).toLowerCase().replace(/[\s]/g, "").replace("n=", "").includes(unit[0] === "₦" ? "" : unit); };

  /* The whole paper. marks: { questionId: result of markTheory or the AI }, overrides are already inside them.
     Where a section says "answer 4 of 6", the best 4 count, and the rest are shown but not added. */
  function markPaper(paper, session, marks = {}) {
    const byTopic = {}, bySkill = {}, byLevel = {}, details = [];
    const add = (box, key, got, max) => { const x = box[key] ||= { got: 0, max: 0, questions: 0 }; x.got += got; x.max += max; x.questions++; };
    const sections = paper.sections.map(s => {
      const rows = s.questions.map(q => {
        const given = session.answers[q.id], tried = answered(given), theory = q.type === "theory" ? marks[q.id] || markTheory(q, Array.isArray(given) ? given : []) : null;
        const ratio = theory ? (theory.marks ? theory.got / theory.marks : 0) : given === q.answer ? 1 : 0;
        return { id: q.id, topic: q.topic, skill: q.skill, level: q.level, type: q.type, tried, ratio, got: ratio * s.each, max: s.each, given, theory };
      });
      const counted = new Set([...rows].sort((a, b) => b.got - a.got || b.tried - a.tried).slice(0, s.answer).map(x => x.id));
      for (const row of rows) { row.counted = counted.has(row.id); if (row.counted) { add(byTopic, row.topic, row.got, row.max); add(bySkill, row.skill, row.got, row.max); add(byLevel, row.level, row.got, row.max); } details.push(row); }
      const got = rows.filter(x => x.counted).reduce((t, x) => t + x.got, 0);
      return { name: s.name, style: s.style, got: Math.round(got * 10) / 10, max: s.marks, tried: rows.filter(x => x.tried).length, answer: s.answer, set: rows.length };
    });
    const got = sections.reduce((t, s) => t + s.got, 0), max = sections.reduce((t, s) => t + s.max, 0);
    return { got: Math.round(got * 10) / 10, max, percent: max ? Math.round(got / max * 100) : 0, sections, byTopic, bySkill, byLevel, details, estimated: details.some(d => d.theory), note: ESTIMATE };
  }

  /* ---------- history, dashboard, recommendations ---------- */
  /* What is kept from a finished paper: numbers only, never the answers. */
  function record(paper, session, result, { subject, mode, label }) {
    const small = box => Object.fromEntries(Object.entries(box).map(([k, v]) => [k, [Math.round(v.got * 10) / 10, Math.round(v.max * 10) / 10, v.questions]]));
    return { id: session.id, subject, paper: paper.paper || 0, mode, label, got: result.got, max: result.max, percent: result.percent, estimated: result.estimated, startedAt: session.startedAt, submittedAt: session.submittedAt || Date.now(), ms: session.durationMs - session.remainingMs, topics: small(result.byTopic), skills: small(result.bySkill), levels: small(result.byLevel) };
  }
  function dashboard(attempts, subject = "") {
    const list = attempts.filter(a => !subject || a.subject === subject).sort((a, b) => a.submittedAt - b.submittedAt), topics = {}, skills = {}, levels = {}, papers = {};
    const add = (box, from) => { for (const [k, [g, m, n]] of Object.entries(from || {})) { const x = box[k] ||= { got: 0, max: 0, questions: 0, last: 0 }; x.got += g; x.max += m; x.questions += n; } };
    for (const a of list) {
      add(topics, a.topics); add(skills, a.skills); add(levels, a.levels);
      for (const k of Object.keys(a.topics || {})) topics[k].last = a.submittedAt;
      if (a.mode === "mock") (papers[a.subject + ":" + a.paper] ||= []).push({ at: a.submittedAt, percent: a.percent });
    }
    const done = box => Object.entries(box).map(([key, x]) => ({ key, percent: x.max ? Math.round(x.got / x.max * 100) : 0, questions: x.questions, last: x.last })).sort((a, b) => a.percent - b.percent);
    const mocks = Object.entries(papers).map(([key, runs]) => { const [slug, paper] = key.split(":"), first = runs[0].percent, last = runs.at(-1).percent; return { subject: slug, paper: Number(paper), runs, best: Math.max(...runs.map(r => r.percent)), change: runs.length > 1 ? last - runs.at(-2).percent : null, sinceFirst: last - first }; });
    return { attempts: list.length, average: list.length ? Math.round(list.reduce((s, a) => s + a.percent, 0) / list.length) : 0, topics: done(topics), skills: done(skills), levels: done(levels).sort((a, b) => a.key - b.key), mocks, ms: list.reduce((s, a) => s + (a.ms || 0), 0) };
  }
  /* What to do next, with the reason. Fewer than four questions on a topic say too little to call it weak. */
  function recommend(subject, attempts, { now = Date.now() } = {}) {
    const d = dashboard(attempts, subject.slug), name = code => subject.topics.find(t => t.code === code)?.title || code, out = [], seen = new Set(d.topics.map(t => t.key));
    const last = attempts.filter(a => a.subject === subject.slug).sort((a, b) => b.submittedAt - a.submittedAt)[0];
    const next = percent => percent >= 80 ? 5 : percent >= 60 ? 4 : percent >= 40 ? 3 : 2;
    for (const t of d.topics.filter(t => t.questions >= 4 && t.percent < 60).slice(0, 3)) out.push({ topic: t.key, title: name(t.key), level: next(t.percent), why: `You scored ${t.percent}% on ${t.questions} questions.`, kind: "weak" });
    for (const t of d.topics.filter(t => t.percent >= 60 && t.last < now - 14 * 86_400_000).slice(0, 1)) out.push({ topic: t.key, title: name(t.key), level: next(t.percent), why: "You have not practised it for two weeks.", kind: "revise" });
    const fresh = subject.topics.filter(t => !seen.has(t.code)).sort((a, b) => (b.weight || 1) - (a.weight || 1));
    for (const t of fresh.slice(0, Math.max(0, 4 - out.length))) out.push({ topic: t.code, title: t.title, level: last && last.percent >= 70 ? 4 : 3, why: "You have not tried this topic yet.", kind: "new" });
    const ready = d.topics.filter(t => t.questions >= 4 && t.percent >= 80).at(-1);
    if (ready && out.length < 5) out.push({ topic: ready.key, title: name(ready.key), level: 6, why: `You scored ${ready.percent}%. Try very hard questions.`, kind: "stretch" });
    return { level: next(d.attempts ? d.average : 40), items: out };
  }

  /* ---------- past questions ---------- */
  /* History counts only questions with a year and a permission. "Likely" is a different thing, a study guide drawn from those
     counts, and it needs at least three years before it says anything. */
  function history(questions, subject) {
    const real = questions.filter(q => (q.source === "past" || q.source === "historical") && q.year && (!subject || q.subject === subject)), years = [...new Set(real.map(q => q.year))].sort(), topics = {};
    for (const q of real) { const t = topics[q.topic] ||= { topic: q.topic, count: 0, years: new Set(), formats: {} }; t.count++; t.years.add(q.year); t.formats[q.style] = (t.formats[q.style] || 0) + 1; }
    const rows = Object.values(topics).map(t => ({ topic: t.topic, count: t.count, years: [...t.years].sort(), formats: t.formats, everyYear: t.years.size === years.length })).sort((a, b) => b.count - a.count);
    return { total: real.length, years, topics: rows, likely: years.length >= 3 ? rows.slice(0, 8).map(t => ({ topic: t.topic, share: Math.round(t.years.length / years.length * 100) })) : null };
  }

  const api = { LEVELS, SKILLS, STYLES, CATEGORIES, SOURCES, STATUSES, MOVES, REVIEW, ESTIMATE, LETTERS, KEY, half, words, validate, similar, duplicateOf, start, save, load, clear, answered, matches, pointShare, markTheory, markPaper, record, dashboard, recommend, history };
  if (node) module.exports = api; else root.GradePathWaecCore = api;
})(globalThis);
