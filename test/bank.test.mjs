import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const bank = require("../bank.js");
const content = require("../bank-content.js");
const all = content.questions.map(bank.normalizeQuestion);

test("every seed question passes validation and is never labelled as an official paper", () => {
  for (const q of all) {
    assert.deepEqual(bank.validateQuestion(q), [], q.id);
    assert.notEqual(q.source.kind, "licensed", q.id + " must not claim to be licensed");
    const label = bank.sourceLabel(q.source);
    assert.match(label, /GradePath/, q.id);
    if (q.source.kind === "sample") assert.match(label, /not an official exam/);
  }
  assert.equal(new Set(all.map(q => q.id)).size, all.length, "ids are unique");
  for (const q of all.filter(q => q.passageId)) assert.ok(content.passages[q.passageId], "passage exists for " + q.id);
});

test("validation catches broken questions", () => {
  const bad = bank.normalizeQuestion({ id: "x", subject: "Maths", topic: "T", stem: "?", options: ["1", "1"], answer: 4 });
  const problems = bank.validateQuestion(bad);
  assert.ok(problems.includes("options must be distinct"));
  assert.ok(problems.includes("answer must point at an option"));
  assert.ok(problems.includes("objective questions need an explanation"));
  const theory = bank.normalizeQuestion({ id: "t", subject: "B", topic: "T", stem: "Explain", type: "theory" });
  assert.ok(bank.validateQuestion(theory).includes("theory/practical questions need marking points"));
  const licensed = bank.normalizeQuestion({ id: "l", subject: "B", topic: "T", stem: "Q", options: ["a", "b"], answer: 0, explanation: "e", source: { kind: "licensed", exam: "JAMB" } });
  assert.ok(bank.validateQuestion(licensed).includes("licensed questions need exam and year"));
  assert.ok(bank.validateQuestion(licensed).includes("licensed questions need a licence reference"));
});

test("source labels", () => {
  assert.equal(bank.sourceLabel({ kind: "original" }), "GradePath original");
  assert.equal(bank.sourceLabel({ kind: "licensed", exam: "WAEC", year: 2019, paper: "Paper 2" }), "WAEC · 2019 · Paper 2");
  assert.equal(bank.sourceLabel(undefined), "GradePath original");
  assert.equal(bank.normalizeQuestion({ source: { kind: "fake", exam: "JAMB", year: 2019 } }).source.kind, "original");
});

test("theory marks add up and marking points normalise", () => {
  const t = all.find(q => q.id === "t2");
  assert.equal(bank.totalMarks(t), 6);
  assert.equal(bank.totalMarks(all.find(q => q.id === "e1")), 1);
});

test("browse narrows facets by the current selection", () => {
  const jamb = bank.browse(all, { exam: "JAMB" });
  assert.ok(jamb.subjects.includes("Use of English"));
  assert.deepEqual(jamb.years, [2023, 2022, 2021]);
  assert.ok(jamb.exams.includes("WAEC"), "exam facet ignores its own filter");
  const maths = bank.browse(all, { exam: "JAMB", subject: "Mathematics", year: 2022 });
  assert.ok(maths.questions.every(q => q.subject === "Mathematics" && q.source.year === 2022));
  assert.ok(maths.topics.includes("Indices"));
});

test("practice sets: by year keeps the paper, by topic filters, mixed is a deterministic shuffle, timed sets a limit", () => {
  const year = bank.buildSet(all, { mode: "year", exam: "JAMB", year: 2022, subject: "Physics" });
  assert.deepEqual(year.questions, ["p2", "p5"]);
  const topic = bank.buildSet(all, { mode: "topic", subject: "Mathematics", topic: "Probability", seed: 3 });
  assert.ok(topic.questions.length >= 3);
  assert.ok(topic.questions.every(id => all.find(q => q.id === id).topic === "Probability"));
  const a = bank.buildSet(all, { mode: "mixed", count: 10, seed: 42 });
  const b = bank.buildSet(all, { mode: "mixed", count: 10, seed: 42 });
  const c = bank.buildSet(all, { mode: "mixed", count: 10, seed: 43 });
  assert.deepEqual(a.questions, b.questions);
  assert.notDeepEqual(a.questions, c.questions);
  assert.equal(a.minutes, null);
  assert.equal(bank.buildSet(all, { mode: "timed", count: 5, seed: 1 }).minutes, 5);
  assert.equal(bank.buildSet(all, { mode: "timed", count: 5, minutes: 12 }).minutes, 12);
  assert.ok(a.questions.every(id => all.find(q => q.id === id).type === "objective"));
});

test("retired questions are excluded", () => {
  const list = [...all, bank.normalizeQuestion({ ...content.questions[0], id: "gone", review: { status: "retired" } })];
  assert.ok(!bank.filter(list, {}).some(q => q.id === "gone"));
});

test("rich text escapes HTML, keeps underline and renders maths", () => {
  assert.equal(bank.richHtml('<img src=x onerror="alert(1)">'), "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  assert.equal(bank.richHtml("the <u>word</u> here"), "the <u>word</u> here");
  assert.equal(bank.richHtml("$2^{3}$"), '<span class="m">2<sup>3</sup></span>');
  assert.equal(bank.richHtml("$\\frac{1}{2}$"), '<span class="m"><span class="m-frac"><span>1</span><span>2</span></span></span>');
  assert.equal(bank.richHtml("$x_{1} \\times y$"), '<span class="m">x<sub>1</sub> × y</span>');
  assert.equal(bank.richHtml("$<script>$"), '<span class="m">&lt;script&gt;</span>');
  assert.equal(bank.richHtml("₦5 and $5"), "₦5 and $5", "a lone dollar sign is text");
  assert.match(bank.richHtml("$27^{\\frac{2}{3}}$"), /<sup><span class="m-frac">/);
  for (const q of all) for (const text of [q.stem, ...(q.options || [])]) assert.doesNotMatch(bank.richHtml(text), /\\[a-z]/, q.id + " has unrendered maths");
});

test("school-written questions are labelled as the school's, never as GradePath or official", () => {
  const q = bank.normalizeQuestion({ source: { kind: "school", exam: "JAMB", year: 2020 } });
  assert.deepEqual(q.source, { kind: "school", exam: "JAMB", year: 2020 });
  assert.equal(bank.sourceLabel(q.source), "Set by your school");
});

test("JAMB-style originals: valid, unique, labelled, and options shuffled consistently", () => {
  const jamb = require("../bank-jamb.js");
  const list = jamb.questions();
  assert.ok(list.length >= 100);
  assert.equal(new Set(list.map(q => q.id)).size, list.length);
  for (const q of list) {
    assert.deepEqual(bank.validateQuestion(bank.normalizeQuestion(q)), [], q.id);
    assert.equal(bank.sourceLabel(q.source), "GradePath original");
    assert.equal(q.review.status, "draft");
    assert.doesNotMatch(q.stem + q.options.join(" "), /\\\(|\\mathrm/);
  }
  for (const item of jamb.items) {
    const q = jamb.toQuestion(item);
    assert.equal(q.options[q.answer], jamb.plain(item.options[item.answer]), item.id);
    assert.deepEqual(jamb.toQuestion(item).options, q.options);
    assert.equal(item.source_label, jamb.LABEL);
  }
  assert.ok(new Set(list.map(q => q.answer)).size >= 3, "answers are not all in one position");
  assert.ok(content.questions.some(q => q.id === "CHE-RATE-13.9-0001"));
});
