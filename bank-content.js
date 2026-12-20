/* Seed content for the question bank. Every item here was written for GradePath.
   None of it is an official JAMB, WAEC or NECO question. Items in "sample papers" are originals grouped into
   practice papers so the library and frequency tools have something to show; they are labelled
   "GradePath sample paper · not an official exam" wherever they appear.
   Licensed past questions will arrive later as source.kind = "licensed". */
(function (root) {
  "use strict";

  const passages = {
    "p-market": {
      title: "Passage: The Saturday market",
      text: "Every Saturday, Mama Ngozi arrives at the market before dawn. She arranges her tomatoes in neat pyramids, " +
        "because she has learnt that buyers judge freshness with their eyes before they ask a price. When rain threatens, " +
        "she covers the stall with a tarpaulin her son bought with his first salary. Other traders tease her for fussing, " +
        "yet by noon her baskets are usually empty while theirs are half full."
    }
  };

  /* Diagram: a simple right-angled triangle drawn as SVG (no external file, works offline). */
  const triangle = "data:image/svg+xml;utf8," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 150"><path d="M20 130 L200 130 L20 20 Z" fill="none" stroke="#e02a40" stroke-width="3"/>' +
    '<path d="M20 115 h15 v15" fill="none" stroke="#888" stroke-width="2"/><text x="100" y="146" font-size="14" fill="#888">8 cm</text>' +
    '<text x="0" y="80" font-size="14" fill="#888">6 cm</text><text x="115" y="70" font-size="14" fill="#888">x</text></svg>');

  /* [id, exam tag, subject, topic, stem, options, answer, explanation, difficulty, sample paper or null, extras] */
  const rows = [
    // Use of English
    ["e1", "JAMB", "Use of English", "Concord", "Choose the correct option: Neither the teacher nor the students ___ present.", ["was", "were", "is", "has been"], 1, "With neither…nor, the verb agrees with the nearer subject, students, which is plural.", 1, ["JAMB", 2021]],
    ["e2", "JAMB", "Use of English", "Concord", "Choose the correct option: The committee ___ divided over the proposal.", ["is", "are", "has", "was being"], 1, "When members of a collective noun act separately (divided), a plural verb is used.", 2, ["JAMB", 2022]],
    ["e3", "JAMB", "Use of English", "Concord", "Choose the correct option: Each of the boys ___ given a book.", ["were", "have been", "was", "are"], 2, "Each is singular, so the singular verb was is used.", 1, ["JAMB", 2023]],
    ["e4", "JAMB", "Use of English", "Lexis: synonyms", "Choose the word nearest in meaning to the underlined word: The manager was <u>adamant</u> about the deadline.", ["unsure", "firm", "angry", "careless"], 1, "Adamant means refusing to change one's mind, so firm.", 2, ["JAMB", 2021]],
    ["e5", "JAMB", "Use of English", "Lexis: antonyms", "Choose the word opposite in meaning to the underlined word: Her reply was <u>terse</u>.", ["brief", "rude", "lengthy", "quick"], 2, "Terse means using few words; the opposite is lengthy.", 2, ["JAMB", 2022]],
    ["e6", "JAMB", "Use of English", "Lexis: synonyms", "Choose the word nearest in meaning to the underlined word: The plan was <u>feasible</u>.", ["workable", "costly", "secret", "simple"], 0, "Feasible means possible to do easily or conveniently.", 1, ["JAMB", 2023]],
    ["e7", "JAMB", "Use of English", "Comprehension", "Why does Mama Ngozi arrange her tomatoes carefully?", ["Her son asks her to", "Buyers judge freshness by appearance", "Other traders tease her", "It protects them from rain"], 1, "The passage says buyers judge freshness with their eyes before they ask a price.", 1, ["JAMB", 2022], { passageId: "p-market" }],
    ["e8", "JAMB", "Use of English", "Comprehension", "The word 'fussing' as used in the passage suggests that the other traders think Mama Ngozi is", ["lazy", "over-careful", "dishonest", "late"], 1, "Teasing her for fussing implies they think she takes too much care.", 2, ["JAMB", 2022], { passageId: "p-market" }],
    ["e9", "JAMB", "Use of English", "Comprehension", "What is the main idea of the passage?", ["Rain damages market goods", "Careful presentation pays off", "Sons should support their mothers", "Markets open before dawn"], 1, "Her care leads to empty baskets by noon, unlike the others.", 2, ["JAMB", 2022], { passageId: "p-market" }],
    ["e10", "JAMB", "Use of English", "Oral English: vowels", "Choose the word that has the same vowel sound as the underlined letters in <u>ea</u>t.", ["bit", "seat", "bet", "bait"], 1, "Eat and seat share the long /iː/ sound.", 1, ["JAMB", 2021]],
    ["e11", "JAMB", "Use of English", "Oral English: vowels", "Choose the word that has a different vowel sound from the others.", ["key", "quay", "keep", "kept"], 3, "Kept has /e/; the others have /iː/.", 2, ["JAMB", 2023]],
    // Mathematics
    ["m1", "JAMB", "Mathematics", "Indices", "Simplify $2^{3} \\times 2^{4}$.", ["$2^{7}$", "$2^{12}$", "$4^{7}$", "$4^{12}$"], 0, "Same base: add the powers, 3 + 4 = 7.", 1, ["JAMB", 2021]],
    ["m2", "JAMB", "Mathematics", "Indices", "Evaluate $27^{\\frac{2}{3}}$.", ["6", "9", "18", "3"], 1, "Cube root of 27 is 3; then 3² = 9.", 2, ["JAMB", 2022]],
    ["m3", "JAMB", "Mathematics", "Indices", "Solve for x: $3^{x} = 81$.", ["3", "4", "9", "27"], 1, "81 = 3⁴, so x = 4.", 1, ["JAMB", 2023]],
    ["m4", "JAMB", "Mathematics", "Quadratic equations", "Find the roots of $x^{2} - 5x + 6 = 0$.", ["2 and 3", "-2 and -3", "1 and 6", "-1 and 6"], 0, "(x − 2)(x − 3) = 0, so x = 2 or x = 3.", 1, ["JAMB", 2021]],
    ["m5", "JAMB", "Mathematics", "Quadratic equations", "The sum of the roots of $2x^{2} + 3x - 5 = 0$ is", ["$\\frac{3}{2}$", "$-\\frac{3}{2}$", "$-\\frac{5}{2}$", "$\\frac{5}{2}$"], 1, "Sum of roots = −b/a = −3/2.", 2, ["JAMB", 2023]],
    ["m6", "JAMB", "Mathematics", "Mensuration", "In the diagram, find x.", ["10 cm", "12 cm", "14 cm", "7 cm"], 0, "Pythagoras: x² = 6² + 8² = 100, so x = 10 cm.", 1, ["JAMB", 2022], { image: { src: triangle, alt: "Right-angled triangle with legs 6 cm and 8 cm and hypotenuse x" } }],
    ["m7", "JAMB", "Mathematics", "Probability", "A fair die is thrown once. What is the probability of a number greater than 4?", ["$\\frac{1}{6}$", "$\\frac{1}{3}$", "$\\frac{1}{2}$", "$\\frac{2}{3}$"], 1, "5 and 6: two outcomes out of six, 2/6 = 1/3.", 1, ["JAMB", 2021]],
    ["m8", "JAMB", "Mathematics", "Probability", "Two fair coins are tossed. What is the probability of two heads?", ["$\\frac{1}{2}$", "$\\frac{1}{3}$", "$\\frac{1}{4}$", "$\\frac{3}{4}$"], 2, "HH is one of four equally likely outcomes.", 1, ["JAMB", 2022]],
    ["m9", "JAMB", "Mathematics", "Probability", "A bag has 4 red and 6 blue beads. One is picked at random. P(red) =", ["$\\frac{2}{5}$", "$\\frac{3}{5}$", "$\\frac{1}{4}$", "$\\frac{2}{3}$"], 0, "4 of 10 beads are red: 4/10 = 2/5.", 1, ["JAMB", 2023]],
    ["m10", "JAMB", "Mathematics", "Logarithms", "Evaluate $\\log_{2} 32$.", ["4", "5", "6", "16"], 1, "2⁵ = 32.", 1, ["JAMB", 2023]],
    // Physics
    ["p1", "JAMB", "Physics", "Motion", "A car accelerates uniformly from rest to 20 m/s in 5 s. Its acceleration is", ["2 m/s²", "4 m/s²", "5 m/s²", "100 m/s²"], 1, "a = (v − u)/t = 20/5 = 4 m/s².", 1, ["JAMB", 2021]],
    ["p2", "JAMB", "Physics", "Motion", "A body moving at 10 m/s stops in 4 s. The distance covered while stopping is", ["20 m", "40 m", "10 m", "2.5 m"], 0, "s = ½(u + v)t = ½(10 + 0)(4) = 20 m.", 2, ["JAMB", 2022]],
    ["p3", "JAMB", "Physics", "Current electricity", "A 12 V battery drives a current of 3 A through a resistor. The resistance is", ["36 Ω", "4 Ω", "0.25 Ω", "15 Ω"], 1, "R = V/I = 12/3 = 4 Ω.", 1, ["JAMB", 2021]],
    ["p4", "JAMB", "Physics", "Current electricity", "Two 6 Ω resistors are connected in parallel. The effective resistance is", ["12 Ω", "6 Ω", "3 Ω", "36 Ω"], 2, "1/R = 1/6 + 1/6, so R = 3 Ω.", 1, ["JAMB", 2023]],
    ["p5", "JAMB", "Physics", "Waves", "A wave has frequency 50 Hz and wavelength 4 m. Its speed is", ["12.5 m/s", "54 m/s", "200 m/s", "0.08 m/s"], 2, "v = fλ = 50 × 4 = 200 m/s.", 1, ["JAMB", 2022]],
    ["p6", "JAMB", "Physics", "Waves", "Which of these is a longitudinal wave?", ["Light", "Sound in air", "Radio waves", "Water ripples"], 1, "In sound, air particles vibrate along the direction of travel.", 1, ["JAMB", 2023]],
    // Chemistry
    ["c1", "JAMB", "Chemistry", "Atomic structure", "An atom has 11 protons and 12 neutrons. Its mass number is", ["11", "12", "23", "1"], 2, "Mass number = protons + neutrons = 23.", 1, ["JAMB", 2021]],
    ["c2", "JAMB", "Chemistry", "Atomic structure", "Isotopes of an element differ in their number of", ["protons", "electrons", "neutrons", "shells"], 2, "Isotopes share proton number but differ in neutron number.", 1, ["JAMB", 2022]],
    ["c3", "JAMB", "Chemistry", "Atomic structure", "Atoms of the same element that differ in neutron number are called", ["isomers", "isotopes", "allotropes", "ions"], 1, "That is the definition of isotopes.", 1, ["JAMB", 2023]],
    ["c4", "JAMB", "Chemistry", "Acids, bases and salts", "A solution with pH 2 is", ["strongly acidic", "weakly acidic", "neutral", "alkaline"], 0, "pH well below 7 means strongly acidic.", 1, ["JAMB", 2021]],
    ["c5", "JAMB", "Chemistry", "Acids, bases and salts", "Acid + base → salt + ___", ["hydrogen", "water", "oxygen", "carbon dioxide"], 1, "Neutralisation produces a salt and water.", 1, ["JAMB", 2023]],
    ["c6", "JAMB", "Chemistry", "Mole concept", "How many moles are in 36 g of water? (H = 1, O = 16)", ["1", "2", "3", "0.5"], 1, "Molar mass of H₂O is 18 g/mol; 36/18 = 2.", 2, ["JAMB", 2022]],
    // Biology
    ["b1", "JAMB", "Biology", "Cell biology", "Which organelle is the site of aerobic respiration?", ["Ribosome", "Nucleus", "Mitochondrion", "Golgi body"], 2, "Mitochondria carry out aerobic respiration.", 1, ["JAMB", 2021]],
    ["b2", "JAMB", "Biology", "Cell biology", "Which structure is found in plant cells but not animal cells?", ["Cell membrane", "Cell wall", "Cytoplasm", "Nucleus"], 1, "Plant cells have a cellulose cell wall.", 1, ["JAMB", 2022]],
    ["b3", "JAMB", "Biology", "Cell biology", "Protein synthesis takes place on the", ["ribosomes", "lysosomes", "vacuole", "centrioles"], 0, "Ribosomes assemble proteins.", 1, ["JAMB", 2023]],
    ["b4", "JAMB", "Biology", "Genetics", "A cross between Tt and Tt gives what fraction of tt offspring?", ["$\\frac{1}{2}$", "$\\frac{1}{4}$", "$\\frac{3}{4}$", "0"], 1, "Punnett square gives TT, Tt, Tt, tt: one in four.", 2, ["JAMB", 2021]],
    ["b5", "JAMB", "Biology", "Genetics", "The physical appearance of an organism is its", ["genotype", "phenotype", "allele", "gene pool"], 1, "Phenotype is the observable trait.", 1, ["JAMB", 2023]],
    ["b6", "JAMB", "Biology", "Ecology", "Organisms that make their own food are called", ["consumers", "decomposers", "producers", "parasites"], 2, "Producers (autotrophs) make food, usually by photosynthesis.", 1, ["JAMB", 2022]],
    // WAEC / NECO style samples: shared topics show the cross-exam view
    ["w1", "WAEC", "Mathematics", "Indices", "Simplify $\\frac{5^{6}}{5^{4}}$.", ["5", "25", "125", "10"], 1, "Subtract powers: 5² = 25.", 1, ["WAEC", 2022]],
    ["w2", "WAEC", "Mathematics", "Probability", "A letter is chosen from the word GRADE. P(vowel) =", ["$\\frac{1}{5}$", "$\\frac{2}{5}$", "$\\frac{3}{5}$", "$\\frac{1}{2}$"], 1, "A and E: 2 of 5 letters.", 1, ["WAEC", 2023]],
    ["w3", "WAEC", "Chemistry", "Atomic structure", "An element with electron configuration 2, 8, 1 is in group", ["1", "2", "8", "3"], 0, "One outer electron: group 1.", 1, ["WAEC", 2022]],
    ["n1", "NECO", "Biology", "Cell biology", "The control centre of the cell is the", ["nucleus", "cytoplasm", "vacuole", "cell wall"], 0, "The nucleus controls cell activities.", 1, ["NECO", 2023]],
    ["n2", "NECO", "Physics", "Current electricity", "The SI unit of electric charge is the", ["ampere", "volt", "coulomb", "ohm"], 2, "Charge is measured in coulombs.", 1, ["NECO", 2022]],
    // Originals outside sample papers
    ["o1", "JAMB", "Mathematics", "Indices", "Simplify $(x^{2})^{3}$.", ["$x^{5}$", "$x^{6}$", "$x^{8}$", "$x^{9}$"], 1, "Power of a power: multiply, 2 × 3 = 6.", 1, null],
    ["o2", "JAMB", "Physics", "Motion", "Which quantity is a vector?", ["Speed", "Mass", "Velocity", "Time"], 2, "Velocity has magnitude and direction.", 1, null]
  ];

  const theory = [
    {
      id: "t1", exam: "WAEC", subject: "Biology", topic: "Cell biology", type: "theory", difficulty: 2,
      stem: "(a) State three differences between a plant cell and an animal cell. (b) Name the organelle responsible for photosynthesis.",
      modelAnswer: "(a) Plant cells have a cellulose cell wall, a large permanent vacuole and chloroplasts; animal cells have none of these (small temporary vacuoles only). (b) Chloroplast.",
      markingPoints: [{ point: "Cell wall present in plant cell only", marks: 1 }, { point: "Large permanent vacuole in plant cell", marks: 1 }, { point: "Chloroplasts in plant cell", marks: 1 }, { point: "(b) Chloroplast", marks: 1 }],
      explanation: "Each correct difference earns a mark; the difference must compare both cells.",
      source: { kind: "original" }
    },
    {
      id: "t2", exam: "WAEC", subject: "Physics", topic: "Current electricity", type: "practical", difficulty: 2,
      stem: "You are given a battery, an ammeter, a voltmeter, a rheostat and a resistor R. Describe how to determine R and state two precautions.",
      modelAnswer: "Connect R in series with the ammeter, rheostat and battery; connect the voltmeter across R. Record V and I for five rheostat settings. Plot V against I; the slope is R. Precautions: ensure tight connections; open the key between readings to avoid heating; avoid parallax when reading meters.",
      markingPoints: [{ point: "Correct circuit (voltmeter in parallel, ammeter in series)", marks: 2 }, { point: "Several readings by varying rheostat", marks: 1 }, { point: "Graph of V against I, slope = R", marks: 1 }, { point: "Two valid precautions", marks: 2 }],
      explanation: "Practical answers earn method marks for the circuit, readings, graph and precautions.",
      source: { kind: "original" }
    }
  ];

  const questions = rows.map(([id, exam, subject, topic, stem, options, answer, explanation, difficulty, paper, extra]) => ({
    id, exam, subject, topic, stem, options, answer, explanation, difficulty, type: "objective",
    objective: topic,
    source: paper ? { kind: "sample", exam: paper[0], year: paper[1], paper: "Sample set" } : { kind: "original" },
    ...(extra || {})
  })).concat(theory);

  /* Original JAMB-style questions written to the syllabus (bank-jamb.js), loaded before this file. */
  const jamb = typeof module !== "undefined" && module.exports ? require("./bank-jamb.js") : root.GradePathJamb;
  const content = { passages, questions: jamb ? questions.concat(jamb.questions()) : questions };
  if (typeof module !== "undefined" && module.exports) module.exports = content;
  else root.GradePathBankContent = content;
})(globalThis);
