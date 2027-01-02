import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { notesFile, courseSlugs, buildCourse } from "../scripts/notes.mjs";
const need = createRequire(import.meta.url);
const Solver = need("../solver-core.js"), D = need("../diagram-core.js"), I = need("../illustrations.js"), P = need("../past-core.js"), F = need("../frequency.js"), C = need("../core.js");
const plain = t => t.replace(/−/g, "-");
/* A repeatable stand-in for Math.random, so a failure can be seen again. */
const seeded = seed => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

test("the solver gives known answers", () => {
  const answers = { "3x + 5 = 20": "x = 5", "5x - 7 = 2x + 11": "x = 6", "x/2 + 1/3 = 5/6": "x = 1", "2x^2 - 5x - 3 = 0": "x = 3 or x = -1/2", "4x² − 12x + 9 = 0": "x = 3/2 (twice)", "2x + 3y = 13; x - y = -1": "x = 2, y = 3",
    "differentiate 4x^3 - 5x^2 + 7": "dy/dx = 12x² - 10x", "integrate 3x^2 + 2x from 1 to 3": "34", "integrate 6x^2": "2x³ + C", "convert 101101 from base 2 to base 10": "101101 in base 2 = 45 in base 10", "255 base 10 to base 16": "255 in base 10 = FF in base 16",
    "determinant 2 -1 3; 0 4 5; 1 2 -2": "Determinant = -53", "7 + 3 × (10 − 4) ÷ 2": "16", "-3^2": "-9", "2-(3-8)*2": "12", "1/2+1/3": "5/6 (about 0.8333)" };
  for (const [q, a] of Object.entries(answers)) assert.equal(plain(Solver.solve(q).answer), a, q);
  assert.match(plain(Solver.solve("x^2 + 4x + 1 = 0").answer), /^x = -2 ± √3, which is about -0\.2679 or -3\.7321$/);
  assert.match(Solver.solve("x^2 + x + 1 = 0").answer, /^No real roots/);
  assert.match(Solver.solve("mean of 4, 8, 6, 5, 3, 4").answer, /^Mean 5, median 9\/2, mode 4, range 5/);
});

test("300 random problems: every root fits the question when worked out separately", () => {
  const random = seeded(7), whole = (a, b) => a + Math.floor(random() * (b - a + 1));
  for (let i = 0; i < 100; i++) {
    const a = whole(1, 6) * (random() < .3 ? -1 : 1), b = whole(-12, 12), c = whole(-15, 15), q = `${a}x^2 + ${b}x + ${c} = 0`.replace(/\+ -/g, "- "), r = Solver.solve(q), D2 = b * b - 4 * a * c;
    if (D2 < 0) { assert.match(r.answer, /^No real roots/, q); continue; }
    const roots = [...plain(r.answer.includes("about") ? r.answer.split("about")[1] : r.answer).matchAll(/-?\d+(?:\.\d+)?(?:\/\d+)?/g)].map(m => m[0].split("/").map(Number)).map(([n, d = 1]) => n / d), want = [(-b + Math.sqrt(D2)) / (2 * a), (-b - Math.sqrt(D2)) / (2 * a)];
    for (const w of want) assert.ok(roots.some(x => Math.abs(x - w) < 1e-3), q + " gave " + r.answer);
  }
  for (let i = 0; i < 100; i++) { const m = whole(2, 9), n = whole(-9, 1), x = whole(-9, 9), b = whole(-20, 20), q = `${m}x + ${b} = ${n}x + ${m * x + b - n * x}`.replace(/\+ -/g, "- "); assert.equal(plain(Solver.solve(q).answer), "x = " + x, q); }
  for (let i = 0; i < 100; i++) { const x = whole(-6, 6), y = whole(-6, 6), [a, b, c, d] = [whole(1, 5), whole(-5, -1), whole(1, 5), whole(1, 5)], q = `${a}x - ${-b}y = ${a * x + b * y}; ${c}x + ${d}y = ${c * x + d * y}`; assert.equal(plain(Solver.solve(q).answer), `x = ${x}, y = ${y}`, q); }
});

test("each step says what, how and why, and its practice problems can be solved", () => {
  for (const [name, q] of Solver.EXAMPLES) {
    const r = Solver.solve(q, { random: seeded(3) });
    assert.ok(r.steps.length >= 2 && r.steps.every(s => s.do && s.math && s.why.length > 15 && s.simple), name); assert.ok(r.check && r.other && r.mistakes.length && r.similar.length === 3, name);
    for (const s of r.similar) assert.ok(Solver.solve(s).answer, name + ": " + s);
  }
});

test("what the solver can't do is refused in plain words, never guessed", () => {
  for (const [q, why] of [["", /Type a question/], ["what is photosynthesis", /can't work this one out/], ["x^3 = 8", /powers above 2/], ["x = x + 1", /no solution/], ["x + y = 3, x + y = 5", /parallel/], ["2x + 3", /not an equation/], ["1/0", /division by zero/], ["12 +", /couldn't read/], ["99999999999999999 * 99999999", /too large/], ["constructor", /./], ["x*y = 4; x + y = 5", /multiply the two unknowns/]]) assert.throws(() => Solver.solve(q), why, q);
});

const INK = Object.fromEntries(["ink", "muted", "line", "fill", "soft", "accent", "onAccent"].map(k => [k, "#000"]));
const cross = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
test("every example diagram is drawn with no box over another, and nothing outside the picture", () => {
  for (const t of D.TEMPLATES) {
    const g = D.parse(t.text, t.type), { boxes, paths, view } = D.layout(g);
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => assert.ok(!cross(a, b), t.name + ": " + a.label + " / " + b.label)));
    for (const b of boxes) assert.ok(b.x >= view.x && b.y >= view.y && b.x + b.w <= view.x + view.w && b.y + b.h <= view.y + view.h, t.name);
    assert.equal(paths.length, g.edges.length); assert.ok(g.nodes.filter(n => n.kind !== "end" && n.about).length >= g.nodes.length / 3, t.name + " explains its parts");
    assert.deepEqual([...D.order(g)].sort(), g.nodes.map(n => n.id).sort(), "stepping through reaches every part");
    assert.ok(!/NaN|undefined|Infinity/.test(D.svg(g, INK)), t.name);
  }
});

test("outlines: arrows, indents, plain lists and mistakes", () => {
  assert.deepEqual(D.parse("A\nB\nC", "cycle").edges.map(e => e.from + e.to), ["n1n2", "n2n3", "n3n1"]);
  assert.equal(D.parse("Root\n  Child: about it\n    Leaf", "mind").nodes[1].about, "about it");
  assert.equal(D.parse("A -> B: goes to", "flow").edges[0].label, "goes to");
  assert.throws(() => D.parse("one line", "flow"), /at least two/); assert.throws(() => D.parse("A -> ", "flow"), /no name/); assert.throws(() => D.parse(Array.from({ length: 60 }, (_, i) => "x" + i).join("\n"), "flow"), /up to 40/);
  assert.ok(!D.svg(D.parse('<img src=x onerror=1> -> "B&C"', "flow"), INK).includes("<img"), "names are text, not markup");
  const g = D.parse(D.TEMPLATES[2].text, "mind"), s = D.simplify(g); assert.ok(s.nodes.length < g.nodes.length && s.nodes.some(n => /Includes: Elements/.test(n.about)), "simplifying keeps the names it hides");
});

test("any study note becomes a mind map", () => {
  for (const slug of [...courseSlugs(), "physics", "government", "mathematics"]) for (const t of notesFile(slug).sections.flatMap(s => s.topics)) { const g = D.parse(D.fromNote(t), "mind"); assert.ok(g.nodes.length >= 3, slug + " " + t.title); }
});

test("illustrations draw at every setting, and every named part can be found in the picture", () => {
  for (const x of I.list) {
    const seen = new Set(), sets = [I.values(x)];
    for (const c of x.controls) for (const v of c.options ? c.options.map(o => o[0]) : [c.min, (c.min + c.max) / 2, c.max]) for (const base of [...sets].slice(0, 12)) sets.push({ ...base, [c.id]: v });
    for (const c of x.controls.filter(c => c.id === "step")) for (let v = c.min; v <= c.max; v++) sets.push({ ...I.values(x), step: v });
    for (const v of sets) { const d = x.draw(I.values(x, v)); assert.ok(!/NaN|undefined|Infinity|style=/.test(d.svg), x.id + JSON.stringify(v)); assert.ok(d.say.length > 10 && !/NaN|undefined/.test(d.say), x.id); for (const [, id] of d.svg.matchAll(/data-part="([^"]+)"/g)) { assert.ok(x.parts.some(p => p.id === id), x.id + " " + id); seen.add(id); } }
    for (const p of x.parts) assert.ok(seen.has(p.id) && p.does && p.about, x.id + " never shows " + p.id);
  }
});

test("the physics, computing and economics in the illustrations is right", () => {
  const say = (id, v) => I.find(id).draw(I.values(I.find(id), v)).say;
  assert.match(say("projectile", { u: 30, a: 45 }), /height 22\.5 m, range 90 m/); assert.match(say("lens", { u: 30, F: 10 }), /= 15 cm.*0\.5.*real, inverted and smaller/); assert.match(say("lens", { u: 20, F: 10 }), /the same size/); assert.match(say("lens", { u: 5, F: 10 }), /virtual, upright/); assert.match(say("lens", { u: 10, F: 10 }), /no image/);
  assert.match(say("circuit", { way: "parallel", V: 12, a: 4, b: 6 }), /resistance 2\.4 Ω.*= 5 A.*3 \+ 2 = 5/); assert.match(say("scheduling", { way: "fcfs" }), /time: 10\.25/); assert.match(say("scheduling", { way: "sjf" }), /time: 6\.25/);
  assert.match(say("integral", { fn: "square", b: 3, n: 60 }), /exact integral from 0 to 3 is 9/); assert.match(say("atom", { z: 11 }), /Sodium: 2, 8, 1/); assert.match(say("atom", { z: 20 }), /Calcium: 2, 8, 8, 2/); assert.match(say("market", { d: 20 }), /price 60 and quantity 60/);
});

test("illustrations and study notes point at each other, both ways", () => {
  const topics = notesFile("topics").topics;
  for (const x of I.list) assert.ok(x.topics.length && x.topics.every(t => { const [s, title] = t.split("|"); return topics.some(n => n.title === title && (n.subject === s || n.subject.startsWith(s + " "))); }), x.id + " names a note that isn't there");
  for (const slug of courseSlugs()) { const n = buildCourse(slug); for (const t of n.sections.flatMap(s => s.topics)) for (const id of t.illustrations || []) { assert.ok(I.find(id), id); assert.ok(I.forTopic(n.subject, t.title, t.illustrations).some(x => x.id === id), t.title + " > " + id); } }
});

const paper = (year, items, more = {}) => items.map(([topic, text], i) => ({ id: year + "-" + i, course: "CSC 301", year, exam: "Examination", university: "", topic, text, format: "theory", lecturer: "", evidence: "", ...more }));
test("a pasted paper is split into questions with topics", () => {
  const q = P.split("1. [Linked lists] Explain deletion\nfrom a linked list.\n2) Calculate the mean of the values given.\nQ3. Which is LIFO? (a) queue (b) stack (c) tree");
  assert.deepEqual(q.map(x => [x.topic, x.format]), [["Linked lists", "theory"], ["", "calculation"], ["", "objective"]]); assert.match(q[0].text, /deletion\nfrom/);
  assert.throws(() => P.check({ course: "CSC 301", year: "20" }), /four digits/); assert.throws(() => P.check({ course: "CSC 301", year: 2020, lecturer: "Dr A" }), /how you know/); assert.equal(P.check({ course: "csc301", year: 2020 }).course, "CSC 301");
});

test("past questions: repeats and topics are counted by paper, with honest confidence", () => {
  const list = [2019, 2020, 2021, 2022, 2023].flatMap(y => paper(y, [["Linked lists", "Explain with a diagram how a node is deleted from a singly linked list"], [y > 2021 ? "Trees" : "Sorting", "Question number " + y + " about something else entirely"]])), a = P.analyse(list, F);
  assert.equal(a.papers, 5); assert.deepEqual([a.topics[0].name, a.topics[0].papers, a.topics[0].confidence], ["Linked lists", 5, "high"]); assert.equal(a.repeats[0].times, 5); assert.ok(a.changes.some(c => c.name === "Trees" && c.before === 0));
  assert.equal(P.analyse(list.slice(0, 2), F).topics[0].confidence, "low", "one paper proves nothing"); assert.deepEqual(P.analyse([], F).advice, []);
});

test("a lecturer is used only with evidence, and never from one paper", () => {
  const set = [["Trees", "Draw the tree for the values given"]], heard = P.analyse([...paper(2020, set, { lecturer: "Dr A. Bello", evidence: "heard" }), ...paper(2021, set, { lecturer: "Dr A. Bello", evidence: "heard" })], F);
  assert.deepEqual([heard.lecturers.length, heard.heard], [0, 2]);
  const one = P.analyse(paper(2020, set, { lecturer: "Dr A. Bello", evidence: "paper" }), F).lecturers[0]; assert.deepEqual([one.enough, one.topics.length], [false, 0]);
  const two = P.analyse([...paper(2020, set, { lecturer: "Dr A. Bello", evidence: "paper" }), ...paper(2021, set, { lecturer: "a bello", evidence: "outline" })], F).lecturers; assert.equal(two.length, 1); assert.deepEqual([two[0].papers, two[0].topics[0].name, two[0].topics[0].confidence], [2, "Trees", "low"]);
});

test("saved items are checked, limited, and never lost to an older copy", () => {
  const item = { id: "a", kind: "topic", ref: "csc-301/csc-301-1", title: "Big-O", note: "x".repeat(3000), at: 5, data: { a: 1 } };
  const [ok] = C.savedList([item, { ...item }, { ...item, id: "b", kind: "virus" }, { id: "c", kind: "topic", title: "" }]); assert.deepEqual([ok.id, ok.note.length, ok.data.a], ["a", 2000, 1]); assert.equal(C.savedList([item, item]).length, 1); assert.equal(C.savedList([{ ...item, data: "y".repeat(20000) }])[0].data, null);
});

test("course notes say where they come from and carry the deeper parts", () => {
  for (const slug of courseSlugs()) { const n = buildCourse(slug), topics = n.sections.flatMap(s => s.topics); assert.match(n.course.source, /NUC Computing CCMAS 2023, page \d+/); assert.equal(n.review, "draft"); for (const t of topics) assert.ok(t.details?.length && t.practice?.length && t.summary, slug + " " + t.title); assert.ok(topics.some(t => t.examples?.length)); }
});
