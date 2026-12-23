import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildIndex, buildNotes, notesFile, parse, slugs } from "../scripts/notes.mjs";

const topicsOf = notes => notes.sections.flatMap(s => s.topics);
const syllabus = slug => JSON.parse(readFileSync(new URL("../GradePath-Question-Bank/topics/" + slug + ".json", import.meta.url), "utf8"));

test("study notes cover every syllabus topic of their subject, once", () => {
  assert.ok(slugs().length >= 16);
  for (const slug of slugs()) {
    const notes = buildNotes(slug), all = topicsOf(notes);
    assert.equal(notes.review, "draft", slug + " says it is unreviewed");
    assert.equal(notes.subject, syllabus(slug).subject, slug + " uses the question bank's subject name");
    assert.deepEqual(all.map(t => t.id).sort(), syllabus(slug).topics.map(t => t.code).sort(), slug + " topics");
  }
});

test("every topic has a summary and points to memorise, and no empty entries", () => {
  for (const slug of slugs()) for (const t of topicsOf(buildNotes(slug))) {
    const at = slug + ": " + t.title;
    assert.ok(t.summary.length > 40, at + " summary");
    assert.ok(t.points.length >= 2, at + " must-know points");
    for (const [name, text] of [...t.definitions, ...t.laws, ...t.formulas, ...t.dates]) assert.ok(name.trim() && text.trim(), at + " has an empty entry");
  }
});

test("physics and chemistry carry their laws and formulas", () => {
  const laws = slug => topicsOf(buildNotes(slug)).flatMap(t => t.laws.map(([name]) => name)).join("|").toLowerCase();
  for (const name of ["newton", "hooke", "ohm", "boyle", "charles", "archimedes", "faraday", "lenz", "snell", "kirchhoff"]) assert.ok(laws("physics").includes(name), "physics: " + name);
  for (const name of ["conservation of mass", "constant composition", "multiple", "boyle", "charles", "avogadro", "graham", "faraday", "hess", "le chatelier", "periodic"]) assert.ok(laws("chemistry").includes(name), "chemistry: " + name);
  const index = buildIndex().subjects;
  assert.ok(index.find(s => s.slug === "physics").formulas > 100);
});

test("a topic that is not in the syllabus, or a broken line, stops the build", () => {
  const list = [{ title: "Motion", code: "P1" }];
  assert.throws(() => parse("@ Physics\n## A\n# Movement", "physics", list), /line 3/);
  assert.throws(() => parse("@ Physics\n## A\n# Motion\n= no meaning", "physics", list), /line 4/);
  assert.equal(notesFile("../package"), null);
});
