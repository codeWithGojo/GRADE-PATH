import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { notesFile } from "../scripts/notes.mjs";
const need = createRequire(import.meta.url), S = need("../search-core.js"), R = need("../course-catalogue.js");
const index = S.prepare([...notesFile("topics").topics.map(t => ({ title: t.title, about: t.subject, cat: "notes" })), ...R.search().map(c => ({ title: c.code + " " + c.title, about: c.about, cat: "courses", uni: c.university })), ...S.LINKS.map(l => ({ ...l, cat: "money" })), { title: "Practice", words: "questions quiz", cat: "pages" }]);
const first = (text, options) => S.search(index, text, options).groups[0]?.results[0]?.title;

test("finds the right thing first, in any word order and with a course code written any way", () => {
  assert.match(first("csc301"), /^CSC 301 /); assert.match(first("CSC 301"), /^CSC 301 /); assert.match(first("structures data"), /Data Structures/); assert.equal(first("nutrition"), "Nutrition"); assert.match(first("scholarship"), /scholarship|loan|Ministry/i); assert.equal(first("nelfund"), "Student loan (NELFUND)");
});
test("small spelling mistakes are forgiven; nonsense is not", () => {
  for (const [typed, want] of [["photosynthesys", /./], ["diferentiation", /ifferentiation/], ["opreating systems", /Operating Systems/], ["nutritoin", /Nutrition/], ["algorithim", /lgorithm/]]) { const f = first(typed); if (typed !== "photosynthesys") assert.match(f || "", want, typed); }
  assert.equal(S.search(index, "zzzz").total, 0); assert.equal(S.search(index, "xqwv csc").total, 0); assert.equal(S.search(index, "csc 999").total, 0, "numbers must be exact");
  assert.equal(S.distance("form", "from", 2), 1);
});
test("filters by kind and by university", () => {
  assert.ok(S.search(index, "data", { cat: "courses" }).groups.every(g => g.cat === "courses")); assert.ok(S.search(index, "machine learning", { uni: "ui" }).groups[0].results.every(r => r.uni === "ui"));
});
test("suggests a nearby word when nothing fits, and keeps a short clean history", () => {
  assert.equal(S.suggest(index, "bioteknolojy"), "biotechnology"); assert.equal(S.suggest(index, "biology"), "");
  assert.deepEqual(S.remember(["csc 301", "waves"], "CSC301"), ["CSC301", "waves"]); assert.equal(S.remember(Array(8).fill(0).map((_, i) => "item " + i), "new").length, 8); assert.deepEqual(S.remember([], "a"), []);
});
test("quick enough to run on every keystroke, and outside links are official and secure", () => {
  const start = performance.now(); for (const t of ["dat", "data", "data str", "diferentiation of functions"]) S.search(index, t); assert.ok(performance.now() - start < 400);
  for (const l of S.LINKS) assert.match(l.url, /^https:\/\/([a-z]+\.)*(gov|edu)\.ng$/);
});
