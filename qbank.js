/* Syllabus question bank (GradePath-Question-Bank/): statuses, conversion to the question-bank format, pack loading
   and the subject-combination rule. Pure functions plus one fetch helper. Browser: window.GradePathQBank. */
(function (root) {
  "use strict";
  const STATUSES = ["draft", "pending_review", "approved", "published", "rejected", "archived"];
  const ORIGINS = {
    original: "GradePath original, JAMB-style",
    verified_past: "Verified past question",
    adapted: "Adapted from permitted reference material",
    pending: "Origin awaiting verification"
  };
  const LETTERS = ["A", "B", "C", "D"];
  const LEVEL = { easy: 1, medium: 2, hard: 3 };
  /* Six-step level: the record's own, or worked out from its difficulty and skill (K knowledge, C concept, A application, N calculation, I interpretation, S reasoning). */
  const levelFor = item => Number.isInteger(item.level) && item.level >= 1 && item.level <= 6 ? item.level : item.difficulty === "easy" ? 1 : item.difficulty === "medium" ? 2 : ["knowledge", "concept"].includes(item.skill) ? 3 : 4;
  const ENGLISH = "Use of English";
  const MOCK = { english: 60, other: 40, subjects: 4, minutes: 120 };

  /* A bank record -> the shape bank.js, cbt.js and the library already use. The "QB-" prefix keeps its id apart from the
     older built-in questions (bank-content.js), some of which are numbered the same way. */
  function toQuestion(item) {
    const reviewed = item.verification?.status === "approved" || item.verification?.status === "published";
    return {
      id: "QB-" + item.id, exam: "JAMB", subject: item.subject, topic: item.topic, objective: item.learning_objective,
      difficulty: LEVEL[item.difficulty], level: levelFor(item), subtopic: item.subtopic, type: "objective", stem: item.question,
      options: LETTERS.map(letter => item.options[letter]), answer: LETTERS.indexOf(item.correct_answer),
      explanation: item.explanation, ...(item.passage_id ? { passageId: item.passage_id } : {}),
      review: reviewed ? { status: "reviewed", reviewer: item.verification.reviewer, date: item.verification.reviewed_on } : { status: "draft" },
      source: { kind: "original" }
    };
  }

  /* JAMB's general rule only: Use of English plus three different subjects from the UTME list.
     Course requirements are set by JAMB and each institution, so they are never guessed here. */
  function checkCombination(names, subjects) {
    const list = Array.isArray(names) ? names : [];
    if (list.length !== MOCK.subjects) return "Choose Use of English and three other subjects.";
    if (!list.includes(ENGLISH)) return "Use of English is compulsory for every UTME candidate.";
    if (new Set(list).size !== list.length) return "Choose three different subjects.";
    const unknown = list.find(name => !subjects.includes(name));
    return unknown ? unknown + " is not a UTME subject." : "";
  }

  const slugOf = name => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const questionsFor = name => name === ENGLISH ? MOCK.english : MOCK.other;

  /* Subject packs are large, so each is fetched only when a student chooses that subject. */
  const cache = new Map();
  function loadPack(slug, get = path => fetch(path)) {
    if (!cache.has(slug)) {
      cache.set(slug, get("/qbank/" + slug + ".json").then(response => {
        if (!response.ok) throw new Error("Couldn't load that subject. Check your connection and try again.");
        return response.json();
      }).catch(error => { cache.delete(slug); throw error; }));
    }
    return cache.get(slug);
  }

  const qbank = { STATUSES, ORIGINS, LETTERS, ENGLISH, MOCK, levelFor, toQuestion, checkCombination, slugOf, questionsFor, loadPack };
  if (typeof module !== "undefined" && module.exports) module.exports = qbank;
  else root.GradePathQBank = qbank;
})(globalThis);
