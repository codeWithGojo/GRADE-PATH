// WAEC practice without a server: the syllabus data, the study facts, the question maker, papers, marking and results.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { buildData, packFile } from "../scripts/waec/pack.mjs";
import { readFacts, subjects as readSubjects } from "../scripts/waec/facts.mjs";
import { calculate } from "../scripts/qbank/lib.mjs";
const require = createRequire(import.meta.url);
const Core = require("../waec-core.js"), Generate = require("../waec-generate.js"), Calc = require("../waec-calc.js"), Bank = require("../bank.js"), CBT = require("../cbt.js");

const subjects = readSubjects(), { facts, problems } = readFacts(), bySlug = Object.fromEntries(subjects.map(s => [s.slug, s])), maths = bySlug["general-mathematics"];
const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }; };
const theory = { id: "th-00001", subject: maths.slug, topic: maths.topics[0].code, type: "theory", format: "structured", style: "essay", level: 3, skill: "calculation", source: "original", marks: 6, stem: "A trader buys goods for ₦4,000 and sells them for ₦5,000.",
  parts: [{ label: "(a)", prompt: "Find the profit per cent.", marks: 4, model: "Profit = ₦1,000. Per cent = 1000/4000 × 100 = 25%.", final: "25%", points: [{ text: "Profit = 5000 - 4000 = 1000", marks: 2, kind: "method" }, { text: "25%", marks: 2, kind: "answer" }] }, { label: "(b)", prompt: "Say what profit is.", marks: 2, model: "Profit is the selling price minus the cost price.", points: [{ text: "Selling price minus cost price", marks: 2, kind: "reason" }] }] };

test("every WAEC subject has a syllabus, topics with subtopics, and papers whose sections make sense", () => {
  assert.equal(subjects.length, 64); assert.deepEqual(problems, []);
  for (const s of subjects) {
    assert.ok(Core.CATEGORIES[s.category], s.slug); assert.ok(s.topics.length > 1 && s.papers.length, s.slug); assert.equal(new Set(s.topics.map(t => t.code)).size, s.topics.length, s.slug);
    assert.ok(s.syllabus.version && s.syllabus.publisher, s.slug); assert.equal(s.officialCode, null, "no official code is claimed until one is confirmed");
    for (const p of s.papers) { assert.ok(p.minutes > 0 || p.sections[0].name === "Project", s.slug + " " + p.paper); for (const x of p.sections) assert.ok(x.answer <= x.set && x.marks > 0 && Core.STYLES[x.style], s.slug + " " + p.paper); }
  }
});

test("the copy the servers use is up to date, and packs hold unchecked facts only when drafts are on", async () => {
  assert.equal(await readFile(new URL("../server/waec-data.json", import.meta.url), "utf8").then(s => s.replace(/\r\n/g, "\n")), JSON.stringify(buildData()) + "\n", "run node scripts/waec/pack.mjs");
  const shut = packFile("biology"), open = packFile("biology", { drafts: true });
  assert.equal(shut.facts.length, 0); assert.equal(shut.drafts, false); assert.ok(open.facts.length > 20); assert.equal(packFile("nothing"), null);
  assert.ok(packFile("index").subjects.every(s => s.ready === false)); assert.ok(packFile("index", { drafts: true }).subjects.filter(s => s.ready).length > 50);
});

test("every paper that can be made passes every quality check, and what is missing is said", () => {
  let made = 0;
  for (const s of subjects) for (const p of s.papers) {
    const paper = Generate.buildPaper(s, facts[s.slug] || [], { paper: p.paper, seed: 7 }), ids = paper.sections.flatMap(x => x.questions.map(q => q.id));
    assert.equal(new Set(ids).size, ids.length, s.slug);
    for (const x of paper.sections) for (const q of x.questions) { made++; assert.deepEqual(Core.validate(q, s), [], s.slug + " " + q.stem); assert.equal(q.review, "unreviewed"); assert.ok(["original", "challenge"].includes(q.source)); assert.equal(q.year, undefined); }
    const full = p.sections.reduce((t, x) => t + x.marks, 0);
    if (paper.complete) assert.equal(paper.marks, full, s.slug + " " + p.paper); else assert.ok(paper.gaps.length, s.slug + " " + p.paper);
    if (paper.marks < full) assert.ok(paper.minutes < p.minutes || paper.minutes === 5, "a short paper gets less time");
  }
  assert.ok(made > 2000, String(made));
  assert.ok(Generate.buildPaper(maths, facts[maths.slug], { paper: 1 }).complete); assert.ok(Generate.buildPaper(maths, facts[maths.slug], { paper: 2 }).complete);
});

test("a second method works out every calculation answer again", () => {
  let checked = 0;
  for (const t of Calc.templates) for (let seed = 1; seed <= 12; seed++) {
    const x = t.make(Bank.rng(seed * 97)); if (!x || !x.c) continue;
    const again = calculate(x.c), want = Number(String(x.a).replace(/\\frac\{(-?\d+)\}\{(\d+)\}/, (_, a, b) => a / b).replace(/[^\d.\-]/g, ""));
    if (!Number.isFinite(want) || !/^[^\d-]*-?[\d,.]+[^\d]*$/.test(String(x.a).replace(/−/g, "-"))) continue;
    checked++; assert.ok(Math.abs(again - want) <= Math.max(0.051, Math.abs(want) * 0.006), `${t.name}: ${x.c} = ${again}, not ${x.a}`);
  }
  assert.ok(checked > 600, String(checked));
});

test("the same seed makes the same questions, a topic and a level are respected, and none repeats", () => {
  const topic = maths.topics.find(t => Generate.capacity(maths, facts[maths.slug])[t.code].calculation).code, opts = { topic, count: 10, seed: 5 };
  const a = Generate.objectiveSet(maths, facts[maths.slug], opts), b = Generate.objectiveSet(maths, facts[maths.slug], opts);
  assert.deepEqual(a, b); assert.equal(a.length, 10); assert.ok(a.every(q => q.topic === topic));
  assert.notDeepEqual(a, Generate.objectiveSet(maths, facts[maths.slug], { ...opts, seed: 6 }));
  const mean = level => { const list = Generate.objectiveSet(maths, facts[maths.slug], { level, count: 15, seed: 3 }); return list.reduce((s, q) => s + q.level, 0) / list.length; };
  assert.ok(mean(6) > mean(2) + 1.5, mean(6) + " " + mean(2));
});

test("the checks refuse a wrong topic, repeated options, a claimed exam year and marks that don't add up", () => {
  const q = Generate.objectiveSet(maths, facts[maths.slug], { count: 1 })[0], bad = (change, text) => assert.match(Core.validate({ ...q, ...change }, maths).join(" "), text);
  bad({ topic: "nope" }, /syllabus/); bad({ options: { ...q.options, A: q.options.B } }, /same/); bad({ year: 2019 }, /exam year/); bad({ stem: "WAEC June 2019: what is 2 + 2?" }, /exam year/);
  bad({ source: "past" }, /permission/); bad({ options: { ...q.options, D: "All of the above" } }, /not allowed/); bad({ answer: "E" }, /answer/); bad({ explanation: "" }, /explanation/);
  assert.deepEqual(Core.validate(theory, maths), []); assert.match(Core.validate({ ...theory, marks: 9 }, maths).join(" "), /add up to 6, not 9/);
  assert.equal(Core.duplicateOf({ ...q, id: "copy-0001" }, [q]), q); assert.equal(Core.duplicateOf(q, [q]), null);
});

test("theory marking gives method marks, final-answer marks, half credit and nothing for a blank or a denial", () => {
  const mark = (...answers) => Core.markTheory(theory, answers);
  const full = mark("5000 - 4000 = 1000. 1000/4000 x 100 = 25%", "It is the selling price minus the cost price"); assert.equal(full.got, 6); assert.match(full.note, /not a WAEC result/);
  assert.equal(mark("Profit is 5000 - 4000 = 1000 so 20%", "").got, 2, "the method still earns marks");
  const bare = mark("25%", ""); assert.equal(bare.got < 4, true); assert.match(bare.parts[0].notes.join(" "), /working/);
  assert.match(mark("5000-4000=1000, answer 25", "").parts[0].notes.join(" "), /unit/); assert.equal(mark("", "").got, 0); assert.equal(mark().got, 0);
});

test("a session survives a reload apart from a JAMB mock, and a paper counts only the best answers asked for", () => {
  const store = memory(), jamb = CBT.createSession({ subjects: ["a", "b", "c", "d"].map(name => ({ name, questionIds: ["q1"] })) }); CBT.save(store, jamb);
  const o = (id, answer) => ({ ...Generate.objectiveSet(maths, facts[maths.slug], { count: 1 })[0], id, answer }), paper = { paper: 1, minutes: 30, sections: [{ name: "Pick two", style: "objective", answer: 2, marks: 20, each: 10, questions: [o("q-000001", "A"), o("q-000002", "B"), o("q-000003", "C")] }] };
  let session = Core.start(paper, { now: 1000 }); session = CBT.answer(session, "A", 2000); session = CBT.goTo(session, 0, 2, 3000); session = CBT.answer(session, "C", 4000);
  Core.save(store, session, paper); const back = Core.load(store); assert.equal(back.session.answers["q-000003"], "C"); assert.equal(back.paper.sections[0].questions.length, 3); assert.equal(CBT.load(store).id, jamb.id);
  const result = Core.markPaper(paper, session); assert.deepEqual([result.got, result.max, result.percent, result.estimated], [20, 20, 100, false]);
  assert.equal(result.details.filter(d => d.counted).length, 2); Core.clear(store); assert.equal(Core.load(store), null); assert.ok(CBT.load(store));
  const mixed = { ...paper, sections: [...paper.sections, { name: "Theory", style: "essay", answer: 1, marks: 12, each: 12, questions: [theory] }] }, s2 = Core.start(mixed, { now: 1 }); s2.answers[theory.id] = ["5000 - 4000 = 1000, 25%", ""];
  const r2 = Core.markPaper(mixed, s2); assert.equal(r2.got, 8); assert.equal(r2.estimated, true);
});

test("results over time find weak topics and compare mocks, and advice gives its reason", () => {
  const [a, b] = maths.topics, day = 86_400_000, now = 100 * day, run = (id, percent, at, topics) => ({ id, subject: maths.slug, paper: 1, mode: "mock", percent, submittedAt: at, ms: 60_000, topics, skills: {}, levels: {} });
  const list = [run("m2", 60, now - day, { [a.code]: [2, 10, 10], [b.code]: [9, 10, 10] }), run("m1", 40, now - 9 * day, { [a.code]: [1, 5, 5] })], d = Core.dashboard(list, maths.slug);
  assert.equal(d.attempts, 2); assert.equal(d.average, 50); assert.equal(d.topics[0].key, a.code); assert.equal(d.topics[0].percent, 20); assert.deepEqual([d.mocks[0].change, d.mocks[0].best, d.mocks[0].sinceFirst], [20, 60, 20]);
  const advice = Core.recommend(maths, list, { now }); assert.equal(advice.items[0].topic, a.code); assert.match(advice.items[0].why, /20% on 15 questions/); assert.ok(advice.items.some(i => i.kind === "new")); assert.ok(advice.items.some(i => i.kind === "stretch" && i.topic === b.code));
  assert.ok(Core.recommend(maths, []).items.length >= 3);
});

test("past-question history counts only real, permitted questions and guesses nothing under three years", () => {
  const past = (id, year, topic) => ({ id, subject: "biology", topic, style: "objective", source: "past", year, licence: "x" }), made = { id: "x", subject: "biology", topic: "1", source: "original" };
  assert.deepEqual(Core.history([made], "biology"), { total: 0, years: [], topics: [], likely: null });
  const two = Core.history([past("a", 2020, "1"), past("b", 2021, "1"), past("c", 2021, "2"), made]); assert.equal(two.total, 3); assert.equal(two.topics[0].everyYear, true); assert.equal(two.likely, null);
  assert.equal(Core.history([past("a", 2020, "1"), past("b", 2021, "1"), past("c", 2022, "1")]).likely[0].share, 100);
});
