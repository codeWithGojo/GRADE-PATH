/* Edit this file to add resources, original practice questions, or coding lessons. */
window.GradePathCatalog = {
  resources: [
    ["MDN · Structuring content with HTML", "Web development", "HTML", "Lessons and examples on forms, links, and semantic HTML.", "https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content"],
    ["MDN · Dynamic scripting with JavaScript", "Web development", "JavaScript", "Work through variables, functions, events, and DOM exercises.", "https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting"],
    ["CS50P · Introduction to Python", "Programming", "Python", "Lectures and problem sets on functions, loops, exceptions, and testing.", "https://cs50.harvard.edu/python/"],
    ["Operating Systems: Three Easy Pieces", "Operating systems", "CPU scheduling", "Free textbook chapters on scheduling, memory, and concurrency.", "https://pages.cs.wisc.edu/~remzi/OSTEP/"],
    ["OpenStax · Introductory Statistics 2e", "Maths", "Probability", "An open textbook with worked examples and practice problems.", "https://openstax.org/details/books/introductory-statistics-2e"],
    ["SQLBolt · Interactive SQL lessons", "Databases", "SQL queries", "Practise SELECT, filtering, joins, and aggregates in your browser.", "https://sqlbolt.com/"]
  ],
  questions: [
    ["html-label", "Web development", "What connects a visible label to a form input?", ["The label's for attribute matches the input's id", "Their classes match", "Their text is identical", "They are in separate forms"], 0, "Use a matching for and id, or wrap the input inside its label."],
    ["html-button", "Web development", "Which button type adds a new row without submitting the form?", ["submit", "button", "reset", "text"], 1, "A button with type='button' waits for its click handler."],
    ["html-form", "Web development", "Which input attribute prevents a blank submission through native form validation?", ["alt", "title", "required", "placeholder"], 2, "The required attribute makes the browser ask for a value before submitting."],
    ["js-weighted", "Programming", "An A is 5 points and a B is 4. What is the GPA for a 3-unit A and a 2-unit B?", ["4.50", "4.60", "4.80", "5.00"], 1, "Multiply grades by their units, then divide by total units. (15 + 8) ÷ 5 = 4.60."],
    ["js-loop", "Programming", "Which method returns an array containing only items that pass a test?", ["filter", "map", "join", "push"], 0, "filter runs a test for each item and keeps the items that pass."],
    ["js-number", "Programming", "A form input's value is the string '3'. Which expression gives the number 5?", ["value + 2", "Number(value) + 2", "String(value) + 2", "value + '2'"], 1, "Number converts a numeric string before you add. Otherwise + can join strings."],
    ["os-round-robin", "Operating systems", "What does a time quantum control in Round Robin?", ["The number of CPU cores", "How long a ready process can run before yielding", "How much disk a process can use", "How many processes may be created"], 1, "A process gets up to one quantum, then an unfinished process goes to the back of the ready queue."],
    ["os-turnaround", "Operating systems", "A process arrives at time 2 and finishes at time 11. What is its turnaround time?", ["2", "9", "11", "13"], 1, "Turnaround is completion time minus arrival time, so 11 − 2 = 9."],
    ["os-sjf", "Operating systems", "Two ready jobs need 7 and 3 CPU units. Which does shortest-job-first choose?", ["The 7-unit job", "The 3-unit job", "Both jobs simultaneously", "Whichever has the largest ID"], 1, "Shortest-job-first chooses the shortest available CPU burst."],
    ["math-independent", "Maths", "If two independent events have probabilities 1/2 and 1/4, what is the probability both happen?", ["1/8", "1/6", "1/4", "3/4"], 0, "Multiply the probabilities of independent events: 1/2 × 1/4 = 1/8."],
    ["math-mean", "Maths", "What is the arithmetic mean of 4, 6, and 8?", ["4", "5", "6", "8"], 2, "The sum is 18. Divide by the three observations to get 6."],
    ["math-complement", "Maths", "If the probability of an event is 0.30, what is the probability it does not happen?", ["0.30", "0.50", "0.70", "1.30"], 2, "The event and its complement have total probability 1."],
    ["sql-filter", "Databases", "Which clause filters rows before aggregation?", ["ORDER BY", "WHERE", "SELECT", "HAVING"], 1, "WHERE filters source rows. HAVING filters groups after aggregation."],
    ["sql-join", "Databases", "Which join keeps every row from the left table even without a match?", ["INNER JOIN", "CROSS JOIN", "LEFT JOIN", "SELF JOIN"], 2, "A left join keeps unmatched left rows and fills the right columns with NULL."],
    ["sql-count", "Databases", "Which expression counts all rows in a query result?", ["COUNT(*)", "SUM(*)", "ORDER BY *", "DISTINCT *"], 0, "COUNT(*) counts rows, including rows with NULL values in some columns."]
  ].map(([id, topic, prompt, options, answer, explanation]) => ({ id, topic, prompt, options, answer, explanation, course: "" })),
  lessons: [
    {
      id: "responsive-grid", kind: "css", title: "Build a responsive study grid", skill: "CSS · Grid layout",
      objective: "Make .study-grid a grid with two equal columns and a 1rem gap.",
      lesson: "display selects the layout system. Fractional tracks share the available space after the gap has been reserved.",
      starter: ".study-grid {\n  /* Arrange the study cards here. */\n}",
      hints: ["Use display: grid.", "Use repeat(2, 1fr) for two equal tracks.", "Set gap: 1rem."],
      solution: ".study-grid {\n  display: grid;\n  grid-template-columns: repeat(2, 1fr);\n  gap: 1rem;\n}"
    },
    {
      id: "html-form", kind: "html", title: "Build a course form", skill: "HTML · Forms",
      objective: "Make a form with a Units label, a number input, and a submit button.",
      lesson: "A form groups inputs. Give the input an id, point a visible label at it with for, and use the submit button to represent the form's main action.",
      starter: "<h1>Semester GPA</h1>\n<form>\n  <!-- Add your label, input and button here -->\n</form>",
      hints: ["Put your controls inside the form.", "Match the label's for value with the input's id.", "Use type=\"number\" on the input and type=\"submit\" on the button."],
      solution: "<h1>Semester GPA</h1>\n<form>\n  <label for=\"units\">Units</label>\n  <input id=\"units\" type=\"number\" min=\"1\" required>\n  <button type=\"submit\">Calculate GPA</button>\n</form>"
    },
    {
      id: "weighted-gpa", kind: "js", title: "Calculate a weighted GPA", skill: "JavaScript · Functions and loops",
      objective: "Return the GPA from an array of courses. Return 0 if the total units are 0.",
      lesson: "Each course has units and points. A three-unit course contributes more to GPA than a one-unit course. Accumulate total units and weighted points as you loop through the courses.",
      starter: "function calculateGpa(courses) {\n  let totalUnits = 0;\n  let totalPoints = 0;\n\n  // Loop through the courses and update both totals.\n\n  return 0;\n}",
      hints: ["A for...of loop lets you read each course.", "Add course.units to totalUnits and course.units * course.points to totalPoints.", "If totalUnits is 0 return 0. Otherwise return totalPoints divided by totalUnits."],
      solution: "function calculateGpa(courses) {\n  let totalUnits = 0;\n  let totalPoints = 0;\n  for (const course of courses) {\n    totalUnits += course.units;\n    totalPoints += course.units * course.points;\n  }\n  return totalUnits === 0 ? 0 : totalPoints / totalUnits;\n}",
      functionName: "calculateGpa",
      cases: [
        { name: "3-unit A and 2-unit B", input: [[{ units: 3, points: 5 }, { units: 2, points: 4 }]], expected: 4.6 },
        { name: "Failing grade still counts its units", input: [[{ units: 1, points: 5 }, { units: 1, points: 0 }]], expected: 2.5 },
        { name: "Empty semester", input: [[]], expected: 0 }
      ]
    },
    {
      id: "revision-list", kind: "js", title: "Find unfinished study tasks", skill: "JavaScript · Arrays and filtering",
      objective: "Return the titles of unfinished tasks in the same order.",
      lesson: "Each task has a title and a done flag. Filtering keeps certain rows. Mapping converts each kept row into its title.",
      starter: "function remainingTitles(tasks) {\n  // Keep unfinished tasks and return only their titles.\n  return [];\n}",
      hints: ["Check whether task.done is false.", "Use filter to keep unfinished tasks.", "Use map to return task.title for each item."],
      solution: "function remainingTitles(tasks) {\n  return tasks.filter(task => !task.done).map(task => task.title);\n}",
      functionName: "remainingTitles",
      cases: [
        { name: "Mixed tasks", input: [[{ title: "Read notes", done: true }, { title: "Try quiz", done: false }]], expected: ["Try quiz"] },
        { name: "All tasks finished", input: [[{ title: "Read notes", done: true }]], expected: [] },
        { name: "Order is preserved", input: [[{ title: "A", done: false }, { title: "B", done: false }]], expected: ["A", "B"] }
      ]
    }
  ]
};

// Original subject practice. These are not copied exam papers.
window.GradePathCatalog.examResources = {
  WAEC: ["WAEC e-Learning", "Subject resources and Chief Examiners’ reports.", "https://waeconline.org.ng/e-learning/"],
  NECO: ["NECO SSCE Internal", "Exam information from the National Examinations Council.", "https://neco.gov.ng/exams/ssce-internal"],
  JAMB: ["JAMB IBASS", "Check the syllabus and subject combination for your intended programme.", "https://ibass.jamb.gov.ng/"],
  BECE: ["NECO BECE", "Exam information for the Basic Education Certificate. Some states run their own BECE, so ask your school too.", "https://neco.gov.ng/exams/bece"]
};
window.GradePathCatalog.examQuestions = [
  ["eng-agree", "English", "Choose the correct verb: Each of the students ___ a notebook.", ["have", "has", "having", "are having"], 1, "Each is singular, so use has."],
  ["eng-vocab", "English", "Which word is closest in meaning to reluctant?", ["Eager", "Careless", "Unwilling", "Certain"], 2, "A reluctant person is unwilling or hesitant to do something."],
  ["eng-comprehension", "English", "Ada left early because she expected traffic. What motivated her decision?", ["She missed the bus", "She anticipated a delay", "Traffic had cleared", "She forgot the time"], 1, "The phrase 'expected traffic' shows that Ada planned for a possible delay."],
  ["eng-tense", "English", "Choose the correct completion: By the time we arrived, the lecture ___.", ["has begun", "begins", "had begun", "will begin"], 2, "The earlier past action uses the past perfect, had begun."],
  ["math-linear", "Mathematics", "If 3x + 5 = 20, what is x?", ["3", "5", "8", "15"], 1, "Subtract 5 from both sides, then divide by 3."],
  ["math-scale", "Mathematics", "A map uses a scale of 1:50,000. What real distance does 4 cm represent?", ["200 m", "2 km", "20 km", "200 km"], 1, "Four centimetres represents 200,000 cm. Divide by 100,000 to convert to kilometres."],
  ["eng-list", "English", "Choose the sentence with correct subject–verb agreement.", ["The list of topics are ready.", "The list of topics is ready.", "The topics is ready.", "The list have arrived."], 1, "The singular subject list takes is. The phrase of topics does not change the subject."],
  ["econ-surplus", "Economics", "A stall offers 30 notebooks for sale at a given price and buyers want 18. What is the surplus?", ["12 notebooks", "18 notebooks", "30 notebooks", "48 notebooks"], 0, "At that price quantity supplied exceeds quantity demanded by 30 minus 18, or 12 notebooks."],
  ["math-prob", "Mathematics", "A bag contains 3 red and 2 blue balls. What is the probability of drawing a blue ball?", ["2/3", "3/5", "1/2", "2/5"], 3, "Two of the five equally likely balls are blue."],
  ["math-percent", "Mathematics", "A ₦4,000 item is discounted by 15%. What is its sale price?", ["₦3,400", "₦3,600", "₦3,850", "₦4,600"], 0, "15% of ₦4,000 is ₦600. Subtract it from ₦4,000."],
  ["math-gradient", "Mathematics", "What is the gradient of the line through (1, 2) and (3, 8)?", ["2", "3", "4", "6"], 1, "Change in y divided by change in x is (8 − 2) / (3 − 1) = 3."],
  ["physics-ohm", "Physics", "A 6 Ω resistor carries a current of 2 A. What voltage is across it?", ["3 V", "8 V", "12 V", "18 V"], 2, "Use Ohm’s law: V = IR = 2 × 6 = 12 V."],
  ["physics-force", "Physics", "What net force accelerates a 4 kg object at 3 m/s²?", ["0.75 N", "1 N", "7 N", "12 N"], 3, "Use Newton’s second law: F = ma = 4 × 3 = 12 N."],
  ["physics-energy", "Physics", "What energy change takes place in an electric kettle?", ["Electrical to thermal", "Thermal to electrical", "Chemical to gravitational", "Nuclear to sound"], 0, "The heating element converts electrical energy into thermal energy."],
  ["physics-wave", "Physics", "A wave travels at 20 m/s and has a wavelength of 4 m. What is its frequency?", ["0.2 Hz", "5 Hz", "16 Hz", "80 Hz"], 1, "Frequency is wave speed divided by wavelength: 20 ÷ 4 = 5 Hz."],
  ["chem-atomic", "Chemistry", "Which particle count determines the atomic number of an element?", ["Neutrons", "Electrons and neutrons", "Protons", "All nucleons"], 2, "Atomic number is the number of protons in the nucleus."],
  ["chem-ph", "Chemistry", "A solution has a pH of 3. How is it classified?", ["Acidic", "Neutral", "Alkaline", "Always a salt"], 0, "At ordinary classroom conditions, a pH below 7 indicates acidity."],
  ["chem-mole", "Chemistry", "How many moles are in 36 g of water? Use 18 g/mol.", ["0.5 mol", "1 mol", "2 mol", "18 mol"], 2, "Moles = mass ÷ molar mass = 36 ÷ 18 = 2."],
  ["chem-mixture", "Chemistry", "Which method separates an insoluble solid from a liquid?", ["Fractional distillation", "Filtration", "Sublimation", "Crystallisation"], 1, "The filter retains insoluble solid particles while liquid passes through."],
  ["bio-cell", "Biology", "Which structure controls what enters and leaves a cell?", ["Cell membrane", "Ribosome", "Chromosome", "Mitochondrion"], 0, "The selectively permeable cell membrane regulates exchange."],
  ["bio-photosynthesis", "Biology", "Which gas is released during oxygenic photosynthesis?", ["Carbon dioxide", "Nitrogen", "Methane", "Oxygen"], 3, "Plants release oxygen when water is split during the light-dependent reactions."],
  ["bio-ecology", "Biology", "Which organism is a producer in a simple food chain?", ["Grasshopper", "Grass", "Frog", "Hawk"], 1, "Grass produces organic matter using sunlight through photosynthesis."],
  ["bio-blood", "Biology", "What is the main role of red blood cells?", ["Produce digestive enzymes", "Transport oxygen", "Absorb food", "Form antibodies"], 1, "Haemoglobin in red blood cells carries oxygen."],
  ["econ-cost", "Economics", "What is the opportunity cost of choosing to study instead of working a paid shift?", ["The time spent studying and the wages combined", "The wages from the next-best forgone shift", "The price of every book owned", "Zero, because study is free"], 1, "Opportunity cost is the value of the next-best alternative forgone."],
  ["econ-demand", "Economics", "Other things equal, what normally happens to quantity demanded when price rises?", ["It falls", "It rises", "It always stays constant", "It becomes supply"], 0, "Under the law of demand, a higher price generally reduces quantity demanded."],
  ["econ-inflation", "Economics", "Which statement describes inflation?", ["One product’s price rises once", "A sustained increase in the general price level", "People buy fewer imports", "Tax revenue increases"], 1, "Inflation concerns the general price level over time."],
  ["econ-scarcity", "Economics", "Why do households have to make choices?", ["Resources are limited relative to wants", "Every good has the same price", "Income is unlimited", "Only governments face scarcity"], 0, "Scarcity means available resources cannot satisfy every want."],
  ["gov-powers", "Government", "What is a main purpose of separating legislative, executive, and judicial powers?", ["Reduce checks on government", "Concentrate all authority in one office", "Limit abuse through checks and balances", "Eliminate courts"], 2, "Distinct branches help check each other’s authority."],
  ["gov-rule", "Government", "What does the rule of law require?", ["Only citizens follow laws", "Laws apply to citizens and government officials", "Courts are always controlled by ministers", "Laws are optional during elections"], 1, "Public officials and ordinary citizens are both subject to the law."],
  ["gov-federal", "Government", "What distinguishes a federal system?", ["Power is divided constitutionally between levels of government", "Only one office can make laws", "Local officials never make decisions", "Courts have no authority"], 0, "The constitution assigns powers to national and subnational governments."],
  ["lit-simile", "Literature in English", "Which sentence contains a simile?", ["The classroom was a zoo", "The wind whispered", "She ran like the wind", "The door closed"], 2, "A simile compares using words such as like or as."],
  ["lit-irony", "Literature in English", "The audience knows a fact that the main character does not. Which device is this?", ["Dramatic irony", "Alliteration", "Hyperbole", "Onomatopoeia"], 0, "Dramatic irony depends on a difference between the audience’s and character’s knowledge."],
  ["lit-narrator", "Literature in English", "What is the speaker using in the sentence 'I walked home alone'?", ["Second-person narration", "First-person narration", "Third-person narration", "An omniscient viewpoint"], 1, "I signals that the narrator speaks in the first person."]
].map(([id, subject, prompt, options, answer, explanation]) => ({
  id: "exam-" + id, subject, topic: subject, exams: ["WAEC", "NECO", "JAMB"], prompt, options, answer, explanation, course: ""
}));
/* BECE (Junior WAEC), for JSS 3. Original GradePath questions written to the junior secondary syllabus, not past papers. */
window.GradePathCatalog.examQuestions.push(...[
  ["eng-1", "English Studies", "Concord", "Choose the correct option: Neither of the girls ___ her homework.", ["has done", "have done", "are doing", "were doing"], 0, "Neither is singular, so it takes has."],
  ["eng-2", "English Studies", "Tenses", "Choose the correct option: She ___ to school when the rain started.", ["is walking", "was walking", "walks", "has walked"], 1, "An action going on when another happened in the past uses the past continuous: was walking."],
  ["eng-3", "English Studies", "Parts of speech", "In \"The tired farmer slept soundly\", which word is an adverb?", ["tired", "farmer", "soundly", "slept"], 2, "Soundly tells us how the farmer slept, so it is an adverb."],
  ["eng-4", "English Studies", "Plurals", "What is the plural of \"thief\"?", ["thiefs", "thief's", "thievs", "thieves"], 3, "Thief changes f to v and adds es: thieves."],
  ["eng-5", "English Studies", "Vocabulary", "Choose the word nearest in meaning to \"generous\".", ["giving", "wealthy", "polite", "honest"], 0, "A generous person gives freely."],
  ["eng-6", "English Studies", "Vocabulary", "Choose the word opposite in meaning to \"ancient\".", ["old", "modern", "broken", "famous"], 1, "Ancient means very old, so its opposite is modern."],
  ["eng-7", "English Studies", "Prepositions", "Choose the correct option: Musa is good ___ drawing.", ["in", "on", "at", "with"], 2, "We say good at an activity."],
  ["eng-8", "English Studies", "Punctuation", "Which sentence is punctuated correctly?", ["Where are you going!?", "Where are you going.", "where are you going?", "Where are you going?"], 3, "A question starts with a capital letter and ends with one question mark."],
  ["eng-9", "English Studies", "Reported speech", "Ada said, \"I am hungry.\" In reported speech this is: Ada said that she ___ hungry.", ["was", "is", "will be", "has been"], 0, "After a past reporting verb, am changes to was."],
  ["eng-10", "English Studies", "Letter writing", "Which part appears in a formal letter but not in a letter to a friend?", ["The writer's address", "The receiver's address", "The date", "The greeting"], 1, "A formal letter also carries the address of the person or office receiving it."],

  ["math-1", "Mathematics", "Fractions", "What is 3/4 + 1/8?", ["4/12", "7/8", "1/2", "5/8"], 1, "3/4 is 6/8, and 6/8 + 1/8 = 7/8."],
  ["math-2", "Mathematics", "Number bases", "Convert 1011 in base two to base ten.", ["9", "10", "11", "13"], 2, "8 + 0 + 2 + 1 = 11."],
  ["math-3", "Mathematics", "Simple equations", "Solve 2x − 7 = 9.", ["1", "4", "8", "16"], 2, "Add 7 to both sides: 2x = 16, so x = 8."],
  ["math-4", "Mathematics", "Simple interest", "Find the simple interest on ₦20,000 for 3 years at 5% a year.", ["₦1,000", "₦3,000", "₦6,000", "₦23,000"], 1, "Interest = P × R × T ÷ 100 = 20,000 × 5 × 3 ÷ 100 = ₦3,000."],
  ["math-5", "Mathematics", "Angles", "Two angles of a triangle are 50° and 60°. What is the third?", ["60°", "70°", "80°", "110°"], 1, "Angles in a triangle add up to 180°: 180 − 50 − 60 = 70°."],
  ["math-6", "Mathematics", "Area", "What is the area of a triangle with base 10 cm and height 6 cm?", ["16 cm²", "30 cm²", "32 cm²", "60 cm²"], 1, "Area = half × base × height = ½ × 10 × 6 = 30 cm²."],
  ["math-7", "Mathematics", "Averages", "What is the mean of 4, 6, 8 and 10?", ["6", "7", "8", "28"], 1, "The total is 28, and 28 ÷ 4 = 7."],
  ["math-8", "Mathematics", "Ratio", "₦1,200 is shared between Ben and Zainab in the ratio 1 : 3. How much does Zainab get?", ["₦300", "₦400", "₦800", "₦900"], 3, "There are 4 parts of ₦300. Zainab gets 3 parts: ₦900."],
  ["math-9", "Mathematics", "Standard form", "Write 45,000 in standard form.", ["4.5 × 10³", "4.5 × 10⁴", "45 × 10³", "0.45 × 10⁵"], 1, "The first number must be from 1 up to but not including 10: 4.5 × 10,000 = 4.5 × 10⁴."],
  ["math-10", "Mathematics", "Pythagoras", "A right-angled triangle has short sides 3 cm and 4 cm. How long is the longest side?", ["5 cm", "7 cm", "12 cm", "25 cm"], 0, "3² + 4² = 9 + 16 = 25, and the square root of 25 is 5."],

  ["bst-1", "Basic Science and Technology", "Living things", "Which process do green plants use to make their food?", ["Respiration", "Digestion", "Excretion", "Photosynthesis"], 3, "Green plants use sunlight, water and carbon dioxide to make food by photosynthesis."],
  ["bst-2", "Basic Science and Technology", "Human body", "Which organ pumps blood round the body?", ["Heart", "Liver", "Lung", "Kidney"], 0, "The heart is a muscle that pumps blood through the blood vessels."],
  ["bst-3", "Basic Science and Technology", "Energy", "What energy change happens in a torch that is switched on?", ["Sound to electrical", "Light to chemical", "Chemical to electrical to light", "Heat to chemical"], 2, "Chemical energy in the battery becomes electrical energy, then light."],
  ["bst-4", "Basic Science and Technology", "Simple machines", "A wheelbarrow is an example of which simple machine?", ["Pulley", "Inclined plane", "Screw", "Lever"], 3, "A wheelbarrow is a second-class lever: the load lies between the wheel and your hands."],
  ["bst-5", "Basic Science and Technology", "Drug abuse", "What is drug abuse?", ["Using a drug wrongly or without need", "Taking a drug as the doctor directs", "Buying a drug from a pharmacy", "Reading a drug's label"], 0, "Using drugs in the wrong way, in the wrong amount or without need is drug abuse."],
  ["bst-6", "Basic Science and Technology", "Tools", "Which tool is used to drive a nail into wood?", ["Spanner", "Chisel", "Hammer", "Hacksaw"], 2, "A hammer drives nails. A chisel cuts wood and a spanner turns nuts."],
  ["bst-7", "Basic Science and Technology", "Information technology", "Which of these is an input device?", ["Monitor", "Printer", "Speaker", "Keyboard"], 3, "A keyboard sends information into the computer. The others give information out."],
  ["bst-8", "Basic Science and Technology", "Matter", "What is the change from liquid to gas at the surface of a liquid called?", ["Evaporation", "Freezing", "Melting", "Condensation"], 0, "Evaporation turns liquid at the surface into gas, even below boiling point."],
  ["bst-9", "Basic Science and Technology", "Physical education", "How many players does one football team have on the pitch at the start of a match?", ["7", "9", "11", "12"], 2, "Each team starts with 11 players, including the goalkeeper."],
  ["bst-10", "Basic Science and Technology", "Environment", "Which action helps to prevent soil erosion?", ["Burning bushes", "Digging sand from slopes", "Clearing all plants", "Planting trees and grass"], 3, "Plant roots hold the soil together, and leaves slow the rain."],

  ["nv-1", "National Values", "Citizenship", "Which of these is a duty of a Nigerian citizen?", ["Paying taxes", "Receiving a pension", "Living in another country", "Owning a car"], 0, "Citizens pay taxes so that government can provide services."],
  ["nv-2", "National Values", "Government", "Which arm of government makes laws?", ["Executive", "Judiciary", "Legislature", "Police"], 2, "The legislature makes laws, the executive carries them out and the judiciary interprets them."],
  ["nv-3", "National Values", "National symbols", "What does the white in the Nigerian flag stand for?", ["Farmland", "Oil", "Courage", "Peace"], 3, "White stands for peace and unity. Green stands for the land and its farming."],
  ["nv-4", "National Values", "Security", "What should you do first if you see a fire start in a building?", ["Warn people and get out", "Hide in a room", "Collect your belongings", "Take a photograph"], 0, "Warn others and leave quickly, then call for help from a safe place."],
  ["nv-5", "National Values", "Family", "A family of a father, a mother and their children only is called", ["an extended family", "a polygamous family", "a nuclear family", "a clan"], 2, "A nuclear family is the parents and their children."],
  ["nv-6", "National Values", "Honesty", "Bola finds a wallet in class and hands it to the teacher. Which value does this show?", ["Patriotism", "Courage", "Tolerance", "Honesty"], 3, "Returning what isn't yours is honesty."],
  ["nv-7", "National Values", "Human rights", "Which of these is a fundamental human right?", ["The right to life", "The right to free cars", "The right to disobey the law", "The right to other people's property"], 0, "The right to life is protected by the Nigerian constitution."],
  ["nv-8", "National Values", "Elections", "Which body conducts federal elections in Nigeria?", ["NAFDAC", "INEC", "EFCC", "NDLEA"], 1, "INEC is the Independent National Electoral Commission."],
  ["nv-9", "National Values", "Drug control", "Which agency fights the trade in illegal drugs in Nigeria?", ["INEC", "FRSC", "NDLEA", "NIMC"], 2, "NDLEA is the National Drug Law Enforcement Agency."],
  ["nv-10", "National Values", "Peaceful living", "What is the best way to settle a quarrel between two classmates?", ["Fighting", "Spreading rumours", "Ignoring each other for ever", "Talking it over with someone fair to help"], 3, "Dialogue, with a fair person to guide it, settles a quarrel without harm."],

  ["pv-1", "Prevocational Studies", "Crops", "Which of these is a root or tuber crop?", ["Cassava", "Maize", "Cowpea", "Millet"], 0, "Cassava is grown for its swollen roots. Maize and millet are cereals, and cowpea is a legume."],
  ["pv-2", "Prevocational Studies", "Farm animals", "Which of these animals is a ruminant?", ["Pig", "Goat", "Rabbit", "Chicken"], 1, "A goat has a stomach with four parts and chews the cud."],
  ["pv-3", "Prevocational Studies", "Farm tools", "Which tool is used for making ridges on a small farm?", ["Cutlass", "Watering can", "Hoe", "Sickle"], 2, "A hoe is used for making ridges and heaps, and for weeding."],
  ["pv-4", "Prevocational Studies", "Soil", "Which soil holds the most water?", ["Sandy soil", "Loamy soil", "Gravel", "Clay soil"], 3, "Clay has very tiny particles and spaces, so it holds water most."],
  ["pv-5", "Prevocational Studies", "Nutrition", "Which food is a rich source of protein?", ["Beans", "Yam", "Garri", "Sugar"], 0, "Beans supply protein. Yam, garri and sugar mainly supply energy."],
  ["pv-6", "Prevocational Studies", "Nutrition", "Lack of which nutrient causes kwashiorkor in children?", ["Fat", "Protein", "Water", "Sugar"], 1, "Kwashiorkor is caused by too little protein in a child's food."],
  ["pv-7", "Prevocational Studies", "Food hygiene", "What should you do before handling food?", ["Dry your hair", "Taste the food", "Wash your hands with soap", "Open the windows"], 2, "Washing hands with soap removes germs that could get into the food."],
  ["pv-8", "Prevocational Studies", "Clothing care", "Why do we sort clothes before washing?", ["To make them heavier", "To shrink them", "To use more soap", "To stop colours running onto others"], 3, "Sorting by colour and fabric stops dyes staining other clothes."],
  ["pv-9", "Prevocational Studies", "Food preservation", "Which method preserves fish by removing water from it?", ["Drying", "Boiling", "Soaking", "Slicing"], 0, "Germs need water to grow, so drying helps fish to keep."],
  ["pv-10", "Prevocational Studies", "Animal health", "What is keeping a sick animal away from healthy ones called?", ["Vaccination", "Isolation", "Castration", "Dehorning"], 1, "Isolation stops a disease spreading through the herd."],

  ["bus-1", "Business Studies", "Commerce", "Who buys in bulk from the producer and sells to retailers?", ["Consumer", "Hawker", "Wholesaler", "Banker"], 2, "The wholesaler stands between the producer and the retailer."],
  ["bus-2", "Business Studies", "Office practice", "Which office worker usually receives visitors?", ["Cleaner", "Driver", "Cashier", "Receptionist"], 3, "The receptionist welcomes visitors and directs them."],
  ["bus-3", "Business Studies", "Book-keeping", "In double entry, every debit entry must have a matching", ["credit entry", "receipt", "invoice", "balance"], 0, "Double entry records each transaction twice: once as a debit and once as a credit."],
  ["bus-4", "Business Studies", "Cash book", "A trader has ₦5,000, receives ₦3,000 and pays out ₦2,500. How much cash is left?", ["₦500", "₦5,500", "₦8,000", "₦10,500"], 1, "5,000 + 3,000 − 2,500 = ₦5,500."],
  ["bus-5", "Business Studies", "Production", "Which of these is a factor of production?", ["Price", "Profit", "Labour", "Tax"], 2, "The factors of production are land, labour, capital and the entrepreneur."],
  ["bus-6", "Business Studies", "Profit", "Goods bought for ₦4,000 are sold for ₦5,000. What is the profit?", ["₦500", "₦1,000", "₦4,000", "₦9,000"], 1, "Profit = selling price − cost price = 5,000 − 4,000 = ₦1,000."],
  ["bus-7", "Business Studies", "Consumer protection", "Which agency checks the safety of packaged food and drugs in Nigeria?", ["FRSC", "INEC", "NIMASA", "NAFDAC"], 3, "NAFDAC is the National Agency for Food and Drug Administration and Control."],
  ["bus-8", "Business Studies", "Source documents", "Which document shows that money has been paid?", ["Receipt", "Catalogue", "Quotation", "Order form"], 0, "A receipt is written proof of payment."],
  ["bus-9", "Business Studies", "Keyboarding", "On a standard keyboard, on which keys do the left-hand fingers rest?", ["Q W E R", "A S D F", "Z X C V", "J K L ;"], 1, "A S D F are the left-hand home keys. J K L ; are for the right hand."],
  ["bus-10", "Business Studies", "Entrepreneurship", "What do we call a person who starts a business and takes its risks?", ["Employee", "Customer", "Entrepreneur", "Apprentice"], 2, "An entrepreneur brings the resources together and bears the risk."]
].map(([id, subject, topic, prompt, options, answer, explanation]) => ({
  id: "exam-bece-" + id, subject, topic, exams: ["BECE"], prompt, options, answer, explanation, course: ""
})));
