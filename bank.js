/* Question bank: schema, source labels, library browsing and practice-set builders.
   Pure functions only. Loads in the browser (window.GradePathBank), in Node tests and in School Box. */
(function (root) {
  "use strict";

  const EXAMS = ["JAMB", "WAEC", "NECO", "BECE"];
  const TYPES = ["objective", "theory", "practical"];
  const REVIEW = ["draft", "reviewed", "retired"];
  const SOURCES = ["original", "sample", "licensed", "school"]; // school = written by the school using School Box

  const text = (value, max = 4000) => typeof value === "string" ? value.trim().slice(0, max) : "";
  const year = value => Number.isInteger(value) && value >= 1978 && value <= 2100 ? value : undefined;

  function normalizeSource(source = {}) {
    const kind = SOURCES.includes(source.kind) ? source.kind : "original";
    const out = { kind };
    if (kind !== "original") {
      if (EXAMS.includes(source.exam)) out.exam = source.exam;
      if (year(source.year)) out.year = source.year;
      if (text(source.paper, 40)) out.paper = text(source.paper, 40);
    }
    if (kind === "licensed" && text(source.licence, 120)) out.licence = text(source.licence, 120);
    return out;
  }

  /* Accepts loose input and returns a well-formed question (or one that validateQuestion will reject). */
  function normalizeQuestion(input = {}) {
    const type = TYPES.includes(input.type) ? input.type : "objective";
    const q = {
      id: text(input.id, 80),
      exam: EXAMS.includes(input.exam) ? input.exam : undefined,
      subject: text(input.subject, 60),
      topic: text(input.topic, 80),
      objective: text(input.objective, 200),
      difficulty: [1, 2, 3].includes(input.difficulty) ? input.difficulty : 2,
      type,
      stem: text(input.stem),
      explanation: text(input.explanation),
      review: {
        status: REVIEW.includes(input.review?.status) ? input.review.status : "draft",
        ...(text(input.review?.reviewer, 80) ? { reviewer: text(input.review.reviewer, 80) } : {}),
        ...(text(input.review?.date, 10) ? { date: text(input.review.date, 10) } : {})
      },
      source: normalizeSource(input.source)
    };
    if (Number.isInteger(input.level) && input.level >= 1 && input.level <= 6) q.level = input.level; // six steps, see adaptive.js
    if (text(input.subtopic, 120)) q.subtopic = text(input.subtopic, 120);
    if (Number.isInteger(input.seconds) && input.seconds >= 10 && input.seconds <= 900) q.seconds = input.seconds;
    if (text(input.passageId, 80)) q.passageId = text(input.passageId, 80);
    if (input.image && text(input.image.src, 20000)) q.image = { src: text(input.image.src, 20000), alt: text(input.image.alt, 300) };
    if (type === "objective") {
      q.options = Array.isArray(input.options) ? input.options.map(option => text(option, 600)) : [];
      q.answer = Number.isInteger(input.answer) ? input.answer : -1;
    } else {
      q.modelAnswer = text(input.modelAnswer, 8000);
      q.markingPoints = Array.isArray(input.markingPoints)
        ? input.markingPoints.map(item => ({ point: text(item?.point, 400), marks: Number(item?.marks) > 0 ? Number(item.marks) : 1 })).filter(item => item.point)
        : [];
    }
    return q;
  }

  /* Returns a list of problems; empty means the question can be published to practice. */
  function validateQuestion(q) {
    const problems = [];
    if (!q.id) problems.push("id is required");
    if (!q.subject) problems.push("subject is required");
    if (!q.topic) problems.push("topic is required");
    if (!q.stem) problems.push("stem is required");
    if (q.type === "objective") {
      if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 5) problems.push("objective questions need 2-5 options");
      else if (q.options.some(option => !option)) problems.push("options cannot be blank");
      else if (new Set(q.options.map(option => option.toLowerCase())).size !== q.options.length) problems.push("options must be distinct");
      if (!(q.answer >= 0 && q.answer < (q.options?.length || 0))) problems.push("answer must point at an option");
      if (!q.explanation) problems.push("objective questions need an explanation");
    } else {
      if (!q.modelAnswer) problems.push("theory/practical questions need a model answer");
      if (!q.markingPoints?.length) problems.push("theory/practical questions need marking points");
    }
    if (q.source.kind === "licensed" && !(q.source.exam && q.source.year)) problems.push("licensed questions need exam and year");
    if (q.source.kind === "licensed" && !q.source.licence) problems.push("licensed questions need a licence reference");
    return problems;
  }

  /* The label shown beside every question. Never lets an original read like an official paper. */
  function sourceLabel(source = {}) {
    if (source.kind === "licensed") return [source.exam, source.year, source.paper].filter(Boolean).join(" · ");
    if (source.kind === "school") return "Set by your school";
    if (source.kind === "sample") return "GradePath sample paper" + (source.exam ? " (" + source.exam + " style)" : "") + " · not an official exam";
    return "GradePath original";
  }

  function reviewLabel(review = {}) {
    return review.status === "reviewed" ? "Teacher reviewed" : review.status === "retired" ? "Retired" : "Draft · awaiting teacher review";
  }

  function totalMarks(q) {
    return q.type === "objective" ? 1 : (q.markingPoints || []).reduce((sum, item) => sum + item.marks, 0);
  }

  /* The exam a question counts toward: licensed/sample source exam first, then its tag. */
  const examOf = q => q.source?.exam || q.exam;
  const yearOf = q => q.source?.year;

  function filter(questions, query = {}) {
    return questions.filter(q => q.review?.status !== "retired"
      && (!query.exam || examOf(q) === query.exam)
      && (!query.year || yearOf(q) === Number(query.year))
      && (!query.subject || q.subject === query.subject)
      && (!query.topic || q.topic === query.topic)
      && (!query.type || q.type === query.type)
      && (!query.source || q.source?.kind === query.source));
  }

  const sortedUnique = values => [...new Set(values.filter(value => value !== undefined && value !== ""))].sort((a, b) => typeof a === "number" ? b - a : String(a).localeCompare(String(b)));

  /* Facets for the library browser, narrowed by what is already chosen. */
  function browse(questions, query = {}) {
    const list = filter(questions, query);
    return {
      count: list.length,
      exams: sortedUnique(filter(questions, { ...query, exam: "" }).map(examOf)),
      years: sortedUnique(filter(questions, { ...query, year: "" }).map(yearOf)),
      subjects: sortedUnique(filter(questions, { ...query, subject: "" }).map(q => q.subject)),
      topics: sortedUnique(filter(questions, { ...query, topic: "" }).map(q => q.topic)),
      questions: list
    };
  }

  /* Deterministic PRNG so a shuffled set can be rebuilt after a refresh from its seed. */
  function rng(seed) {
    let a = (Number(seed) >>> 0) || 1;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(list, seed) {
    const out = list.slice();
    const random = rng(seed);
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  /* Practice modes from the roadmap: by year (full paper, original order), by topic, mixed, timed.
     Timed is mixed plus a time limit (~1 minute per objective question). */
  function buildSet(questions, { mode = "mixed", exam, year: y, subject, topic, count = 20, seed = 1, minutes } = {}) {
    const objective = filter(questions, { exam, subject, type: "objective" });
    let picked;
    if (mode === "year") picked = filter(objective, { year: y });
    else if (mode === "topic") picked = shuffle(filter(objective, { topic }), seed).slice(0, count);
    else picked = shuffle(objective, seed).slice(0, count);
    const timeLimit = mode === "timed" ? (Number(minutes) > 0 ? Number(minutes) : Math.max(1, picked.length)) : null;
    return { mode, questions: picked.map(q => q.id), minutes: timeLimit, seed };
  }


  /* Safe rich text for stems and options: escapes everything, then re-allows <u>…</u> and renders $…$ maths
     (\frac{a}{b}, ^{x}, _{x}, \sqrt{x}, \times, \div, \pm, \le, \ge, Greek letters) as plain HTML.
     A small offline stand-in for KaTeX: no network, no extra download. */
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, ch => ESC[ch]);
  const SYMBOLS = { times: "×", div: "÷", pm: "±", le: "≤", ge: "≥", neq: "≠", approx: "≈", cdot: "·", infty: "∞",
    alpha: "α", beta: "β", gamma: "γ", delta: "δ", theta: "θ", lambda: "λ", mu: "μ", pi: "π", rho: "ρ", sigma: "σ", omega: "ω", Omega: "Ω", Delta: "Δ", log: "log", sin: "sin", cos: "cos", tan: "tan" };

  function group(src, at) {
    if (src[at] !== "{") return [src[at] ?? "", at + 1];
    let depth = 0;
    for (let i = at; i < src.length; i++) {
      if (src[i] === "{") depth += 1;
      else if (src[i] === "}" && --depth === 0) return [src.slice(at + 1, i), i + 1];
    }
    return [src.slice(at + 1), src.length];
  }

  function mathHtml(src, depth = 0) {
    if (depth > 8) return escapeHtml(src);
    let out = "", i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (ch === "\\") {
        const name = /^[a-zA-Z]+/.exec(src.slice(i + 1))?.[0] || "";
        i += 1 + name.length;
        if (name === "frac") {
          const [a, j] = group(src, i); const [b, k] = group(src, j); i = k;
          out += '<span class="m-frac"><span>' + mathHtml(a, depth + 1) + "</span><span>" + mathHtml(b, depth + 1) + "</span></span>";
        } else if (name === "sqrt") {
          const [a, j] = group(src, i); i = j;
          out += '√<span class="m-root">' + mathHtml(a, depth + 1) + "</span>";
        } else if (Object.hasOwn(SYMBOLS, name)) out += SYMBOLS[name] + (name.length > 2 && /^[a-z]+$/.test(SYMBOLS[name]) ? " " : "");
        else out += escapeHtml(name || src[i++] || "");
      } else if (ch === "^" || ch === "_") {
        const [a, j] = group(src, i + 1); i = j;
        const tag = ch === "^" ? "sup" : "sub";
        out += "<" + tag + ">" + mathHtml(a, depth + 1) + "</" + tag + ">";
      } else if (ch === "{" || ch === "}") i += 1;
      else { out += escapeHtml(ch); i += 1; }
    }
    return out;
  }

  function richHtml(value) {
    const parts = String(value ?? "").split(/(\$[^$]+\$)/g);
    return parts.map(part => part.length > 2 && part.startsWith("$") && part.endsWith("$")
      ? '<span class="m">' + mathHtml(part.slice(1, -1)) + "</span>"
      : escapeHtml(part).replace(/&lt;u&gt;(.*?)&lt;\/u&gt;/g, "<u>$1</u>")).join("");
  }

  const bank = { EXAMS, TYPES, REVIEW, SOURCES, normalizeQuestion, validateQuestion, sourceLabel, reviewLabel, totalMarks, examOf, yearOf, filter, browse, rng, shuffle, buildSet, escapeHtml, richHtml };
  if (typeof module !== "undefined" && module.exports) module.exports = bank;
  else root.GradePathBank = bank;
})(globalThis);
