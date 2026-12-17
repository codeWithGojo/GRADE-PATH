import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Lab = require("../ai-lab.js");
const code = Lab.missions.filter(m => m.kind === "code");

test("the AI code shown to students behaves exactly like the AI function that is checked", () => {
  const probes = { "gpa-two-courses": [[5, 4, 0, 1], [3, 2, 3, 2], [4, 1, 2, 3]], "letter-grade": [[70], [69], [40], [39], [100]],
    "naira-format": [[-500], [1234.5], [0], [1000000]], "phone-check": [["08031234567"], ["+2348031234567"], ["0803123456"]],
    "transfer-fee": [[5000], [4999], [50000], [50001]] };
  for (const mission of code) {
    const name = /function (\w+)/.exec(mission.aiCode)[1];
    const shown = new Function(mission.aiCode + "; return " + name + ";")();
    for (const args of probes[mission.id]) assert.deepEqual(shown(...args), mission.ai(...args), mission.id + " " + JSON.stringify(args));
  }
});

test("every code mission has a findable bug, and easy cases don't reveal it", () => {
  const catches = { "gpa-two-courses": { args: { pointsA: 5, unitsA: 4, pointsB: 0, unitsB: 1 }, expected: 4 },
    "letter-grade": { args: { score: 70 }, expected: "A" }, "naira-format": { args: { amount: -500 }, expected: "-₦500.00" },
    "phone-check": { args: { text: "+2348031234567" }, expected: "true" }, "transfer-fee": { args: { amount: 5000 }, expected: 10 } };
  const easy = { "gpa-two-courses": { args: { pointsA: 4, unitsA: 3, pointsB: 2, unitsB: 3 }, expected: 3 },
    "letter-grade": { args: { score: 85 }, expected: "A" }, "naira-format": { args: { amount: 1234.5 }, expected: "₦1,234.50" },
    "phone-check": { args: { text: "08031234567" }, expected: "true" }, "transfer-fee": { args: { amount: 2000 }, expected: 10 } };
  for (const mission of code) {
    assert.equal(Lab.evaluate(mission, [easy[mission.id]]).bugFound, false, mission.id + " easy case passes on the AI code");
    const result = Lab.evaluate(mission, [easy[mission.id], catches[mission.id]]);
    assert.equal(result.bugFound, true, mission.id + " bug is catchable");
    assert.equal(result.invalid, 0);
    assert.ok(mission.bug && mission.lesson && mission.hint && mission.spec);
  }
});

test("wrong expectations are flagged as invalid tests, and bad input is explained", () => {
  const grade = Lab.missions.find(m => m.id === "letter-grade");
  const r = Lab.evaluate(grade, [{ args: { score: 70 }, expected: "B" }, { args: { score: "" }, expected: "A" }]);
  assert.deepEqual([r.results[0].valid, r.results[0].catches, r.invalid, r.errors, r.bugFound], [false, false, 1, 1, false]);
  assert.match(r.results[1].error, /Score must be a number/);
  const fee = Lab.missions.find(m => m.id === "transfer-fee");
  assert.equal(Lab.evaluate(fee, [{ args: { amount: "₦50,000" }, expected: "25" }]).bugFound, true, "₦ and commas are accepted");
  const phone = Lab.missions.find(m => m.id === "phone-check");
  assert.match(Lab.parseTest(phone, { args: { text: "x" }, expected: "maybe" }).error, /true or false/);
});

test("hallucination mission marks claims", () => {
  const facts = Lab.missions.find(m => m.kind === "claims");
  const all = Object.fromEntries(facts.claims.map((c, i) => [i, c.truth]));
  assert.deepEqual((({ correct, total, complete }) => ({ correct, total, complete }))(Lab.markClaims(facts, all)), { correct: 7, total: 7, complete: true });
  const partial = Lab.markClaims(facts, { 0: true, 1: true });
  assert.deepEqual([partial.answered, partial.correct, partial.complete], [2, 1, false]);
  assert.ok(facts.claims.some(c => !c.truth) && facts.claims.every(c => c.why));
});

test("naira formatting reference", () => {
  assert.equal(Lab.naira(1234567.891), "₦1,234,567.89");
  assert.equal(Lab.naira(-500), "-₦500.00");
  assert.equal(Lab.naira(0), "₦0.00");
});
