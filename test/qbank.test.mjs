import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { Bank, Q, TARGET, batches, calculate, catalogue, checkItem, displays, duplicates, optionNumber, topicMap } from "../scripts/qbank/lib.mjs";
import { build, parseCsv, parseSheet } from "../scripts/qbank/compile.mjs";
import { decide } from "../scripts/qbank/review.mjs";
import { audit } from "../scripts/qbank/report.mjs";
import { buildPack, packFile } from "../scripts/qbank/pack.mjs";
const subjects = catalogue().subjects;

test("the catalogue has the 25 UTME subjects, each mapped to exactly 800 questions", () => {
  assert.equal(subjects.length, 25);
  assert.ok(!subjects.some(s => s.subject === "Further Mathematics"));
  assert.deepEqual(subjects.filter(s => s.compulsory).map(s => s.subject), ["Use of English"]);
  for (const s of subjects) {
    const { topics } = topicMap(s.slug);
    assert.equal(topics.reduce((n, t) => n + t.target, 0), TARGET, s.subject);
    assert.ok(topics.every(t => t.target > 0 && t.syllabus_pdf_page > 0), s.subject);
    assert.equal(new Set(topics.map(t => t.code)).size, topics.length, s.subject);
    assert.equal(Q.slugOf(s.subject), s.slug);
  }
});

test("every written question passes the checks, is unique, and survives the app's own validation", () => {
  for (const s of audit()) {
    assert.deepEqual(s.problems, []);
    assert.deepEqual(s.repeats, []);
    assert.ok(s.live <= TARGET);
    for (const q of s.items) {
      const app = Bank.normalizeQuestion(Q.toQuestion(q));
      assert.deepEqual(Bank.validateQuestion(app), [], q.id);
      assert.equal(app.options[app.answer], q.options[q.correct_answer], q.id);
      assert.equal(app.explanation, q.explanation, q.id + " is cut short");
      assert.equal(Bank.sourceLabel(app.source), "GradePath original");
    }
    if (s.live >= 40) for (const letter of Q.LETTERS) assert.ok(s.letters[letter] / s.live > 0.2 && s.letters[letter] / s.live < 0.3, s.slug + " answers lean on " + letter);
  }
});

const sheet = `@1.1 | Bases | Convert bases
EN Convert $111_{2}$ to base ten, given this is a test item.
= 7
- 3
- 6
- 8
> The place values are 4, 2 and 1, and each digit is 1, so the total is 4 + 2 + 1 = 7.
? base(111,2)`;

test("the compiler keeps the answer key through shuffling and refuses bad questions", () => {
  const good = build("mathematics", parseSheet(sheet), []);
  assert.deepEqual(good.problems, []);
  const q = good.data.questions[0];
  assert.equal(q.options[q.correct_answer], "7");
  assert.equal(q.verification.status, "pending_review");
  const bad = change => build("mathematics", parseSheet(change(sheet)), []).problems.join("\n");
  assert.match(bad(s => s.replace("= 7", "= 9")), /calculation gives 7/);
  assert.match(bad(s => s.replace("- 8", "- 7")), /options must be different/);
  assert.match(bad(s => s.replace("@1.1", "@9.9")), /not in the syllabus map/);
  assert.match(bad(s => s.replace("- 8", "- All of the above")), /cannot refer to other options/);
  assert.match(bad(s => s.replace(/> .*/, "> It is 7.")), /too thin/);
  assert.match(bad(s => s.replace("- 8\n", "")), /four options/);
  assert.match(build("mathematics", parseSheet(sheet), [{ data: good.data }]).problems.join(), /exact duplicate/);
});

test("CSV import goes through the same checks", () => {
  const csv = 'topic_code,subtopic,learning_objective,difficulty,skill,question,a,b,c,d,answer,explanation,calculation\r\n1.4,Sets,Use sets,easy,knowledge,"A set with no members, written as {}, is called",universal,empty,finite only,infinite,B,"The empty set, also called the null set, has no members, and its cardinality is zero.",\r\n';
  const { data, problems } = build("mathematics", parseCsv(csv), []);
  assert.deepEqual(problems, []);
  assert.equal(data.questions[0].options[data.questions[0].correct_answer], "empty");
});

test("duplicates: number-only variants and rewordings are caught", () => {
  const item = (id, question, options) => ({ id, question, options: Object.fromEntries(options.map((o, i) => [Q.LETTERS[i], o])) });
  const kinds = duplicates([item("a", "Find the mean of 2 and 4", ["3", "4", "5", "6"]), item("b", "Find the mean of 8 and 10", ["9", "4", "5", "6"]),
    item("c", "Which gas turns lime water milky in the laboratory test", ["oxygen", "hydrogen", "neon", "argon"]), item("d", "Which gas turns lime water milky in a laboratory test", ["oxygen", "hydrogen", "neon", "argon"])]).map(d => d.kind);
  assert.deepEqual(kinds.sort(), ["near", "number_variant"]);
});

test("calculations are arithmetic only", () => {
  assert.equal(calculate("sqrt(9)+ncr(4,2)"), 9);
  assert.throws(() => calculate("process.exit()"), /unknown name/);
  assert.throws(() => calculate("constructor"), /unknown name/);
  assert.ok(Math.abs(optionNumber("$1.5 × 10^{5}$ N") - 150000) < 1e-6);
  assert.equal(optionNumber("$\\frac{3}{4}$"), 0.75);
  assert.equal(optionNumber("₦12,600"), 12600);
});

test("only a named reviewer can approve, and only approved questions can be published", () => {
  const q = structuredClone(batches("mathematics")[0].data.questions[0]);
  q.verification = { status: "pending_review" };
  assert.match(decide([q], "approve", "", "2026-12-22")[0], /reviewer/);
  assert.match(decide([q], "publish", "A Teacher", "2026-12-22")[0], /not approved/);
  assert.deepEqual(decide([q], "approve", "A Teacher", "2026-12-22"), []);
  assert.deepEqual(decide([q], "publish", "A Teacher", "2026-12-22"), []);
  assert.equal(Bank.reviewLabel(Q.toQuestion(q).review), "Teacher reviewed");
  assert.ok(checkItem({ ...q, verification: { status: "approved" } }, topicMap("mathematics").topics, {}).includes("approved questions need a named reviewer"));
});

test("School Box also gets unreviewed questions, still labelled as drafts, and no id clashes with a built-in question", () => {
  const builtIn = new Set(createRequire(import.meta.url)("../bank-content.js").questions.map(q => q.id));
  for (const s of subjects) {
    const written = batches(s.slug).flatMap(b => b.data.questions), pack = buildPack(s.slug, { drafts: true });
    assert.equal(pack.questions.length, written.filter(q => !["rejected", "archived"].includes(q.verification.status)).length);
    const reviewed = written.filter(q => ["approved", "published"].includes(q.verification.status)).length;
    assert.equal(pack.questions.filter(q => q.review.status === "reviewed").length, reviewed, s.slug + " must not call a draft reviewed");
    for (const q of pack.questions) {
      assert.ok(!builtIn.has(q.id), q.id + " would replace a built-in question");
      if (q.passageId) assert.ok(pack.passages[q.passageId], q.id + " lost its passage");
    }
  }
});

test("students receive published questions only", () => {
  for (const s of subjects) {
    const published = batches(s.slug).flatMap(b => b.data.questions).filter(q => q.verification.status === "published").length;
    assert.equal(buildPack(s.slug).questions.length, published);
  }
  assert.equal(packFile("../server"), null);
  assert.equal(packFile("index").subjects.length, 25);
});

test("an original question can never carry an exam year", () => {
  const q = structuredClone(batches("physics")[0].data.questions[0]);
  q.provenance.year = 2019;
  assert.ok(checkItem(q, topicMap("physics").topics, {}).includes("an original question cannot carry an exam year"));
});

test("combinations: Use of English plus three different UTME subjects", () => {
  const names = subjects.map(s => s.subject);
  assert.equal(Q.checkCombination(["Use of English", "Mathematics", "Physics", "Chemistry"], names), "");
  assert.match(Q.checkCombination(["Mathematics", "Physics", "Chemistry", "Biology"], names), /compulsory/);
  assert.match(Q.checkCombination(["Use of English", "Physics", "Physics", "Biology"], names), /different/);
  assert.match(Q.checkCombination(["Use of English", "Physics", "Further Mathematics", "Biology"], names), /not a UTME subject/);
  assert.match(Q.checkCombination(["Use of English", "Physics"], names), /three other/);
  assert.equal(60 + 3 * 40, ["Use of English", "a", "b", "c"].reduce((n, s) => n + Q.questionsFor(s), 0));
});

test("a batch where the longest option is usually right is refused", () => {
  const sheet = right => ({ passages: {}, rows: Array.from({ length: 20 }, (_, i) => ({ code: "GRAM", subtopic: "s", objective: "o", difficulty: "easy", skill: "knowledge",
    question: `Question ${i}`, correct: right, wrong: ["one", "two", "three"], explanation: "x".repeat(70) })) });
  const flagged = right => build("use-of-english", sheet(right), []).problems.some(p => /the limit is 40%/.test(p));
  assert.equal(flagged("a much longer option"), true);
  assert.equal(flagged("six"), false);
});

test("text the app would show wrongly is refused", () => {
  for (const good of ["$\\frac{x}{3} \\le 1$", "$\\log_{2} 8 = 3$", "₦500 and <a>", "$\\sqrt{2} \\times \\pi$"]) assert.equal(displays(good), true, good);
  for (const bad of ["$x \\leq 1$", "=A2+$B$1", "costs $5", "x \\times 2"]) assert.equal(displays(bad), false, bad);
});

test("an explanation that points to an option by position is refused", () => {
  const sheet = explanation => ({ passages: {}, rows: [{ code: "GRAM", subtopic: "s", objective: "o", difficulty: "easy", skill: "knowledge",
    question: "Which word is a noun?", correct: "table", wrong: ["run", "blue", "slowly"], explanation }] });
  const flagged = text => build("use-of-english", sheet(text), []).problems.some(p => /position of an option/.test(p));
  assert.equal(flagged("A table is a thing, so the word is a noun. The second option is an adjective, not a noun."), true);
  assert.equal(flagged("A table is a thing, so the word is a noun. The first syllable of the word is stressed."), false);
});
