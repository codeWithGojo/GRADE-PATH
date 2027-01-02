/* Makes WAEC-style practice questions from GradePath's own study facts and calculation templates.
   Works offline and without AI. Every question names its syllabus topic, says how it was made and starts as "unreviewed":
   only a named reviewer can approve it. Nothing here is, or is called, a WAEC past question. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const Bank = node ? require("./bank.js") : root.GradePathBank;
  const Calc = node ? require("./waec-calc.js") : root.GradePathWaecCalc;
  const Core = node ? require("./waec-core.js") : root.GradePathWaecCore;
  const LETTERS = ["A", "B", "C", "D"];

  const cap = text => text ? text[0].toUpperCase() + text.slice(1) : "";
  const same = text => String(text).toLowerCase().replace(/<\/?u>/g, "").replace(/\s+/g, " ").trim();
  const hash = text => { let h = 2166136261; for (const ch of text) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  const listed = items => items.length < 2 ? items.join("") : items.slice(0, -1).join(", ") + " and " + items.at(-1);
  const ROMAN = ["i", "ii", "iii", "iv", "v", "vi"], PART = "abcdefghij";
  const WORDS = ["", "one", "two", "three", "four", "five", "six"];

  /* A question needs one right answer and three different wrong ones; anything less is dropped, never patched with a guess. */
  function objective(subject, r, o) {
    const seen = new Set([same(o.answer)]), wrong = [];
    for (const w of o.wrong) if (w && !seen.has(same(w)) && wrong.length < 3) { seen.add(same(w)); wrong.push(w); }
    if (wrong.length < 3) return null;
    const order = o.fixed ? o.fixed : Bank.shuffle([o.answer, ...wrong], Math.floor(r() * 1e9));
    const options = Object.fromEntries(LETTERS.map((l, i) => [l, order[i]])), answer = LETTERS[order.indexOf(o.answer)];
    return finish(subject, { type: "objective", format: o.format || "mcq", style: "objective", topic: o.topic, level: o.level, skill: o.skill, marks: 1, stem: o.stem, options, answer,
      explanation: o.explanation, mistakes: o.mistakes || [], alternative: o.alternative || "", refs: o.refs || [], check: o.check || "" });
  }
  function finish(subject, q) {
    const body = q.stem + "|" + (q.options ? Object.values(q.options).map(same).sort().join("|") : (q.parts || []).map(p => p.prompt).join("|")) + (q.passage || "");
    return { id: "wg-" + subject.code.toLowerCase() + "-" + hash(body) + hash([...body].reverse().join("")), subject: subject.slug, ...q, source: q.level >= 7 ? "challenge" : "original", review: "unreviewed", syllabus: subject.syllabus.version };
  }

  /* ---------- objective questions from facts ---------- */
  const kin = (facts, f) => facts.filter(x => x.t === "def" && x !== f);
  function near(facts, f, r, n = 3) {
    const seed = () => Math.floor(r() * 1e9), all = kin(facts, f), topic = Bank.shuffle(all.filter(x => x.topic === f.topic), seed());
    return [...topic, ...Bank.shuffle(all.filter(x => x.topic !== f.topic), seed())].slice(0, n);
  }
  const MAKERS = {
    term: { level: 1, skill: "recall", from: "def", make: (s, facts, f, r) => ({ stem: (/^(to |in |very )/.test(f.def) ? "Which expression means" : "Which term means") + ` “${f.def}”?`, answer: f.term, wrong: near(facts, f, r).map(x => x.term), level: 1, skill: "recall",
      explanation: `${cap(f.term)} means ${f.def}.`, mistakes: near(facts, f, r, 1).map(x => `Mixing it up with ${x.term}, which means ${x.def}.`) }) },
    meaning: { level: 2, skill: "understanding", from: "def", make: (s, facts, f, r) => ({ stem: `Which of these best describes ${f.term}?`, answer: cap(f.def), wrong: near(facts, f, r).map(x => cap(x.def)), level: 2, skill: "understanding",
      explanation: `${cap(f.term)} is ${f.def}. The other choices describe ${listed(near(facts, f, () => 0.5, 0).map(x => x.term)) || "other terms in the syllabus"}.` }) },
    ready: { level: 3, skill: "application", from: "mcq", make: (s, facts, f) => ({ stem: f.q, answer: f.a, wrong: f.w, level: 3, skill: "application", explanation: f.why.length < 40 ? `The answer is ${f.a}. ${f.why}` : f.why }) },
    oneOf: { level: 3, skill: "understanding", from: "list", make: (s, facts, f, r) => { const a = Calc.pick(r, f.right); return f.wrong.length < 3 ? null : { stem: `Which of these is one of the ${f.phrase}?`, answer: cap(a), wrong: Bank.shuffle(f.wrong, r() * 1e9).map(cap), level: 3, skill: "understanding",
      explanation: `The ${f.phrase} include ${listed(f.right)}.`, mistakes: [`${cap(f.wrong[0])} does not belong to this list.`] }; } },
    notOne: { level: 4, skill: "analysis", from: "list", make: (s, facts, f, r) => { const a = Calc.pick(r, f.wrong); return f.right.length < 3 ? null : { stem: `Which of these is NOT one of the ${f.phrase}?`, answer: cap(a), wrong: Bank.shuffle(f.right, r() * 1e9).map(cap), level: 4, skill: "analysis",
      explanation: `The ${f.phrase} include ${listed(f.right)}. ${cap(a)} is not one of them.`, mistakes: ["Missing the word NOT and choosing a correct item."] }; } },
    pair: { level: 5, skill: "analysis", from: "def", make: (s, facts, f, r) => {
      const three = near(facts, f, r, 3); if (three.length < 3) return null;
      const line = (a, b) => `${cap(a.term)}: ${b.def}`;
      return { stem: "In which of these is the term correctly matched with its meaning?", answer: line(f, f), wrong: three.map((x, i) => line(x, three[(i + 1) % 3])), level: 5, skill: "analysis",
        explanation: [f, ...three].map(x => `${cap(x.term)} is ${x.def}.`).join(" "), mistakes: ["Choosing the first pair that sounds familiar. Check each meaning against its own term."] };
    } },
    statements: { level: 6, skill: "reasoning", from: "list", make: (s, facts, f, r) => {
      const plan = Calc.pick(r, [[1, 0, 0], [1, 1, 0], [0, 1, 1], [1, 0, 1]]), n = plan.filter(Boolean).length;
      if (f.right.length < n || f.wrong.length < 3 - n) return null;
      const right = Bank.shuffle(f.right, r() * 1e9), wrong = Bank.shuffle(f.wrong, r() * 1e9), items = plan.map(p => p ? right.pop() : wrong.pop());
      const name = p => { const on = ["I", "II", "III"].filter((_, i) => p[i]); return on.length === 1 ? on[0] + " only" : on.length === 3 ? "I, II and III" : on.join(" and ") + " only"; };
      const choices = [[1, 0, 0], [1, 1, 0], [0, 1, 1], [1, 0, 1]].map(name);
      return { stem: `Study these items.\nI. ${cap(items[0])}\nII. ${cap(items[1])}\nIII. ${cap(items[2])}\nWhich of them belong to the ${f.phrase}?`, answer: name(plan), wrong: choices.filter(c => c !== name(plan)), fixed: choices, level: 6, skill: "reasoning",
        explanation: `The ${f.phrase} include ${listed(f.right)}. So ${name(plan)} is right.`, mistakes: ["Stopping after the first true item. Test all three."] };
    } },
    wrongOne: { level: 7, skill: "reasoning", from: "def", make: (s, facts, f, r) => {
      const other = near(facts, f, r, 1)[0], far = Bank.shuffle(kin(facts, f).filter(x => x !== other), r() * 1e9).slice(0, 3);
      if (!other || far.length < 3) return null;
      const say = (a, b) => `${cap(a.term)} is ${b.def}`;
      return { stem: "Three of these statements are correct. Which one is WRONG?", answer: say(f, other), wrong: far.map(x => say(x, x)), level: 7, skill: "reasoning",
        explanation: `${cap(f.term)} is ${f.def}. The meaning given belongs to ${other.term}. ${far.map(x => say(x, x) + ".").join(" ")}`, mistakes: ["Choosing a statement only because it is from a topic you have not revised."] };
    } }
  };

  const showCalc = o => o.f || (v => typeof v === "string" ? v : Calc.num(v, o.dp ?? 2) + (o.u ? (/^[%°]/.test(o.u) ? "" : " ") + o.u : ""));
  const calcTopic = (subject, t) => { const names = t.topic.split("|"); return subject.topics.find(x => names.includes(x.title))?.code || ""; };
  function calcMade(subject, t, r) {
    const topic = calcTopic(subject, t), o = topic && t.make(r);
    if (!o) return null;
    const show = showCalc(o), answer = show(o.a);
    return { ...o, topic, answer, show, level: t.level, name: t.name };
  }
  function calcObjective(subject, t, r) {
    const o = calcMade(subject, t, r); if (!o) return null;
    const wrong = o.w.map(w => typeof w === "string" ? w : o.show(w));
    if (typeof o.a === "number") for (const k of [1.5, 0.5, 1.2, 0.8, 3]) { const v = Number.isInteger(o.a) ? Math.round(o.a * k) || Math.round(k * 4) : o.a * k; wrong.push(o.show(v)); }
    return objective(subject, r, { stem: o.q, answer: o.answer, wrong, topic: o.topic, level: o.level, skill: "calculation", format: "numerical", explanation: o.s.join(". ") + ".", mistakes: [o.m], check: o.c || "" });
  }

  /* Each source is one thing a question can be made from: a fact with a maker, or a calculation. */
  function sources(subject, facts, { topic, topics } = {}) {
    const wanted = topics?.length ? new Set(topics) : topic ? new Set([topic]) : null, ok = code => !wanted || wanted.has(code), out = [];
    for (const f of facts) if (ok(f.topic)) for (const [name, m] of Object.entries(MAKERS)) if (m.from === f.t) out.push({ level: m.level, skill: m.skill, topic: f.topic, group: f.t + ":" + (f.term || f.phrase || f.q), make: r => { const o = m.make(subject, facts, f, r); return o && objective(subject, r, { ...o, topic: f.topic, refs: [name] }); } });
    for (const t of Calc.templates) if (t.slugs.includes(subject.slug)) { const code = calcTopic(subject, t); if (code && ok(code)) out.push({ level: t.level, skill: "calculation", topic: code, group: "calc:" + t.name, calc: true, make: r => calcObjective(subject, t, r) }); }
    return out;
  }

  /* options: { topic, topics, level (0 = mixed), skill, count, seed, avoid (ids) }. Topics are shared out by their syllabus weight. */
  function objectiveSet(subject, facts, { topic = "", topics = [], level = 0, skill = "", count = 20, seed = 1, avoid = [] } = {}) {
    const r = Bank.rng(seed), all = sources(subject, facts, { topic, topics }).filter(s => !skill || s.skill === skill), out = [], used = new Set(avoid), groups = new Map(), taken = {};
    if (!all.length) return out;
    const weight = Object.fromEntries(subject.topics.map(t => [t.code, t.weight || 1]));
    const far = s => level ? Math.abs(s.level - level) : 0;
    for (let round = 0; round < 60 && out.length < count; round++) {
      const pool = all.map(s => ({ s, k: (groups.get(s.group) || 0) * (s.calc ? 6 : 40) + far(s) * 12 + (taken[s.topic] || 0) / weight[s.topic] * 4 + r() * 6 })).sort((a, b) => a.k - b.k);
      let grew = false;
      for (const { s } of pool.slice(0, 40)) {
        const q = s.make(r); if (!q || used.has(q.id)) continue;
        used.add(q.id); groups.set(s.group, (groups.get(s.group) || 0) + 1); taken[s.topic] = (taken[s.topic] || 0) + 1; out.push(q); grew = true; break;
      }
      if (!grew && round > 20) break;
      if (grew) round = -1;
    }
    return out;
  }

  /* ---------- theory questions ---------- */
  /* Shares a whole number of half marks among points in proportion, so parts always add up to the marks on the paper. */
  function scale(points, target) {
    const total = points.reduce((s, p) => s + p.marks, 0); if (total === target) return points.map(p => ({ ...p }));
    const units = Math.max(points.length, Math.round(target * 2)), raw = points.map(p => p.marks / total * units), base = raw.map(v => Math.max(1, Math.floor(v)));
    let left = units - base.reduce((a, b) => a + b, 0);
    const order = raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
    for (let i = 0; left > 0; i = (i + 1) % order.length) { base[order[i]]++; left--; }
    for (let guard = 0; left < 0 && guard < 999; guard++) { const i = base.indexOf(Math.max(...base)); if (base[i] <= 1) break; base[i]--; left++; }
    return points.map((p, i) => ({ ...p, marks: base[i] / 2 }));
  }
  const pointsOf = parts => parts.flatMap(p => p.points);
  const sum = parts => pointsOf(parts).reduce((s, p) => s + p.marks, 0);
  function scaleParts(parts, target) { const all = scale(pointsOf(parts), target); let i = 0; return parts.map(p => { const points = p.points.map(() => all[i++]); return { ...p, points, marks: points.reduce((s, x) => s + x.marks, 0) }; }); }

  const partMakers = {
    define: (facts, f) => ({ skill: "recall", level: 2, prompt: `What is meant by ${f.term}?`, points: [{ text: cap(f.def), marks: 2, kind: "answer" }], model: `${cap(f.term)} means ${f.def}.` }),
    state: (facts, f, r, n) => { const k = Math.min(n || 4, f.right.length); return { skill: "understanding", level: 3, prompt: `State ${WORDS[k]} ${f.phrase}.`, any: k, points: f.right.slice(0, k).map(x => ({ text: cap(x), marks: 1, kind: "answer" })), also: f.right.slice(k), model: listed(f.right.slice(0, k).map((x, i) => `(${ROMAN[i]}) ${x}`)) + "." }; },
    differ: (facts, f, r) => { const o = near(facts.filter(x => x.topic === f.topic), f, r, 1)[0]; return o && { skill: "analysis", level: 5, prompt: `Distinguish between ${f.term} and ${o.term}.`, points: [{ text: `${cap(f.term)}: ${f.def}`, marks: 2, kind: "answer" }, { text: `${cap(o.term)}: ${o.def}`, marks: 2, kind: "answer" }], model: `${cap(f.term)} is ${f.def}, but ${o.term} is ${o.def}.`, group: "def:" + o.term }; },
    ready: (facts, f) => /___|\.\.\.|^(Choose|Complete|Which|Complétez|Remplacez|In which)|\?$/.test(f.q) || !/( is| are| by| the| a| in| of| at| gives| to| with| for| from| among| between| they| he| she| was| were| causes| means| because| on| when| has| had| used| that| known)$/i.test(f.q) ? null : { skill: "application", level: 4, prompt: `Complete the statement, and give a reason: “${f.q} …”`, points: [{ text: cap(f.a), marks: 1, kind: "answer" }, { text: f.why, marks: 2, kind: "reason" }], model: `${cap(f.a)}. ${f.why}` },
    calc: (o) => ({ skill: "calculation", level: o.level, prompt: o.q, points: o.s.map((x, i) => ({ text: x, marks: i === o.s.length - 1 ? 2 : 1, kind: i === o.s.length - 1 ? "answer" : "method" })), final: o.answer, model: o.s.join("\n"), mistake: o.m })
  };
  const label = parts => parts.map((p, i) => ({ ...p, label: parts.length > 1 ? `(${PART[i]})` : "" }));

  function theoryFrom(subject, { parts, style, marks, topic, passage = "", stem = "", level }) {
    const made = label(scaleParts(parts, marks));
    return finish(subject, { type: "theory", format: passage ? "passage" : style, style, topic, level: level || Math.max(...parts.map(p => p.level || 3)), skill: parts.at(-1).skill || "application", marks, stem: stem || (made.length === 1 ? made[0].prompt : "Answer all the parts of this question."), passage, parts: made,
      mistakes: parts.map(p => p.mistake).filter(Boolean), explanation: "", alternative: "" });
  }

  /* One question worth `marks`, built round one topic. Returns null when the topic has too little to be worth that much. */
  function buildTheory(subject, facts, r, { topic, style, marks, level = 0, used, stretch = 2.5 }) {
    const seed = () => Math.floor(r() * 1e9), here = facts.filter(f => f.topic === topic), fresh = key => !used.has(key);
    const tasks = Bank.shuffle(here.filter(f => f.t === "task" && f.style === (style === "long" || style === "structured" ? "essay" : style) && fresh("task:" + f.q)), seed());
    if (tasks.length) { const f = tasks[0]; used.add("task:" + f.q); return theoryFrom(subject, { style, marks, topic, level: style === "practical" ? 5 : 6, parts: [{ prompt: f.q, points: f.points.map(p => ({ ...p, kind: "answer" })), model: f.model, skill: style === "practical" ? "practical" : "analysis", level: 5 }] }); }
    if (style === "passage") {
      const f = here.find(x => x.t === "passage" && fresh("passage:" + x.title)); if (!f) return null;
      used.add("passage:" + f.title);
      return theoryFrom(subject, { style, marks, topic, level: 4, passage: f.text, stem: "Read the passage and answer the questions on it.", parts: f.parts.map(p => ({ prompt: p.q, points: p.points.map(x => ({ ...x, kind: "answer" })), model: p.model, skill: "interpretation", level: 4 })) });
    }
    if (["practical", "drawing", "oral"].includes(style)) return null;
    const parts = [], mine = new Set(), room = () => marks - sum(parts), take = (part, key) => { if (part) { parts.push(part); mine.add(key); if (part.group) mine.add(part.group); } };
    const calcs = Bank.shuffle(Calc.templates.filter(t => t.slugs.includes(subject.slug) && calcTopic(subject, t) === topic), seed()).sort((a, b) => level ? Math.abs(a.level - level) - Math.abs(b.level - level) : 0);
    const defs = Bank.shuffle(here.filter(f => f.t === "def"), seed()), lists = Bank.shuffle(here.filter(f => f.t === "list"), seed()), ready = Bank.shuffle(here.filter(f => f.t === "mcq"), seed()), free = key => !mine.has(key) && fresh(key);
    const numbers = style === "calculation" || (calcs.length && /math/.test(subject.slug)) || (calcs.length && r() < 0.6);
    if (style === "calculation" && !calcs.length) return null;
    const small = style === "short";
    const steps = numbers ? ["calc", "calc", "calc", "def", "list", "differ"] : level >= 5 ? ["differ", "list", "ready", "list", "differ", "def", "calc"] : small ? Bank.shuffle(["def", "list", "ready", "differ"], seed()) : ["def", "list", "differ", "ready", "list", "def", "calc", "list", "def", "differ"];
    for (const step of steps) {
      if (parts.length && room() < 1) break;
      if (step === "calc") for (const t of calcs) { if (!free("calc:" + t.name)) continue; const o = calcMade(subject, t, r); if (o) { take(partMakers.calc(o), "calc:" + t.name); break; } }
      if (step === "def") { const f = defs.find(x => free("def:" + x.term)); if (f) take(partMakers.define(facts, f), "def:" + f.term); }
      if (step === "differ") { const f = defs.find(x => free("def:" + x.term)); if (f) take(partMakers.differ(facts.filter(x => free("def:" + x.term) || x === f), f, r), "def:" + f.term); }
      if (step === "list") { const f = lists.find(x => free("list:" + x.phrase)); if (f) take(partMakers.state(facts, f, r, Math.max(2, Math.min(4, small ? Math.ceil(room()) : 4))), "list:" + f.phrase); }
      if (step === "ready") { const f = ready.find(x => free("mcq:" + x.q) && partMakers.ready(facts, x)); if (f) take(partMakers.ready(facts, f), "mcq:" + f.q); }
      if (small && parts.length && !numbers && room() < 2) break;
    }
    /* A 15-mark question from one short definition would be unfair, so refuse it. Topics with enough to ask about come first (stretch 1.5). */
    if (!parts.length || sum(parts) * (numbers ? stretch + 0.5 : stretch) < marks) return null;
    for (const key of mine) used.add(key);
    return theoryFrom(subject, { style, marks, topic, parts });
  }

  /* options: { topic, topics, style, count, marks (each), level, seed, used }. */
  function theorySet(subject, facts, { topic = "", topics = [], style = "essay", count = 1, marks = 10, level = 0, seed = 1, used = new Set() } = {}) {
    const r = Bank.rng(seed), wanted = topics.length ? topics : topic ? [topic] : subject.topics.map(t => t.code), out = [], ids = new Set();
    for (let turn = 0; turn < 6 && out.length < count; turn++) {
      const order = Bank.shuffle(wanted, Math.floor(r() * 1e9)).map(code => ({ code, k: r() / (subject.topics.find(t => t.code === code)?.weight || 1) })).sort((a, b) => a.k - b.k);
      for (const { code } of order) {
        if (out.length >= count) break;
        const q = buildTheory(subject, facts, r, { topic: code, style, marks, level, used, stretch: turn < 3 ? 1.5 : 2.5 });
        if (q && !ids.has(q.id)) { ids.add(q.id); out.push(q); }
      }
    }
    return out;
  }

  /* What a topic can be asked in, so a screen never offers a choice that gives nothing. */
  function capacity(subject, facts) {
    return Object.fromEntries(subject.topics.map(t => {
      const s = sources(subject, facts, { topic: t.code }), here = facts.filter(f => f.topic === t.code);
      return [t.code, { objective: s.length, levels: [...new Set(s.map(x => x.level))].sort(), theory: here.some(f => f.t !== "mcq") || s.some(x => x.calc), calculation: s.some(x => x.calc) }];
    }));
  }

  const SECTION_TOPICS = {
    "english-language": { Lexis: ["Vocabulary and lexis", "Idioms and figurative usage"], Structure: ["Structure and grammar"], "Orals on paper": ["Oral English: vowels and consonants", "Oral English: stress and intonation"], "A Essay": ["Essay writing"], "B Comprehension": ["Comprehension"], "C Summary": ["Summary writing"] },
    french: { "A Comprehension": ["Comprehension", "Standard expressions"], "B Structure": ["Verbs, moods and tenses", "Structure and usage"] },
    "literature-in-english": { "A African prose": ["African prose"], "B Non-African prose": ["Non-African prose"], "A African drama": ["African drama"], "B Non-African drama": ["Non-African drama"], "C African poetry": ["African poetry"], "D Non-African poetry": ["Non-African poetry"] },
    "further-mathematics": { Pure: ["Sets", "Surds", "Binary operations", "Logical reasoning", "Functions", "Polynomial functions", "Rational functions", "Indices and logarithmic functions", "Binomial theorem", "Sequences and series", "Matrices and linear transformation", "Trigonometry", "Coordinate geometry", "Differentiation", "Integration"], "Statistics and probability": ["Permutations and combinations", "Statistics", "Probability"], "Vectors and mechanics": ["Vectors", "Statics", "Dynamics"] },
    "christian-religious-studies": { "A Old Testament": ["The sovereignty of God", "Leadership roles", "Parental responsibility", "Obedience and disobedience: Saul and David", "Making decisions: Solomon and Rehoboam", "Supremacy of God and greed", "Religious reforms and concern for the nation", "Faith and the nature of God"], "B Gospels and Acts": ["Baptism, temptation and discipleship", "Jesus' teaching on forgiveness", "Trials, death and resurrection of Jesus", "The early Church and the Holy Spirit"], "C Epistles": ["The Epistle of James", "The First Epistle of Peter"] },
    geography: { "Map reading": ["Maps and map reading"], "A Regional, Nigeria": ["Nigeria: setting, population and resources", "Nigeria: economic activities", "Regional geography of Africa"], "B Economic and human": ["Population and settlement", "Transport, industry, trade and tourism"], "Practical and physical": ["Elementary surveying", "Geographic Information System", "Statistical maps and diagrams", "The earth as a planet", "Rocks and landforms", "Weather and climate", "Vegetation, soil and water bodies", "Environmental resources, hazards and conservation"] },
    chemistry: {}
  };
  const topicsFor = (subject, name) => (SECTION_TOPICS[subject.slug]?.[name] || []).map(t => subject.topics.find(x => x.title === t)?.code).filter(Boolean);

  /* "B" and "A Essay" in the syllabus files read as "Section B" and "Section A: Essay". */
  const sectionName = name => String(name || "").replace(/^([A-E])(?: (.+))?$/, (_, l, rest) => "Section " + l + (rest ? ": " + rest : ""));

  /* A whole paper with the sections, choices, marks and time in the syllabus. Any section that cannot be filled is listed in
     `gaps`, and the marks and time are cut to match, so a short paper is never passed off as a full one. `published`: approved questions, used first. */
  function buildPaper(subject, facts, { paper = 1, seed = 1, level = 0, share = 1, published = [] } = {}) {
    const plan = subject.papers.find(p => p.paper === paper); if (!plan) return null;
    const used = new Set(), ids = [], sections = [], gaps = [], full = plan.sections.reduce((s, x) => s + x.marks, 0);
    plan.sections.forEach((s, i) => {
      const want = { set: Math.max(1, Math.round(s.set * share)), answer: Math.max(1, Math.round(s.answer * share)) }, topics = topicsFor(subject, s.name), each = s.marks / s.answer, name = sectionName(s.name) || (plan.sections.length > 1 ? "Section " + (i + 1) : "All questions");
      const mine = published.filter(q => (s.style === "objective" ? q.type === "objective" : q.type === "theory" && q.style === s.style) && (!topics.length || topics.includes(q.topic)) && !ids.includes(q.id));
      const ready = Bank.shuffle(mine, seed + i).slice(0, want.set);
      const more = want.set - ready.length;
      const made = more <= 0 || !facts.length ? [] : s.style === "objective" ? objectiveSet(subject, facts, { topics, level, count: more, seed: seed * 31 + i, avoid: ids }) : theorySet(subject, facts, { topics, style: s.style, count: more, marks: each, level, seed: seed * 31 + i, used });
      const questions = [...ready, ...made]; ids.push(...questions.map(q => q.id));
      if (questions.length < want.set) gaps.push({ section: name, wanted: want.set, got: questions.length, style: s.style });
      const answer = Math.min(want.answer, questions.length);
      if (questions.length) sections.push({ name: sections.some(x => x.name === name) ? name + " " + (i + 1) : name, style: s.style, answer, marks: Core.half(each * answer), each, questions });
    });
    const marks = sections.reduce((t, s) => t + s.marks, 0);
    return { subject: subject.slug, paper, kind: plan.kind, verified: plan.verified !== false, sections, gaps, marks, fullMarks: full, minutes: Math.max(5, Math.round((plan.minutes || 60) * marks / full)), complete: !gaps.length && share === 1 };
  }

  const api = { sectionName, objectiveSet, theorySet, buildPaper, capacity, scale, sources, calcObjective, SECTION_TOPICS };
  if (node) module.exports = api; else root.GradePathWaecGenerate = api;
})(globalThis);
