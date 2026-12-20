/* GradePath original JAMB-style questions, written to the 2027 JAMB syllabus objectives.
   NONE of these is an official JAMB past question; each carries the source label below and starts as
   "needs_teacher_review". Stored in the GradePath question format (options A-D, answer letter, why_wrong);
   GradePathJamb.toBank() converts them for the question bank and shuffles options so the answer is not always A. */
(function (root) {
  "use strict";
  const LABEL = "GradePath original, modelled on JAMB-style questions";

  /* The owner's hand-written chemistry set, kept exactly as supplied. */
  const chemistry = [
 {
  "id": "CHE-RATE-13.9-0001",
  "exam_style": "JAMB",
  "subject": "Chemistry",
  "topic": "Rates of Chemical Reaction",
  "subtopic": "Kinetic theory and reaction rate",
  "objective_id": "CHE-RATE-13.9",
  "pattern": "Relating particle collisions to reaction rate",
  "angle": "Explain why collisions are needed for reactions",
  "variant_group": "kinetic-theory-rate",
  "difficulty": 2,
  "type": "mcq",
  "question": "According to collision theory, why does increasing the frequency of effective collisions usually increase reaction rate?",
  "options": {
   "A": "More reactant particles change into products per unit time.",
   "B": "All collisions become ineffective.",
   "C": "The particles stop moving.",
   "D": "The reactants gain new atomic numbers."
  },
  "answer": "A",
  "solution": "A reaction occurs when particles collide effectively. More effective collisions per unit time produce more product per unit time.",
  "why_wrong": {
   "A": "Correct: reaction rate measures how quickly reactants are used or products form.",
   "B": "The question concerns effective collisions, which lead to reaction.",
   "C": "Particles continue moving and colliding.",
   "D": "Chemical reactions do not change atomic numbers."
  },
  "marking_points": [],
  "model_answer": "",
  "diagram_needed": "",
  "estimated_time_seconds": 40,
  "tags": [
   "rates",
   "kinetic-theory",
   "collision-theory"
  ],
  "source_label": "GradePath original, modelled on JAMB-style questions",
  "confidence": "high",
  "verified": true,
  "review_status": "needs_teacher_review"
 },
 {
  "id": "CHE-RATE-13.9-0002",
  "exam_style": "JAMB",
  "subject": "Chemistry",
  "topic": "Rates of Chemical Reaction",
  "subtopic": "Kinetic theory and reaction rate",
  "objective_id": "CHE-RATE-13.9",
  "pattern": "Distinguishing effective collisions from ordinary collisions",
  "angle": "Identify the requirements for a successful collision",
  "variant_group": "kinetic-theory-rate",
  "difficulty": 3,
  "type": "mcq",
  "question": "Which collision between reactant particles is most likely to produce a reaction?",
  "options": {
   "A": "One with sufficient energy and a suitable orientation",
   "B": "One with insufficient energy, regardless of orientation",
   "C": "One that occurs without the reactants touching",
   "D": "One in which the particles have no kinetic energy"
  },
  "answer": "A",
  "solution": "A successful collision generally requires enough energy to overcome the activation energy and a suitable orientation for bonds to break and form.",
  "why_wrong": {
   "A": "Correct: sufficient energy and suitable orientation favour reaction.",
   "B": "A collision below the energy requirement is unlikely to react.",
   "C": "Reactant particles must interact for a collision to occur.",
   "D": "Particles at ordinary temperatures have kinetic energy."
  },
  "marking_points": [],
  "model_answer": "",
  "diagram_needed": "",
  "estimated_time_seconds": 45,
  "tags": [
   "rates",
   "kinetic-theory",
   "effective-collision"
  ],
  "source_label": "GradePath original, modelled on JAMB-style questions",
  "confidence": "high",
  "verified": true,
  "review_status": "needs_teacher_review"
 },
 {
  "id": "CHE-RATE-13.9-0003",
  "exam_style": "JAMB",
  "subject": "Chemistry",
  "topic": "Rates of Chemical Reaction",
  "subtopic": "Kinetic theory and reaction rate",
  "objective_id": "CHE-RATE-13.9",
  "pattern": "Using kinetic theory to explain the effect of temperature",
  "angle": "Connect particle speed with collision rate",
  "variant_group": "kinetic-theory-rate",
  "difficulty": 3,
  "type": "mcq",
  "question": "When a reaction mixture is heated, particles move faster. Which consequence helps explain the increase in reaction rate?",
  "options": {
   "A": "They collide more often, and more collisions have enough energy to react.",
   "B": "They stop colliding with one another.",
   "C": "Their nuclei become larger.",
   "D": "The activation energy of every reaction becomes zero."
  },
  "answer": "A",
  "solution": "Higher temperature increases average kinetic energy. Particles move faster and a larger fraction of collisions can overcome the activation-energy barrier.",
  "why_wrong": {
   "A": "Correct: both collision frequency and the fraction of energetic collisions can increase.",
   "B": "Faster particles continue to collide.",
   "C": "Heating a mixture does not enlarge atomic nuclei.",
   "D": "Heating does not reduce activation energy to zero."
  },
  "marking_points": [],
  "model_answer": "",
  "diagram_needed": "",
  "estimated_time_seconds": 45,
  "tags": [
   "rates",
   "kinetic-theory",
   "temperature"
  ],
  "source_label": "GradePath original, modelled on JAMB-style questions",
  "confidence": "high",
  "verified": true,
  "review_status": "needs_teacher_review"
 },
 {
  "id": "CHE-RATE-13.9-0004",
  "exam_style": "JAMB",
  "subject": "Chemistry",
  "topic": "Rates of Chemical Reaction",
  "subtopic": "Kinetic theory and reaction rate",
  "objective_id": "CHE-RATE-13.9",
  "pattern": "Explaining concentration effects using kinetic theory",
  "angle": "Relate particle number per volume to collision frequency",
  "variant_group": "kinetic-theory-rate",
  "difficulty": 2,
  "type": "mcq",
  "question": "Why does increasing reactant concentration in solution often increase reaction rate?",
  "options": {
   "A": "More reactant particles occupy each unit volume, increasing collision frequency.",
   "B": "The particles become chemically different.",
   "C": "The solvent stops moving.",
   "D": "The activation energy must increase."
  },
  "answer": "A",
  "solution": "A higher concentration places more reactant particles in a given volume, so they are more likely to collide per unit time.",
  "why_wrong": {
   "A": "Correct: greater particle density generally increases collision frequency.",
   "B": "Changing concentration does not change the chemical identity of particles.",
   "C": "The solvent particles continue to move.",
   "D": "Concentration does not necessarily increase activation energy."
  },
  "marking_points": [],
  "model_answer": "",
  "diagram_needed": "",
  "estimated_time_seconds": 40,
  "tags": [
   "rates",
   "kinetic-theory",
   "concentration"
  ],
  "source_label": "GradePath original, modelled on JAMB-style questions",
  "confidence": "high",
  "verified": true,
  "review_status": "needs_teacher_review"
 },
 {
  "id": "CHE-RATE-13.9-0005",
  "exam_style": "JAMB",
  "subject": "Chemistry",
  "topic": "Rates of Chemical Reaction",
  "subtopic": "Kinetic theory and reaction rate",
  "objective_id": "CHE-RATE-13.9",
  "pattern": "Relating gas pressure to collision theory",
  "angle": "Explain rate change when gaseous reactants are compressed",
  "variant_group": "kinetic-theory-rate",
  "difficulty": 3,
  "type": "mcq",
  "question": "At constant temperature, compressing reacting gases into a smaller volume usually increases their reaction rate because",
  "options": {
   "A": "the particles are closer together and collide more often",
   "B": "the particles lose all their kinetic energy",
   "C": "the gas particles become liquid reactants immediately",
   "D": "the reaction no longer needs collisions"
  },
  "answer": "A",
  "solution": "Compression increases the number of gas particles per unit volume. At constant temperature, this increases collision frequency.",
  "why_wrong": {
   "A": "Correct: closer particles collide more frequently.",
   "B": "At constant temperature, their average kinetic energy does not fall to zero.",
   "C": "Compression does not necessarily liquefy the gases.",
   "D": "Reactions still require effective collisions."
  },
  "marking_points": [],
  "model_answer": "",
  "diagram_needed": "",
  "estimated_time_seconds": 40,
  "tags": [
   "rates",
   "kinetic-theory",
   "gas-pressure"
  ],
  "source_label": "GradePath original, modelled on JAMB-style questions",
  "confidence": "high",
  "verified": true,
  "review_status": "needs_teacher_review"
 },
 {
  "id": "CHE-RATE-13.10-0001",
  "exam_style": "JAMB",
  "subject": "Chemistry",
  "topic": "Rates of Chemical Reaction",
  "subtopic": "Significance of activation energy",
  "objective_id": "CHE-RATE-13.10",
  "pattern": "Explaining activation energy as a reaction barrier",
  "angle": "Define the minimum energy required for reaction",
  "variant_group": "activation-energy-significance",
  "difficulty": 2,
  "type": "mcq",
  "question": "What does activation energy represent in a chemical reaction?",
  "options": {
   "A": "The minimum energy particles need for a successful reaction",
   "B": "The total mass of the products",
   "C": "The heat released after every collision",
   "D": "The energy stored only in the catalyst"
  },
  "answer": "A",
  "solution": "Activation energy is the minimum energy that reacting particles must have for a collision to lead to reaction.",
  "why_wrong": {
   "A": "Correct: it is the energy barrier for successful reaction.",
   "B": "Activation energy is not a measure of product mass.",
   "C": "Not every collision releases heat or causes reaction.",
   "D": "Activation energy is a property of the reaction pathway, not energy stored only in a catalyst."
  },
  "marking_points": [],
  "model_answer": "",
  "diagram_needed": "",
  "estimated_time_seconds": 35,
  "tags": [
   "rates",
   "activation-energy",
   "definition"
  ],
  "source_label": "GradePath original, modelled on JAMB-style questions",
  "confidence": "high",
  "verified": true,
  "review_status": "needs_teacher_review"
 },
 {
  "id": "CHE-RATE-13.10-0002",
  "exam_style": "JAMB",
  "subject": "Chemistry",
  "topic": "Rates of Chemical Reaction",
  "subtopic": "Significance of activation energy",
  "objective_id": "CHE-RATE-13.10",
  "pattern": "Relating activation energy to reaction rate",
  "angle": "Compare reactions with different activation energies",
  "variant_group": "activation-energy-significance",
  "difficulty": 3,
  "type": "mcq",
  "question": "At the same temperature, two reactions have similar reactant concentrations, but reaction P has a lower activation energy. Which is generally expected?",
  "options": {
   "A": "P has a larger fraction of particles able to react.",
   "B": "P must have a higher activation energy.",
   "C": "P cannot occur because its barrier is lower.",
   "D": "The particles in P have no kinetic energy."
  },
  "answer": "A",
  "solution": "At the same temperature, more particles have energy at or above a lower activation-energy threshold, so reaction P is generally faster.",
  "why_wrong": {
   "A": "Correct: a lower energy barrier allows more particles to react.",
   "B": "The question states that P has lower activation energy.",
   "C": "A lower barrier makes reaction more accessible, not impossible.",
   "D": "Particles at the stated temperature have kinetic energy."
  },
  "marking_points": [],
  "model_answer": "",
  "diagram_needed": "Energy distribution curve with two activation-energy thresholds; the lower threshold has a larger area to its right.",
  "estimated_time_seconds": 45,
  "tags": [
   "rates",
   "activation-energy",
   "energy-distribution"
  ],
  "source_label": "GradePath original, modelled on JAMB-style questions",
  "confidence": "high",
  "verified": true,
  "review_status": "needs_teacher_review"
 },
 {
  "id": "CHE-RATE-13.10-0003",
  "exam_style": "JAMB",
  "subject": "Chemistry",
  "topic": "Rates of Chemical Reaction",
  "subtopic": "Significance of activation energy",
  "objective_id": "CHE-RATE-13.10",
  "pattern": "Explaining a catalyst's effect on activation energy",
  "angle": "Relate a catalyst to the energy barrier",
  "variant_group": "activation-energy-significance",
  "difficulty": 2,
  "type": "mcq",
  "question": "A catalyst speeds up a reaction mainly because it",
  "options": {
   "A": "provides a pathway with lower activation energy",
   "B": "increases the activation energy",
   "C": "raises the temperature permanently",
   "D": "changes the products into reactants"
  },
  "answer": "A",
  "solution": "A catalyst provides an alternative reaction pathway with lower activation energy, so more collisions can be successful.",
  "why_wrong": {
   "A": "Correct: lowering the barrier increases the fraction of successful collisions.",
   "B": "Increasing the activation energy would generally slow the reaction.",
   "C": "A catalyst does not work by permanently heating the reaction mixture.",
   "D": "A catalyst does not change the identities of the reaction products."
  },
  "marking_points": [],
  "model_answer": "",
  "diagram_needed": "Two reaction energy profiles with the catalysed pathway showing a lower activation-energy peak.",
  "estimated_time_seconds": 40,
  "tags": [
   "rates",
   "activation-energy",
   "catalyst"
  ],
  "source_label": "GradePath original, modelled on JAMB-style questions",
  "confidence": "high",
  "verified": true,
  "review_status": "needs_teacher_review"
 },
 {
  "id": "CHE-RATE-13.10-0004",
  "exam_style": "JAMB",
  "subject": "Chemistry",
  "topic": "Rates of Chemical Reaction",
  "subtopic": "Significance of activation energy",
  "objective_id": "CHE-RATE-13.10",
  "pattern": "Interpreting activation energy in the collision model",
  "angle": "Explain why low-energy collisions do not react",
  "variant_group": "activation-energy-significance",
  "difficulty": 3,
  "type": "mcq",
  "question": "Most collisions between reactant particles do not form products when the particles have less energy than the activation energy because",
  "options": {
   "A": "they cannot overcome the energy barrier for reaction",
   "B": "they have already become products",
   "C": "they are no longer moving",
   "D": "the activation energy is the mass of the reactants"
  },
  "answer": "A",
  "solution": "Particles need enough energy to reach the activated state and allow bonds to break and form. Below the activation energy, the collision is usually unsuccessful.",
  "why_wrong": {
   "A": "Correct: insufficient energy prevents the collision from overcoming the reaction barrier.",
   "B": "A collision does not automatically mean products have formed.",
   "C": "Particles still move even when their collision is unsuccessful.",
   "D": "Activation energy is energy, not mass."
  },
  "marking_points": [],
  "model_answer": "",
  "diagram_needed": "",
  "estimated_time_seconds": 45,
  "tags": [
   "rates",
   "activation-energy",
   "collision-theory"
  ],
  "source_label": "GradePath original, modelled on JAMB-style questions",
  "confidence": "high",
  "verified": true,
  "review_status": "needs_teacher_review"
 },
 {
  "id": "CHE-RATE-13.10-0005",
  "exam_style": "JAMB",
  "subject": "Chemistry",
  "topic": "Rates of Chemical Reaction",
  "subtopic": "Significance of activation energy",
  "objective_id": "CHE-RATE-13.10",
  "pattern": "Relating light energy to activation of a photochemical reaction",
  "angle": "Explain the role of light in halogenation",
  "variant_group": "activation-energy-significance",
  "difficulty": 3,
  "type": "mcq",
  "question": "Light can initiate some reactions between halogens and alkanes because it supplies energy that helps",
  "options": {
   "A": "form reactive particles by overcoming an energy barrier",
   "B": "remove all atoms from the reactants",
   "C": "make the activation energy infinite",
   "D": "stop collisions between molecules"
  },
  "answer": "A",
  "solution": "Light energy can initiate photochemical reactions by helping create reactive species, such as radicals, that can begin the reaction pathway.",
  "why_wrong": {
   "A": "Correct: light can supply energy for initiation of the reaction.",
   "B": "Light does not remove all atoms from reactants.",
   "C": "Increasing activation energy would not initiate the reaction.",
   "D": "Light does not stop molecules from colliding."
  },
  "marking_points": [],
  "model_answer": "",
  "diagram_needed": "",
  "estimated_time_seconds": 45,
  "tags": [
   "rates",
   "activation-energy",
   "photochemical-reaction"
  ],
  "source_label": "GradePath original, modelled on JAMB-style questions",
  "confidence": "medium",
  "verified": true,
  "review_status": "needs_teacher_review"
 },
 {
  "id": "CHE-RATE-13.11-0001",
  "exam_style": "JAMB",
  "subject": "Chemistry",
  "topic": "Rates of Chemical Reaction",
  "subtopic": "Activation energy from reaction profiles",
  "objective_id": "CHE-RATE-13.11",
  "pattern": "Calculating forward activation energy from an energy profile",
  "angle": "Subtract reactant energy from the peak",
  "variant_group": "activation-energy-from-curve",
  "difficulty": 3,
  "type": "mcq",
  "question": "A reaction profile shows reactants at \\(18\\ \\mathrm{kJ\\,mol^{-1}}\\) and the peak at \\(73\\ \\mathrm{kJ\\,mol^{-1}}\\). What is the forward activation energy?",
  "options": {
   "A": "\\(55\\ \\mathrm{kJ\\,mol^{-1}}\\)",
   "B": "\\(73\\ \\mathrm{kJ\\,mol^{-1}}\\)",
   "C": "\\(91\\ \\mathrm{kJ\\,mol^{-1}}\\)",
   "D": "\\(18\\ \\mathrm{kJ\\,mol^{-1}}\\)"
  },
  "answer": "A",
  "solution": "Forward activation energy is peak energy minus reactant energy: \\(73-18=55\\ \\mathrm{kJ\\,mol^{-1}}\\).",
  "why_wrong": {
   "A": "Correct: subtract the reactant level from the peak.",
   "B": "This is the peak energy, not the energy difference.",
   "C": "This adds the two energy levels.",
   "D": "This is the reactant energy level."
  },
  "marking_points": [],
  "model_answer": "",
  "diagram_needed": "Reaction profile with reactants at 18 kJ mol⁻¹ and peak at 73 kJ mol⁻¹.",
  "estimated_time_seconds": 50,
  "tags": [
   "rates",
   "activation-energy",
   "energy-profile"
  ],
  "source_label": "GradePath original, modelled on JAMB-style questions",
  "confidence": "high",
  "verified": true,
  "review_status": "needs_teacher_review"
 },
 {
  "id": "CHE-RATE-13.11-0002",
  "exam_style": "JAMB",
  "subject": "Chemistry",
  "topic": "Rates of Chemical Reaction",
  "subtopic": "Activation energy from reaction profiles",
  "objective_id": "CHE-RATE-13.11",
  "pattern": "Calculating reverse activation energy from product energy",
  "angle": "Subtract product level from the peak",
  "variant_group": "activation-energy-from-curve",
  "difficulty": 4,
  "type": "mcq",
  "question": "On an energy profile, the products are at \\(30\\ \\mathrm{kJ\\,mol^{-1}}\\) and the transition-state peak is at \\(82\\ \\mathrm{kJ\\,mol^{-1}}\\). What is the reverse activation energy?",
  "options": {
   "A": "\\(52\\ \\mathrm{kJ\\,mol^{-1}}\\)",
   "B": "\\(82\\ \\mathrm{kJ\\,mol^{-1}}\\)",
   "C": "\\(112\\ \\mathrm{kJ\\,mol^{-1}}\\)",
   "D": "\\(30\\ \\mathrm{kJ\\,mol^{-1}}\\)"
  },
  "answer": "A",
  "solution": "For the reverse reaction, activation energy is peak minus product energy: \\(82-30=52\\ \\mathrm{kJ\\,mol^{-1}}\\).",
  "why_wrong": {
   "A": "Correct: the reverse reaction starts at the product energy level.",
   "B": "This reports the peak energy without subtracting the product level.",
   "C": "This adds the product and peak energies.",
   "D": "This is the product energy, not the activation-energy difference."
  },
  "marking_points": [],
  "model_answer": "",
  "diagram_needed": "Energy profile with products at 30 kJ mol⁻¹ and peak at 82 kJ mol⁻¹.",
  "estimated_time_seconds": 50,
  "tags": [
   "rates",
   "activation-energy",
   "reverse-reaction"
  ],
  "source_label": "GradePath original, modelled on JAMB-style questions",
  "confidence": "high",
  "verified": true,
  "review_status": "needs_teacher_review"
 },
 {
  "id": "CHE-RATE-13.11-0003",
  "exam_style": "JAMB",
  "subject": "Chemistry",
  "topic": "Rates of Chemical Reaction",
  "subtopic": "Activation energy from reaction profiles",
  "objective_id": "CHE-RATE-13.11",
  "pattern": "Calculating activation energy from a graph's energy levels",
  "angle": "Read a plotted peak and reactant level",
  "variant_group": "activation-energy-from-curve",
  "difficulty": 3,
  "type": "mcq",
  "question": "A graph gives a reactant energy of \\(12\\ \\mathrm{kJ\\,mol^{-1}}\\) and an activated-complex energy of \\(67\\ \\mathrm{kJ\\,mol^{-1}}\\). Find the activation energy.",
  "options": {
   "A": "\\(55\\ \\mathrm{kJ\\,mol^{-1}}\\)",
   "B": "\\(67\\ \\mathrm{kJ\\,mol^{-1}}\\)",
   "C": "\\(79\\ \\mathrm{kJ\\,mol^{-1}}\\)",
   "D": "\\(12\\ \\mathrm{kJ\\,mol^{-1}}\\)"
  },
  "answer": "A",
  "solution": "Activation energy is the energy gap from reactants to the activated complex: \\(67-12=55\\ \\mathrm{kJ\\,mol^{-1}}\\).",
  "why_wrong": {
   "A": "Correct: this is the energy difference between the peak and reactants.",
   "B": "This is the activated-complex energy, not the gap.",
   "C": "This adds the two graph readings.",
   "D": "This is the reactant energy level."
  },
  "marking_points": [],
  "model_answer": "",
  "diagram_needed": "Reaction energy curve with reactants at 12 kJ mol⁻¹ and peak at 67 kJ mol⁻¹.",
  "estimated_time_seconds": 45,
  "tags": [
   "rates",
   "activation-energy",
   "graph-reading"
  ],
  "source_label": "GradePath original, modelled on JAMB-style questions",
  "confidence": "high",
  "verified": true,
  "review_status": "needs_teacher_review"
 },
 {
  "id": "CHE-RATE-13.11-0004",
  "exam_style": "JAMB",
  "subject": "Chemistry",
  "topic": "Rates of Chemical Reaction",
  "subtopic": "Activation energy from reaction profiles",
  "objective_id": "CHE-RATE-13.11",
  "pattern": "Comparing activation energies on catalysed and uncatalysed profiles",
  "angle": "Calculate the reduction in activation energy",
  "variant_group": "activation-energy-from-curve",
  "difficulty": 4,
  "type": "mcq",
  "question": "An energy profile gives an uncatalysed activation energy of \\(70\\ \\mathrm{kJ\\,mol^{-1}}\\) and a catalysed value of \\(42\\ \\mathrm{kJ\\,mol^{-1}}\\). By how much does the catalyst lower the activation energy?",
  "options": {
   "A": "\\(28\\ \\mathrm{kJ\\,mol^{-1}}\\)",
   "B": "\\(42\\ \\mathrm{kJ\\,mol^{-1}}\\)",
   "C": "\\(70\\ \\mathrm{kJ\\,mol^{-1}}\\)",
   "D": "\\(112\\ \\mathrm{kJ\\,mol^{-1}}\\)"
  },
  "answer": "A",
  "solution": "The reduction is the difference between the two activation energies: \\(70-42=28\\ \\mathrm{kJ\\,mol^{-1}}\\).",
  "why_wrong": {
   "A": "Correct: subtract the catalysed value from the uncatalysed value.",
   "B": "This is the catalysed activation energy, not the reduction.",
   "C": "This is the uncatalysed activation energy.",
   "D": "This adds the two activation energies."
  },
  "marking_points": [],
  "model_answer": "",
  "diagram_needed": "Reaction profiles showing activation energies of 70 kJ mol⁻¹ without catalyst and 42 kJ mol⁻¹ with catalyst.",
  "estimated_time_seconds": 50,
  "tags": [
   "rates",
   "activation-energy",
   "catalyst",
   "calculation"
  ],
  "source_label": "GradePath original, modelled on JAMB-style questions",
  "confidence": "high",
  "verified": true,
  "review_status": "needs_teacher_review"
 },
 {
  "id": "CHE-RATE-13.11-0005",
  "exam_style": "JAMB",
  "subject": "Chemistry",
  "topic": "Rates of Chemical Reaction",
  "subtopic": "Activation energy from reaction profiles",
  "objective_id": "CHE-RATE-13.11",
  "pattern": "Deducing activation energy from an energy profile",
  "angle": "Find Ea when the reactant and peak energy are given",
  "variant_group": "activation-energy-from-curve",
  "difficulty": 3,
  "type": "mcq",
  "question": "A reaction-coordinate graph has reactants at \\(35\\ \\mathrm{kJ\\,mol^{-1}}\\) and a peak at \\(90\\ \\mathrm{kJ\\,mol^{-1}}\\). What is \\(E_a\\) for the forward reaction?",
  "options": {
   "A": "\\(55\\ \\mathrm{kJ\\,mol^{-1}}\\)",
   "B": "\\(90\\ \\mathrm{kJ\\,mol^{-1}}\\)",
   "C": "\\(125\\ \\mathrm{kJ\\,mol^{-1}}\\)",
   "D": "\\(35\\ \\mathrm{kJ\\,mol^{-1}}\\)"
  },
  "answer": "A",
  "solution": "The forward activation energy is the peak energy minus the reactant energy: \\(90-35=55\\ \\mathrm{kJ\\,mol^{-1}}\\).",
  "why_wrong": {
   "A": "Correct: subtracting gives the energy barrier from reactants to the peak.",
   "B": "This gives the peak energy, not the difference.",
   "C": "This adds the energy levels.",
   "D": "This is the reactant energy level, not \\(E_a\\)."
  },
  "marking_points": [],
  "model_answer": "",
  "diagram_needed": "Reaction-coordinate curve with reactants at 35 kJ mol⁻¹ and peak at 90 kJ mol⁻¹.",
  "estimated_time_seconds": 45,
  "tags": [
   "rates",
   "activation-energy",
   "reaction-profile"
  ],
  "source_label": "GradePath original, modelled on JAMB-style questions",
  "confidence": "high",
  "verified": true,
  "review_status": "needs_teacher_review"
 }
];

  /* Compact rows: [objective code, syllabus topic, subtopic, difficulty 1-5, question, [correct, wrong, wrong, wrong], solution].
     The objective code is the subject prefix plus the syllabus section/topic number it tests. */
  const sets = {
    Mathematics: ["MTH", [
      ["I.1", "Number bases", "Converting from base two", 2, "Convert 101101₂ to a base ten number.", ["45", "43", "47", "90"], "101101₂ = 32 + 8 + 4 + 1 = 45."],
      ["I.3", "Indices, logarithms and surds", "Logarithms of powers of ten", 2, "Evaluate log₁₀ 0.001.", ["−3", "3", "−2", "0.3"], "0.001 = 10⁻³, so log₁₀ 0.001 = −3."],
      ["I.3", "Indices, logarithms and surds", "Simplifying surds", 3, "Simplify √50 − √18.", ["2√2", "√32", "4√2", "8√2"], "√50 = 5√2 and √18 = 3√2, so the difference is 2√2."],
      ["I.4", "Sets", "Union of two sets", 2, "n(A) = 25, n(B) = 18 and n(A ∩ B) = 7. Find n(A ∪ B).", ["36", "43", "50", "29"], "n(A ∪ B) = n(A) + n(B) − n(A ∩ B) = 25 + 18 − 7 = 36."],
      ["II.2", "Variation", "Direct variation with a square", 3, "y varies directly as x². If y = 12 when x = 2, find y when x = 5.", ["75", "30", "60", "150"], "y = kx², so 12 = 4k and k = 3. Then y = 3 × 25 = 75."],
      ["II.4", "Progression", "nth term of an arithmetic progression", 2, "Find the 20th term of the arithmetic progression 3, 7, 11, …", ["79", "83", "80", "76"], "a = 3 and d = 4, so T₂₀ = 3 + 19 × 4 = 79."],
      ["II.6", "Matrices and determinants", "Determinant of a 2 × 2 matrix", 2, "Find the determinant of the matrix with rows (2, 3) and (1, 4).", ["5", "11", "8", "−5"], "Determinant = 2 × 4 − 3 × 1 = 5."],
      ["III.5", "Trigonometry", "Special angles", 1, "What is the value of sin 30°?", ["1/2", "√3/2", "1", "√2/2"], "sin 30° = 1/2 (from the 30°-60°-90° triangle)."],
      ["IV.1", "Differentiation", "Gradient of a curve", 3, "Find the gradient of the curve y = 3x² − 5x at x = 2.", ["7", "2", "12", "1"], "dy/dx = 6x − 5, which is 7 at x = 2."],
      ["IV.3", "Integration", "Definite integrals", 3, "Evaluate the integral of 4x³ from x = 0 to x = 2.", ["16", "32", "8", "64"], "The integral of 4x³ is x⁴; 2⁴ − 0⁴ = 16."],
      ["V.2", "Measures of location", "Mean of ungrouped data", 1, "Find the mean of 4, 7, 7, 9 and 13.", ["8", "7", "9", "40"], "Sum = 40 and there are 5 numbers, so the mean is 8."],
      ["V.4", "Permutation and combination", "Arranging distinct letters", 3, "In how many ways can the letters of the word LAGOS be arranged?", ["120", "24", "60", "25"], "LAGOS has 5 different letters, so 5! = 120 arrangements."]
    ]],
    Physics: ["PHY", [
      ["1", "Measurements and units", "Derived SI units", 1, "The newton, the SI unit of force, is equivalent to", ["kg m s⁻²", "kg m s⁻¹", "kg m² s⁻²", "kg s⁻²"], "F = ma, so 1 N = 1 kg × 1 m s⁻² = 1 kg m s⁻²."],
      ["3", "Motion", "Equations of uniformly accelerated motion", 2, "A car starts from rest and accelerates uniformly at 2 m s⁻² for 5 s. What is its final velocity?", ["10 m s⁻¹", "2.5 m s⁻¹", "7 m s⁻¹", "25 m s⁻¹"], "v = u + at = 0 + 2 × 5 = 10 m s⁻¹."],
      ["3", "Motion", "Distance from a velocity-time graph", 3, "A body accelerates uniformly from rest to 10 m s⁻¹ in 5 s. How far does it travel in that time?", ["25 m", "50 m", "10 m", "2 m"], "Distance = area under the velocity-time graph = ½ × 5 × 10 = 25 m."],
      ["9", "Elasticity", "Hooke's law", 2, "A spring of force constant 200 N m⁻¹ is stretched by 0.05 m within its elastic limit. What force is applied?", ["10 N", "4000 N", "40 N", "0.00025 N"], "F = ke = 200 × 0.05 = 10 N."],
      ["11", "Liquids at rest", "Pressure in a liquid", 3, "Find the pressure due to water at a depth of 5 m. (Density of water = 1000 kg m⁻³, g = 10 m s⁻²)", ["5.0 × 10⁴ Pa", "5.0 × 10³ Pa", "2.0 × 10³ Pa", "5.0 × 10⁵ Pa"], "P = ρgh = 1000 × 10 × 5 = 5.0 × 10⁴ Pa."],
      ["14", "Gas laws", "Boyle's law", 3, "A gas occupies 6 L at 100 kPa. At constant temperature, it is compressed to 2 L. What is its new pressure?", ["300 kPa", "33.3 kPa", "200 kPa", "600 kPa"], "P₁V₁ = P₂V₂, so P₂ = 100 × 6 ÷ 2 = 300 kPa."],
      ["15", "Quantity of heat", "Specific heat capacity", 3, "How much heat raises the temperature of 2 kg of water by 10 °C? (c = 4200 J kg⁻¹ K⁻¹)", ["84 000 J", "8400 J", "42 000 J", "840 J"], "Q = mcΔθ = 2 × 4200 × 10 = 84 000 J."],
      ["20", "Waves", "Wave equation", 2, "A wave has a frequency of 50 Hz and a wavelength of 4 m. What is its speed?", ["200 m s⁻¹", "12.5 m s⁻¹", "54 m s⁻¹", "0.08 m s⁻¹"], "v = fλ = 50 × 4 = 200 m s⁻¹."],
      ["24", "Reflection of light", "Images in a plane mirror", 1, "Which describes the image formed by a plane mirror?", ["Virtual, upright and laterally inverted", "Real, inverted and magnified", "Real, upright and diminished", "Virtual, inverted and magnified"], "A plane mirror forms a virtual, upright, same-size, laterally inverted image."],
      ["CE", "Current electricity", "Ohm's law", 1, "A 12 V supply is connected across a 4 Ω resistor. What current flows?", ["3 A", "48 A", "0.33 A", "16 A"], "I = V ÷ R = 12 ÷ 4 = 3 A."]
    ]],
    "Principles of Accounts": ["ACC", [
      ["2", "Principles of double entry", "The dual aspect", 1, "The double-entry principle states that every transaction", ["has a debit entry and an equal credit entry", "is recorded only in the cash book", "must increase capital", "is entered twice on the debit side"], "Each transaction affects two accounts: one is debited and another is credited with the same amount."],
      ["2", "Principles of double entry", "Credit purchases", 2, "Goods bought on credit from Bola are recorded by", ["debiting purchases and crediting Bola", "debiting Bola and crediting purchases", "debiting cash and crediting purchases", "debiting purchases and crediting cash"], "Purchases increase (debit) and Bola becomes a creditor (credit)."],
      ["2", "Principles of double entry", "The accounting equation", 2, "A business has assets of ₦50,000 and liabilities of ₦20,000. What is its capital?", ["₦30,000", "₦70,000", "₦20,000", "₦50,000"], "Assets = Capital + Liabilities, so Capital = 50,000 − 20,000 = ₦30,000."],
      ["5", "Bank transactions and reconciliation", "Unpresented cheques", 2, "Cheques issued by a business but not yet presented to the bank for payment are called", ["unpresented cheques", "dishonoured cheques", "uncredited cheques", "standing orders"], "They are in the cash book but not yet on the bank statement, so they appear in the bank reconciliation."],
      ["6", "Final accounts of a sole trader", "Gross profit", 3, "Sales ₦80,000; opening stock ₦10,000; purchases ₦50,000; closing stock ₦12,000. Find the gross profit.", ["₦32,000", "₦30,000", "₦20,000", "₦48,000"], "Cost of sales = 10,000 + 50,000 − 12,000 = 48,000. Gross profit = 80,000 − 48,000 = ₦32,000."],
      ["6", "Final accounts of a sole trader", "Straight-line depreciation", 3, "A machine costs ₦100,000, has a residual value of ₦10,000 and a useful life of 5 years. What is the annual straight-line depreciation?", ["₦18,000", "₦20,000", "₦22,000", "₦10,000"], "(100,000 − 10,000) ÷ 5 = ₦18,000 a year."],
      ["7", "Stock valuation", "FIFO", 2, "Under the FIFO method, goods issued are priced at", ["the cost of the earliest purchases still in stock", "the cost of the latest purchases", "the average cost of all purchases", "their selling price"], "First in, first out assumes the oldest stock is issued first."],
      ["10", "Manufacturing accounts", "Prime cost", 2, "Direct materials ₦40,000, direct labour ₦25,000 and direct expenses ₦5,000. What is the prime cost?", ["₦70,000", "₦65,000", "₦45,000", "₦30,000"], "Prime cost = direct materials + direct labour + direct expenses = ₦70,000."],
      ["11", "Not-for-profit organisations", "Income and expenditure account", 1, "In a club's income and expenditure account, an excess of income over expenditure is called a", ["surplus", "net profit", "gross profit", "deficit"], "Not-for-profit organisations report a surplus rather than a profit."],
      ["15", "Partnership accounts", "Absence of a partnership agreement", 2, "Where partners have no agreement on sharing profits, profits are shared", ["equally", "in the ratio of capital", "according to hours worked", "in the ratio of drawings"], "Without an agreement, partnership law applies: profits and losses are shared equally."]
    ]],
    "Islamic Studies": ["ISL", [
      ["1", "Revelation of the Glorious Qur'an", "The first revelation", 2, "The first verses revealed to Prophet Muhammad (SAW) are found in Sūrat", ["al-'Alaq", "al-Fātiḥah", "al-Baqarah", "al-Ikhlāṣ"], "The first revelation, in the cave of Ḥirā', was Sūrat al-'Alaq 96:1-5."],
      ["1", "Revelation of the Glorious Qur'an", "Compilation of the Qur'an", 3, "The Qur'an was first compiled into a single collection during the caliphate of", ["Abu Bakr", "Umar", "Ali", "Mu'awiyah"], "After many memorisers died at Yamamah, Abu Bakr ordered the compilation; Uthman later standardised the copies."],
      ["10", "Ibadat and their types", "Pillars of Islam", 1, "How many pillars of Islam are there?", ["Five", "Six", "Four", "Seven"], "Shahādah, Ṣalāh, Zakāh, Ṣawm and Ḥajj are the five pillars."],
      ["10", "Ibadat and their types", "Rate of Zakāh", 2, "The rate of Zakāh on savings held for a full lunar year above the niṣāb is", ["2.5%", "5%", "10%", "20%"], "Zakāh on money and trade goods is one-fortieth, which is 2.5%."],
      ["9", "Articles of faith", "Belief in the Books", 2, "The Book revealed to Prophet Musa (AS) is the", ["Tawrāt", "Injīl", "Zabūr", "Ṣuḥuf"], "The Tawrāt was revealed to Musa; the Zabūr to Dawūd and the Injīl to 'Isa."],
      ["16", "The life of Prophet Muhammad (SAW)", "The Hijrah", 2, "The Hijrah of the Prophet from Makkah to Madinah took place in", ["622 CE", "570 CE", "610 CE", "632 CE"], "The Hijrah in 622 CE marks the start of the Islamic calendar."],
      ["16", "The life of Prophet Muhammad (SAW)", "Battles of the early Muslims", 3, "The first major battle between the Muslims and the Quraysh was the Battle of", ["Badr", "Uhud", "Khandaq", "Hunayn"], "Badr was fought in 2 AH (624 CE); Uhud followed in 3 AH."],
      ["17", "The Rightly Guided Caliphs", "Succession", 1, "Who was the first of the Rightly Guided Caliphs?", ["Abu Bakr", "Umar ibn al-Khattab", "Uthman ibn Affan", "Ali ibn Abi Talib"], "Abu Bakr succeeded the Prophet in 632 CE."]
    ]],
    "Physical and Health Education": ["PHE", [
      ["B.2", "Skeletal system", "Bones of the body", 1, "The longest bone in the human body is the", ["femur", "tibia", "humerus", "radius"], "The femur (thigh bone) is the longest and strongest bone."],
      ["B.5", "Circulatory system", "Blood vessels", 1, "Blood vessels that carry blood away from the heart are", ["arteries", "veins", "capillaries", "venules"], "Arteries carry blood away from the heart; veins return it."],
      ["B.6", "Respiratory system", "Gaseous exchange", 2, "Gaseous exchange in the lungs takes place in the", ["alveoli", "trachea", "bronchi", "larynx"], "Oxygen and carbon dioxide diffuse across the thin walls of the alveoli."],
      ["C.1", "Athletics", "Road events", 2, "The standard marathon race distance is", ["42.195 km", "21.0975 km", "10 km", "50 km"], "The marathon is 42.195 km; 21.0975 km is a half marathon."],
      ["C.2", "Ball games", "Basketball team", 1, "How many players from one team are on a basketball court during play?", ["Five", "Six", "Seven", "Eleven"], "Each basketball team has five players on court."],
      ["C.3", "Racket games", "Badminton equipment", 1, "The object hit back and forth in badminton is called the", ["shuttlecock", "puck", "ball", "bail"], "Badminton is played with a shuttlecock."],
      ["D.2", "Nutrition", "Deficiency diseases", 2, "Scurvy is caused by a lack of", ["vitamin C", "vitamin A", "vitamin D", "iron"], "Vitamin C is needed for healthy gums and connective tissue."],
      ["E.1", "Physical fitness", "Components of fitness", 2, "The ability of the heart and lungs to supply oxygen during long exercise is called", ["cardiovascular endurance", "flexibility", "agility", "power"], "Cardiovascular (cardiorespiratory) endurance is sustained aerobic capacity."]
    ]],
    Music: ["MUS", [
      ["A.4", "Key signatures and scales", "Major keys", 1, "The key signature of G major has", ["one sharp: F♯", "one flat: B♭", "two sharps: F♯ and C♯", "no sharps or flats"], "G major has one sharp, F♯."],
      ["A.2", "Notes and rests", "Note values", 1, "In 4/4 time, a crotchet is worth", ["one beat", "two beats", "half a beat", "four beats"], "The lower 4 means the crotchet is the beat."],
      ["A.2", "Notes and rests", "Dotted notes", 2, "If a crotchet is one beat, a dotted minim lasts", ["three beats", "two beats", "one and a half beats", "four beats"], "A minim is 2 beats; the dot adds half its value, making 3."],
      ["A.6", "Intervals", "Naming intervals", 2, "The interval from C up to G is a", ["perfect fifth", "major third", "perfect fourth", "major sixth"], "C-D-E-F-G spans five letter names and is a perfect fifth."],
      ["B.1", "Triads", "Primary triads", 2, "The tonic triad of C major consists of the notes", ["C, E and G", "C, F and A", "D, F and A", "C, E♭ and G"], "The tonic triad uses scale degrees 1, 3 and 5: C, E and G."],
      ["B.4", "Cadences", "Perfect cadence", 2, "A perfect cadence moves from chord", ["V to I", "IV to I", "I to V", "V to VI"], "The dominant to tonic (V-I) is the perfect cadence; IV-I is plagal."],
      ["A.3", "Time signature", "Simple and compound time", 3, "Which time signature is compound duple?", ["6/8", "2/4", "3/4", "9/8"], "6/8 has two dotted-crotchet beats per bar; 9/8 is compound triple."],
      ["A.1", "The staff", "Clefs", 1, "The treble clef is also called the", ["G clef", "F clef", "C clef", "alto clef"], "It curls round the second line, fixing G above middle C."]
    ]],
    "Literature in English": ["LIT", [
      ["4", "General literary terms", "Sound devices", 1, "The repetition of initial consonant sounds in nearby words is called", ["alliteration", "assonance", "onomatopoeia", "rhyme"], "Alliteration repeats initial consonants, e.g. 'big brown bags'."],
      ["4", "General literary terms", "Sound devices", 1, "Words such as 'buzz' and 'sizzle', which imitate sounds, are examples of", ["onomatopoeia", "hyperbole", "irony", "metonymy"], "Onomatopoeia imitates the sound it describes."],
      ["1", "Drama", "Dramatic techniques", 2, "A speech in which a character alone on stage reveals their thoughts is a", ["soliloquy", "dialogue", "aside", "prologue"], "In a soliloquy the character speaks alone; an aside is a brief remark while others are present."],
      ["1", "Drama", "Tragedy", 3, "The tragic flaw that leads to a hero's downfall is called", ["hamartia", "catharsis", "hubris", "peripeteia"], "Hamartia is the error or flaw; hubris is a type of pride that can be one; catharsis is the audience's release."],
      ["1", "Drama", "Irony", 3, "When the audience knows something a character does not, the device is", ["dramatic irony", "verbal irony", "satire", "paradox"], "Dramatic irony depends on the audience knowing more than the character."],
      ["3", "Poetry", "Forms", 2, "A sonnet has", ["fourteen lines", "twelve lines", "sixteen lines", "nineteen lines"], "A sonnet has 14 lines; a villanelle has 19."],
      ["3", "Poetry", "Metre", 3, "A line of five iambic feet is called", ["iambic pentameter", "iambic tetrameter", "trochaic pentameter", "free verse"], "Penta = five; an iamb is an unstressed then a stressed syllable."],
      ["2", "Prose", "Narrative point of view", 2, "A story told by a narrator who uses 'I' is written in the", ["first person", "second person", "third person omniscient", "third person limited"], "First-person narration uses 'I' or 'we'."]
    ]],
    Biology: ["BIO", [
      ["CELL", "Cell structure", "Organelles", 1, "Which organelle releases energy through aerobic respiration?", ["Mitochondrion", "Ribosome", "Nucleus", "Golgi body"], "Mitochondria are the site of aerobic respiration."],
      ["NUTR", "Nutrition in plants", "Photosynthesis", 1, "The raw materials for photosynthesis are", ["carbon dioxide and water", "oxygen and glucose", "oxygen and water", "glucose and carbon dioxide"], "6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂ in the presence of light and chlorophyll."],
      ["TRANS", "Transport in plants", "Vascular tissue", 1, "Water and mineral salts are carried up a plant in the", ["xylem", "phloem", "cambium", "cortex"], "Xylem carries water and minerals; phloem carries food."],
      ["GEN", "Genetics", "Monohybrid cross", 3, "Two heterozygous tall plants (Tt × Tt) are crossed. What is the expected ratio of tall to short offspring?", ["3 : 1", "1 : 1", "1 : 2 : 1", "all tall"], "The offspring are TT, Tt, Tt and tt; three tall to one short."],
      ["ECO", "Ecology", "Food chains", 1, "In a food chain, green plants are the", ["producers", "primary consumers", "decomposers", "secondary consumers"], "Green plants make food by photosynthesis, so they are producers."],
      ["ENZ", "Enzymes", "Effect of temperature", 2, "Most enzymes stop working at very high temperatures because they", ["are denatured", "become more active", "turn into fats", "are digested by acids"], "Heat changes the shape of the active site, so the enzyme is denatured."],
      ["DIS", "Disease and vectors", "Malaria", 2, "The vector of the malaria parasite is the", ["female Anopheles mosquito", "male Anopheles mosquito", "female Culex mosquito", "tsetse fly"], "Plasmodium is passed on by the female Anopheles mosquito."],
      ["HOR", "Hormonal coordination", "Blood sugar", 2, "Insulin, which lowers blood glucose, is produced by the", ["pancreas", "thyroid gland", "adrenal gland", "pituitary gland"], "The islets of Langerhans in the pancreas secrete insulin."]
    ]],
    Economics: ["ECO", [
      ["BASIC", "Basic concepts", "Opportunity cost", 1, "Opportunity cost is", ["the next best alternative forgone", "the money cost of a good", "the total cost of production", "the price of a free good"], "Choosing one thing means giving up the next best alternative."],
      ["DEM", "Demand", "Law of demand", 1, "Other things being equal, when the price of a good rises, the quantity demanded", ["falls", "rises", "stays the same", "becomes zero"], "The law of demand: price and quantity demanded move in opposite directions."],
      ["ELAS", "Elasticity", "Price elasticity of demand", 3, "A 10% rise in price causes a 20% fall in quantity demanded. The price elasticity of demand is", ["2 (elastic)", "0.5 (inelastic)", "1 (unitary)", "20 (perfectly elastic)"], "PED = 20% ÷ 10% = 2, which is greater than 1, so demand is elastic."],
      ["UTIL", "Theory of consumer behaviour", "Marginal utility", 2, "As a person consumes more units of a good, the extra satisfaction from each additional unit tends to", ["diminish", "increase", "remain constant", "become negative immediately"], "This is the law of diminishing marginal utility."],
      ["MKT", "Market structures", "Monopoly", 1, "A market with a single seller and no close substitutes is a", ["monopoly", "perfect competition", "oligopoly", "duopoly"], "A monopolist is the only seller of a product with no close substitute."],
      ["NI", "National income", "GDP and GNP", 3, "Gross National Product equals Gross Domestic Product plus", ["net income from abroad", "depreciation", "indirect taxes", "subsidies"], "GNP = GDP + net factor income from abroad."],
      ["MON", "Money and inflation", "Inflation", 1, "Inflation is best defined as", ["a persistent rise in the general price level", "a fall in the value of exports", "a rise in the price of one good", "an increase in unemployment"], "Inflation is a sustained increase in the general level of prices."],
      ["FIN", "Financial institutions", "Central bank", 2, "Which is a function of the Central Bank of Nigeria?", ["Issuing the national currency", "Accepting deposits from the public", "Selling shares to individuals", "Insuring cars"], "The CBN issues the naira and acts as banker to government and other banks."],
      ["TRADE", "International trade", "Comparative advantage", 3, "International trade is mainly explained by the theory of", ["comparative advantage", "diminishing returns", "price control", "division of labour within a firm"], "Countries gain by specialising where their opportunity cost is lowest."]
    ]],
    "Use of English": ["ENG", [
      ["LEX", "Lexis", "Synonyms", 2, "Choose the word nearest in meaning to the underlined word: The old man was very <u>frugal</u>.", ["thrifty", "wealthy", "generous", "careless"], "Frugal means careful with money, so thrifty is closest."],
      ["LEX", "Lexis", "Antonyms", 2, "Choose the word opposite in meaning to the underlined word: The speaker was <u>verbose</u>.", ["concise", "loud", "wordy", "boring"], "Verbose means using too many words; concise is the opposite."],
      ["STR", "Structure", "Concord", 3, "Neither the teacher nor the students ___ present.", ["were", "was", "is", "has been"], "With 'neither … nor', the verb agrees with the nearer subject, 'students', so 'were'."],
      ["STR", "Structure", "Prepositions of time", 1, "He has been living here ___ 2019.", ["since", "for", "from", "at"], "'Since' marks a starting point in time; 'for' marks a duration."],
      ["STR", "Structure", "Question tags", 2, "She is coming, ___?", ["isn't she", "is she", "doesn't she", "wasn't she"], "A positive statement takes a negative tag with the same auxiliary: isn't she?"],
      ["LEX", "Lexis", "Idioms", 2, "To 'let the cat out of the bag' means to", ["reveal a secret", "release an animal", "start a quarrel", "waste money"], "The idiom means to disclose something meant to be secret."],
      ["LEX", "Lexis", "Spelling", 2, "Choose the correctly spelt word.", ["accommodation", "accomodation", "acommodation", "accommadation"], "Accommodation has double c and double m."],
      ["ORAL", "Oral forms", "Vowel sounds", 2, "Choose the word with the same vowel sound as 'seat'.", ["key", "sit", "set", "sat"], "'Seat' and 'key' both have the long /iː/ sound."],
      ["STR", "Structure", "Irregular plurals", 2, "The plural of 'criterion' is", ["criteria", "criterions", "criterias", "criterion"], "Criterion is a Greek borrowing; its plural is criteria."],
      ["STR", "Structure", "Prepositions", 1, "She is very good ___ mathematics.", ["at", "in", "on", "with"], "The fixed expression is 'good at'."]
    ]]
  };

  const letters = ["A", "B", "C", "D"];
  const generated = Object.entries(sets).flatMap(([subject, [prefix, rows]]) => {
    const count = {};
    return rows.map(([code, topic, subtopic, difficulty, question, choices, solution]) => {
      const objective = prefix + "-" + code;
      count[objective] = (count[objective] || 0) + 1;
      return {
        id: objective + "-" + String(count[objective]).padStart(4, "0"), exam_style: "JAMB", subject, topic, subtopic,
        objective_id: objective, difficulty, type: "mcq", question,
        options: Object.fromEntries(choices.map((choice, i) => [letters[i], choice])), answer: "A", solution,
        source_label: LABEL, review_status: "needs_teacher_review"
      };
    });
  });

  const items = chemistry.concat(generated);

  /* "\(18\ \mathrm{kJ\,mol^{-1}}\)" -> "18 kJ mol⁻¹": the app shows plain text and its own $…$ maths only. */
  const sup = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
  function plain(value) {
    return String(value || "").replace(/\\\(|\\\)/g, "").replace(/\\mathrm\{([^}]*)\}/g, "$1").replace(/\\,|\\ /g, " ")
      .replace(/\^\{([-0-9]+)\}/g, (_, digits) => [...digits].map(d => sup[d]).join("")).replace(/E_a/g, "Eₐ").replace(/\s+/g, " ").trim();
  }

  /* Deterministic shuffle seeded by the question id, so an item keeps the same order every time. */
  function seed(id) { let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }

  /* Converts one GradePath-format item (as supplied by the owner) into the question-bank schema. */
  function toQuestion(item) {
    const keys = letters.filter(letter => item.options?.[letter] !== undefined);
    const order = keys.slice();
    let s = seed(item.id);
    for (let i = order.length - 1; i > 0; i--) { s = Math.imul(s, 1103515245) + 12345 >>> 0; const j = s % (i + 1); [order[i], order[j]] = [order[j], order[i]]; }
    const level = Number(item.difficulty) || 2;
    return {
      id: item.id, exam: item.exam_style === "JAMB" ? "JAMB" : undefined, subject: item.subject, topic: item.topic,
      objective: [item.objective_id, item.subtopic].filter(Boolean).join(" · "),
      difficulty: level <= 2 ? 1 : level === 3 ? 2 : 3, type: "objective",
      stem: plain(item.question), options: order.map(letter => plain(item.options[letter])), answer: order.indexOf(item.answer),
      explanation: plain(item.solution), review: { status: item.review_status === "reviewed" ? "reviewed" : "draft" },
      source: { kind: "original" }
    };
  }

  const jamb = { LABEL, items, toQuestion, plain, questions: () => items.map(toQuestion) };
  if (typeof module !== "undefined" && module.exports) module.exports = jamb;
  else root.GradePathJamb = jamb;
})(globalThis);
