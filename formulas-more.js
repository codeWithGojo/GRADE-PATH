/* More formulas for the Formula library: secondary physics, chemistry and maths, and first-year university.
   Each topic has symbols with units, assumptions, a worked example and a practice question whose answer is
   recomputed by the tests (practice.check). DRAFT: awaiting review by a subject teacher or lecturer.
   Loaded after learn-core.js and learn-content.js. */
(function (root) {
  "use strict";
  const core = root.GradePathLearnCore, L = root.GradePathLearn;
  if (!core || !L?.engineering) return;
  const { power, define, need, nonZero, format } = core;
  const review = { status: "draft", reviewer: null, lastReviewed: null, note: "Checked against the cited textbook. Awaiting review by a subject teacher or lecturer." };
  const physics = { title: "New School Physics for Senior Secondary Schools", author: "M. W. Anyakoha", publisher: "Africana First Publishers" };
  const chemistry = { title: "New School Chemistry for Senior Secondary Schools", author: "Osei Yaw Ababio", publisher: "Africana First Publishers" };
  const maths = { title: "New General Mathematics for Senior Secondary Schools", author: "M. F. Macrae and others", publisher: "Pearson" };
  const halliday = { title: "Fundamentals of Physics", author: "Halliday, Resnick and Walker", publisher: "Wiley" };
  const stroud = { title: "Engineering Mathematics", author: "K. A. Stroud and Dexter J. Booth", publisher: "Palgrave Macmillan" };
  const cengel = { title: "Heat and Mass Transfer: Fundamentals and Applications", author: "Yunus A. Çengel and Afshin J. Ghajar", publisher: "McGraw-Hill" };
  const white = { title: "Fluid Mechanics", author: "Frank M. White", publisher: "McGraw-Hill" };
  const theraja = { title: "A Textbook of Electrical Technology", author: "B. L. Theraja and A. K. Theraja", publisher: "S. Chand" };

  const topics = [];
  /* sym: [symbol, name, unit, unitName] */
  function add(t) {
    const symbols = t.symbols.map(([symbol, name, unit, unitName]) => ({ symbol, name, unit, unitName }));
    const units = Object.fromEntries(symbols.map(s => [s.symbol, s.unit]));
    const solver = t.power ? power({ ...t.power, units }) : t.solver;
    define(t.id, solver, t.inputs);
    topics.push({ level: "secondary", review, ...t, symbols, solveFor: t.solveFor || symbols.map(s => s.symbol) });
  }

  /* ---------------- Secondary: physics ---------------- */
  add({ id: "kinetic-energy", discipline: "Energy", principle: "Kinetic energy", title: "Energy of a moving body", display: "KE = ½ m v²",
    symbols: [["KE", "Kinetic energy", "J", "joule"], ["m", "Mass", "kg", "kilogram"], ["v", "Speed", "m/s", "metre per second"]],
    power: { out: "KE", k: 0.5, kText: "½", factors: [["m", 1], ["v", 2]] },
    assumptions: ["Speeds are much less than the speed of light.", "The body moves without rotating."],
    explanation: "Kinetic energy grows with the square of speed: doubling speed gives four times the energy, which is why fast cars need much longer to stop.",
    example: { prompt: "A 1,000 kg car moves at 20 m/s. Find its kinetic energy.", target: "KE", given: { m: 1000, v: 20 } },
    practice: { question: "A 0.5 kg ball has 25 J of kinetic energy. How fast is it moving?", answer: "10 m/s", explanation: "v = √(2 KE ÷ m) = √(50 ÷ 0.5) = √100 = 10 m/s.", check: { target: "v", given: { KE: 25, m: 0.5 }, value: 10 } },
    sources: [physics, halliday] });
  add({ id: "potential-energy", discipline: "Energy", principle: "Gravitational potential energy", title: "Energy stored by height", display: "PE = m g h",
    symbols: [["PE", "Potential energy", "J", "joule"], ["m", "Mass", "kg", "kilogram"], ["g", "Gravitational field strength", "m/s²", "metre per second squared"], ["h", "Height", "m", "metre"]],
    power: { out: "PE", factors: [["m", 1], ["g", 1], ["h", 1]] },
    assumptions: ["g is constant (about 9.8 or 10 m/s² near the Earth's surface).", "Height is measured from a chosen zero level."],
    explanation: "Lifting a mass against gravity stores energy. It is released as kinetic energy when the mass falls.",
    example: { prompt: "A 2 kg bag is lifted 5 m (g = 10 m/s²). Find the energy gained.", target: "PE", given: { m: 2, g: 10, h: 5 } },
    practice: { question: "How high must a 50 kg student climb to gain 10,000 J of potential energy? (g = 10 m/s²)", answer: "20 m", explanation: "h = PE ÷ (m g) = 10,000 ÷ 500 = 20 m.", check: { target: "h", given: { PE: 10000, m: 50, g: 10 }, value: 20 } },
    sources: [physics] });
  add({ id: "work-done", discipline: "Energy", principle: "Work", title: "Work done by a force", display: "W = F d",
    symbols: [["W", "Work done", "J", "joule"], ["F", "Force along the motion", "N", "newton"], ["d", "Distance moved", "m", "metre"]],
    power: { out: "W", factors: [["F", 1], ["d", 1]] },
    assumptions: ["The force is constant and acts in the direction of motion."],
    explanation: "Work is done when a force moves its point of application. One joule is one newton moving one metre.",
    example: { prompt: "A 30 N push moves a box 4 m. Find the work done.", target: "W", given: { F: 30, d: 4 } },
    practice: { question: "1,200 J of work moves a load 6 m. What force was applied?", answer: "200 N", explanation: "F = W ÷ d = 1,200 ÷ 6 = 200 N.", check: { target: "F", given: { W: 1200, d: 6 }, value: 200 } },
    sources: [physics] });
  add({ id: "mechanical-power", discipline: "Energy", principle: "Power", title: "Rate of doing work", display: "P = W ÷ t",
    symbols: [["P", "Power", "W", "watt"], ["W", "Work done", "J", "joule"], ["t", "Time", "s", "second"]],
    power: { out: "P", factors: [["W", 1], ["t", -1]] },
    assumptions: ["Work is done at a steady rate."],
    explanation: "Power tells you how quickly energy is transferred. A 1,000 W kettle transfers 1,000 joules every second.",
    example: { prompt: "A pump does 6,000 J of work in 20 s. Find its power.", target: "P", given: { W: 6000, t: 20 } },
    practice: { question: "A 500 W motor runs for 60 s. How much work does it do?", answer: "30,000 J", explanation: "W = P t = 500 × 60 = 30,000 J.", check: { target: "W", given: { P: 500, t: 60 }, value: 30000 } },
    sources: [physics] });
  add({ id: "weight", discipline: "Mechanics", principle: "Weight", title: "Weight of a mass", display: "W = m g",
    symbols: [["W", "Weight", "N", "newton"], ["m", "Mass", "kg", "kilogram"], ["g", "Gravitational field strength", "N/kg", "newton per kilogram"]],
    power: { out: "W", factors: [["m", 1], ["g", 1]] },
    assumptions: ["g is about 9.8 N/kg on Earth (10 N/kg in many exam questions)."],
    explanation: "Mass is the amount of matter; weight is the force of gravity on it. On the Moon your mass is the same but your weight is about one sixth.",
    example: { prompt: "Find the weight of a 60 kg student (g = 10 N/kg).", target: "W", given: { m: 60, g: 10 } },
    practice: { question: "A box weighs 49 N where g = 9.8 N/kg. What is its mass?", answer: "5 kg", explanation: "m = W ÷ g = 49 ÷ 9.8 = 5 kg.", check: { target: "m", given: { W: 49, g: 9.8 }, value: 5 } },
    sources: [physics] });
  add({ id: "momentum", discipline: "Mechanics", principle: "Momentum", title: "Momentum of a moving body", display: "p = m v",
    symbols: [["p", "Momentum", "kg·m/s", "kilogram metre per second"], ["m", "Mass", "kg", "kilogram"], ["v", "Velocity", "m/s", "metre per second"]],
    power: { out: "p", factors: [["m", 1], ["v", 1]] },
    assumptions: ["Momentum has a direction; here we work with sizes along one line."],
    explanation: "Momentum is conserved in collisions when no outside force acts, which is why a heavy lorry is hard to stop.",
    example: { prompt: "A 1,500 kg car moves at 12 m/s. Find its momentum.", target: "p", given: { m: 1500, v: 12 } },
    practice: { question: "A 0.2 kg ball has momentum 3 kg·m/s. Find its speed.", answer: "15 m/s", explanation: "v = p ÷ m = 3 ÷ 0.2 = 15 m/s.", check: { target: "v", given: { p: 3, m: 0.2 }, value: 15 } },
    sources: [physics, halliday] });
  add({ id: "moment", discipline: "Mechanics", principle: "Moment of a force", title: "Turning effect", display: "M = F d",
    symbols: [["M", "Moment", "N·m", "newton metre"], ["F", "Force", "N", "newton"], ["d", "Perpendicular distance from the pivot", "m", "metre"]],
    power: { out: "M", factors: [["F", 1], ["d", 1]] },
    assumptions: ["d is measured at right angles to the line of the force."],
    explanation: "A longer spanner turns a nut more easily because the same force acts at a larger distance. For balance, clockwise moments equal anticlockwise moments.",
    example: { prompt: "A 40 N force acts 0.25 m from a pivot. Find the moment.", target: "M", given: { F: 40, d: 0.25 } },
    practice: { question: "What force 0.5 m from a pivot gives a moment of 30 N·m?", answer: "60 N", explanation: "F = M ÷ d = 30 ÷ 0.5 = 60 N.", check: { target: "F", given: { M: 30, d: 0.5 }, value: 60 } },
    sources: [physics] });
  add({ id: "hookes-law", discipline: "Mechanics", principle: "Hooke's law", title: "Stretching a spring", display: "F = k e",
    symbols: [["F", "Force (load)", "N", "newton"], ["k", "Spring constant", "N/m", "newton per metre"], ["e", "Extension", "m", "metre"]],
    power: { out: "F", factors: [["k", 1], ["e", 1]] },
    assumptions: ["The spring is not stretched beyond its elastic limit."],
    explanation: "Up to the elastic limit, extension is proportional to the load. Beyond it, the spring stays permanently stretched.",
    example: { prompt: "A spring with k = 200 N/m stretches 0.05 m. Find the load.", target: "F", given: { k: 200, e: 0.05 } },
    practice: { question: "A 12 N load stretches a spring 0.04 m. Find the spring constant.", answer: "300 N/m", explanation: "k = F ÷ e = 12 ÷ 0.04 = 300 N/m.", check: { target: "k", given: { F: 12, e: 0.04 }, value: 300 } },
    sources: [physics] });
  add({ id: "average-speed", discipline: "Mechanics", principle: "Speed", title: "Distance, speed and time", display: "v = d ÷ t",
    symbols: [["v", "Average speed", "m/s", "metre per second"], ["d", "Distance", "m", "metre"], ["t", "Time", "s", "second"]],
    power: { out: "v", factors: [["d", 1], ["t", -1]] },
    assumptions: ["This gives the average speed over the whole journey."],
    explanation: "Average speed is total distance divided by total time. To change km/h to m/s, divide by 3.6.",
    example: { prompt: "A runner covers 400 m in 80 s. Find the average speed.", target: "v", given: { d: 400, t: 80 } },
    practice: { question: "How long does a bus at 15 m/s take to travel 900 m?", answer: "60 s", explanation: "t = d ÷ v = 900 ÷ 15 = 60 s.", check: { target: "t", given: { v: 15, d: 900 }, value: 60 } },
    sources: [physics] });
  add({ id: "wave-speed", discipline: "Waves", principle: "Wave equation", title: "Speed, frequency and wavelength", display: "v = f λ",
    symbols: [["v", "Wave speed", "m/s", "metre per second"], ["f", "Frequency", "Hz", "hertz"], ["λ", "Wavelength", "m", "metre"]],
    power: { out: "v", factors: [["f", 1], ["λ", 1]] },
    assumptions: ["The wave travels through one uniform medium."],
    explanation: "Each second, f waves pass a point, each λ metres long, so the wave travels f λ metres per second.",
    example: { prompt: "A sound wave of frequency 500 Hz has wavelength 0.68 m. Find its speed.", target: "v", given: { f: 500, "λ": 0.68 } },
    practice: { question: "A radio station broadcasts at 100 MHz (1 × 10⁸ Hz). Radio waves travel at 3 × 10⁸ m/s. Find the wavelength.", answer: "3 m", explanation: "λ = v ÷ f = 3 × 10⁸ ÷ 1 × 10⁸ = 3 m.", check: { target: "λ", given: { v: 3e8, f: 1e8 }, value: 3 } },
    sources: [physics, halliday] });
  add({ id: "electric-charge", discipline: "Electricity", principle: "Charge and current", title: "Charge flowing in a circuit", display: "Q = I t",
    symbols: [["Q", "Charge", "C", "coulomb"], ["I", "Current", "A", "ampere"], ["t", "Time", "s", "second"]],
    power: { out: "Q", factors: [["I", 1], ["t", 1]] },
    assumptions: ["The current is steady."],
    explanation: "Current is the rate of flow of charge: one ampere is one coulomb per second.",
    example: { prompt: "A current of 2 A flows for 30 s. Find the charge.", target: "Q", given: { I: 2, t: 30 } },
    practice: { question: "How long does 0.5 A take to carry 120 C?", answer: "240 s", explanation: "t = Q ÷ I = 120 ÷ 0.5 = 240 s.", check: { target: "t", given: { Q: 120, I: 0.5 }, value: 240 } },
    sources: [physics] });
  add({ id: "electrical-power", discipline: "Electricity", principle: "Electrical power", title: "Power from voltage and current", display: "P = I V",
    symbols: [["P", "Power", "W", "watt"], ["I", "Current", "A", "ampere"], ["V", "Voltage", "V", "volt"]],
    power: { out: "P", factors: [["I", 1], ["V", 1]] },
    assumptions: ["Direct current, or the r.m.s. values for alternating current with a resistive load."],
    explanation: "Power is energy per second. A 240 V supply giving 5 A delivers 1,200 W.",
    example: { prompt: "An iron draws 4 A from a 230 V supply. Find its power.", target: "P", given: { I: 4, V: 230 } },
    practice: { question: "A 60 W bulb runs on 240 V. What current does it draw?", answer: "0.25 A", explanation: "I = P ÷ V = 60 ÷ 240 = 0.25 A.", check: { target: "I", given: { P: 60, V: 240 }, value: 0.25 } },
    sources: [physics, theraja] });
  add({ id: "joule-heating", discipline: "Electricity", principle: "Power in a resistor", title: "Heating effect of current", display: "P = I² R",
    symbols: [["P", "Power", "W", "watt"], ["I", "Current", "A", "ampere"], ["R", "Resistance", "Ω", "ohm"]],
    power: { out: "P", factors: [["I", 2], ["R", 1]] },
    assumptions: ["The resistance stays constant."],
    explanation: "Doubling the current quadruples the heating, which is why power lines use high voltage and low current.",
    example: { prompt: "A 3 A current flows through a 10 Ω heater. Find the power.", target: "P", given: { I: 3, R: 10 } },
    practice: { question: "A 100 W element has resistance 25 Ω. What current flows?", answer: "2 A", explanation: "I = √(P ÷ R) = √(100 ÷ 25) = √4 = 2 A.", check: { target: "I", given: { P: 100, R: 25 }, value: 2 } },
    sources: [physics, theraja] });
  add({ id: "electrical-energy", discipline: "Electricity", principle: "Electrical energy", title: "Energy used by an appliance", display: "E = I V t",
    symbols: [["E", "Energy", "J", "joule"], ["I", "Current", "A", "ampere"], ["V", "Voltage", "V", "volt"], ["t", "Time", "s", "second"]],
    power: { out: "E", factors: [["I", 1], ["V", 1], ["t", 1]] },
    assumptions: ["Steady current and voltage."],
    explanation: "Energy is power multiplied by time. Electricity bills count kilowatt-hours: 1 kWh = 3.6 million joules.",
    example: { prompt: "A fan draws 0.5 A at 220 V for 600 s. Find the energy used.", target: "E", given: { I: 0.5, V: 220, t: 600 } },
    practice: { question: "A 12 V battery supplies 2 A. How long to deliver 4,320 J?", answer: "180 s", explanation: "t = E ÷ (I V) = 4,320 ÷ 24 = 180 s.", check: { target: "t", given: { E: 4320, I: 2, V: 12 }, value: 180 } },
    sources: [physics] });
  add({ id: "specific-heat", discipline: "Heat", principle: "Specific heat capacity", title: "Heat needed to warm a substance", display: "Q = m c Δθ",
    symbols: [["Q", "Heat energy", "J", "joule"], ["m", "Mass", "kg", "kilogram"], ["c", "Specific heat capacity", "J/(kg·K)", "joule per kilogram kelvin"], ["Δθ", "Temperature change", "K", "kelvin (or °C)"]],
    power: { out: "Q", factors: [["m", 1], ["c", 1], ["Δθ", 1]] },
    assumptions: ["No change of state (no melting or boiling).", "No heat lost to the surroundings."],
    explanation: "Water has a large c (about 4,200 J/(kg·K)), so it takes a lot of energy to heat and cools slowly.",
    example: { prompt: "Heat 2 kg of water (c = 4,200 J/(kg·K)) by 30 K. Find Q.", target: "Q", given: { m: 2, c: 4200, "Δθ": 30 } },
    practice: { question: "8,400 J warms 0.5 kg of water (c = 4,200) by how much?", answer: "4 K", explanation: "Δθ = Q ÷ (m c) = 8,400 ÷ 2,100 = 4 K.", check: { target: "Δθ", given: { Q: 8400, m: 0.5, c: 4200 }, value: 4 } },
    sources: [physics] });

  /* Equations of motion and optics (dedicated solvers) */
  add({ id: "motion-second", discipline: "Mechanics", principle: "Equation of motion", title: "Distance with constant acceleration", display: "s = u t + ½ a t²",
    symbols: [["s", "Displacement", "m", "metre"], ["u", "Initial velocity", "m/s", "metre per second"], ["t", "Time", "s", "second"], ["a", "Acceleration", "m/s²", "metre per second squared"]],
    solveFor: ["s", "u", "a"],
    solver: (target, v) => {
      if (target === "s") { const c = need(v, ["u", "t", "a"]); if (c) return c; const r = v.u * v.t + 0.5 * v.a * v.t * v.t; return { value: r, unit: "m", steps: ["s = u t + ½ a t²", "s = " + format(v.u) + " × " + format(v.t) + " + ½ × " + format(v.a) + " × " + format(v.t) + "²", "s = " + format(r) + " m"] }; }
      if (target === "u") { const c = need(v, ["s", "t", "a"]) || nonZero(v, ["t"]); if (c) return c; const r = (v.s - 0.5 * v.a * v.t * v.t) / v.t; return { value: r, unit: "m/s", steps: ["u = (s − ½ a t²) ÷ t", "u = (" + format(v.s) + " − ½ × " + format(v.a) + " × " + format(v.t) + "²) ÷ " + format(v.t), "u = " + format(r) + " m/s"] }; }
      if (target === "a") { const c = need(v, ["s", "u", "t"]) || nonZero(v, ["t"]); if (c) return c; const r = 2 * (v.s - v.u * v.t) / (v.t * v.t); return { value: r, unit: "m/s²", steps: ["a = 2 (s − u t) ÷ t²", "a = 2 × (" + format(v.s) + " − " + format(v.u) + " × " + format(v.t) + ") ÷ " + format(v.t) + "²", "a = " + format(r) + " m/s²"] }; }
      return { error: "Choose s, u or a." };
    },
    inputs: target => ({ s: ["u", "t", "a"], u: ["s", "t", "a"], a: ["s", "u", "t"] })[target] || [],
    assumptions: ["Acceleration is constant.", "Motion is along a straight line."],
    explanation: "The u t term is the distance you would cover at the starting speed; ½ a t² is the extra distance from speeding up.",
    example: { prompt: "A car starts at 5 m/s and accelerates at 2 m/s² for 4 s. How far does it go?", target: "s", given: { u: 5, t: 4, a: 2 } },
    practice: { question: "A stone is dropped from rest (u = 0) and falls for 3 s (a = 10 m/s²). How far does it fall?", answer: "45 m", explanation: "s = 0 + ½ × 10 × 3² = 45 m.", check: { target: "s", given: { u: 0, t: 3, a: 10 }, value: 45 } },
    sources: [physics, halliday] });
  add({ id: "motion-third", discipline: "Mechanics", principle: "Equation of motion", title: "Speed after a distance", display: "v² = u² + 2 a s",
    symbols: [["v", "Final velocity", "m/s", "metre per second"], ["u", "Initial velocity", "m/s", "metre per second"], ["a", "Acceleration", "m/s²", "metre per second squared"], ["s", "Displacement", "m", "metre"]],
    solveFor: ["v", "a", "s"],
    solver: (target, x) => {
      if (target === "v") { const c = need(x, ["u", "a", "s"]); if (c) return c; const sq = x.u * x.u + 2 * x.a * x.s; if (sq < 0) return { error: "No real answer: the body stops before covering that distance." }; const r = Math.sqrt(sq); return { value: r, unit: "m/s", steps: ["v = √(u² + 2 a s)", "v = √(" + format(x.u) + "² + 2 × " + format(x.a) + " × " + format(x.s) + ")", "v = " + format(r) + " m/s"] }; }
      if (target === "a") { const c = need(x, ["v", "u", "s"]) || nonZero(x, ["s"]); if (c) return c; const r = (x.v * x.v - x.u * x.u) / (2 * x.s); return { value: r, unit: "m/s²", steps: ["a = (v² − u²) ÷ 2s", "a = (" + format(x.v) + "² − " + format(x.u) + "²) ÷ (2 × " + format(x.s) + ")", "a = " + format(r) + " m/s²"] }; }
      if (target === "s") { const c = need(x, ["v", "u", "a"]) || nonZero(x, ["a"]); if (c) return c; const r = (x.v * x.v - x.u * x.u) / (2 * x.a); return { value: r, unit: "m", steps: ["s = (v² − u²) ÷ 2a", "s = (" + format(x.v) + "² − " + format(x.u) + "²) ÷ (2 × " + format(x.a) + ")", "s = " + format(r) + " m"] }; }
      return { error: "Choose v, a or s." };
    },
    inputs: target => ({ v: ["u", "a", "s"], a: ["v", "u", "s"], s: ["v", "u", "a"] })[target] || [],
    assumptions: ["Acceleration is constant.", "Motion is along a straight line."],
    explanation: "This equation links speeds and distance without needing the time, useful for braking distances.",
    example: { prompt: "A car at 20 m/s brakes at −5 m/s². How far does it travel before stopping (v = 0)?", target: "s", given: { v: 0, u: 20, a: -5 } },
    practice: { question: "A ball is thrown down at 5 m/s and falls 10 m (a = 10 m/s²). Find its final speed.", answer: "15 m/s", explanation: "v = √(5² + 2 × 10 × 10) = √225 = 15 m/s.", check: { target: "v", given: { u: 5, a: 10, s: 10 }, value: 15 } },
    sources: [physics, halliday] });
  add({ id: "lens-formula", discipline: "Light", principle: "Lens formula", title: "Thin lens: object and image distances", display: "1/f = 1/u + 1/v",
    symbols: [["f", "Focal length", "cm", "centimetre"], ["u", "Object distance", "cm", "centimetre"], ["v", "Image distance", "cm", "centimetre"]],
    solver: (target, x) => {
      const others = { f: ["u", "v"], u: ["f", "v"], v: ["f", "u"] }[target];
      if (!others) return { error: "Choose f, u or v." };
      const c = need(x, others) || nonZero(x, others); if (c) return c;
      const inv = target === "f" ? 1 / x.u + 1 / x.v : target === "u" ? 1 / x.f - 1 / x.v : 1 / x.f - 1 / x.u;
      if (inv === 0) return { error: "The image is at infinity (the object is at the focal point)." };
      const r = 1 / inv;
      const eq = target === "f" ? "1/f = 1/u + 1/v" : target === "u" ? "1/u = 1/f − 1/v" : "1/v = 1/f − 1/u";
      return { value: r, unit: "cm", steps: [eq, "1/" + target + " = " + format(inv), target + " = " + format(r) + " cm"] };
    },
    inputs: target => ({ f: ["u", "v"], u: ["f", "v"], v: ["f", "u"] })[target] || [],
    assumptions: ["Thin lens; 'real is positive' sign convention: real distances positive, virtual negative.", "Converging lenses have positive f."],
    explanation: "Given any two of focal length, object distance and image distance, the third follows. A negative v means a virtual image.",
    example: { prompt: "An object is 30 cm from a converging lens of focal length 10 cm. Find the image distance.", target: "v", given: { f: 10, u: 30 } },
    practice: { question: "An object 20 cm from a converging lens forms a real image 20 cm away. Find f.", answer: "10 cm", explanation: "1/f = 1/20 + 1/20 = 1/10, so f = 10 cm.", check: { target: "f", given: { u: 20, v: 20 }, value: 10 } },
    sources: [physics] });

  /* ---------------- Secondary: chemistry ---------------- */
  add({ id: "moles", discipline: "Chemistry", principle: "Amount of substance", title: "Moles, mass and molar mass", display: "n = m ÷ M",
    symbols: [["n", "Amount of substance", "mol", "mole"], ["m", "Mass", "g", "gram"], ["M", "Molar mass", "g/mol", "gram per mole"]],
    power: { out: "n", factors: [["m", 1], ["M", -1]] },
    assumptions: ["The substance is pure.", "Molar mass comes from relative atomic masses (e.g. H = 1, C = 12, O = 16)."],
    explanation: "One mole contains 6.02 × 10²³ particles. Its mass in grams equals the relative formula mass.",
    example: { prompt: "How many moles are in 36 g of water (M = 18 g/mol)?", target: "n", given: { m: 36, M: 18 } },
    practice: { question: "What is the mass of 0.5 mol of CaCO₃ (M = 100 g/mol)?", answer: "50 g", explanation: "m = n M = 0.5 × 100 = 50 g.", check: { target: "m", given: { n: 0.5, M: 100 }, value: 50 } },
    sources: [chemistry] });
  add({ id: "concentration", discipline: "Chemistry", principle: "Molar concentration", title: "Concentration of a solution", display: "C = n ÷ V",
    symbols: [["C", "Concentration", "mol/dm³", "mole per cubic decimetre"], ["n", "Amount of solute", "mol", "mole"], ["V", "Volume of solution", "dm³", "cubic decimetre"]],
    power: { out: "C", factors: [["n", 1], ["V", -1]] },
    assumptions: ["V is the volume of the whole solution, in dm³ (1 dm³ = 1,000 cm³)."],
    explanation: "Concentration tells you how much solute is in each cubic decimetre. Titration calculations use it constantly.",
    example: { prompt: "0.2 mol of NaOH is dissolved to make 0.5 dm³ of solution. Find C.", target: "C", given: { n: 0.2, V: 0.5 } },
    practice: { question: "How many moles are in 250 cm³ (0.25 dm³) of 0.1 mol/dm³ HCl?", answer: "0.025 mol", explanation: "n = C V = 0.1 × 0.25 = 0.025 mol.", check: { target: "n", given: { C: 0.1, V: 0.25 }, value: 0.025 } },
    sources: [chemistry] });
  add({ id: "ideal-gas", discipline: "Gas laws", principle: "Ideal gas equation", title: "Pressure, volume, temperature and amount", display: "P V = n R T",
    symbols: [["P", "Pressure", "Pa", "pascal"], ["n", "Amount of gas", "mol", "mole"], ["T", "Temperature", "K", "kelvin"], ["V", "Volume", "m³", "cubic metre"]],
    power: { out: "P", k: 8.314, kText: "R", factors: [["n", 1], ["T", 1], ["V", -1]] },
    assumptions: ["The gas behaves ideally (low pressure, not too cold).", "R = 8.314 J/(mol·K); temperature in kelvin (K = °C + 273)."],
    explanation: "Combines Boyle's, Charles's and the pressure law. Always convert temperature to kelvin first.",
    example: { prompt: "1 mol of gas at 300 K occupies 0.025 m³. Find its pressure.", target: "P", given: { n: 1, T: 300, V: 0.025 } },
    practice: { question: "What volume does 2 mol of gas occupy at 100,000 Pa and 300 K?", answer: "about 0.0499 m³", explanation: "V = n R T ÷ P = 2 × 8.314 × 300 ÷ 100,000 ≈ 0.0499 m³ (about 50 dm³).", check: { target: "V", given: { P: 100000, n: 2, T: 300 }, value: 0.049884 } },
    sources: [chemistry, halliday] });

  /* ---------------- Secondary: mathematics ---------------- */
  add({ id: "simple-interest", discipline: "Commercial arithmetic", principle: "Simple interest", title: "Interest on a loan or saving", display: "I = P R T ÷ 100",
    symbols: [["I", "Interest", "₦", "naira"], ["P", "Principal", "₦", "naira"], ["R", "Rate per year", "%", "percent"], ["T", "Time", "years", "years"]],
    power: { out: "I", k: 0.01, kText: "1/100", factors: [["P", 1], ["R", 1], ["T", 1]] },
    assumptions: ["Interest is charged only on the original principal."],
    explanation: "Simple interest grows by the same amount each year. Compare with compound interest, which grows on the interest too.",
    example: { prompt: "₦50,000 is saved at 8% for 3 years. Find the simple interest.", target: "I", given: { P: 50000, R: 8, T: 3 } },
    practice: { question: "What principal earns ₦6,000 at 5% in 4 years?", answer: "₦30,000", explanation: "P = 100 I ÷ (R T) = 600,000 ÷ 20 = ₦30,000.", check: { target: "P", given: { I: 6000, R: 5, T: 4 }, value: 30000 } },
    sources: [maths] });
  add({ id: "compound-interest", discipline: "Commercial arithmetic", principle: "Compound interest", title: "Growth of money with compounding", display: "A = P (1 + r/100)ⁿ",
    symbols: [["A", "Amount after n years", "₦", "naira"], ["P", "Principal", "₦", "naira"], ["r", "Rate per year", "%", "percent"], ["n", "Number of years", "years", "years"]],
    solveFor: ["A", "P", "n"],
    solver: (target, x) => {
      if (target === "A") { const c = need(x, ["P", "r", "n"]); if (c) return c; const r = x.P * Math.pow(1 + x.r / 100, x.n); return { value: r, unit: "₦", steps: ["A = P (1 + r/100)ⁿ", "A = " + format(x.P) + " × (1 + " + format(x.r) + "/100)^" + format(x.n), "A = ₦" + format(r)] }; }
      if (target === "P") { const c = need(x, ["A", "r", "n"]); if (c) return c; const r = x.A / Math.pow(1 + x.r / 100, x.n); return { value: r, unit: "₦", steps: ["P = A ÷ (1 + r/100)ⁿ", "P = " + format(x.A) + " ÷ (1 + " + format(x.r) + "/100)^" + format(x.n), "P = ₦" + format(r)] }; }
      if (target === "n") { const c = need(x, ["A", "P", "r"]); if (c) return c; if (x.A <= 0 || x.P <= 0 || x.r <= 0) return { error: "A, P and r must be greater than zero." }; const r = Math.log(x.A / x.P) / Math.log(1 + x.r / 100); return { value: r, unit: "years", steps: ["n = log(A ÷ P) ÷ log(1 + r/100)", "n = log(" + format(x.A / x.P) + ") ÷ log(" + format(1 + x.r / 100) + ")", "n = " + format(r) + " years"] }; }
      return { error: "Choose A, P or n." };
    },
    inputs: target => ({ A: ["P", "r", "n"], P: ["A", "r", "n"], n: ["A", "P", "r"] })[target] || [],
    assumptions: ["Interest is added once a year and then earns interest itself."],
    explanation: "Each year the amount is multiplied by (1 + r/100). Over many years this grows much faster than simple interest.",
    example: { prompt: "₦100,000 is invested at 10% compound interest for 2 years. Find the amount.", target: "A", given: { P: 100000, r: 10, n: 2 } },
    practice: { question: "₦200,000 at 5% compound interest for 3 years grows to how much?", answer: "₦231,525", explanation: "A = 200,000 × 1.05³ = 200,000 × 1.157625 = ₦231,525.", check: { target: "A", given: { P: 200000, r: 5, n: 3 }, value: 231525 } },
    sources: [maths] });
  add({ id: "pythagoras", discipline: "Mensuration", principle: "Pythagoras' theorem", title: "Sides of a right-angled triangle", display: "c² = a² + b²",
    symbols: [["c", "Hypotenuse (longest side)", "units", "length units"], ["a", "One shorter side", "units", "length units"], ["b", "Other shorter side", "units", "length units"]],
    solver: (target, x) => {
      if (target === "c") { const c = need(x, ["a", "b"]); if (c) return c; const r = Math.hypot(x.a, x.b); return { value: r, unit: "units", steps: ["c = √(a² + b²)", "c = √(" + format(x.a) + "² + " + format(x.b) + "²)", "c = " + format(r)] }; }
      const other = target === "a" ? "b" : "a";
      if (!["a", "b"].includes(target)) return { error: "Choose a, b or c." };
      const c = need(x, ["c", other]); if (c) return c;
      if (x.c <= Math.abs(x[other])) return { error: "The hypotenuse must be the longest side." };
      const r = Math.sqrt(x.c * x.c - x[other] * x[other]);
      return { value: r, unit: "units", steps: [target + " = √(c² − " + other + "²)", target + " = √(" + format(x.c) + "² − " + format(x[other]) + "²)", target + " = " + format(r)] };
    },
    inputs: target => ({ c: ["a", "b"], a: ["c", "b"], b: ["c", "a"] })[target] || [],
    assumptions: ["The triangle has a right angle; c is opposite it."],
    explanation: "The square on the hypotenuse equals the sum of the squares on the other two sides. 3-4-5 and 5-12-13 are common whole-number examples.",
    example: { prompt: "The shorter sides of a right-angled triangle are 6 cm and 8 cm. Find the hypotenuse.", target: "c", given: { a: 6, b: 8 } },
    practice: { question: "A 13 m ladder reaches 12 m up a wall. How far is its foot from the wall?", answer: "5 m", explanation: "a = √(13² − 12²) = √25 = 5 m.", check: { target: "a", given: { c: 13, b: 12 }, value: 5 } },
    sources: [maths] });
  add({ id: "quadratic-formula", discipline: "Algebra", principle: "Quadratic formula", title: "Roots of a x² + b x + c = 0", display: "x = (−b ± √(b² − 4ac)) ÷ 2a",
    symbols: [["x", "Root (larger)", "—", "number"], ["a", "Coefficient of x²", "—", "number"], ["b", "Coefficient of x", "—", "number"], ["c", "Constant term", "—", "number"]],
    solveFor: ["x"],
    solver: (target, x) => {
      if (target !== "x") return { error: "Solve for x." };
      const c = need(x, ["a", "b", "c"]) || nonZero(x, ["a"]); if (c) return c;
      const d = x.b * x.b - 4 * x.a * x.c;
      if (d < 0) return { error: "No real roots: b² − 4ac = " + format(d) + " is negative." };
      const r1 = (-x.b + Math.sqrt(d)) / (2 * x.a), r2 = (-x.b - Math.sqrt(d)) / (2 * x.a);
      return { value: Math.max(r1, r2), unit: "", steps: ["Discriminant b² − 4ac = " + format(x.b) + "² − 4 × " + format(x.a) + " × " + format(x.c) + " = " + format(d), "x = (" + format(-x.b) + " ± √" + format(d) + ") ÷ " + format(2 * x.a), "x = " + format(Math.max(r1, r2)) + " or x = " + format(Math.min(r1, r2))] };
    },
    inputs: () => ["a", "b", "c"],
    assumptions: ["a is not zero.", "Real roots exist only when b² − 4ac ≥ 0."],
    explanation: "The discriminant b² − 4ac tells you the number of real roots: two if positive, one if zero, none if negative.",
    example: { prompt: "Solve x² − 5x + 6 = 0.", target: "x", given: { a: 1, b: -5, c: 6 } },
    practice: { question: "Find the larger root of 2x² − 3x − 2 = 0.", answer: "2 (the other root is −0.5)", explanation: "D = 9 + 16 = 25; x = (3 ± 5) ÷ 4, so x = 2 or −0.5.", check: { target: "x", given: { a: 2, b: -3, c: -2 }, value: 2 } },
    sources: [maths, stroud] });
  add({ id: "cylinder-volume", discipline: "Mensuration", principle: "Mensuration", title: "Volume of a cylinder", display: "V = π r² h",
    symbols: [["V", "Volume", "cm³", "cubic centimetre"], ["r", "Radius", "cm", "centimetre"], ["h", "Height", "cm", "centimetre"]],
    power: { out: "V", k: Math.PI, kText: "π", factors: [["r", 2], ["h", 1]] },
    assumptions: ["A right circular cylinder."],
    explanation: "A cylinder is a stack of circles: area of the base (π r²) times the height.",
    example: { prompt: "A tin has radius 7 cm and height 10 cm. Find its volume.", target: "V", given: { r: 7, h: 10 } },
    practice: { question: "A cylinder of radius 5 cm holds 1,000 cm³. Find its height (to 3 s.f.).", answer: "12.7 cm", explanation: "h = V ÷ (π r²) = 1,000 ÷ (π × 25) ≈ 12.7 cm.", check: { target: "h", given: { V: 1000, r: 5 }, value: 12.732 } },
    sources: [maths] });
  add({ id: "cone-volume", discipline: "Mensuration", principle: "Mensuration", title: "Volume of a cone", display: "V = ⅓ π r² h",
    symbols: [["V", "Volume", "cm³", "cubic centimetre"], ["r", "Base radius", "cm", "centimetre"], ["h", "Height", "cm", "centimetre"]],
    power: { out: "V", k: Math.PI / 3, kText: "⅓π", factors: [["r", 2], ["h", 1]] },
    assumptions: ["A right circular cone; h is the perpendicular height."],
    explanation: "A cone holds exactly one third of the cylinder with the same base and height.",
    example: { prompt: "A cone has radius 3 cm and height 4 cm. Find its volume.", target: "V", given: { r: 3, h: 4 } },
    practice: { question: "A cone of height 9 cm has volume 108π cm³ (≈ 339.3). Find its radius.", answer: "6 cm", explanation: "r = √(3V ÷ (π h)) = √(3 × 108π ÷ 9π) = √36 = 6 cm.", check: { target: "r", given: { V: 108 * Math.PI, h: 9 }, value: 6 } },
    sources: [maths] });
  add({ id: "triangle-area", discipline: "Mensuration", principle: "Mensuration", title: "Area of a triangle", display: "A = ½ b h",
    symbols: [["A", "Area", "cm²", "square centimetre"], ["b", "Base", "cm", "centimetre"], ["h", "Perpendicular height", "cm", "centimetre"]],
    power: { out: "A", k: 0.5, kText: "½", factors: [["b", 1], ["h", 1]] },
    assumptions: ["h is measured at right angles to the base."],
    explanation: "Every triangle is half of a parallelogram with the same base and height.",
    example: { prompt: "A triangle has base 10 cm and height 6 cm. Find its area.", target: "A", given: { b: 10, h: 6 } },
    practice: { question: "A triangle of area 24 cm² has base 8 cm. Find its height.", answer: "6 cm", explanation: "h = 2A ÷ b = 48 ÷ 8 = 6 cm.", check: { target: "h", given: { A: 24, b: 8 }, value: 6 } },
    sources: [maths] });

  /* ---------------- University (first year) ---------------- */
  const uni = t => add({ level: "university", ...t });
  uni({ id: "gravitation", discipline: "Physics", principle: "Newton's law of gravitation", title: "Force between two masses", display: "F = G m₁ m₂ ÷ r²",
    symbols: [["F", "Gravitational force", "N", "newton"], ["m₁", "First mass", "kg", "kilogram"], ["m₂", "Second mass", "kg", "kilogram"], ["r", "Distance between centres", "m", "metre"]],
    power: { out: "F", k: 6.674e-11, kText: "G", factors: [["m₁", 1], ["m₂", 1], ["r", -2]] },
    assumptions: ["Point masses or spheres (measure r between centres).", "G = 6.674 × 10⁻¹¹ N·m²/kg²."],
    explanation: "Gravity falls off with the square of distance: twice as far, one quarter of the force.",
    derivation: ["Newton proposed that every mass attracts every other mass along the line joining them.", "Experiments (Cavendish, 1798) showed F is proportional to m₁ m₂ and inversely proportional to r².", "Writing the constant of proportionality as G gives F = G m₁ m₂ ÷ r²."],
    example: { prompt: "Two 1,000 kg masses are 2 m apart. Find the force between them.", target: "F", given: { "m₁": 1000, "m₂": 1000, r: 2 } },
    practice: { question: "Find the force between Earth (6.0 × 10²⁴ kg) and a 70 kg person at r = 6.4 × 10⁶ m.", answer: "about 684 N", explanation: "F = 6.674 × 10⁻¹¹ × 6.0 × 10²⁴ × 70 ÷ (6.4 × 10⁶)² ≈ 684 N, the person's weight.", check: { target: "F", given: { "m₁": 6e24, "m₂": 70, r: 6.4e6 }, value: 684.3 } },
    sources: [halliday] });
  uni({ id: "coulomb", discipline: "Electrical engineering", principle: "Coulomb's law", title: "Force between two charges", display: "F = k q₁ q₂ ÷ r²",
    symbols: [["F", "Electrostatic force", "N", "newton"], ["q₁", "First charge", "C", "coulomb"], ["q₂", "Second charge", "C", "coulomb"], ["r", "Separation", "m", "metre"]],
    power: { out: "F", k: 8.988e9, kText: "k", factors: [["q₁", 1], ["q₂", 1], ["r", -2]] },
    assumptions: ["Point charges in a vacuum (or air); k = 1/(4πε₀) ≈ 8.99 × 10⁹ N·m²/C².", "A negative F means attraction."],
    explanation: "Same form as gravity, but charges can repel, and the electric force is vastly stronger.",
    derivation: ["Coulomb measured the force between small charged spheres with a torsion balance (1785).", "The force was proportional to the product of the charges and to 1/r².", "With k = 1/(4πε₀), F = k q₁ q₂ ÷ r²."],
    example: { prompt: "Two charges of 2 μC (2 × 10⁻⁶ C) are 0.1 m apart. Find the force.", target: "F", given: { "q₁": 2e-6, "q₂": 2e-6, r: 0.1 } },
    practice: { question: "At what distance do two 1 μC charges repel with 0.9 N?", answer: "about 0.1 m", explanation: "r = √(k q₁ q₂ ÷ F) = √(8.99 × 10⁹ × 10⁻¹² ÷ 0.9) ≈ 0.0999 m.", check: { target: "r", given: { F: 0.9, "q₁": 1e-6, "q₂": 1e-6 }, value: 0.09993 } },
    sources: [halliday, theraja] });
  uni({ id: "centripetal", discipline: "Mechanics", principle: "Circular motion", title: "Centripetal force", display: "F = m v² ÷ r",
    symbols: [["F", "Centripetal force", "N", "newton"], ["m", "Mass", "kg", "kilogram"], ["v", "Speed", "m/s", "metre per second"], ["r", "Radius of the circle", "m", "metre"]],
    power: { out: "F", factors: [["m", 1], ["v", 2], ["r", -1]] },
    assumptions: ["Uniform circular motion (constant speed)."],
    explanation: "A body moving in a circle accelerates towards the centre; some force (friction, tension, gravity) must provide m v² ÷ r.",
    derivation: ["In time Δt the velocity turns through angle Δθ = v Δt ÷ r.", "The change in velocity has size v Δθ, so the acceleration is v Δθ ÷ Δt = v² ÷ r, towards the centre.", "Newton's second law gives F = m a = m v² ÷ r."],
    example: { prompt: "A 1,200 kg car takes a 50 m radius bend at 15 m/s. Find the force needed.", target: "F", given: { m: 1200, v: 15, r: 50 } },
    practice: { question: "Friction can supply at most 4,800 N for a 1,200 kg car on a 30 m bend. Find the top speed.", answer: "about 10.95 m/s", explanation: "v = √(F r ÷ m) = √(4,800 × 30 ÷ 1,200) = √120 ≈ 10.95 m/s.", check: { target: "v", given: { F: 4800, m: 1200, r: 30 }, value: 10.954 } },
    sources: [halliday] });
  uni({ id: "reynolds", discipline: "Fluid mechanics", principle: "Reynolds number", title: "Laminar or turbulent flow?", display: "Re = ρ v D ÷ μ",
    symbols: [["Re", "Reynolds number", "(no unit)", "dimensionless"], ["ρ", "Density", "kg/m³", "kilogram per cubic metre"], ["v", "Mean velocity", "m/s", "metre per second"], ["D", "Pipe diameter", "m", "metre"], ["μ", "Dynamic viscosity", "Pa·s", "pascal second"]],
    power: { out: "Re", factors: [["ρ", 1], ["v", 1], ["D", 1], ["μ", -1]] },
    assumptions: ["Flow in a full circular pipe.", "Typical thresholds: laminar below about 2,300, turbulent above about 4,000."],
    explanation: "Re compares inertial forces to viscous forces. Low Re: smooth laminar flow; high Re: turbulent mixing.",
    derivation: ["Inertial force per unit volume scales as ρ v² ÷ D.", "Viscous force per unit volume scales as μ v ÷ D².", "Their ratio is (ρ v² ÷ D) ÷ (μ v ÷ D²) = ρ v D ÷ μ = Re."],
    example: { prompt: "Water (ρ = 1,000 kg/m³, μ = 0.001 Pa·s) flows at 0.5 m/s in a 0.05 m pipe. Find Re.", target: "Re", given: { "ρ": 1000, v: 0.5, D: 0.05, "μ": 0.001 } },
    practice: { question: "Above what speed does that water flow become turbulent (Re = 4,000)?", answer: "0.08 m/s", explanation: "v = Re μ ÷ (ρ D) = 4,000 × 0.001 ÷ (1,000 × 0.05) = 0.08 m/s.", check: { target: "v", given: { Re: 4000, "ρ": 1000, D: 0.05, "μ": 0.001 }, value: 0.08 } },
    sources: [white] });
  uni({ id: "conduction", discipline: "Heat transfer", principle: "Fourier's law", title: "Heat conduction through a wall", display: "Q̇ = k A ΔT ÷ L",
    symbols: [["Q̇", "Heat flow rate", "W", "watt"], ["k", "Thermal conductivity", "W/(m·K)", "watt per metre kelvin"], ["A", "Area", "m²", "square metre"], ["ΔT", "Temperature difference", "K", "kelvin"], ["L", "Wall thickness", "m", "metre"]],
    power: { out: "Q̇", factors: [["k", 1], ["A", 1], ["ΔT", 1], ["L", -1]] },
    assumptions: ["Steady state, one-dimensional conduction.", "Constant conductivity."],
    explanation: "Thicker walls and lower-conductivity materials slow heat flow, which is the idea behind insulation.",
    derivation: ["Fourier's law: heat flux q = −k dT/dx.", "In steady state through a plane wall, the temperature varies linearly, so dT/dx = −ΔT ÷ L.", "Multiplying by area: Q̇ = k A ΔT ÷ L."],
    example: { prompt: "A brick wall (k = 0.7 W/(m·K)) is 10 m² and 0.2 m thick with 15 K across it. Find Q̇.", target: "Q̇", given: { k: 0.7, A: 10, "ΔT": 15, L: 0.2 } },
    practice: { question: "What thickness of insulation (k = 0.04) limits loss to 60 W over 5 m² with ΔT = 30 K?", answer: "0.1 m", explanation: "L = k A ΔT ÷ Q̇ = 0.04 × 5 × 30 ÷ 60 = 0.1 m.", check: { target: "L", given: { "Q̇": 60, k: 0.04, A: 5, "ΔT": 30 }, value: 0.1 } },
    sources: [cengel] });
  uni({ id: "capacitor-energy", discipline: "Electrical engineering", principle: "Energy in a capacitor", title: "Energy stored by a capacitor", display: "E = ½ C V²",
    symbols: [["E", "Stored energy", "J", "joule"], ["C", "Capacitance", "F", "farad"], ["V", "Voltage", "V", "volt"]],
    power: { out: "E", k: 0.5, kText: "½", factors: [["C", 1], ["V", 2]] },
    assumptions: ["An ideal capacitor with no leakage."],
    explanation: "Energy grows with the square of voltage, which is why high-voltage capacitors are dangerous even when switched off.",
    derivation: ["Moving a small charge dq onto a capacitor at voltage v = q/C needs work dW = v dq = (q/C) dq.", "Integrating from 0 to Q gives W = Q² ÷ 2C.", "Using Q = C V: E = ½ C V²."],
    example: { prompt: "A 470 μF capacitor is charged to 12 V. Find the energy stored.", target: "E", given: { C: 470e-6, V: 12 } },
    practice: { question: "What voltage stores 2 J in a 1,000 μF capacitor?", answer: "about 63.2 V", explanation: "V = √(2E ÷ C) = √(4 ÷ 0.001) = √4,000 ≈ 63.2 V.", check: { target: "V", given: { E: 2, C: 0.001 }, value: 63.246 } },
    sources: [theraja, halliday] });
  uni({ id: "shaft-power", discipline: "Mechanical engineering", principle: "Power transmitted by a shaft", title: "Power, torque and speed", display: "P = 2π N T ÷ 60",
    symbols: [["P", "Power", "W", "watt"], ["N", "Rotational speed", "rpm", "revolutions per minute"], ["T", "Torque", "N·m", "newton metre"]],
    power: { out: "P", k: 2 * Math.PI / 60, kText: "2π/60", factors: [["N", 1], ["T", 1]] },
    assumptions: ["Steady rotation; N in revolutions per minute."],
    explanation: "A motor's power is torque times angular speed. At the same power, a slower shaft must carry more torque.",
    derivation: ["Work per revolution by a torque T is T × 2π.", "N rpm is N ÷ 60 revolutions per second.", "Power = work per second = 2π T N ÷ 60."],
    example: { prompt: "A shaft turns at 1,500 rpm carrying 100 N·m. Find the power.", target: "P", given: { N: 1500, T: 100 } },
    practice: { question: "A 15 kW motor runs at 1,450 rpm. Find the torque.", answer: "about 98.8 N·m", explanation: "T = 60 P ÷ (2π N) = 900,000 ÷ 9,110.6 ≈ 98.8 N·m.", check: { target: "T", given: { P: 15000, N: 1450 }, value: 98.785 } },
    sources: [{ title: "Shigley's Mechanical Engineering Design", author: "Richard G. Budynas and J. Keith Nisbett", publisher: "McGraw-Hill" }] });
  uni({ id: "rc-time-constant", discipline: "Electrical engineering", principle: "RC time constant", title: "How fast a capacitor charges", display: "τ = R C",
    symbols: [["τ", "Time constant", "s", "second"], ["R", "Resistance", "Ω", "ohm"], ["C", "Capacitance", "F", "farad"]],
    power: { out: "τ", factors: [["R", 1], ["C", 1]] },
    assumptions: ["Series RC circuit charged from a constant voltage."],
    explanation: "After one time constant a charging capacitor reaches about 63% of the supply voltage; after five, it is essentially full.",
    derivation: ["Kirchhoff's voltage law: V₀ = R i + q/C, with i = dq/dt.", "Solving gives q = C V₀ (1 − e^(−t/RC)).", "The exponent's scale RC is the time constant τ."],
    example: { prompt: "A 10 kΩ resistor charges a 100 μF capacitor. Find τ.", target: "τ", given: { R: 10000, C: 100e-6 } },
    practice: { question: "What capacitance gives τ = 2 s with R = 20 kΩ?", answer: "100 μF", explanation: "C = τ ÷ R = 2 ÷ 20,000 = 1 × 10⁻⁴ F = 100 μF.", check: { target: "C", given: { "τ": 2, R: 20000 }, value: 1e-4 } },
    sources: [theraja] });

  /* ---------------- JAMB calculators, grouped under syllabus topics ----------------
     j(id, topic, principle, title, display, symbols, maths, assumptions, explanation, [prompt, target, given], [question, answer, working, target, given, value], source) */
  const written = { status: "draft", reviewer: null, lastReviewed: null, note: "Written by GradePath and recomputed by its tests. Awaiting review by a subject teacher." };
  const economics = { title: "JAMB 2027 Economics syllabus", author: "Joint Admissions and Matriculation Board", publisher: "JAMB" };
  const accounts = { title: "JAMB 2027 Principles of Accounts syllabus", author: "Joint Admissions and Matriculation Board", publisher: "JAMB" };
  const j = (id, discipline, principle, title, display, symbols, how, assumptions, explanation, e, p, source) => add({
    id, discipline, principle, title, display, symbols, ...how, assumptions, explanation, review: written, sources: [source],
    example: { prompt: e[0], target: e[1], given: e[2] },
    practice: { question: p[0], answer: p[1], explanation: p[2], check: { target: p[3], given: p[4], value: p[5] } } });
  const by = (out, factors, k, kText) => ({ power: k === undefined ? { out, factors } : { out, k, kText, factors } });
  const only = (target, needs, fn) => ({ solveFor: [target], inputs: () => needs, solver: (t, v) => { if (t !== target) return { error: "Solve for " + target + "." }; const c = need(v, needs); return c || fn(v); } });
  const rad = Math.PI / 180;

  j("impulse", "Mechanics", "Impulse", "Force acting for a time", "I = F t", [["I", "Impulse", "N s", "newton second"], ["F", "Force", "N", "newton"], ["t", "Time", "s", "second"]], by("I", [["F", 1], ["t", 1]]),
    ["The force is steady while it acts."], "Impulse equals the change in momentum. A longer contact time means a smaller force, which is why a goalkeeper draws the hands back.",
    ["A 50 N force acts for 0.2 s. Find the impulse.", "I", { F: 50, t: 0.2 }], ["An impulse of 12 N s is given in 0.04 s. Find the force.", "300 N", "F = I ÷ t = 12 ÷ 0.04 = 300 N.", "F", { I: 12, t: 0.04 }, 300], physics);
  j("friction", "Mechanics", "Limiting friction", "Friction between two surfaces", "F = μ R", [["F", "Limiting friction", "N", "newton"], ["μ", "Coefficient of friction", "—", "number"], ["R", "Normal reaction", "N", "newton"]], by("F", [["μ", 1], ["R", 1]]),
    ["The surfaces are dry and the body is about to slide."], "Friction depends on the surfaces and the normal reaction, not on the area touching.",
    ["A 40 N box rests on a floor with μ = 0.3. Find the limiting friction.", "F", { "μ": 0.3, R: 40 }], ["A 100 N crate just moves when pushed with 25 N. Find μ.", "0.25", "μ = F ÷ R = 25 ÷ 100 = 0.25.", "μ", { F: 25, R: 100 }, 0.25], physics);
  j("pendulum", "Mechanics", "Simple harmonic motion", "Period of a simple pendulum", "T = 2π √(l ÷ g)", [["T", "Period", "s", "second"], ["l", "Length", "m", "metre"], ["g", "Acceleration of free fall", "m/s²", "metre per second squared"]], only("T", ["l", "g"], v => { if (v.l <= 0 || v.g <= 0) return { error: "l and g must be more than zero." }; const T = 2 * Math.PI * Math.sqrt(v.l / v.g); return { value: T, unit: "s", steps: ["T = 2π √(l ÷ g)", "T = 2π √(" + format(v.l) + " ÷ " + format(v.g) + ")", "T = " + format(T) + " s"] }; }),
    ["The swing is small.", "The string is light and doesn't stretch."], "The period depends on length and g, not on the mass of the bob.",
    ["A pendulum is 0.9 m long. Find its period (g = 10 m/s²).", "T", { l: 0.9, g: 10 }], ["Find the period of a 2.5 m pendulum (g = 10 m/s²).", "about 3.14 s", "T = 2π √0.25 = π ≈ 3.14 s.", "T", { l: 2.5, g: 10 }, 3.14159], physics);
  j("mechanical-advantage", "Machines", "Mechanical advantage", "Load compared with effort", "M.A. = L ÷ E", [["MA", "Mechanical advantage", "—", "number"], ["L", "Load", "N", "newton"], ["E", "Effort", "N", "newton"]], by("MA", [["L", 1], ["E", -1]]),
    ["The machine moves at a steady speed."], "A mechanical advantage above 1 means a small effort lifts a larger load. Friction lowers it.",
    ["An effort of 50 N lifts a 200 N load. Find the mechanical advantage.", "MA", { L: 200, E: 50 }], ["A machine with M.A. 5 lifts 600 N. Find the effort.", "120 N", "E = L ÷ M.A. = 600 ÷ 5 = 120 N.", "E", { MA: 5, L: 600 }, 120], physics);
  j("machine-efficiency", "Machines", "Efficiency", "Efficiency of a machine", "η = (M.A. ÷ V.R.) × 100%", [["η", "Efficiency", "%", "percent"], ["MA", "Mechanical advantage", "—", "number"], ["VR", "Velocity ratio", "—", "number"]], by("η", [["MA", 1], ["VR", -1]], 100, "100"),
    ["The velocity ratio is fixed by the shape of the machine."], "Efficiency is useful work out divided by work in. Friction keeps it below 100%.",
    ["A pulley system has M.A. 3 and V.R. 4. Find its efficiency.", "η", { MA: 3, VR: 4 }], ["A machine of V.R. 5 is 80% efficient. Find its M.A.", "4", "M.A. = η × V.R. ÷ 100 = 80 × 5 ÷ 100 = 4.", "MA", { "η": 80, VR: 5 }, 4], physics);
  j("elastic-energy", "Energy", "Elastic potential energy", "Energy in a stretched spring", "E = ½ k e²", [["E", "Energy stored", "J", "joule"], ["k", "Force constant", "N/m", "newton per metre"], ["e", "Extension", "m", "metre"]], by("E", [["k", 1], ["e", 2]], 0.5, "½"),
    ["The spring is within its elastic limit."], "The energy is the area under the force–extension graph.",
    ["A spring of constant 200 N/m is stretched 0.1 m. Find the energy.", "E", { k: 200, e: 0.1 }], ["A spring stores 4 J at an extension of 0.2 m. Find k.", "200 N/m", "k = 2E ÷ e² = 8 ÷ 0.04 = 200 N/m.", "k", { E: 4, e: 0.2 }, 200], physics);
  j("liquid-pressure", "Properties of matter", "Pressure in liquids", "Pressure at a depth", "p = ρ g h", [["p", "Pressure", "Pa", "pascal"], ["ρ", "Density", "kg/m³", "kilogram per cubic metre"], ["g", "Gravitational field strength", "m/s²", "metre per second squared"], ["h", "Depth", "m", "metre"]], by("p", [["ρ", 1], ["g", 1], ["h", 1]]),
    ["The liquid is still.", "Air pressure on the surface isn't included."], "Pressure grows with depth and density and acts equally in all directions.",
    ["Find the pressure 5 m deep in water (ρ = 1,000 kg/m³, g = 10 m/s²).", "p", { "ρ": 1000, g: 10, h: 5 }], ["At what depth in water is the pressure 200,000 Pa? (g = 10 m/s²)", "20 m", "h = p ÷ (ρ g) = 200,000 ÷ 10,000 = 20 m.", "h", { p: 200000, "ρ": 1000, g: 10 }, 20], physics);
  j("upthrust", "Properties of matter", "Archimedes' principle", "Upthrust on a body in a fluid", "U = ρ V g", [["U", "Upthrust", "N", "newton"], ["ρ", "Density of the fluid", "kg/m³", "kilogram per cubic metre"], ["V", "Volume of fluid displaced", "m³", "cubic metre"], ["g", "Gravitational field strength", "m/s²", "metre per second squared"]], by("U", [["ρ", 1], ["V", 1], ["g", 1]]),
    ["Use the density of the fluid, not of the body."], "The upthrust equals the weight of fluid displaced. A body floats when upthrust equals its weight.",
    ["A 0.02 m³ block is fully under water. Find the upthrust (g = 10 m/s²).", "U", { "ρ": 1000, V: 0.02, g: 10 }], ["A body in water feels an upthrust of 50 N. What volume is under water? (g = 10 m/s²)", "0.005 m³", "V = U ÷ (ρ g) = 50 ÷ 10,000 = 0.005 m³.", "V", { U: 50, "ρ": 1000, g: 10 }, 0.005], physics);
  j("boyles-law", "Gas laws", "Boyle's law", "Pressure and volume of a gas", "P₁V₁ = P₂V₂", [["P₂", "New pressure", "same as P₁", "pressure"], ["P₁", "First pressure", "any", "pressure"], ["V₁", "First volume", "any", "volume"], ["V₂", "New volume", "same as V₁", "volume"]], by("P₂", [["P₁", 1], ["V₁", 1], ["V₂", -1]]),
    ["The temperature and amount of gas stay the same.", "Use the same unit on both sides."], "Halving the volume of a gas doubles its pressure.",
    ["A gas at 100 kPa is squeezed from 6 to 2 litres. Find its new pressure.", "P₂", { "P₁": 100, "V₁": 6, "V₂": 2 }], ["A gas of 400 cm³ at 760 mmHg is taken to 950 mmHg. Find its new volume.", "320 cm³", "V₂ = P₁V₁ ÷ P₂ = 760 × 400 ÷ 950 = 320 cm³.", "V₂", { "P₁": 760, "V₁": 400, "P₂": 950 }, 320], chemistry);
  j("charles-law", "Gas laws", "Charles's law", "Volume and temperature of a gas", "V₁ ÷ T₁ = V₂ ÷ T₂", [["V₂", "New volume", "same as V₁", "volume"], ["V₁", "First volume", "any", "volume"], ["T₁", "First temperature", "K", "kelvin"], ["T₂", "New temperature", "K", "kelvin"]], by("V₂", [["V₁", 1], ["T₂", 1], ["T₁", -1]]),
    ["The pressure and amount of gas stay the same.", "Temperatures are in kelvin (K = °C + 273)."], "A gas grows in volume in step with its kelvin temperature.",
    ["300 cm³ of gas at 27 °C (300 K) is heated to 127 °C (400 K). Find its volume.", "V₂", { "V₁": 300, "T₁": 300, "T₂": 400 }], ["A gas fills 2 dm³ at 300 K. At what temperature does it fill 3 dm³?", "450 K", "T₂ = V₂T₁ ÷ V₁ = 3 × 300 ÷ 2 = 450 K.", "T₂", { "V₁": 2, "T₁": 300, "V₂": 3 }, 450], chemistry);
  j("general-gas", "Gas laws", "General gas equation", "Pressure, volume and temperature together", "P₁V₁ ÷ T₁ = P₂V₂ ÷ T₂", [["V₂", "New volume", "same as V₁", "volume"], ["P₁", "First pressure", "any", "pressure"], ["V₁", "First volume", "any", "volume"], ["T₁", "First temperature", "K", "kelvin"], ["P₂", "New pressure", "same as P₁", "pressure"], ["T₂", "New temperature", "K", "kelvin"]], by("V₂", [["P₁", 1], ["V₁", 1], ["T₂", 1], ["T₁", -1], ["P₂", -1]]),
    ["The amount of gas stays the same.", "Temperatures are in kelvin.", "s.t.p. is 273 K and 760 mmHg (about 101,325 Pa)."], "Joins Boyle's, Charles's and the pressure law. It is often used to change a volume to s.t.p.",
    ["A gas fills 200 cm³ at 300 K and 750 mmHg. Find its volume at 360 K and 900 mmHg.", "V₂", { "P₁": 750, "V₁": 200, "T₁": 300, "P₂": 900, "T₂": 360 }], ["A gas fills 546 cm³ at 546 K and 760 mmHg. Find its volume at s.t.p.", "273 cm³", "V₂ = 760 × 546 × 273 ÷ (546 × 760) = 273 cm³.", "V₂", { "P₁": 760, "V₁": 546, "T₁": 546, "P₂": 760, "T₂": 273 }, 273], chemistry);
  j("latent-heat", "Heat", "Latent heat", "Heat to melt or boil", "Q = m L", [["Q", "Heat", "J", "joule"], ["m", "Mass", "kg", "kilogram"], ["L", "Specific latent heat", "J/kg", "joule per kilogram"]], by("Q", [["m", 1], ["L", 1]]),
    ["The temperature doesn't change during melting or boiling."], "Latent heat changes the state of a substance without changing its temperature.",
    ["Find the heat needed to melt 0.5 kg of ice (L = 336,000 J/kg).", "Q", { m: 0.5, L: 336000 }], ["4,520 J boils away 0.002 kg of water. Find L.", "2,260,000 J/kg", "L = Q ÷ m = 4,520 ÷ 0.002 = 2.26 × 10⁶ J/kg.", "L", { Q: 4520, m: 0.002 }, 2260000], physics);
  j("linear-expansion", "Heat", "Linear expansion", "Increase in length on heating", "e = α l θ", [["e", "Increase in length", "m", "metre"], ["α", "Linear expansivity", "1/K", "per kelvin"], ["l", "First length", "m", "metre"], ["θ", "Rise in temperature", "K", "kelvin"]], by("e", [["α", 1], ["l", 1], ["θ", 1]]),
    ["The material is the same throughout."], "Area expansivity is 2α and cubic expansivity is 3α.",
    ["A 10 m rail (α = 1.2 × 10⁻⁵ /K) warms by 30 K. Find the increase.", "e", { "α": 1.2e-5, l: 10, "θ": 30 }], ["A 2 m rod grows 0.0038 m when heated by 100 K. Find α.", "1.9 × 10⁻⁵ /K", "α = e ÷ (l θ) = 0.0038 ÷ 200 = 1.9 × 10⁻⁵ /K.", "α", { e: 0.0038, l: 2, "θ": 100 }, 1.9e-5], physics);
  j("echo", "Waves", "Echo", "Distance from an echo", "d = v t ÷ 2", [["d", "Distance to the wall", "m", "metre"], ["v", "Speed of sound", "m/s", "metre per second"], ["t", "Time for the echo", "s", "second"]], by("d", [["v", 1], ["t", 1]], 0.5, "½"),
    ["Sound goes to the wall and back.", "The air is still."], "Sound travels twice the distance, so divide by two.",
    ["An echo returns after 2 s (v = 340 m/s). How far is the wall?", "d", { v: 340, t: 2 }], ["A cliff is 510 m away. How long does the echo take? (v = 340 m/s)", "3 s", "t = 2d ÷ v = 1,020 ÷ 340 = 3 s.", "t", { d: 510, v: 340 }, 3], physics);
  j("snells-law", "Light", "Snell's law", "Refractive index from angles", "n = sin i ÷ sin r", [["n", "Refractive index", "—", "number"], ["i", "Angle of incidence", "°", "degree"], ["r", "Angle of refraction", "°", "degree"]], only("n", ["i", "r"], v => { if (!(v.i > 0 && v.i < 90 && v.r > 0 && v.r < 90)) return { error: "Use angles between 0° and 90°." }; const n = Math.sin(v.i * rad) / Math.sin(v.r * rad); return { value: n, unit: "", steps: ["n = sin i ÷ sin r", "n = sin " + format(v.i) + "° ÷ sin " + format(v.r) + "°", "n = " + format(n)] }; }),
    ["Light goes from air into the material.", "Angles are measured from the normal."], "Light bends towards the normal when it slows down in a denser material.",
    ["Light enters glass at 60° and bends to 35°. Find n.", "n", { i: 60, r: 35 }], ["Light goes from air at 45° and bends to 30°. Find n.", "about 1.41", "n = sin 45° ÷ sin 30° = 0.7071 ÷ 0.5 = 1.414.", "n", { i: 45, r: 30 }, 1.41421], physics);
  j("apparent-depth", "Light", "Real and apparent depth", "Why a pool looks shallow", "n = real depth ÷ apparent depth", [["n", "Refractive index", "—", "number"], ["R", "Real depth", "m", "metre"], ["A", "Apparent depth", "m", "metre"]], by("n", [["R", 1], ["A", -1]]),
    ["You look straight down from air."], "Light bends away from the normal as it leaves water, so the bottom looks nearer.",
    ["A pool 4 m deep looks 3 m deep. Find n.", "n", { R: 4, A: 3 }], ["A glass block 6 cm thick has n = 1.5. How thick does it look?", "4 cm", "A = R ÷ n = 6 ÷ 1.5 = 4 cm (use the same unit for both).", "A", { n: 1.5, R: 6 }, 4], physics);
  j("magnification", "Light", "Linear magnification", "Size of an image", "m = v ÷ u", [["m", "Magnification", "—", "number"], ["v", "Image distance", "cm", "centimetre"], ["u", "Object distance", "cm", "centimetre"]], by("m", [["v", 1], ["u", -1]]),
    ["Sizes only: signs are left out."], "The same number equals image height divided by object height.",
    ["An object 10 cm from a lens gives an image 30 cm away. Find m.", "m", { v: 30, u: 10 }], ["An image is 4 times as large as the object, which is 15 cm away. Find v.", "60 cm", "v = m u = 4 × 15 = 60 cm.", "v", { m: 4, u: 15 }, 60], physics);
  j("resistivity", "Electricity", "Resistivity", "Resistance of a wire", "R = ρ l ÷ A", [["R", "Resistance", "Ω", "ohm"], ["ρ", "Resistivity", "Ω m", "ohm metre"], ["l", "Length", "m", "metre"], ["A", "Area of cross-section", "m²", "square metre"]], by("R", [["ρ", 1], ["l", 1], ["A", -1]]),
    ["The temperature is steady and the wire is even."], "Long, thin wires resist more than short, thick ones.",
    ["Find the resistance of 2 m of wire (ρ = 5 × 10⁻⁷ Ω m, A = 1 × 10⁻⁶ m²).", "R", { "ρ": 5e-7, l: 2, A: 1e-6 }], ["A 10 m wire of area 2 × 10⁻⁶ m² has resistance 5 Ω. Find ρ.", "1 × 10⁻⁶ Ω m", "ρ = R A ÷ l = 5 × 2 × 10⁻⁶ ÷ 10 = 1 × 10⁻⁶ Ω m.", "ρ", { R: 5, l: 10, A: 2e-6 }, 1e-6], physics);
  j("parallel-resistors", "Electricity", "Resistors in parallel", "Two resistors side by side", "1/R = 1/R₁ + 1/R₂", [["R", "Combined resistance", "Ω", "ohm"], ["R₁", "First resistor", "Ω", "ohm"], ["R₂", "Second resistor", "Ω", "ohm"]], only("R", ["R₁", "R₂"], v => { if (v["R₁"] <= 0 || v["R₂"] <= 0) return { error: "Resistances must be more than zero." }; const R = v["R₁"] * v["R₂"] / (v["R₁"] + v["R₂"]); return { value: R, unit: "Ω", steps: ["R = R₁R₂ ÷ (R₁ + R₂)", "R = " + format(v["R₁"]) + " × " + format(v["R₂"]) + " ÷ " + format(v["R₁"] + v["R₂"]), "R = " + format(R) + " Ω"] }; }),
    ["Only two resistors. For more, join them two at a time."], "The answer is always smaller than the smaller resistor. In series, simply add.",
    ["Find the resistance of 6 Ω and 3 Ω in parallel.", "R", { "R₁": 6, "R₂": 3 }], ["Find the resistance of 20 Ω and 5 Ω in parallel.", "4 Ω", "R = 20 × 5 ÷ 25 = 4 Ω.", "R", { "R₁": 20, "R₂": 5 }, 4], physics);
  j("transformer", "Electricity", "Transformer equation", "Voltage and turns", "Eₛ ÷ Eₚ = Nₛ ÷ Nₚ", [["Eₛ", "Secondary voltage", "V", "volt"], ["Eₚ", "Primary voltage", "V", "volt"], ["Nₛ", "Secondary turns", "—", "number"], ["Nₚ", "Primary turns", "—", "number"]], by("Eₛ", [["Eₚ", 1], ["Nₛ", 1], ["Nₚ", -1]]),
    ["The transformer is ideal and uses a.c."], "More turns on the secondary steps the voltage up and the current down.",
    ["A 240 V supply feeds 1,000 turns. The secondary has 50 turns. Find its voltage.", "Eₛ", { "Eₚ": 240, "Nₛ": 50, "Nₚ": 1000 }], ["240 V is stepped down to 12 V with 2,000 primary turns. Find the secondary turns.", "100", "Nₛ = Nₚ Eₛ ÷ Eₚ = 2,000 × 12 ÷ 240 = 100.", "Nₛ", { "Eₛ": 12, "Eₚ": 240, "Nₚ": 2000 }, 100], physics);
  j("capacitance", "Electricity", "Capacitance", "Charge on a capacitor", "Q = C V", [["Q", "Charge", "C", "coulomb"], ["C", "Capacitance", "F", "farad"], ["V", "Voltage", "V", "volt"]], by("Q", [["C", 1], ["V", 1]]),
    ["The capacitor is fully charged."], "Capacitors in parallel add; in series their reciprocals add, the opposite of resistors.",
    ["A 2 × 10⁻⁶ F capacitor is charged to 100 V. Find the charge.", "Q", { C: 2e-6, V: 100 }], ["A capacitor holds 0.006 C at 200 V. Find C.", "3 × 10⁻⁵ F", "C = Q ÷ V = 0.006 ÷ 200 = 3 × 10⁻⁵ F (30 μF).", "C", { Q: 0.006, V: 200 }, 3e-5], physics);
  j("electricity-bill", "Electricity", "Cost of electricity", "Kilowatt-hours to naira", "Cost = P t × rate", [["Cost", "Cost", "₦", "naira"], ["P", "Power", "kW", "kilowatt"], ["t", "Time", "h", "hour"], ["rate", "Price of one kWh", "₦/kWh", "naira per kilowatt-hour"]], by("Cost", [["P", 1], ["t", 1], ["rate", 1]]),
    ["Power is in kilowatts, so divide watts by 1,000 first."], "One kilowatt-hour is one unit on the meter and equals 3.6 × 10⁶ J.",
    ["A 2 kW heater runs for 3 hours at ₦50 a unit. Find the cost.", "Cost", { P: 2, t: 3, rate: 50 }], ["A 0.1 kW bulb costs ₦300 to run at ₦60 a unit. For how many hours was it on?", "50 h", "t = Cost ÷ (P × rate) = 300 ÷ 6 = 50 h.", "t", { Cost: 300, P: 0.1, rate: 60 }, 50], physics);
  j("photon-energy", "Modern physics", "Planck's equation", "Energy of a photon", "E = h f", [["E", "Energy", "J", "joule"], ["h", "Planck constant", "J s", "joule second"], ["f", "Frequency", "Hz", "hertz"]], by("E", [["h", 1], ["f", 1]]),
    ["h = 6.63 × 10⁻³⁴ J s."], "Light comes in packets called photons. Higher frequency means more energy.",
    ["Find the energy of a photon of frequency 5 × 10¹⁴ Hz.", "E", { h: 6.63e-34, f: 5e14 }], ["A photon has 1.326 × 10⁻¹⁸ J. Find its frequency.", "2 × 10¹⁵ Hz", "f = E ÷ h = 1.326 × 10⁻¹⁸ ÷ 6.63 × 10⁻³⁴ = 2 × 10¹⁵ Hz.", "f", { E: 1.326e-18, h: 6.63e-34 }, 2e15], physics);
  j("half-life", "Modern physics", "Radioactive decay", "Amount left after some time", "N = N₀ × (½)^(t ÷ T)", [["N", "Amount left", "same as N₀", "amount"], ["N₀", "First amount", "any", "amount"], ["t", "Time passed", "same as T", "time"], ["T", "Half-life", "any", "time"]], only("N", ["N₀", "t", "T"], v => { if (v.T <= 0 || v.t < 0) return { error: "The half-life must be more than zero." }; const n = v.t / v.T, N = v["N₀"] * Math.pow(0.5, n); return { value: N, unit: "", steps: ["Number of half-lives = t ÷ T = " + format(n), "N = " + format(v["N₀"]) + " × (½)^" + format(n), "N = " + format(N)] }; }),
    ["Time and half-life use the same unit."], "Half of what remains decays in each half-life, so it is never quite finished.",
    ["80 g of a source has a half-life of 5 days. How much is left after 15 days?", "N", { "N₀": 80, t: 15, T: 5 }], ["6,400 atoms have a half-life of 2 hours. How many are left after 12 hours?", "100", "12 ÷ 2 = 6 half-lives; 6,400 ÷ 2⁶ = 100.", "N", { "N₀": 6400, t: 12, T: 2 }, 100], physics);
  j("electrolysis", "Electrochemistry", "Faraday's laws", "Mass set free in electrolysis", "m = M I t ÷ (z F)", [["m", "Mass set free", "g", "gram"], ["M", "Molar mass", "g/mol", "gram per mole"], ["I", "Current", "A", "ampere"], ["t", "Time", "s", "second"], ["z", "Charge on the ion", "—", "number"]], by("m", [["M", 1], ["I", 1], ["t", 1], ["z", -1]], 1 / 96500, "1/F"),
    ["F = 96,500 C/mol.", "Time is in seconds.", "All the current goes into the reaction."], "The mass set free grows with the charge passed. An ion with a charge of 2 needs twice as many electrons.",
    ["2 A flows for 965 s through copper(II) sulphate (M = 64, z = 2). Find the mass of copper.", "m", { M: 64, I: 2, t: 965, z: 2 }], ["How long must 5 A flow to set free 10.8 g of silver (M = 108, z = 1)?", "1,930 s", "t = m z F ÷ (M I) = 10.8 × 96,500 ÷ 540 = 1,930 s.", "t", { m: 10.8, M: 108, I: 5, z: 1 }, 1930], chemistry);
  j("dilution", "Chemistry", "Dilution", "Making a weaker solution", "C₁V₁ = C₂V₂", [["C₂", "New concentration", "mol/dm³", "mole per cubic decimetre"], ["C₁", "First concentration", "mol/dm³", "mole per cubic decimetre"], ["V₁", "First volume", "cm³", "cubic centimetre"], ["V₂", "New volume", "cm³", "cubic centimetre"]], by("C₂", [["C₁", 1], ["V₁", 1], ["V₂", -1]]),
    ["Only water is added, so the number of moles stays the same."], "Water to add is V₂ − V₁.",
    ["50 cm³ of 2 mol/dm³ acid is made up to 200 cm³. Find the new concentration.", "C₂", { "C₁": 2, "V₁": 50, "V₂": 200 }], ["To what volume must 25 cm³ of 1 mol/dm³ acid be diluted to give 0.1 mol/dm³?", "250 cm³", "V₂ = C₁V₁ ÷ C₂ = 25 ÷ 0.1 = 250 cm³.", "V₂", { "C₁": 1, "V₁": 25, "C₂": 0.1 }, 250], chemistry);
  j("titration", "Chemistry", "Titration", "Acid and base at the end point", "CₐVₐ ÷ (C_bV_b) = nₐ ÷ n_b", [["Cₐ", "Acid concentration", "mol/dm³", "mole per cubic decimetre"], ["Vₐ", "Acid volume", "cm³", "cubic centimetre"], ["C_b", "Base concentration", "mol/dm³", "mole per cubic decimetre"], ["V_b", "Base volume", "cm³", "cubic centimetre"], ["nₐ", "Moles of acid in the equation", "—", "number"], ["n_b", "Moles of base in the equation", "—", "number"]], by("Cₐ", [["C_b", 1], ["V_b", 1], ["nₐ", 1], ["Vₐ", -1], ["n_b", -1]]),
    ["Take nₐ and n_b from the balanced equation."], "For H₂SO₄ + 2NaOH, nₐ is 1 and n_b is 2.",
    ["20 cm³ of H₂SO₄ neutralizes 25 cm³ of 0.1 mol/dm³ NaOH. Find the acid concentration.", "Cₐ", { "Vₐ": 20, "C_b": 0.1, "V_b": 25, "nₐ": 1, "n_b": 2 }], ["25 cm³ of NaOH needs 20 cm³ of 0.1 mol/dm³ HCl. Find the base concentration.", "0.08 mol/dm³", "C_b = 0.1 × 20 × 1 ÷ (25 × 1) = 0.08 mol/dm³.", "C_b", { "Cₐ": 0.1, "Vₐ": 20, "V_b": 25, "nₐ": 1, "n_b": 1 }, 0.08], chemistry);
  j("molar-volume", "Chemistry", "Molar volume", "Volume of a gas at s.t.p.", "V = n Vₘ", [["V", "Volume of gas", "dm³", "cubic decimetre"], ["n", "Amount of gas", "mol", "mole"], ["Vₘ", "Molar volume", "dm³/mol", "cubic decimetre per mole"]], by("V", [["n", 1], ["Vₘ", 1]]),
    ["Vₘ = 22.4 dm³/mol at s.t.p. (273 K, 760 mmHg)."], "One mole of any gas fills 22.4 dm³ at s.t.p.",
    ["Find the volume of 0.5 mol of oxygen at s.t.p.", "V", { n: 0.5, "Vₘ": 22.4 }], ["How many moles are in 5.6 dm³ of gas at s.t.p.?", "0.25 mol", "n = V ÷ 22.4 = 5.6 ÷ 22.4 = 0.25 mol.", "n", { V: 5.6, "Vₘ": 22.4 }, 0.25], chemistry);
  j("grahams-law", "Chemistry", "Graham's law", "Comparing how fast gases spread", "r₁ ÷ r₂ = √(M₂ ÷ M₁)", [["ratio", "Rate of gas 1 ÷ rate of gas 2", "—", "number"], ["M₁", "Molar mass of gas 1", "g/mol", "gram per mole"], ["M₂", "Molar mass of gas 2", "g/mol", "gram per mole"]], only("ratio", ["M₁", "M₂"], v => { if (v["M₁"] <= 0 || v["M₂"] <= 0) return { error: "Molar masses must be more than zero." }; const r = Math.sqrt(v["M₂"] / v["M₁"]); return { value: r, unit: "", steps: ["r₁ ÷ r₂ = √(M₂ ÷ M₁)", "r₁ ÷ r₂ = √(" + format(v["M₂"]) + " ÷ " + format(v["M₁"]) + ")", "Gas 1 spreads " + format(r) + " times as fast as gas 2"] }; }),
    ["Both gases are at the same temperature and pressure."], "Lighter gases spread faster.",
    ["Compare hydrogen (M = 2) with oxygen (M = 32).", "ratio", { "M₁": 2, "M₂": 32 }], ["Compare methane (M = 16) with sulphur dioxide (M = 64).", "2", "r₁ ÷ r₂ = √(64 ÷ 16) = 2.", "ratio", { "M₁": 16, "M₂": 64 }, 2], chemistry);
  j("ph", "Chemistry", "pH", "Acidity from hydrogen ions", "pH = −log₁₀[H⁺]", [["pH", "pH", "—", "number"], ["H", "Hydrogen ion concentration [H⁺]", "mol/dm³", "mole per cubic decimetre"], ["pOH", "pOH", "—", "number"]], { ...only("pH", ["H"], v => { if (v.H <= 0) return { error: "[H⁺] must be more than zero." }; const p = -Math.log10(v.H); return { value: p, unit: "", steps: ["pH = −log₁₀[H⁺] = −log₁₀(" + format(v.H) + ")", "pH = " + format(p), "pOH = 14 − pH = " + format(14 - p)] }; }) },
    ["The solution is at 25 °C, where pH + pOH = 14."], "Each step of 1 in pH is a tenfold change in acidity. Below 7 is acidic; above 7 is alkaline.",
    ["Find the pH when [H⁺] = 0.001 mol/dm³.", "pH", { H: 0.001 }], ["Find the pH of 0.01 mol/dm³ HCl.", "2", "HCl gives [H⁺] = 10⁻² so pH = 2.", "pH", { H: 0.01 }, 2], chemistry);
  j("ap-term", "Sequences", "Arithmetic progression", "The nth term of an A.P.", "Tₙ = a + (n − 1)d", [["Tₙ", "nth term", "—", "number"], ["a", "First term", "—", "number"], ["n", "Position", "—", "number"], ["d", "Common difference", "—", "number"]], only("Tₙ", ["a", "n", "d"], v => { const T = v.a + (v.n - 1) * v.d; return { value: T, unit: "", steps: ["Tₙ = a + (n − 1)d", "Tₙ = " + format(v.a) + " + (" + format(v.n) + " − 1) × " + format(v.d), "Tₙ = " + format(T)] }; }),
    ["The same number is added each time."], "Find d by taking any term from the next one.",
    ["Find the 10th term of 3, 7, 11, …", "Tₙ", { a: 3, n: 10, d: 4 }], ["Find the 20th term of 50, 47, 44, …", "−7", "T₂₀ = 50 + 19 × (−3) = −7.", "Tₙ", { a: 50, n: 20, d: -3 }, -7], maths);
  j("ap-sum", "Sequences", "Arithmetic series", "Sum of an A.P.", "Sₙ = n/2 [2a + (n − 1)d]", [["Sₙ", "Sum of n terms", "—", "number"], ["n", "Number of terms", "—", "number"], ["a", "First term", "—", "number"], ["d", "Common difference", "—", "number"]], only("Sₙ", ["n", "a", "d"], v => { const S = v.n / 2 * (2 * v.a + (v.n - 1) * v.d); return { value: S, unit: "", steps: ["Sₙ = n/2 [2a + (n − 1)d]", "Sₙ = " + format(v.n / 2) + " × [" + format(2 * v.a) + " + " + format((v.n - 1) * v.d) + "]", "Sₙ = " + format(S)] }; }),
    ["The terms form an A.P."], "If you know the last term l, use Sₙ = n(a + l) ÷ 2.",
    ["Find the sum of the first 10 terms of 2, 5, 8, …", "Sₙ", { n: 10, a: 2, d: 3 }], ["Add the whole numbers from 1 to 100.", "5,050", "S = 50 × (2 + 99) = 5,050.", "Sₙ", { n: 100, a: 1, d: 1 }, 5050], maths);
  j("gp-term", "Sequences", "Geometric progression", "The nth term of a G.P.", "Tₙ = a rⁿ⁻¹", [["Tₙ", "nth term", "—", "number"], ["a", "First term", "—", "number"], ["r", "Common ratio", "—", "number"], ["n", "Position", "—", "number"]], only("Tₙ", ["a", "r", "n"], v => { const T = v.a * Math.pow(v.r, v.n - 1); return Number.isFinite(T) ? { value: T, unit: "", steps: ["Tₙ = a rⁿ⁻¹", "Tₙ = " + format(v.a) + " × " + format(v.r) + "^" + format(v.n - 1), "Tₙ = " + format(T)] } : { error: "These values don't give a real answer." }; }),
    ["Each term is multiplied by the same number."], "Find r by dividing any term by the one before it.",
    ["Find the 6th term of 3, 6, 12, …", "Tₙ", { a: 3, r: 2, n: 6 }], ["Find the 5th term of 81, 27, 9, …", "1", "T₅ = 81 × (1/3)⁴ = 1.", "Tₙ", { a: 81, r: 1 / 3, n: 5 }, 1], maths);
  j("distance-points", "Coordinate geometry", "Distance formula", "Distance between two points", "d = √[(x₂ − x₁)² + (y₂ − y₁)²]", [["d", "Distance", "—", "units"], ["x₁", "x of point 1", "—", "number"], ["y₁", "y of point 1", "—", "number"], ["x₂", "x of point 2", "—", "number"], ["y₂", "y of point 2", "—", "number"]], only("d", ["x₁", "y₁", "x₂", "y₂"], v => { const x = v["x₂"] - v["x₁"], y = v["y₂"] - v["y₁"], d = Math.hypot(x, y); return { value: d, unit: "", steps: ["d = √[(x₂ − x₁)² + (y₂ − y₁)²]", "d = √[(" + format(x) + ")² + (" + format(y) + ")²]", "d = " + format(d)] }; }),
    ["Both axes use the same scale."], "This is Pythagoras' theorem on a graph.",
    ["Find the distance from (1, 2) to (4, 6).", "d", { "x₁": 1, "y₁": 2, "x₂": 4, "y₂": 6 }], ["Find the distance from (−2, 1) to (3, 13).", "13", "d = √(5² + 12²) = 13.", "d", { "x₁": -2, "y₁": 1, "x₂": 3, "y₂": 13 }, 13], maths);
  j("sphere-volume", "Mensuration", "Volume of a sphere", "Space inside a ball", "V = 4/3 π r³", [["V", "Volume", "cm³", "cubic centimetre"], ["π", "Pi (3.142 or 22/7)", "—", "number"], ["r", "Radius", "cm", "centimetre"]], by("V", [["π", 1], ["r", 3]], 4 / 3, "4/3"),
    ["The shape is a full sphere. Halve the answer for a hemisphere."], "The surface area of a sphere is 4πr².",
    ["Find the volume of a ball of radius 3 cm.", "V", { "π": 3.142, r: 3 }], ["Find the volume of a sphere of radius 6 cm.", "about 904.9 cm³ (288π)", "V = 4/3 × 3.142 × 216 = 904.9 cm³.", "V", { "π": 3.142, r: 6 }, 904.896], maths);
  j("sector-area", "Mensuration", "Sector of a circle", "Area of a slice of a circle", "A = (θ ÷ 360) π r²", [["A", "Area", "cm²", "square centimetre"], ["θ", "Angle at the centre", "°", "degree"], ["r", "Radius", "cm", "centimetre"]], by("A", [["θ", 1], ["r", 2]], Math.PI / 360, "π/360"),
    ["The angle is in degrees."], "Arc length is (θ ÷ 360) × 2πr.",
    ["Find the area of a 90° sector of radius 14 cm.", "A", { "θ": 90, r: 14 }], ["Find the area of a 60° sector of radius 6 cm.", "about 18.85 cm² (6π)", "A = 60/360 × π × 36 = 6π ≈ 18.85 cm².", "A", { "θ": 60, r: 6 }, 18.84956], maths);
  j("demand-elasticity", "Economics", "Price elasticity of demand", "How buyers react to price", "E = %ΔQ ÷ %ΔP", [["E", "Elasticity (size only)", "—", "number"], ["Q", "Change in quantity demanded", "%", "percent"], ["P", "Change in price", "%", "percent"]], by("E", [["Q", 1], ["P", -1]]),
    ["Only price changes.", "The minus sign is left out."], "Above 1 is elastic, below 1 is inelastic and exactly 1 is unitary.",
    ["Price rises by 10% and quantity falls by 25%. Find E.", "E", { Q: 25, P: 10 }], ["Demand has E = 0.4. By how much does quantity change if price changes by 20%?", "8%", "%ΔQ = E × %ΔP = 0.4 × 20 = 8%.", "Q", { E: 0.4, P: 20 }, 8], economics);
  j("straight-line-depreciation", "Accounts", "Straight-line depreciation", "Yearly loss in value of an asset", "D = (C − S) ÷ n", [["D", "Depreciation a year", "₦", "naira"], ["C", "Cost", "₦", "naira"], ["S", "Scrap value", "₦", "naira"], ["n", "Useful life", "years", "years"]], only("D", ["C", "S", "n"], v => { if (v.n <= 0) return { error: "The useful life must be more than zero." }; const D = (v.C - v.S) / v.n; return { value: D, unit: "₦", steps: ["D = (C − S) ÷ n", "D = (" + format(v.C) + " − " + format(v.S) + ") ÷ " + format(v.n), "D = " + format(D) + " a year"] }; }),
    ["The same amount is charged every year."], "The reducing-balance method charges a fixed percentage of the book value instead.",
    ["A van costs ₦900,000, lasts 5 years and has scrap value ₦100,000. Find D.", "D", { C: 900000, S: 100000, n: 5 }], ["A machine costs ₦500,000, lasts 8 years and has scrap value ₦20,000. Find D.", "₦60,000", "D = 480,000 ÷ 8 = ₦60,000.", "D", { C: 500000, S: 20000, n: 8 }, 60000], accounts);

  L.engineering.topics.push(...topics);
  root.GradePathFormulasMore = topics;
  if (typeof module !== "undefined" && module.exports) module.exports = topics;
})(typeof window === "undefined" ? globalThis : window);
