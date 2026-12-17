/* AI Testing Lab: missions where students test software "written by an AI" and find its bug.
   Each code mission has the AI's version (with one realistic bug) and a correct reference. Students enter
   test cases (inputs + the output they expect). A test is VALID if the reference agrees with the expected
   output; it CATCHES THE BUG if it is valid and the AI's version gives something else.
   Students never run code here: they type data only. Pure logic, tested in test/ai-lab.test.mjs. */
(function (root) {
  "use strict";

  const naira = amount => {
    const abs = Math.abs(amount);
    const [whole, kobo] = abs.toFixed(2).split(".");
    return (amount < 0 ? "-" : "") + "₦" + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "." + kobo;
  };

  const missions = [
    {
      id: "gpa-two-courses", title: "The GPA calculator", kind: "code", level: "Starter",
      brief: "A student asked an AI to write a GPA calculator for two courses. Find the input that shows it is wrong.",
      spec: "gpa(pointsA, unitsA, pointsB, unitsB) returns the GPA for two courses: each course's grade point multiplied by its units, added up, then divided by the total units. Round to 2 decimal places.",
      aiCode: "function gpa(pointsA, unitsA, pointsB, unitsB) {\n  // average the two grade points\n  return Math.round((pointsA + pointsB) / 2 * 100) / 100;\n}",
      inputs: [{ name: "pointsA", label: "Grade point A", type: "number" }, { name: "unitsA", label: "Units A", type: "number" }, { name: "pointsB", label: "Grade point B", type: "number" }, { name: "unitsB", label: "Units B", type: "number" }],
      output: "number",
      reference: (pA, uA, pB, uB) => Math.round((pA * uA + pB * uB) / (uA + uB) * 100) / 100,
      ai: (pA, uA, pB, uB) => Math.round((pA + pB) / 2 * 100) / 100,
      bug: "The AI averaged the grade points and ignored the units. A 4-unit course should count four times as much as a 1-unit course.",
      lesson: "AI code often 'looks right' on easy examples. Equal units hide this bug; unequal units expose it. Always test with uneven, realistic data.",
      hint: "Try two courses with very different units, e.g. an A (5 points) worth 4 units and an F (0 points) worth 1 unit."
    },
    {
      id: "letter-grade", title: "The grade boundary", kind: "code", level: "Starter",
      brief: "An AI wrote a function that turns a score into a letter grade. Find the score it gets wrong.",
      spec: "letterGrade(score) returns A for 70–100, B for 60–69, C for 50–59, D for 45–49, E for 40–44 and F below 40.",
      aiCode: "function letterGrade(score) {\n  if (score > 70) return \"A\";\n  if (score >= 60) return \"B\";\n  if (score >= 50) return \"C\";\n  if (score >= 45) return \"D\";\n  if (score >= 40) return \"E\";\n  return \"F\";\n}",
      inputs: [{ name: "score", label: "Score", type: "number" }],
      output: "text",
      reference: s => s >= 70 ? "A" : s >= 60 ? "B" : s >= 50 ? "C" : s >= 45 ? "D" : s >= 40 ? "E" : "F",
      ai: s => s > 70 ? "A" : s >= 60 ? "B" : s >= 50 ? "C" : s >= 45 ? "D" : s >= 40 ? "E" : "F",
      bug: "It uses > 70 instead of >= 70, so a student who scores exactly 70 gets a B.",
      lesson: "Boundaries are where bugs hide. For every range, test the exact edge values (40, 45, 50, 60, 70) and one on each side.",
      hint: "Test the exact number where A starts."
    },
    {
      id: "naira-format", title: "The naira formatter", kind: "code", level: "Intermediate",
      brief: "A fintech app uses AI-written code to show amounts. Find the amount it displays wrongly.",
      spec: "formatNaira(amount) returns the amount with a ₦ sign, commas every three digits and 2 decimal places. Negative amounts (refunds) put the minus sign first: -₦500.00.",
      aiCode: "function formatNaira(amount) {\n  const [whole, kobo] = amount.toFixed(2).split(\".\");\n  return \"₦\" + whole.replace(/\\B(?=(\\d{3})+(?!\\d))/g, \",\") + \".\" + kobo;\n}",
      inputs: [{ name: "amount", label: "Amount", type: "number" }],
      output: "text",
      reference: naira,
      ai: amount => { const [whole, kobo] = amount.toFixed(2).split("."); return "₦" + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "." + kobo; },
      bug: "For negative amounts it prints ₦-500.00 instead of -₦500.00, so refunds look strange and could be misread.",
      lesson: "Test the unhappy paths: zero, negative numbers, very large numbers. AI tools usually write for the typical case only.",
      hint: "What does a refund look like?"
    },
    {
      id: "phone-check", title: "The phone number checker", kind: "code", level: "Intermediate",
      brief: "An AI wrote a sign-up check for Nigerian mobile numbers. Real customers say they can't register. Find out why.",
      spec: "isNigerianMobile(text) returns true for 11-digit numbers starting 070, 080, 081, 090 or 091 (e.g. 08031234567), and for the same numbers written as +234 without the first 0 (e.g. +2348031234567). Anything else is false.",
      aiCode: "function isNigerianMobile(text) {\n  return /^0(70|80|81|90|91)\\d{8}$/.test(text);\n}",
      inputs: [{ name: "text", label: "Phone number", type: "text" }],
      output: "boolean",
      reference: t => /^(0|\+234)(70|80|81|90|91)\d{8}$/.test(t),
      ai: t => /^0(70|80|81|90|91)\d{8}$/.test(t),
      bug: "It rejects the +234 international format, which many phones fill in automatically, so real customers can't sign up.",
      lesson: "Test with real-world input formats, not only the one in the example. Ask: how would real users actually type this?",
      hint: "How does a phone's contact list often store numbers?"
    },
    {
      id: "transfer-fee", title: "The transfer fee", kind: "code", level: "Advanced",
      brief: "An AI wrote the fee rule for a payments app. Customers complain about being overcharged on some transfers. Find one.",
      spec: "transferFee(amount) uses this example schedule: amounts up to and including ₦5,000 cost ₦10; up to and including ₦50,000 cost ₦25; anything above ₦50,000 costs ₦50. (An example schedule for practice, not a real bank's tariff.)",
      aiCode: "function transferFee(amount) {\n  if (amount < 5000) return 10;\n  if (amount < 50000) return 25;\n  return 50;\n}",
      inputs: [{ name: "amount", label: "Amount (₦)", type: "number" }],
      output: "number",
      reference: a => a <= 5000 ? 10 : a <= 50000 ? 25 : 50,
      ai: a => a < 5000 ? 10 : a < 50000 ? 25 : 50,
      bug: "'Up to and including' was coded as less-than, so exactly ₦5,000 and exactly ₦50,000 are charged the next fee up.",
      lesson: "Read the words of the specification carefully ('up to and including'). Then test the exact boundary amounts.",
      hint: "Test the amounts named in the specification exactly."
    },
    {
      id: "history-facts", title: "Spot the hallucination", kind: "claims", level: "Starter",
      brief: "A student asked an AI chatbot about Nigerian history. Some of its answer is true and some is made up. Mark each claim.",
      spec: "Decide whether each sentence is true or false. Check against the Nigerian History section of GradePath or a textbook.",
      claims: [
        { text: "Britain annexed Lagos as a colony in 1861.", truth: true, why: "Correct: Lagos was annexed in 1861." },
        { text: "Nigeria's first Prime Minister was Nnamdi Azikiwe.", truth: false, why: "False: the Prime Minister was Abubakar Tafawa Balewa. Azikiwe was Governor-General, then President." },
        { text: "The Northern and Southern Protectorates were amalgamated in 1914.", truth: true, why: "Correct: Lugard amalgamated them on 1 January 1914." },
        { text: "The Nigerian Civil War ended in 1972.", truth: false, why: "False: Biafra surrendered in January 1970." },
        { text: "Oil was first found in commercial quantities at Oloibiri in 1956.", truth: true, why: "Correct: Shell-BP struck oil at Oloibiri in 1956." },
        { text: "Nigeria became a republic in 1963.", truth: true, why: "Correct: Nigeria became a republic on 1 October 1963." },
        { text: "The Women's War of 1929 began in Lagos.", truth: false, why: "False: it began in Oloko, in today's Abia State, in the south-east." }
      ],
      bug: "The chatbot mixed true facts with confident-sounding false ones. That is what a 'hallucination' is.",
      lesson: "AI answers sound equally sure whether they are right or wrong. Check names, dates and places against a trusted source before you use them."
    }
  ];

  function same(a, b) {
    if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) < 1e-9;
    return a === b;
  }

  /* Turns raw form values into typed arguments and expected output. Returns { args, expected } or { error }. */
  function parseTest(mission, raw) {
    const args = [];
    for (const input of mission.inputs) {
      const value = raw.args?.[input.name];
      if (input.type === "number") {
        const n = typeof value === "number" ? value : Number(String(value ?? "").replace(/[,₦\s]/g, ""));
        if (String(value ?? "").trim() === "" || !Number.isFinite(n)) return { error: input.label + " must be a number." };
        args.push(n);
      } else args.push(String(value ?? ""));
    }
    let expected = raw.expected;
    if (mission.output === "number") {
      expected = typeof expected === "number" ? expected : Number(String(expected ?? "").replace(/[,₦\s]/g, ""));
      if (String(raw.expected ?? "").trim() === "" || !Number.isFinite(expected)) return { error: "Expected output must be a number." };
    } else if (mission.output === "boolean") {
      if (!["true", "false", true, false].includes(expected)) return { error: "Choose true or false." };
      expected = expected === true || expected === "true";
    } else expected = String(expected ?? "");
    return { args, expected };
  }

  /* Runs the student's tests against the reference and the AI's code. */
  function evaluate(mission, rawTests) {
    const results = rawTests.map(raw => {
      const parsed = parseTest(mission, raw);
      if (parsed.error) return { error: parsed.error };
      const reference = mission.reference(...parsed.args);
      const ai = mission.ai(...parsed.args);
      const valid = same(reference, parsed.expected);
      return { args: parsed.args, expected: parsed.expected, reference, ai, valid, catches: valid && !same(ai, parsed.expected) };
    });
    return {
      results,
      bugFound: results.some(r => r.catches),
      invalid: results.filter(r => r.valid === false).length,
      errors: results.filter(r => r.error).length
    };
  }

  /* Claims missions: answers = { index: true|false }. */
  function markClaims(mission, answers) {
    const marked = mission.claims.map((claim, i) => ({ ...claim, answer: answers[i], correct: answers[i] === claim.truth }));
    const answered = marked.filter(m => typeof m.answer === "boolean").length;
    return { marked, answered, correct: marked.filter(m => m.correct).length, total: marked.length, complete: answered === marked.length };
  }

  const lab = { missions, evaluate, parseTest, markClaims, naira };
  if (typeof module !== "undefined" && module.exports) module.exports = lab;
  else root.GradePathAiLab = lab;
})(globalThis);
