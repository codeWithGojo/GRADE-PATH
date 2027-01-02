/* Calculation questions for WAEC practice. Every number is worked out here, never typed in, and each template also gives the
   sum as text ("check") so a test can work it out a second way. Used by waec-generate.js for objective and theory questions. */
(function (root) {
  "use strict";

  const templates = [];
  /* slugs: subjects that use it. topic: title in the syllabus map. level 1 to 7. make(r) returns { q, a, u, w, s, c, m, dp, f }:
     question, answer, unit, wrong answers with a reason to exist, steps, check, common mistake, decimal places, formatter. */
  const add = (slugs, topic, level, name, make) => templates.push({ slugs: slugs.split(" "), topic, level, name, make });

  const int = (r, a, b) => a + Math.floor(r() * (b - a + 1));
  const pick = (r, list) => list[Math.floor(r() * list.length)];
  const gcd = (a, b) => b ? gcd(b, a % b) : Math.abs(a);
  const round = (v, dp) => { const p = 10 ** dp; return Math.round((v + Number.EPSILON * Math.sign(v)) * p) / p; };
  function num(v, dp = 2) {
    const n = round(v, dp), [whole, part] = Math.abs(n).toString().split(".");
    return (n < 0 ? "−" : "") + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (part ? "." + part : "");
  }
  const frac = (a, b) => { const g = gcd(a, b) || 1, s = b < 0 ? -1 : 1, x = s * a / g, y = s * b / g; return y === 1 ? num(x) : "$" + (x < 0 ? "−" : "") + "\\frac{" + Math.abs(x) + "}{" + y + "}$"; };
  const signed = n => (n < 0 ? "− " : "+ ") + Math.abs(n);
  const term = (n, x) => (n === 1 ? "" : n === -1 ? "−" : n < 0 ? "−" + -n : n) + x;
  const naira = v => (v < 0 ? "−" : "") + "₦" + num(Math.abs(v));
  const poly = (b, c) => "$x^{2} " + (b ? (b < 0 ? "− " : "+ ") + term(Math.abs(b), "x") + " " : "") + signed(c) + "$";

  /* ---------- Mathematics ---------- */
  add("general-mathematics", "Number bases and modular arithmetic", 2, "to-ten", r => {
    const b = pick(r, [2, 5, 6, 7, 8]), n = b === 2 ? int(r, 17, 60) : int(r, 60, 300), d = n.toString(b);
    return { q: `Convert $${d}_{${b}}$ to a number in base ten.`, a: n, w: [n + b, n - 1, parseInt(d, b + 1)], s: [`Multiply each digit by its power of ${b}: ` + [...d].map((x, i) => `${x} × ${b}^${d.length - 1 - i}`).join(" + "), `Add the products to get ${n}`], c: `base(${d},${b})`, m: "Starting the powers from 1 at the right-hand digit. The last digit is multiplied by the base to the power 0." };
  });
  add("general-mathematics", "Number bases and modular arithmetic", 3, "mod", r => {
    const m = pick(r, [5, 6, 7, 8, 9]), x = int(r, 23, 90), y = int(r, 14, 60), v = (x + y) % m;
    return { q: `Find the value of ${x} + ${y} (mod ${m}).`, a: v, w: [(v + 1) % m, (v + 2) % m, (v + 3) % m], s: [`${x} + ${y} = ${x + y}`, `${x + y} = ${m} × ${Math.floor((x + y) / m)} + ${v}, so the remainder is ${v}`], c: `mod(${x}+${y},${m})`, m: "Giving the quotient. In modular arithmetic the answer is the remainder." };
  });
  add("general-mathematics", "Number bases and modular arithmetic", 5, "find-base", r => {
    const b = int(r, 5, 9), a1 = int(r, 1, 3), a0 = int(r, 1, 4), v = a1 * b + a0;
    return { q: `If $${a1}${a0}_{x} = ${v}_{10}$, find x.`, a: b, w: [b + 1, b - 1, b + 2], s: [`${a1}x + ${a0} = ${v}`, `${a1}x = ${v - a0}, so x = ${b}`], c: `(${v}-${a0})/${a1}`, m: "Treating the two digits as an ordinary base-ten number." };
  });
  add("general-mathematics", "Fractions, decimals and approximations", 3, "percent-error", r => {
    const t = pick(r, [20, 25, 40, 50, 80]), e = pick(r, [1, 2, 3, 4]), v = e / t * 100;
    return { q: `A rod ${t} cm long was measured as ${t + e} cm. Calculate the percentage error.`, a: v, u: "%", w: [e / (t + e) * 100, e, v * 2], s: [`Error = ${t + e} − ${t} = ${e} cm`, `Percentage error = error ÷ true value × 100 = ${e}/${t} × 100 = ${num(v)}%`], c: `${e}/${t}*100`, m: "Dividing by the measured value and not by the true value." };
  });
  add("general-mathematics", "Fractions, decimals and approximations", 2, "mixed-fractions", r => {
    const [b, d] = pick(r, [[2, 3], [3, 4], [4, 5], [2, 5], [3, 5]]), a = 1, c = int(r, 1, d - 1), n = a * d + c * b;
    return { q: `Simplify $\\frac{${a}}{${b}} + \\frac{${c}}{${d}}$.`, a: frac(n, b * d), w: [frac(a + c, b + d), frac(n + 1, b * d), frac(a * c, b * d)], s: [`The common denominator is ${b * d}`, `(${a * d} + ${c * b}) ÷ ${b * d} = ${frac(n, b * d)}`], c: `${a}/${b}+${c}/${d}`, m: "Adding the numerators and the denominators separately." };
  });
  add("general-mathematics further-mathematics", "Indices and logarithms|Indices and logarithmic functions", 3, "log-sum", r => {
    const b = pick(r, [2, 3, 5]), p = int(r, 2, 3), x = pick(r, [2, 3, 4, 7].filter(v => v % b)), v = p;
    return { q: `Evaluate $\\log_{${b}} ${b ** p * x} − \\log_{${b}} ${x}$.`, a: v, w: [b ** p, p + 1, p - 1], s: [`Subtracting logarithms means dividing: $\\log_{${b}} (${b ** p * x} ÷ ${x}) = \\log_{${b}} ${b ** p}$`, `${b ** p} = ${b}^${p}, so the value is ${p}`], c: `log10(${b ** p * x}/${x})/log10(${b})`, m: "Subtracting the numbers before taking the logarithm." };
  });
  add("general-mathematics further-mathematics", "Indices and logarithms|Indices and logarithmic functions", 4, "index-equation", r => {
    const b = pick(r, [2, 3, 5]), k = int(r, 2, 3), n = int(r, 3, 5), v = (n * k + 1);
    return { q: `Solve for x: $${b}^{x − 1} = ${b ** k}^{${n}}$.`.replace("}$.", "}$."), a: v, w: [n * k - 1, n * k, n + k + 1], s: [`Write ${b ** k} as ${b}^${k}, so the right-hand side is ${b}^${n * k}`, `x − 1 = ${n * k}, so x = ${v}`], c: `${n}*${k}+1`, m: "Adding the indices of a power of a power. They are multiplied." };
  });
  add("general-mathematics further-mathematics", "Sequences and series", 3, "ap-term", r => {
    const a = int(r, 2, 12), d = int(r, 3, 9), n = int(r, 12, 30), v = a + (n - 1) * d;
    return { q: `Find the ${n}th term of the arithmetic progression ${a}, ${a + d}, ${a + 2 * d}, …`.replace(/(\d*[^1]?)([123])th/, (m, p, x) => p.endsWith("1") ? m : p + x + { 1: "st", 2: "nd", 3: "rd" }[x]), a: v, w: [a + n * d, a + (n - 2) * d, a * n + d], s: [`a = ${a} and d = ${d}`, `T = a + (n − 1)d = ${a} + ${n - 1} × ${d}`, `T = ${v}`], c: `${a}+(${n}-1)*${d}`, m: "Using nd in place of (n − 1)d." };
  });
  add("general-mathematics further-mathematics", "Sequences and series", 4, "ap-sum", r => {
    const a = int(r, 2, 9), d = int(r, 2, 6), n = pick(r, [10, 12, 16, 20]), v = n / 2 * (2 * a + (n - 1) * d);
    return { q: `Find the sum of the first ${n} terms of the arithmetic progression ${a}, ${a + d}, ${a + 2 * d}, …`, a: v, w: [n / 2 * (2 * a + n * d), n * (2 * a + (n - 1) * d), n / 2 * (a + (n - 1) * d)], s: [`a = ${a}, d = ${d}, n = ${n}`, `S = n/2 [2a + (n − 1)d] = ${n / 2} × [${2 * a} + ${(n - 1) * d}]`, `S = ${num(v)}`], c: `${n}/2*(2*${a}+(${n}-1)*${d})`, m: "Forgetting to double the first term." };
  });
  add("general-mathematics further-mathematics", "Sequences and series", 5, "gp-ratio", r => {
    const a = int(r, 2, 5), k = int(r, 2, 4), n = int(r, 4, 5), v = a * (k ** n - 1) / (k - 1);
    return { q: `The first term of a geometric progression is ${a} and the common ratio is ${k}. Find the sum of the first ${n} terms.`, a: v, w: [a * k ** (n - 1), a * (k ** n - 1), a * (k ** (n - 1) - 1) / (k - 1)], s: [`S = a(rⁿ − 1)/(r − 1)`, `S = ${a}(${k ** n} − 1)/${k - 1}`, `S = ${num(v)}`], c: `${a}*(${k ** n}-1)/(${k}-1)`, m: "Finding the last term and not the sum." };
  });
  add("general-mathematics", "Sets", 4, "two-sets", r => {
    const both = int(r, 4, 9), a = both + int(r, 8, 16), b = both + int(r, 7, 15), none = int(r, 2, 6), total = a + b - both + none;
    return { q: `In a class of ${total} students, ${a} offer Biology, ${b} offer Chemistry and ${none} offer neither. How many offer both subjects?`, a: both, w: [both + none, a + b - total - none > 0 ? a + b - total - none : both + 3, both - 1], s: [`Number who offer at least one = ${total} − ${none} = ${total - none}`, `${a} + ${b} − x = ${total - none}`, `x = ${both}`], c: `${a}+${b}-(${total}-${none})`, m: "Forgetting to remove those who offer neither before using the formula." };
  });
  add("general-mathematics", "Sets", 6, "three-sets", r => {
    const x = int(r, 3, 6), ab = int(r, 2, 6), bc = int(r, 2, 6), ac = int(r, 2, 6), a = int(r, 5, 12), b = int(r, 5, 12), c = int(r, 5, 12);
    const A = a + ab + ac + x, B = b + ab + bc + x, C = c + ac + bc + x, total = a + b + c + ab + bc + ac + x;
    return { q: `Each of ${total} traders sells at least one of rice, beans and yam. ${A} sell rice, ${B} sell beans and ${C} sell yam. ${ab + x} sell rice and beans, ${bc + x} sell beans and yam, and ${ac + x} sell rice and yam. How many sell all three?`, a: x, w: [x + 1, x + 2, x - 1], s: [`n(R ∪ B ∪ Y) = sum of singles − sum of pairs + n(all three)`, `${total} = ${A + B + C} − ${ab + bc + ac + 3 * x} + x`, `x = ${x}`], c: `${total}-${A + B + C}+${ab + bc + ac + 3 * x}`, m: "Subtracting the three-way overlap a second time and not adding it back." };
  });
  add("general-mathematics", "Variation, ratio and rates", 4, "inverse-square", r => {
    const y1 = pick(r, [18, 27, 36, 45]), x1 = 2, x2 = 6, v = y1 * x1 * x1 / (x2 * x2);
    return { q: `y varies inversely as the square of x. If y = ${y1} when x = ${x1}, find y when x = ${x2}.`, a: v, w: [y1 * x1 / x2, y1 * 9, y1 / 3 + 1], s: [`y = k/x², so k = ${y1} × ${x1}² = ${y1 * 4}`, `y = ${y1 * 4}/${x2 * x2} = ${num(v)}`], c: `${y1}*${x1}*${x1}/(${x2}*${x2})`, m: "Using x in place of x squared." };
  });
  add("general-mathematics", "Variation, ratio and rates", 3, "share", r => {
    const p = int(r, 2, 4), q = p + int(r, 1, 3), t = int(r, 1, 3), k = int(r, 6, 20) * 500, total = (p + q + t) * k;
    return { q: `${naira(total)} is shared among Ada, Bola and Chike in the ratio ${p} : ${q} : ${t}. How much does Bola get?`, a: q * k, f: naira, w: [p * k, t * k, (q + 1) * k], s: [`Total parts = ${p} + ${q} + ${t} = ${p + q + t}`, `One part = ${naira(k)}`, `Bola gets ${q} × ${naira(k)} = ${naira(q * k)}`], c: `${total}*${q}/${p + q + t}`, m: "Dividing by the number of people and not by the total parts." };
  });
  add("general-mathematics", "Financial arithmetic", 2, "simple-interest", r => {
    const p = int(r, 4, 40) * 1000, k = pick(r, [4, 5, 6, 8, 10]), t = int(r, 2, 5), v = p * k * t / 100;
    return { q: `Find the simple interest on ${naira(p)} for ${t} years at ${k}% per annum.`, a: v, f: naira, w: [p + v, p * k / 100, p * k * (t + 1) / 100], s: ["I = PRT/100", `I = ${num(p)} × ${k} × ${t} ÷ 100`, `I = ${naira(v)}`], c: `${p}*${k}*${t}/100`, m: "Giving the amount (principal plus interest) and not the interest." };
  });
  add("general-mathematics", "Financial arithmetic", 5, "compound", r => {
    const p = int(r, 2, 9) * 10000, k = pick(r, [5, 10, 20]), v = p * (1 + k / 100) ** 2 - p;
    return { q: `Calculate the compound interest on ${naira(p)} for 2 years at ${k}% per annum.`, a: v, f: naira, w: [p * k * 2 / 100, p + v, v / 2], s: [`Amount after year 1 = ${naira(p * (1 + k / 100))}`, `Amount after year 2 = ${naira(p + v)}`, `Compound interest = ${naira(p + v)} − ${naira(p)} = ${naira(v)}`], c: `${p}*(1+${k}/100)*(1+${k}/100)-${p}`, m: "Finding simple interest. In compound interest the first year's interest also earns interest." };
  });
  add("general-mathematics", "Financial arithmetic", 4, "profit", r => {
    const k = pick(r, [10, 20, 25]), cost = int(r, 8, 40) * 100, s = cost * (100 + k) / 100;
    return { q: `By selling an article for ${naira(s)}, a trader made a profit of ${k}%. Find the cost price.`, a: cost, f: naira, w: [s * (100 - k) / 100, s * k / 100, cost + 100], s: [`Selling price is ${100 + k}% of the cost price`, `Cost price = ${num(s)} × 100/${100 + k} = ${naira(cost)}`], c: `${s}*100/${100 + k}`, m: "Taking the percentage of the selling price. Profit per cent is based on the cost price." };
  });
  add("general-mathematics", "Algebraic expressions and factorisation", 3, "factorise", r => {
    const p = int(r, 2, 8), q = pick(r, [-7, -5, -4, -3, 3, 4, 5, 7].filter(v => Math.abs(v) !== p)), f = (a, b) => `(x ${signed(a)})(x ${signed(b)})`;
    return { q: `Factorise ${poly(p + q, p * q)}.`, a: f(p, q), w: [f(-p, -q), f(p, -q), f(-p, q)], s: [`Find two numbers with product ${num(p * q)} and sum ${num(p + q)}: they are ${num(p)} and ${num(q)}`, `So the factors are ${f(p, q)}`], m: "Getting the signs wrong. Multiply out the brackets to check." };
  });
  add("general-mathematics", "Linear equations and change of subject", 4, "simultaneous", r => {
    const x = int(r, 2, 9), y = int(r, 1, 7), a = int(r, 2, 4), b = 1, c = int(r, 1, 3), d = int(r, 2, 4) + 3;
    return { q: `Solve the equations ${term(a, "x")} + y = ${a * x + y} and ${term(c, "x")} + ${d}y = ${c * x + d * y}. Find the value of x.`, a: x, w: [y === x ? x + 2 : y, x + 1, -x], s: [`From the first equation, y = ${a * x + y} − ${term(a, "x")}`, `Substitute: ${term(c, "x")} + ${d}(${a * x + y} − ${term(a, "x")}) = ${c * x + d * y}`, `x = ${x} (and y = ${y})`], c: `(${d}*${a * x + y}-${b}*${c * x + d * y})/(${d}*${a}-${c})`, m: "Giving the value of y when x is asked for." };
  });
  add("general-mathematics", "Linear equations and change of subject", 3, "linear-fraction", r => {
    const p = int(r, 3, 6), q = int(r, 2, 9), v = p * int(r, 2, 8), rhs = v / p + q;
    return { q: `Solve $\\frac{x}{${p}} + ${q} = ${rhs}$.`, a: v, w: [(rhs + q) * p, rhs - q, v + p], s: [`x/${p} = ${rhs} − ${q} = ${rhs - q}`, `x = ${rhs - q} × ${p} = ${v}`], c: `(${rhs}-${q})*${p}`, m: "Adding the constant to both sides when it should be subtracted." };
  });
  add("general-mathematics", "Quadratic equations", 4, "roots", r => {
    const p = int(r, 1, 7), q = -int(r, 2, 9), both = (a, b) => `${num(Math.min(a, b))} or ${num(Math.max(a, b))}`;
    if (p === -q) return { q: `Solve $x^{2} − ${p * p} = 0$.`, a: both(p, -p), w: [`${p} only`, `${p * p} only`, both(p + 1, -p - 1)], s: [`x² = ${p * p}`, `x = −${p} or ${p}`], m: "Leaving out the negative root." };
    return { q: `Solve ${poly(-(p + q), p * q).replace(/\$$/, " = 0$")}.`, a: both(p, q), w: [both(-p, -q), both(p, -q), both(-p, q)], s: [`Factorise: (x − ${p})(x + ${-q}) = 0`, `x = ${p} or x = ${num(q)}`], m: "Reading the roots with the signs shown in the brackets. Each bracket must equal zero." };
  });
  add("general-mathematics further-mathematics", "Quadratic equations|Polynomial functions", 5, "sum-squares-roots", r => {
    const s = int(r, 3, 9), p = int(r, 1, 5), v = s * s - 2 * p;
    return { q: `If α and β are the roots of $x^{2} − ${s}x + ${p} = 0$, find $α^{2} + β^{2}$.`, a: v, w: [s * s, s * s + 2 * p, s * s - p], s: [`α + β = ${s} and αβ = ${p}`, "α² + β² = (α + β)² − 2αβ", `= ${s * s} − ${2 * p} = ${v}`], c: `${s}*${s}-2*${p}`, m: "Taking the square of the sum as the sum of the squares." };
  });
  add("general-mathematics", "Graphs of linear and quadratic functions", 5, "minimum", r => {
    const h = int(r, 1, 6), k = int(r, -9, 9), c = h * h + k;
    return { q: `Find the minimum value of $y = x^{2} − ${2 * h}x ${signed(c)}$.`, a: k, w: [h, c, -k || 1], s: [`Complete the square: y = (x − ${h})² ${signed(k)}`, `The square is least when x = ${h}, so the minimum value is ${num(k)}`], c: `${c}-${h}*${h}`, m: "Giving the value of x at the minimum and not the value of y." };
  });
  add("general-mathematics", "Linear inequalities", 3, "inequality", r => {
    const a = int(r, 2, 6), v = int(r, 2, 8), b = int(r, 1, 9), f = (s, n) => `x ${s} ${num(n)}`;
    return { q: `Solve the inequality ${b} − ${a}x < ${b - a * v}.`.replace("< -", "< −"), a: f(">", v), w: [f("<", v), f(">", -v), f("<", -v)], s: [`−${a}x < ${num(-a * v)}`, `Divide by −${a} and turn the sign round: x > ${v}`], m: "Keeping the inequality sign when dividing by a negative number." };
  });
  add("general-mathematics", "Algebraic fractions", 3, "undefined", r => {
    const p = int(r, 2, 9), n = int(r, 1, 7);
    return { q: `For what value of x is $\\frac{x + ${n + p}}{x − ${p}}$ undefined?`, a: p, w: [-p, -(n + p), 0], s: ["A fraction is undefined when its denominator is zero", `x − ${p} = 0, so x = ${p}`], c: `${p}`, m: "Setting the numerator equal to zero. That makes the fraction zero, not undefined." };
  });
  add("general-mathematics", "Lengths, areas and volumes", 4, "sector", r => {
    const R = pick(r, [7, 14, 21]), t = pick(r, [60, 90, 120, 180]), v = t / 360 * 22 / 7 * R * R;
    return { q: `Find the area of a sector of a circle of radius ${R} cm that subtends an angle of ${t}° at the centre. [Take π = 22/7]`, a: v, u: "cm²", w: [t / 360 * 2 * 22 / 7 * R, 22 / 7 * R * R, v / 2], s: [`Area = θ/360 × πr²`, `= ${t}/360 × 22/7 × ${R} × ${R}`, `= ${num(v)} cm²`], c: `${t}/360*22/7*${R}*${R}`, m: "Using the formula for the length of an arc." };
  });
  add("general-mathematics", "Lengths, areas and volumes", 4, "cylinder", r => {
    const R = pick(r, [3.5, 7, 14]), h = int(r, 5, 20), v = 22 / 7 * R * R * h;
    return { q: `A cylindrical tin has radius ${R} cm and height ${h} cm. Find its volume. [Take π = 22/7]`, a: v, u: "cm³", w: [2 * 22 / 7 * R * h, v / 3, v * 4], s: ["V = πr²h", `= 22/7 × ${R} × ${R} × ${h}`, `= ${num(v)} cm³`], c: `22/7*${R}*${R}*${h}`, m: "Using the curved surface area formula, or the diameter for the radius." };
  });
  add("general-mathematics", "Lengths, areas and volumes", 6, "similar-solids", r => {
    const p = int(r, 2, 3), q = p + int(r, 1, 2), k = int(r, 3, 9), v = k * q ** 3;
    return { q: `Two similar jugs have heights in the ratio ${p} : ${q}. If the smaller holds ${k * p ** 3} cl, how much does the larger hold?`, a: v, u: "cl", w: [k * p ** 3 * q / p, k * p * q * q, v + k], s: [`Volumes are in the ratio of the cubes of the heights: ${p ** 3} : ${q ** 3}`, `Larger volume = ${k * p ** 3} × ${q ** 3}/${p ** 3} = ${num(v)} cl`], c: `${k * p ** 3}*${q ** 3}/${p ** 3}`, m: "Using the ratio of the heights, or of their squares, for volumes." };
  });
  add("general-mathematics", "Plane geometry and circles", 3, "polygon", r => {
    const n = pick(r, [5, 6, 8, 9, 10, 12]), v = 180 - 360 / n;
    return { q: `Each interior angle of a regular polygon is ${v}°. How many sides has it?`, a: n, w: [n + 1, n - 1, n + 2], s: [`Exterior angle = 180° − ${v}° = ${180 - v}°`, `Number of sides = 360 ÷ ${180 - v} = ${n}`], c: `360/(180-${v})`, m: "Dividing 360° by the interior angle." };
  });
  add("general-mathematics", "Plane geometry and circles", 5, "chord", r => {
    const [a, b, c] = pick(r, [[3, 4, 5], [6, 8, 10], [5, 12, 13], [8, 15, 17], [9, 12, 15]]);
    return { q: `A chord of a circle of radius ${c} cm is ${a} cm from the centre. Find the length of the chord.`, a: 2 * b, u: "cm", w: [b, c + a, 2 * c], s: ["The line from the centre bisects the chord at right angles", `Half chord = √(${c}² − ${a}²) = √${c * c - a * a} = ${b} cm`, `Chord = 2 × ${b} = ${2 * b} cm`], c: `2*sqrt(${c}*${c}-${a}*${a})`, m: "Stopping at half of the chord." };
  });
  add("general-mathematics", "Coordinate geometry of straight lines", 3, "gradient", r => {
    const x1 = int(r, -3, 3), y1 = int(r, -4, 4), dx = pick(r, [2, 3, 4]), m = pick(r, [-3, -2, 2, 3]), p = (x, y) => `(${num(x)}, ${num(y)})`;
    return { q: `Find the gradient of the line through ${p(x1, y1)} and ${p(x1 + dx, y1 + m * dx)}.`, a: m, w: [-m, frac(1, m), m * dx], s: ["Gradient = (y₂ − y₁)/(x₂ − x₁)", `= ${num(m * dx)}/${dx} = ${num(m)}`], c: `(${y1 + m * dx}-(${y1}))/(${x1 + dx}-(${x1}))`, m: "Dividing the change in x by the change in y." };
  });
  add("general-mathematics further-mathematics", "Coordinate geometry of straight lines|Coordinate geometry", 4, "distance", r => {
    const [a, b, c] = pick(r, [[3, 4, 5], [6, 8, 10], [5, 12, 13], [8, 15, 17]]), x = int(r, -4, 4), y = int(r, -4, 4), p = (u, v) => `(${num(u)}, ${num(v)})`;
    return { q: `Find the distance between ${p(x, y)} and ${p(x + a, y + b)}.`, a: c, u: "units", w: [a + b, c + 2, b - a || c - 1], s: ["d = √[(x₂ − x₁)² + (y₂ − y₁)²]", `= √(${a * a} + ${b * b}) = √${c * c}`, `= ${c} units`], c: `sqrt(${a}*${a}+${b}*${b})`, m: "Adding the differences without squaring them." };
  });
  add("general-mathematics", "Trigonometry", 4, "elevation", r => {
    const d = int(r, 10, 60), v = round(d * Math.tan(Math.PI * 30 / 180), 1);
    return { q: `From a point ${d} m from the foot of a mast on level ground, the angle of elevation of its top is 30°. Find the height of the mast, correct to 1 decimal place.`, a: v, dp: 1, u: "m", w: [round(d * 0.5, 1), round(d * Math.sqrt(3), 1), round(d * Math.cos(Math.PI / 6), 1)], s: ["tan 30° = height ÷ distance", `height = ${d} × tan 30°`, `= ${num(v, 1)} m`], c: `${d}*tan(30)`, m: "Using sine or cosine. The two sides are opposite and adjacent, so use the tangent." };
  });
  add("general-mathematics", "Trigonometry", 3, "trig-ratio", r => {
    const [a, b, c] = pick(r, [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25]]);
    return { q: `If $\\sin θ = \\frac{${a}}{${c}}$ and θ is acute, find $\\tan θ$.`.replace(/θ/g, "\\theta ").replace("and \\theta  is", "and θ is"), a: frac(a, b), w: [frac(b, c), frac(b, a), frac(c, a)], s: [`Opposite = ${a}, hypotenuse = ${c}, so adjacent = √(${c * c} − ${a * a}) = ${b}`, `tan θ = ${a}/${b}`], c: `${a}/sqrt(${c}*${c}-${a}*${a})`, m: "Finding the cosine, or turning the tangent upside down." };
  });
  add("general-mathematics", "Trigonometry", 6, "bearing", r => {
    const [a, b, c] = pick(r, [[3, 4, 5], [6, 8, 10], [5, 12, 13], [9, 12, 15]]), v = Math.round(Math.atan(b / a) * 180 / Math.PI);
    return { q: `A boat sails ${a} km due north and then ${b} km due east. Find the bearing of the boat from its starting point, to the nearest degree.`, a: "0" + v + "°", w: ["0" + (90 - v) + "°", 180 - v + "°", 180 + v + "°"], s: [`tan θ = east ÷ north = ${b}/${a}`, `θ = ${v}°`, `The bearing is 0${v}° (the distance from the start is ${c} km)`], c: `round(atan(${b}/${a}))`, m: "Measuring the angle from the east. Bearings are measured clockwise from north." };
  });
  add("general-mathematics further-mathematics", "Introductory calculus|Differentiation", 4, "derivative", r => {
    const a = int(r, 2, 5), b = int(r, 2, 9), x = int(r, 1, 3), v = 3 * a * x * x - b;
    return { q: `Find the gradient of the curve $y = ${a}x^{3} − ${b}x$ at the point where x = ${x}.`, a: v, w: [a * x ** 3 - b * x, 3 * a * x * x, 2 * a * x * x - b], s: [`dy/dx = ${3 * a}x² − ${b}`, `At x = ${x}: ${3 * a} × ${x * x} − ${b} = ${num(v)}`], c: `3*${a}*${x}*${x}-${b}`, m: "Putting x into the equation of the curve and not into its derivative." };
  });
  add("general-mathematics further-mathematics", "Introductory calculus|Integration", 5, "definite", r => {
    const a = int(r, 1, 4) * 3, c = int(r, 1, 5), hi = int(r, 2, 4), v = a / 3 * hi ** 3 + c * hi;
    return { q: `Evaluate the integral of $${a}x^{2} + ${c}$ with respect to x, from x = 0 to x = ${hi}.`, a: v, w: [a * hi * hi + c, a * hi ** 3 + c * hi, v - c * hi], s: [`Integral = ${a / 3}x³ + ${term(c, "x")}`.replace("1x", "x"), `At x = ${hi}: ${a / 3 * hi ** 3} + ${c * hi}; at x = 0: 0`, `Value = ${num(v)}`], c: `${a}/3*${hi ** 3}+${c}*${hi}`, m: "Substituting the limits before integrating." };
  });
  const five = r => { const m = int(r, 6, 20), d = pick(r, [[-4, -1, 0, 2, 3], [-3, -2, 0, 1, 4], [-5, -1, 1, 2, 3], [-2, -1, 0, 0, 3]]); return { m, d, set: d.map(x => m + x) }; };
  const mixUp = (r, list) => list.map(v => [r(), v]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  add("general-mathematics further-mathematics economics", "Statistics|Tools of economic analysis", 2, "mean", r => {
    const { m, set } = five(r), list = mixUp(r, set);
    return { q: `Find the mean of ${list.join(", ")}.`, a: m, w: [m + 1, m * 5 / 4, m - 1], s: [`Sum = ${m * 5}`, `Mean = ${m * 5} ÷ 5 = ${m}`], c: `(${list.join("+")})/5`, m: "Dividing by the wrong number of items." };
  });
  add("general-mathematics economics", "Statistics|Tools of economic analysis", 3, "median", r => {
    const a = int(r, 3, 12), set = [a, a + 1, a + 3, a + 5, a + 6, a + 9], v = a + 4, list = mixUp(r, set);
    return { q: `Find the median of ${list.join(", ")}.`, a: v, w: [(list[2] + list[3]) / 2 === v ? v + 1 : (list[2] + list[3]) / 2, a + 3, a + 5], s: [`In order: ${set.join(", ")}`, `The middle two are ${a + 3} and ${a + 5}`, `Median = (${a + 3} + ${a + 5}) ÷ 2 = ${v}`], c: `(${a + 3}+${a + 5})/2`, m: "Taking the middle numbers before arranging the list in order." };
  });
  add("general-mathematics further-mathematics", "Statistics", 5, "variance", r => {
    const { m, d, set } = five(r), list = mixUp(r, set), v = d.reduce((s, x) => s + x * x, 0) / 5;
    return { q: `Calculate the variance of ${list.join(", ")}.`, a: v, w: [Math.sqrt(v), v * 5, v * 5 / 4], s: [`Mean = ${m}`, `Sum of squared deviations = ${v * 5}`, `Variance = ${v * 5} ÷ 5 = ${num(v)}`], c: `(${list.map(x => `(${x}-${m})*(${x}-${m})`).join("+")})/5`, m: "Taking the square root. That gives the standard deviation." };
  });
  add("general-mathematics further-mathematics", "Probability", 3, "one-ball", r => {
    const a = int(r, 3, 8), b = int(r, 2, 7), c = int(r, 1, 6), t = a + b + c;
    return { q: `A bag holds ${a} red, ${b} blue and ${c} green balls. One ball is picked at random. Find the probability that it is not red.`, a: frac(b + c, t), w: [frac(a, t), frac(b, t), frac(1, t)], s: [`Total = ${t}`, `Not red = ${b + c}`, `P = ${b + c}/${t} = ${frac(b + c, t)}`], c: `(${b}+${c})/${t}`, m: "Giving the probability of red." };
  });
  add("general-mathematics further-mathematics", "Probability", 5, "two-balls", r => {
    const a = int(r, 4, 7), b = int(r, 3, 6), t = a + b;
    return { q: `A box contains ${a} good and ${b} bad bulbs. Two are picked at random, one after the other, without replacement. Find the probability that both are good.`, a: frac(a * (a - 1), t * (t - 1)), w: [frac(a * a, t * t), frac(b * (b - 1), t * (t - 1)), frac(2 * a, t * 2)], s: [`P(first good) = ${a}/${t}`, `P(second good) = ${a - 1}/${t - 1}`, `P(both) = ${a}/${t} × ${a - 1}/${t - 1} = ${frac(a * (a - 1), t * (t - 1))}`], c: `${a}/${t}*${a - 1}/${t - 1}`, m: "Treating the picks as independent. The first bulb is not put back." };
  });
  add("general-mathematics further-mathematics", "Vectors and transformation|Vectors", 3, "magnitude", r => {
    const [a, b, c] = pick(r, [[3, 4, 5], [6, 8, 10], [5, 12, 13], [8, 15, 17]]), s = pick(r, [1, -1]);
    return { q: `Find the magnitude of the vector ${a}i ${signed(s * b)}j.`, a: c, w: [a + b, c * c, b - a], s: [`|v| = √(${a}² + ${b}²) = √${c * c}`, `= ${c}`], c: `sqrt(${a}*${a}+${b}*${b})`, m: "Adding the components without squaring." };
  });
  add("general-mathematics", "Vectors and transformation", 3, "reflection", r => {
    const x = int(r, 1, 8), y = pick(r, [-6, -5, -3, 2, 4, 7].filter(v => Math.abs(v) !== x)), p = (a, b) => `(${num(a)}, ${num(b)})`;
    return { q: `Find the image of the point ${p(x, y)} under a reflection in the x-axis.`, a: p(x, -y), w: [p(-x, y), p(-x, -y), p(y, x)], s: ["In a reflection in the x-axis, x stays the same and y changes sign", `The image is ${p(x, -y)}`], m: "Changing the sign of x, which is a reflection in the y-axis." };
  });

  /* ---------- Further Mathematics ---------- */
  add("further-mathematics", "Surds", 4, "rationalise", r => {
    const b = pick(r, [2, 3, 5, 6]), a = Math.floor(Math.sqrt(b)) + int(r, 1, 2), d = a * a - b;
    const f = (s, k) => k === 1 ? `$${a} ${s} \\sqrt{${b}}$` : `$\\frac{${a} ${s} \\sqrt{${b}}}{${k}}$`;
    return { q: `Express $\\frac{1}{${a} − \\sqrt{${b}}}$ with a rational denominator.`, a: f("+", d), w: [f("−", d), f("+", a * a + b), f("−", a * a + b)], s: [`Multiply top and bottom by ${a} + √${b}`, `Denominator = ${a * a} − ${b} = ${d}`, `The result is ${f("+", d)}`], m: "Multiplying by the same surd and not by its conjugate." };
  });
  add("further-mathematics", "Binary operations", 3, "operate", r => {
    const k = int(r, 2, 4), a = int(r, 2, 7), b = int(r, 1, 6), v = a + b - k * a * b;
    return { q: `A binary operation * on the real numbers is defined by a * b = a + b − ${k}ab. Evaluate ${a} * ${b}.`, a: v, w: [a + b + k * a * b, a * b - k * (a + b), a + b - k], s: [`Put a = ${a} and b = ${b}: ${a} + ${b} − ${k} × ${a} × ${b}`, `= ${num(v)}`], c: `${a}+${b}-${k}*${a}*${b}`, m: "Reading * as ordinary multiplication." };
  });
  add("further-mathematics", "Binary operations", 5, "identity", r => {
    const k = int(r, 2, 9);
    return { q: `The operation * on the integers is defined by a * b = a + b − ${k}. Find the identity element.`, a: k, w: [-k, 0, 1], s: ["If e is the identity, a * e = a", `a + e − ${k} = a, so e = ${k}`], c: `${k}`, m: "Assuming that the identity is always 0 or 1." };
  });
  add("further-mathematics", "Functions", 4, "composite", r => {
    const a = int(r, 2, 5), b = int(r, 1, 7), x = int(r, 1, 5), v = a * (x * x + 1) - b;
    return { q: `If f(x) = ${a}x − ${b} and g(x) = x² + 1, find f(g(${x})).`, a: v, w: [(a * x - b) ** 2 + 1, a * x * x - b, (a * x - b) * (x * x + 1)], s: [`g(${x}) = ${x * x + 1}`, `f(${x * x + 1}) = ${a} × ${x * x + 1} − ${b} = ${num(v)}`], c: `${a}*(${x}*${x}+1)-${b}`, m: "Working out g(f(x)). The function next to x acts first." };
  });
  add("further-mathematics", "Polynomial functions", 4, "remainder", r => {
    const a = int(r, 1, 4), b = int(r, 1, 6), c = int(r, 1, 9), x = int(r, 1, 3), v = a * x ** 3 - b * x + c;
    return { q: `Find the remainder when $${term(a, "x")}^{3} − ${term(b, "x")} + ${c}$ is divided by $x − ${x}$.`, a: v, w: [-a * x ** 3 + b * x + c, a * x ** 3 + b * x + c, c], s: [`By the remainder theorem, the remainder is f(${x})`, `f(${x}) = ${a * x ** 3} − ${b * x} + ${c} = ${num(v)}`], c: `${a}*${x ** 3}-${b}*${x}+${c}`, m: "Substituting the wrong sign." };
  });
  add("further-mathematics", "Rational functions", 6, "partial", r => {
    const A = int(r, 1, 5), B = int(r, 1, 5), p = int(r, 1, 3), q = p + int(r, 1, 3);
    return { q: `If $\\frac{${A + B}x ${signed(-(A * q + B * p))}}{(x − ${p})(x − ${q})} = \\frac{P}{x − ${p}} + \\frac{Q}{x − ${q}}$, find P.`, a: A, w: [B === A ? A + 1 : B, -A, A + B], s: [`Multiply through: ${A + B}x − ${A * q + B * p} = P(x − ${q}) + Q(x − ${p})`, `Put x = ${p}: ${num((A + B) * p - A * q - B * p)} = ${p - q}P`, `P = ${A}`], c: `(${A + B}*${p}-${A * q + B * p})/(${p}-${q})`, m: "Putting in the value that removes P and not Q." };
  });
  add("further-mathematics", "Permutations and combinations", 4, "committee", r => {
    const n = int(r, 6, 10), k = int(r, 2, 4), f = m => m < 2 ? 1 : m * f(m - 1), v = f(n) / f(k) / f(n - k);
    return { q: `In how many ways can a committee of ${k} be chosen from ${n} people?`, a: v, w: [f(n) / f(n - k), n * k, v + n], s: ["The order does not matter, so use combinations", `${n}! ÷ (${k}! × ${n - k}!) = ${num(v)}`], c: `ncr(${n},${k})`, m: "Using permutations, which count each order separately." };
  });
  add("further-mathematics", "Permutations and combinations", 6, "committee-mixed", r => {
    const m = int(r, 4, 7), w = int(r, 3, 6), c2 = n => n * (n - 1) / 2, v = c2(m) * w;
    return { q: `A committee of 2 men and 1 woman is to be formed from ${m} men and ${w} women. In how many ways can this be done?`, a: v, w: [m * (m - 1) * w, c2(m) + w, (m + w) * (m + w - 1) * (m + w - 2) / 6], s: [`Ways to choose the men = ${c2(m)}`, `Ways to choose the woman = ${w}`, `Total = ${c2(m)} × ${w} = ${num(v)}`], c: `ncr(${m},2)*${w}`, m: "Adding the two results. Both choices are made, so multiply." };
  });
  add("further-mathematics", "Binomial theorem", 5, "coefficient", r => {
    const n = int(r, 4, 6), b = int(r, 2, 3), v = n * (n - 1) / 2 * b * b;
    return { q: `Find the coefficient of $x^{2}$ in the expansion of $(1 + ${b}x)^{${n}}$.`, a: v, w: [n * (n - 1) / 2, n * b, n * (n - 1) / 2 * b], s: [`The term is ${n}C2 × (${b}x)²`, `= ${n * (n - 1) / 2} × ${b * b}x²`, `Coefficient = ${v}`], c: `ncr(${n},2)*${b}*${b}`, m: `Forgetting to square the ${b}.` };
  });
  add("further-mathematics", "Sequences and series", 4, "infinity", r => {
    const k = int(r, 2, 5), a = int(r, 2, 12) * (k - 1), v = a * k / (k - 1);
    return { q: `Find the sum to infinity of the geometric series with first term ${a} and common ratio $\\frac{1}{${k}}$.`, a: v, w: [a * k, a / (1 + 1 / k), a / k], s: ["S = a/(1 − r)", `= ${a} ÷ ${frac(k - 1, k)}`, `= ${num(v)}`], c: `${a}/(1-1/${k})`, m: "Using 1 + r in the denominator." };
  });
  add("further-mathematics", "Matrices and linear transformation", 3, "determinant", r => {
    const [a, b, c, d] = [int(r, 2, 7), int(r, -5, 6), int(r, 1, 6), int(r, 2, 8)], v = a * d - b * c;
    return { q: `Find the determinant of the 2 × 2 matrix with first row (${a}, ${num(b)}) and second row (${c}, ${d}).`, a: v, w: [a * d + b * c, a * b - c * d, b * c - a * d], s: ["Determinant = ad − bc", `= ${a * d} − (${num(b * c)}) = ${num(v)}`], c: `${a}*${d}-(${b})*${c}`, m: "Adding the two products." };
  });
  add("further-mathematics", "Trigonometry", 5, "double-angle", r => {
    const [a, b, c] = pick(r, [[3, 4, 5], [5, 12, 13], [8, 15, 17]]);
    return { q: `If sin A = $\\frac{${a}}{${c}}$ and A is acute, find sin 2A.`, a: frac(2 * a * b, c * c), w: [frac(2 * a, c), frac(a * b, c * c), frac(b * b - a * a, c * c)], s: [`cos A = ${b}/${c}`, "sin 2A = 2 sin A cos A", `= 2 × ${a}/${c} × ${b}/${c} = ${frac(2 * a * b, c * c)}`], c: `2*${a}*${b}/(${c}*${c})`, m: "Doubling sin A." };
  });
  add("further-mathematics", "Coordinate geometry", 5, "circle", r => {
    const p = int(r, 1, 5), q = int(r, 1, 5), R = int(r, 2, 7), c = p * p + q * q - R * R;
    return { q: `Find the radius of the circle $x^{2} + y^{2} − ${2 * p}x − ${2 * q}y ${signed(c)} = 0$.`, a: R, u: "units", w: [R * R, R + 1, p + q], s: [`Centre = (${p}, ${q})`, `r² = ${p * p} + ${q * q} − (${num(c)}) = ${R * R}`, `r = ${R} units`], c: `sqrt(${p}*${p}+${q}*${q}-(${c}))`, m: "Leaving the answer as the square of the radius." };
  });
  add("further-mathematics", "Differentiation", 6, "maximum", r => {
    const k = int(r, 2, 6), v = k * k;
    return { q: `A rectangle has a perimeter of ${4 * k} cm. Find its greatest possible area.`, a: v, u: "cm²", w: [2 * k * k, 4 * k, k * k - 1], s: [`If one side is x, the other is ${2 * k} − x and A = ${2 * k}x − x²`, `dA/dx = ${2 * k} − 2x = 0, so x = ${k}`, `A = ${k} × ${k} = ${v} cm²`], c: `${k}*(${2 * k}-${k})`, m: "Giving the side and not the area." };
  });
  add("further-mathematics", "Probability", 6, "binomial", r => {
    const n = int(r, 4, 5), k = 2, v = n * (n - 1) / 2;
    return { q: `A fair coin is tossed ${n} times. Find the probability of getting exactly ${k} heads.`, a: frac(v, 2 ** n), w: [frac(k, n), frac(1, 2 ** n), frac(v + 1, 2 ** n)], s: [`P = ${n}C2 × (1/2)² × (1/2)^${n - 2}`, `= ${v}/${2 ** n} = ${frac(v, 2 ** n)}`], c: `ncr(${n},2)/${2 ** n}`, m: "Leaving out the number of ways in which the heads can come." };
  });
  add("further-mathematics", "Vectors", 4, "scalar", r => {
    const [a, b, c, d] = [int(r, 1, 6), int(r, -5, 5) || 2, int(r, 1, 6), int(r, -5, 5) || 3], v = a * c + b * d;
    return { q: `If p = ${term(a, "i")} ${signed(b)}j and q = ${term(c, "i")} ${signed(d)}j, find p · q.`.replace(/ 1j/g, " j"), a: v, w: [a * c - b * d, a * d + b * c, a + b + c + d], s: ["Multiply matching components and add", `${a} × ${c} + (${num(b)}) × (${num(d)}) = ${num(v)}`], c: `${a}*${c}+(${b})*(${d})`, m: "Subtracting the products." };
  });
  add("further-mathematics physics", "Statics|Equilibrium of forces", 4, "moments", r => {
    const w1 = int(r, 2, 8) * 5, d1 = pick(r, [20, 30, 40]), d2 = pick(r, [10, 50].filter(d => w1 * d1 % d === 0)), v = w1 * d1 / d2;
    return { q: `A light uniform rod balances on a pivot. A weight of ${w1} N hangs ${d1} cm from the pivot on one side. What weight must hang ${d2} cm from the pivot on the other side?`, a: v, u: "N", w: [w1 * d2 / d1, w1, v + 5], s: ["Clockwise moment = anticlockwise moment", `W × ${d2} = ${w1} × ${d1}`, `W = ${num(v)} N`], c: `${w1}*${d1}/${d2}`, m: "Dividing the distances the wrong way round." };
  });

  /* ---------- Physics (and mechanics in Further Mathematics) ---------- */
  add("physics further-mathematics", "Speed, velocity and acceleration|Dynamics", 3, "suvat", r => {
    const u = int(r, 0, 10), a = int(r, 2, 5), t = int(r, 3, 9), v = u + a * t;
    return { q: `A car moving at ${u} m/s accelerates uniformly at ${a} m/s² for ${t} s. Find its final velocity.`, a: v, u: "m/s", w: [a * t || 1, u * t + a, u + a + t], s: ["v = u + at", `= ${u} + ${a} × ${t}`, `= ${v} m/s`], c: `${u}+${a}*${t}`, m: "Leaving out the initial velocity." };
  });
  add("physics further-mathematics", "Speed, velocity and acceleration|Dynamics", 4, "distance-suvat", r => {
    const u = int(r, 2, 10), a = pick(r, [2, 4, 6]), t = int(r, 3, 8), v = u * t + a / 2 * t * t;
    return { q: `A body with an initial velocity of ${u} m/s accelerates at ${a} m/s² for ${t} s. Calculate the distance covered.`, a: v, u: "m", w: [u * t, u * t + a * t * t, a / 2 * t * t], s: ["s = ut + ½at²", `= ${u * t} + ½ × ${a} × ${t * t}`, `= ${v} m`], c: `${u}*${t}+0.5*${a}*${t}*${t}`, m: "Leaving out the half in ½at²." };
  });
  add("physics further-mathematics", "Projectiles and circular motion|Dynamics", 5, "projectile", r => {
    const u = int(r, 2, 8) * 10, v = u * 0.5 * 2 / 10;
    return { q: `A ball is thrown at ${u} m/s at 30° to the horizontal. Find its time of flight. [g = 10 m/s²]`, a: v, u: "s", w: [v / 2, u / 10, round(2 * u * Math.cos(Math.PI / 6) / 10, 1)], s: ["T = 2u sin θ/g", `= 2 × ${u} × 0.5 ÷ 10`, `= ${num(v)} s`], c: `2*${u}*sin(30)/10`, m: "Giving the time to the greatest height, which is half of the time of flight." };
  });
  add("physics", "Projectiles and circular motion", 5, "centripetal", r => {
    const m = pick(r, [2, 4, 5]), v = int(r, 2, 6), R = pick(r, [1, 2, 0.5]), F = m * v * v / R;
    return { q: `A ${m} kg stone is whirled in a horizontal circle of radius ${R} m at ${v} m/s. Find the centripetal force.`, a: F, u: "N", w: [m * v / R, m * v * v, F / 2], s: ["F = mv²/r", `= ${m} × ${v * v} ÷ ${R}`, `= ${num(F)} N`], c: `${m}*${v}*${v}/${R}`, m: "Not squaring the speed." };
  });
  add("physics", "Quantities, units and measurement", 2, "density", r => {
    const d = pick(r, [2.7, 7.8, 8.9, 0.8]), V = int(r, 2, 20) * 10, m = round(d * V, 1);
    return { q: `A solid of mass ${num(m)} g has a volume of ${V} cm³. Find its density.`, a: d, u: "g/cm³", w: [round(V / m, 2), round(d * 10, 1), round(d + 1, 1)], s: ["Density = mass ÷ volume", `= ${num(m)} ÷ ${V} = ${d} g/cm³`], c: `${m}/${V}`, m: "Dividing volume by mass." };
  });
  add("physics", "Scalars and vectors", 3, "resultant", r => {
    const [a, b, c] = pick(r, [[3, 4, 5], [6, 8, 10], [5, 12, 13], [9, 12, 15]]);
    return { q: `Two forces of ${a} N and ${b} N act at right angles to each other. Find their resultant.`, a: c, u: "N", w: [a + b, b - a, c + 2], s: [`R² = ${a}² + ${b}² = ${c * c}`, `R = ${c} N`], c: `sqrt(${a}*${a}+${b}*${b})`, m: "Adding the forces as if they acted in the same direction." };
  });
  add("physics", "Fluids at rest and friction", 4, "upthrust", r => {
    const air = int(r, 8, 30), loss = int(r, 2, 6), v = air / loss;
    return { q: `A solid weighs ${air} N in air and ${air - loss} N when fully immersed in water. Find its relative density.`, a: v, w: [air / (air - loss), (air - loss) / loss, loss], s: [`Upthrust = ${air} − ${air - loss} = ${loss} N`, `Relative density = weight in air ÷ upthrust = ${air}/${loss} = ${num(v)}`], c: `${air}/(${air}-${air - loss})`, m: "Dividing by the weight in water and not by the upthrust." };
  });
  add("physics", "Fluids at rest and friction", 3, "pressure", r => {
    const h = int(r, 2, 15), v = h * 10000;
    return { q: `Find the pressure due to the water at a depth of ${h} m in a tank. [density of water = 1000 kg/m³, g = 10 m/s²]`, a: v, u: "Pa", w: [h * 1000, h * 100, h * 100000], s: ["P = hρg", `= ${h} × 1000 × 10 = ${num(v)} Pa`], c: `${h}*1000*10`, m: "Leaving out g." };
  });
  add("physics", "Simple harmonic motion", 3, "period", r => {
    const n = pick(r, [20, 25, 40, 50]), T = pick(r, [0.5, 1.2, 1.6, 2, 2.4]), t = n * T;
    return { q: `A pendulum makes ${n} complete oscillations in ${num(t)} s. Find its period.`, a: T, u: "s", w: [round(n / t, 2), T * 2, T / 2], s: ["Period = time ÷ number of oscillations", `= ${num(t)}/${n} = ${T} s`], c: `${t}/${n}`, m: "Finding the frequency, which is the inverse." };
  });
  add("physics further-mathematics", "Newton's laws and momentum|Dynamics", 5, "collision", r => {
    const m1 = int(r, 2, 6), m2 = int(r, 1, 4), v = int(r, 2, 6), u = v * (m1 + m2) / m1, uu = round(u, 2);
    if (uu !== u) return { q: `A force acts on a ${m1} kg body and changes its velocity from ${v} m/s to ${v + 4} m/s in 2 s. Find the force.`, a: m1 * 2, u: "N", w: [m1 * 4, m1 * (v + 4), m1 * 8], s: ["F = m(v − u)/t", `= ${m1} × 4 ÷ 2 = ${m1 * 2} N`], c: `${m1}*(${v + 4}-${v})/2`, m: "Leaving out the time." };
    return { q: `A ${m1} kg trolley moving at ${u} m/s hits a ${m2} kg trolley at rest and they move off together. Find their common velocity.`, a: v, u: "m/s", w: [u, round(m1 * u / m2, 2), v + 1], s: ["Momentum before = momentum after", `${m1} × ${u} = (${m1} + ${m2})v`, `v = ${v} m/s`], c: `${m1}*${u}/(${m1}+${m2})`, m: "Dividing by one mass only. Both trolleys move after the collision." };
  });
  add("physics", "Work, energy, power and machines", 3, "potential", r => {
    const m = int(r, 2, 20), h = int(r, 2, 12), v = m * 10 * h;
    return { q: `Calculate the potential energy gained by a ${m} kg load raised through ${h} m. [g = 10 m/s²]`, a: v, u: "J", w: [m * h, v / 2, m * 10 + h], s: ["PE = mgh", `= ${m} × 10 × ${h} = ${num(v)} J`], c: `${m}*10*${h}`, m: "Leaving out g." };
  });
  add("physics", "Work, energy, power and machines", 5, "efficiency", r => {
    const vr = pick(r, [4, 5, 8]), e = pick(r, [50, 60, 75, 80]), ma = vr * e / 100, load = int(r, 2, 9) * 100, v = load / ma;
    return { q: `A machine has a velocity ratio of ${vr} and an efficiency of ${e}%. What effort raises a load of ${load} N?`, a: v, u: "N", w: [load / vr, load * ma, v + 20], s: [`MA = efficiency × VR = ${e / 100} × ${vr} = ${num(ma)}`, `Effort = load ÷ MA = ${load}/${num(ma)}`, `= ${num(v)} N`], c: `${load}/(${vr}*${e}/100)`, m: "Using the velocity ratio for the mechanical advantage, as if there were no friction." };
  });
  add("physics", "Elastic properties of solids", 4, "hooke", r => {
    const k = pick(r, [50, 100, 200]), e = pick(r, [2, 4, 5, 10]), F = k * e / 100, F2 = F * pick(r, [2, 3]);
    return { q: `A force of ${num(F)} N stretches a spring by ${e} cm. Find the extension produced by ${num(F2)} N if the elastic limit is not passed.`, a: e * F2 / F, u: "cm", w: [e, e * F / F2, e + F2], s: ["Extension is proportional to force", `e = ${e} × ${num(F2)}/${num(F)} = ${num(e * F2 / F)} cm`], c: `${e}*${F2}/${F}`, m: "Adding the extra force to the extension." };
  });
  add("physics refrigeration-air-conditioning", "Temperature and expansion|Temperature and pressure", 2, "kelvin", r => {
    const c = int(r, -40, 120), v = c + 273;
    return { q: `Convert ${num(c)}°C to kelvin.`, a: v, u: "K", w: [273 - c, c + 100, v + 100], s: ["K = °C + 273", `= ${num(c)} + 273 = ${v} K`], c: `${c}+273`, m: "Subtracting 273." };
  });
  add("physics", "Temperature and expansion", 4, "expansion", r => {
    const L = pick(r, [10, 20, 25, 50]), t = pick(r, [20, 40, 50, 80]), v = round(L * 1000 * 1.2e-5 * t, 3);
    return { q: `A steel rail ${L} m long is heated through ${t}°C. Find its increase in length in millimetres. [linear expansivity = $1.2 × 10^{−5}$ per °C]`, a: v, dp: 3, u: "mm", w: [v * 10, v / 10, v * 2], s: ["Increase = α × length × rise in temperature", `= 1.2 × 10⁻⁵ × ${L * 1000} mm × ${t}`, `= ${num(v, 3)} mm`], c: `1.2e-5*${L}*1000*${t}`, m: "Not changing metres to millimetres." };
  });
  add("physics", "Heat transfer and heat capacity", 3, "heat", r => {
    const m = pick(r, [0.5, 2, 3, 4]), t = int(r, 2, 8) * 10, v = m * 4200 * t;
    return { q: `How much heat raises the temperature of ${m} kg of water by ${t}°C? [specific heat capacity of water = 4200 J/kg K]`, a: v, u: "J", w: [4200 * t, m * 4200, v / 10], s: ["Q = mcθ", `= ${m} × 4200 × ${t} = ${num(v)} J`], c: `${m}*4200*${t}`, m: "Leaving out the mass." };
  });
  add("physics", "Heat transfer and heat capacity", 6, "mixture", r => {
    const m1 = pick(r, [2, 3, 4]), m2 = pick(r, [1, 2, 6]), t1 = pick(r, [80, 90, 100]), t2 = pick(r, [20, 30]), v = round((m1 * t1 + m2 * t2) / (m1 + m2), 1);
    return { q: `${m1} kg of water at ${t1}°C is mixed with ${m2} kg of water at ${t2}°C. Find the final temperature, neglecting heat losses.`, a: v, dp: 1, u: "°C", w: [m1 === m2 ? v + 5 : (t1 + t2) / 2, round((m2 * t1 + m1 * t2) / (m1 + m2), 1) === v ? v - 5 : round((m2 * t1 + m1 * t2) / (m1 + m2), 1), t1 - t2], s: ["Heat lost = heat gained, and c is the same on both sides", `${m1}(${t1} − T) = ${m2}(T − ${t2})`, `T = ${num(v, 1)}°C`], c: `(${m1}*${t1}+${m2}*${t2})/(${m1}+${m2})`, m: "Taking the average of the two temperatures without using the masses." };
  });
  add("physics chemistry", "Gas laws|States of matter and gas laws", 4, "general-gas", r => {
    const V = int(r, 2, 9) * 100, T1 = 300, T2 = pick(r, [360, 450, 600]), v = V * T2 / T1;
    return { q: `A gas occupies ${V} cm³ at ${T1 - 273}°C. Find its volume at ${T2 - 273}°C if the pressure stays the same.`, a: v, u: "cm³", w: [round(V * (T2 - 273) / (T1 - 273), 0), V * T1 / T2, v + V], s: [`Change to kelvin: ${T1} K and ${T2} K`, `V₂ = V₁T₂/T₁ = ${V} × ${T2}/${T1}`, `= ${num(v)} cm³`], c: `${V}*${T2}/${T1}`, m: "Using Celsius temperatures. Gas laws need kelvin." };
  });
  add("physics chemistry", "Gas laws|States of matter and gas laws", 5, "combined", r => {
    const V = int(r, 2, 6) * 100, P1 = 100, P2 = pick(r, [50, 200, 400]), T1 = 300, T2 = 600, v = V * P1 * T2 / (P2 * T1);
    return { q: `${V} cm³ of a gas is at ${P1} kPa and ${T1} K. Find its volume at ${P2} kPa and ${T2} K.`, a: v, u: "cm³", w: [V * P2 * T2 / (P1 * T1), V * P1 * T1 / (P2 * T2), v + 100], s: ["P₁V₁/T₁ = P₂V₂/T₂", `V₂ = ${P1} × ${V} × ${T2} ÷ (${P2} × ${T1})`, `= ${num(v)} cm³`], c: `${P1}*${V}*${T2}/(${P2}*${T1})`, m: "Turning the pressure ratio upside down." };
  });
  add("physics", "Waves", 3, "wave", r => {
    const f = pick(r, [50, 100, 200, 250, 500]), l = pick(r, [0.5, 0.66, 1.5, 2, 3]), v = round(f * l, 2);
    return { q: `A wave has a frequency of ${f} Hz and a wavelength of ${l} m. Find its speed.`, a: v, u: "m/s", w: [round(f / l, 2), round(l / f, 4), v * 2], s: ["v = fλ", `= ${f} × ${l} = ${num(v)} m/s`], c: `${f}*${l}`, m: "Dividing the frequency by the wavelength." };
  });
  add("physics", "Light: reflection and refraction", 5, "lens", r => {
    const [f, u, v] = pick(r, [[10, 15, 30], [10, 30, 15], [15, 20, 60], [20, 30, 60], [12, 20, 30], [20, 60, 30]]);
    return { q: `An object is placed ${u} cm from a converging lens of focal length ${f} cm. Find the distance of the image from the lens.`, a: v, u: "cm", w: [u + f, round(u * f / (u + f), 1), u - f], s: ["1/v = 1/f − 1/u", `= 1/${f} − 1/${u} = 1/${v}`, `v = ${v} cm`], c: `1/(1/${f}-1/${u})`, m: "Adding 1/f and 1/u." };
  });
  add("physics", "Light: reflection and refraction", 4, "apparent-depth", r => {
    const v = int(r, 3, 15), real = v * 4 / 3;
    return { q: `A coin lies at the bottom of a pool ${num(real)} m deep. Find its apparent depth. [refractive index of water = 4/3]`, a: v, u: "m", w: [round(real * 4 / 3, 2), round(real - v, 2), v + 1], s: ["n = real depth ÷ apparent depth", `Apparent depth = ${num(real)} ÷ 4/3 = ${v} m`], c: `${real}*3/4`, m: "Multiplying by the refractive index." };
  });
  add("physics", "Sound", 4, "echo", r => {
    const t = pick(r, [0.4, 0.6, 1, 2, 3]), v = 340 * t / 2;
    return { q: `A boy claps and hears the echo from a wall ${t} s later. How far is the wall? [speed of sound = 340 m/s]`, a: v, u: "m", w: [340 * t, v / 2, round(340 / t, 1)], s: ["The sound goes to the wall and back", `Distance = 340 × ${t} ÷ 2 = ${num(v)} m`], c: `340*${t}/2`, m: "Forgetting that the sound travels the distance twice." };
  });
  add("physics", "Gravitational field", 4, "weight-moon", r => {
    const m = int(r, 4, 12) * 6, v = m * 10 / 6;
    return { q: `A body has a mass of ${m} kg. Find its weight on the moon, where g is one-sixth of its value on the earth. [g on earth = 10 m/s²]`, a: v, u: "N", w: [m * 10, m / 6, m], s: ["Weight = mg", `= ${m} × 10/6 = ${num(v)} N`], c: `${m}*10/6`, m: "Dividing the mass by six. The mass does not change." };
  });
  add("physics", "Electrostatics and capacitors", 5, "capacitors", r => {
    const [a, b, v] = pick(r, [[3, 6, 2], [4, 12, 3], [6, 12, 4], [10, 15, 6], [20, 30, 12]]);
    return { q: `Capacitors of ${a} μF and ${b} μF are joined in series. Find their effective capacitance.`, a: v, u: "μF", w: [a + b, (a + b) / 2, b - a], s: ["1/C = 1/C₁ + 1/C₂", `= 1/${a} + 1/${b} = 1/${v}`, `C = ${v} μF`], c: `${a}*${b}/(${a}+${b})`, m: "Adding the values. That is right for capacitors in parallel." };
  });
  const elec = "physics applied-electricity radio-television-electronics";
  add(elec, "Current electricity|Direct current circuit theory|Basic electricity", 3, "ohm", r => {
    const R = int(r, 2, 12), I = pick(r, [0.5, 2, 3, 4]), V = R * I;
    return { q: `A p.d. of ${num(V)} V drives a current of ${I} A through a resistor. Find its resistance.`, a: R, u: "Ω", w: [V * I === R ? R + 3 : V * I, round(I / V, 2), R + 2], s: ["R = V/I", `= ${num(V)}/${I} = ${R} Ω`], c: `${V}/${I}`, m: "Multiplying voltage by current, which gives power." };
  });
  add(elec, "Current electricity|Direct current circuit theory|Basic electricity", 4, "parallel", r => {
    const [a, b, v] = pick(r, [[3, 6, 2], [4, 12, 3], [6, 12, 4], [10, 15, 6], [20, 30, 12], [5, 20, 4]]);
    return { q: `Find the combined resistance of ${a} Ω and ${b} Ω joined in parallel.`, a: v, u: "Ω", w: [a + b, (a + b) / 2, b - a], s: ["1/R = 1/R₁ + 1/R₂", `R = ${a} × ${b} ÷ (${a} + ${b}) = ${v} Ω`], c: `${a}*${b}/(${a}+${b})`, m: "Adding the values, which is right only for resistors in series." };
  });
  add("physics applied-electricity", "Current electricity|Direct current circuit theory", 6, "internal", r => {
    const ri = pick(r, [0.5, 1, 2]), R = int(r, 3, 10), I = pick(r, [0.5, 1, 2]), E = I * (R + ri);
    return { q: `A cell of e.m.f. ${num(E)} V and internal resistance ${ri} Ω drives a current through a ${R} Ω resistor. Find the terminal p.d.`, a: I * R, u: "V", w: [E, I * ri, num(E - I) === num(I * R) ? I * R + 1 : E - I], s: [`I = E/(R + r) = ${num(E)}/${num(R + ri)} = ${I} A`, `Terminal p.d. = IR = ${I} × ${R} = ${num(I * R)} V`], c: `${E}/(${R}+${ri})*${R}`, m: "Taking the e.m.f. as the terminal p.d. Some voltage is lost inside the cell." };
  });
  add("physics applied-electricity", "Electrical energy and power|Direct current circuit theory", 4, "cost", r => {
    const p = pick(r, [500, 1000, 1500, 2000]), h = int(r, 2, 8), d = pick(r, [5, 10, 30]), k = pick(r, [50, 60, 100]), v = p / 1000 * h * d * k;
    return { q: `A ${num(p)} W heater is used for ${h} hours a day for ${d} days. Find the cost at ${naira(k)} per kWh.`, a: v, f: naira, w: [v * 10, v / d, v / k], s: [`Energy = ${p / 1000} kW × ${h} h × ${d} = ${num(p / 1000 * h * d)} kWh`, `Cost = ${num(p / 1000 * h * d)} × ${naira(k)} = ${naira(v)}`], c: `${p}/1000*${h}*${d}*${k}`, m: "Leaving the power in watts." };
  });
  add("physics applied-electricity", "Electromagnetic induction and transformers|Transformers", 4, "turns", r => {
    const k = pick(r, [5, 10, 20]), vp = pick(r, [220, 240]), ns = int(r, 2, 9) * 10, v = vp / k;
    return { q: `An ideal transformer has ${num(ns * k)} primary turns and ${ns} secondary turns. If ${vp} V is applied to the primary, find the secondary voltage.`, a: v, u: "V", w: [vp * k, vp, v * 2], s: ["Vs/Vp = Ns/Np", `Vs = ${vp} × ${ns}/${num(ns * k)} = ${num(v)} V`], c: `${vp}*${ns}/${ns * k}`, m: "Turning the ratio round. Fewer secondary turns give a smaller voltage." };
  });
  add("physics applied-electricity", "Simple a.c. circuits|Alternating current circuits", 5, "impedance", r => {
    const [a, b, c] = pick(r, [[3, 4, 5], [6, 8, 10], [5, 12, 13], [30, 40, 50]]), xc = int(r, 2, 9), xl = b + xc;
    return { q: `A series circuit has a resistance of ${a} Ω, an inductive reactance of ${xl} Ω and a capacitive reactance of ${xc} Ω. Find its impedance.`, a: c, u: "Ω", w: [a + xl + xc, a + b, c + 3], s: [`X = ${xl} − ${xc} = ${b} Ω`, `Z = √(${a}² + ${b}²) = ${c} Ω`], c: `sqrt(${a}*${a}+(${xl}-${xc})*(${xl}-${xc}))`, m: "Adding resistance and reactance directly." };
  });
  add("physics", "Nuclear physics", 4, "half-life", r => {
    const h = pick(r, [3, 5, 8, 10]), n = int(r, 2, 4), m = 2 ** n * int(r, 2, 6), v = m / 2 ** n;
    return { q: `A radioactive element has a half-life of ${h} days. How much of a ${m} g sample is left after ${h * n} days?`, a: v, u: "g", w: [m - v, m / n, m / 2 === v ? v + 2 : m / 2], s: [`Number of half-lives = ${h * n} ÷ ${h} = ${n}`, `Mass left = ${m} ÷ 2^${n} = ${num(v)} g`], c: `${m}/${2 ** n}`, m: "Dividing by the number of half-lives, or giving the mass that has decayed." };
  });
  add("physics", "Atomic physics", 6, "photo", r => {
    const w = pick(r, [2, 2.5, 3]), k = pick(r, [0.5, 1, 1.5, 2]), e = w + k;
    return { q: `Light with photons of energy ${e} eV falls on a metal whose work function is ${w} eV. Find the maximum kinetic energy of the electrons released.`, a: k, u: "eV", w: [e + w, w, k + 0.5], s: ["KE = photon energy − work function", `= ${e} − ${w} = ${k} eV`], c: `${e}-${w}`, m: "Adding the work function." };
  });

  /* ---------- Chemistry ---------- */
  add("chemistry", "Stoichiometry and chemical reactions", 2, "moles", r => {
    const [name, M] = pick(r, [["NaOH", 40], ["CaCO₃", 100], ["H₂SO₄", 98], ["CO₂", 44], ["NaCl", 58.5]]), n = pick(r, [0.1, 0.25, 0.5, 2]), m = round(M * n, 3);
    return { q: `How many moles are in ${num(m, 3)} g of ${name}? [molar mass = ${M} g/mol]`, a: n, dp: 3, u: "mol", w: [round(n * 2, 3), round(M / m, 3) === n ? n + 1 : round(M / m, 3), round(n / 2, 3)], s: ["n = mass ÷ molar mass", `= ${num(m, 3)}/${M} = ${n} mol`], c: `${m}/${M}`, m: "Dividing the molar mass by the mass." };
  });
  add("chemistry", "Stoichiometry and chemical reactions", 5, "limestone", r => {
    const k = pick(r, [10, 20, 25, 50]), v = k * 0.56;
    return { q: `What mass of calcium oxide is formed when ${k} g of calcium trioxocarbonate(IV) decomposes completely? CaCO₃ → CaO + CO₂ [Ca = 40, C = 12, O = 16]`, a: v, u: "g", w: [round(k * 0.44, 2), k, v / 2], s: ["100 g of CaCO₃ gives 56 g of CaO", `${k} g gives ${k} × 56/100 = ${num(v)} g`], c: `${k}*56/100`, m: "Giving the mass of carbon(IV) oxide." };
  });
  add("chemistry", "Stoichiometry and chemical reactions", 4, "percentage", r => {
    const [name, part, whole, el] = pick(r, [["CO₂", 12, 44, "carbon"], ["CaCO₃", 40, 100, "calcium"], ["NH₄NO₃", 28, 80, "nitrogen"], ["CO(NH₂)₂", 28, 60, "nitrogen"], ["Fe₂O₃", 112, 160, "iron"]]), v = round(part / whole * 100, 1);
    return { q: `Calculate the percentage by mass of ${el} in ${name}. [H = 1, C = 12, N = 14, O = 16, Ca = 40, Fe = 56]`, a: v, dp: 1, u: "%", w: [round(100 - v, 1), round(v / 2, 1), round(v + 10, 1)], s: [`Relative molecular mass = ${whole}`, `Mass of ${el} = ${part}`, `${part}/${whole} × 100 = ${num(v, 1)}%`], c: `${part}/${whole}*100`, m: "Counting one atom of the element when the formula has more." };
  });
  add("chemistry", "Stoichiometry and chemical reactions", 5, "empirical", r => {
    const [f, c, h, w] = pick(r, [["CH₂", 6, 1, ["CH", "CH₃", "C₂H"]], ["CH₃", 4, 1, ["CH₂", "CH₄", "C₃H"]], ["CH₄", 3, 1, ["CH₃", "CH", "C₄H"]]]), k = int(r, 1, 3);
    return { q: `A hydrocarbon contains ${c * k * 2} g of carbon and ${h * k * 2} g of hydrogen. Find its empirical formula. [C = 12, H = 1]`, a: f, w, s: [`Moles of C = ${num(c * k * 2 / 12)}, moles of H = ${h * k * 2}`, `Ratio C : H = 1 : ${12 / c}`, `Empirical formula is ${f}`], m: "Using the ratio of the masses and not the ratio of the moles." };
  });
  add("chemistry", "Practical: volumetric and qualitative analysis|Acids, bases and salts", 5, "titration", r => {
    const cb = 0.1, va = pick(r, [20, 25, 12.5, 50]), v = round(cb * 25 / va, 3);
    return { q: `25.0 cm³ of 0.100 mol/dm³ NaOH was neutralized by ${num(va)} cm³ of HCl. Find the concentration of the acid.`, a: v, dp: 3, u: "mol/dm³", w: [round(cb * va / 25, 3) === v ? v * 3 : round(cb * va / 25, 3), v * 2, v / 2], s: ["The mole ratio of acid to base is 1 : 1, so C₁V₁ = C₂V₂", `C = 0.100 × 25.0 ÷ ${num(va)}`, `= ${num(v, 3)} mol/dm³`], c: `0.1*25/${va}`, m: "Turning the volumes the wrong way round." };
  });
  add("chemistry", "Practical: volumetric and qualitative analysis|Acids, bases and salts", 6, "titration-acid", r => {
    const va = pick(r, [20, 25, 12.5, 10]), v = round(0.2 * 25 / va / 2, 3);
    return { q: `25.0 cm³ of 0.200 mol/dm³ NaOH was neutralized by ${num(va)} cm³ of H₂SO₄. Find the concentration of the acid. H₂SO₄ + 2NaOH → Na₂SO₄ + 2H₂O`, a: v, dp: 3, u: "mol/dm³", w: [v * 2, v * 4, v / 2], s: [`Moles of NaOH = 0.200 × 25.0/1000 = 0.005`, "Moles of acid = 0.005 ÷ 2 = 0.0025", `Concentration = 0.0025 × 1000/${num(va)} = ${num(v, 3)} mol/dm³`], c: `0.2*25/1000/2*1000/${va}`, m: "Forgetting that one mole of the acid needs two moles of the alkali." };
  });
  add("chemistry", "Acids, bases and salts", 4, "ph", r => {
    const n = int(r, 1, 5);
    return { q: `Find the pH of a solution whose hydrogen ion concentration is $1.0 × 10^{−${n}}$ mol/dm³.`, a: n, w: [14 - n, -n, n + 1], s: ["pH = −log₁₀[H⁺]", `= −(−${n}) = ${n}`], c: `0-log10(1e-${n})`, m: "Giving the pOH, which is 14 − pH." };
  });
  add("chemistry", "Redox reactions and electrolysis", 6, "faraday", r => {
    const k = pick(r, [0.5, 1, 2, 3]), I = pick(r, [2, 5, 10]), t = round(k * 9650 / I, 0), v = round(I * t / 96500 * 32, 2);
    return { q: `A current of ${I} A is passed through copper(II) tetraoxosulphate(VI) solution for ${num(t)} s. Find the mass of copper deposited. [Cu = 64, F = 96,500 C/mol]`, a: v, dp: 2, u: "g", w: [v * 2, v / 2, round(v * 1.5, 2)], s: [`Q = It = ${I} × ${num(t)} = ${num(I * t)} C`, "2 × 96,500 C deposits 64 g of copper", `Mass = ${num(I * t)} × 64/193,000 = ${num(v)} g`], c: `${I}*${t}*64/(2*96500)`, m: "Forgetting that a copper(II) ion takes two electrons." };
  });
  add("chemistry", "Solubility", 4, "solubility", r => {
    const m = int(r, 2, 12), V = pick(r, [50, 100, 250]), M = pick(r, [40, 50, 80, 100]), g = m * 1000 / V, v = round(g / M, 3);
    return { q: `${m} g of a salt of molar mass ${M} g/mol just saturates ${V} cm³ of water at 25°C. Find its solubility in mol/dm³.`, a: v, dp: 3, u: "mol/dm³", w: [round(g, 3), round(m / M, 3), round(v * 2, 3)], s: [`Mass in 1 dm³ = ${m} × 1000/${V} = ${num(g)} g`, `Solubility = ${num(g)}/${M} = ${num(v, 3)} mol/dm³`], c: `${m}*1000/${V}/${M}`, m: "Leaving the answer in g/dm³." };
  });
  add("chemistry", "Rates and equilibrium", 3, "rate", r => {
    const v = pick(r, [2, 3, 4, 5]), t = pick(r, [10, 20, 30]);
    return { q: `${v * t} cm³ of gas was collected in ${t} s. Find the average rate of the reaction.`, a: v, u: "cm³/s", w: [round(1 / v, 2), v * t, v * 2], s: ["Rate = volume ÷ time", `= ${v * t}/${t} = ${v} cm³/s`], c: `${v * t}/${t}`, m: "Dividing the time by the volume." };
  });
  add("chemistry", "Energy changes", 4, "enthalpy", r => {
    const a = int(r, 10, 40) * 10, b = a + int(r, 5, 20) * 10;
    return { q: `In a reaction, breaking bonds takes in ${a} kJ and forming bonds gives out ${b} kJ. Find the enthalpy change.`, a: a - b, u: "kJ", w: [b - a, a + b, -(a + b)], s: ["ΔH = energy taken in − energy given out", `= ${a} − ${b} = ${num(a - b)} kJ, so the reaction is exothermic`], c: `${a}-${b}`, m: "Giving a positive sign. More energy is given out than taken in, so ΔH is negative." };
  });

  /* ---------- Commercial ---------- */
  add("economics", "Demand", 5, "elasticity", r => {
    const p = pick(r, [20, 40, 50, 100]), q = pick(r, [100, 200, 400]), dp = 10, e = pick(r, [0.5, 1.5, 2, 2.5]), q2 = q * (1 - e * dp / 100), p2 = p * 1.1;
    return { q: `The price of a good rises from ${naira(p)} to ${naira(p2)} and the quantity demanded falls from ${q} to ${num(q2)} units. Calculate the price elasticity of demand (ignore the sign).`, a: e, w: [round(1 / e, 2), e * 10, e + 1], s: [`Percentage change in quantity = ${num(e * 10)}%`, "Percentage change in price = 10%", `Elasticity = ${num(e * 10)} ÷ 10 = ${e}`], c: `(${q}-${q2})/${q}/((${p2}-${p})/${p})`, m: "Dividing the change in price by the change in quantity." };
  });
  add("economics", "Price determination", 5, "equilibrium", r => {
    const p = int(r, 4, 15), b = int(r, 2, 5), d = int(r, 1, 4), c = int(r, 5, 20), a = c + (b + d) * p;
    return { q: `Demand is Qd = ${a} − ${b}P and supply is Qs = ${c} + ${d === 1 ? "" : d}P. Find the equilibrium price.`, a: p, f: naira, w: [c + d * p, p + 2, round((a + c) / (b + d), 2)], s: ["At equilibrium Qd = Qs", `${a} − ${b}P = ${c} + ${d}P`, `${b + d}P = ${a - c}, so P = ${naira(p)}`], c: `(${a}-${c})/(${b}+${d})`, m: "Giving the equilibrium quantity." };
  });
  add("economics", "Cost and revenue", 4, "average-cost", r => {
    const f = int(r, 2, 9) * 100, q = pick(r, [10, 20, 50]), v = int(r, 5, 30), t = f + v * q, a = t / q;
    return { q: `A firm has a fixed cost of ${naira(f)} and a variable cost of ${naira(v)} per unit. Find the average total cost of ${q} units.`, a, f: naira, w: [v, f / q, t], s: [`Total cost = ${f} + ${v} × ${q} = ${naira(t)}`, `Average = ${num(t)} ÷ ${q} = ${naira(a)}`], c: `(${f}+${v}*${q})/${q}`, m: "Giving the average variable cost." };
  });
  add("economics", "Production", 4, "marginal-product", r => {
    const a = int(r, 20, 60), m = int(r, 5, 18), n = int(r, 3, 7);
    return { q: `Total output is ${a} units with ${n} workers and ${a + m} units with ${n + 1} workers. Find the marginal product of the last worker.`, a: m, u: "units", w: [round((a + m) / (n + 1), 1), a + m, round(a / n, 1)], s: ["Marginal product = change in total product", `= ${a + m} − ${a} = ${m} units`], c: `${a + m}-${a}`, m: "Finding the average product." };
  });
  add("economics", "National income", 3, "per-capita", r => {
    const p = int(r, 2, 20), y = int(r, 20, 90) * 100, t = p * y;
    return { q: `A country has a national income of $${t} million and a population of ${p} million. Find its income per head.`.replace("$", "US dollars "), a: y, u: "dollars", w: [t * p, y + 100, y / 10], s: ["Income per head = national income ÷ population", `= ${num(t)} ÷ ${p} = ${num(y)} dollars`], c: `${t}/${p}`, m: "Multiplying by the population." };
  });
  add("economics", "Population and labour market", 4, "dependency", r => {
    const w = int(r, 4, 10) * 10, d = w * pick(r, [0.5, 0.75, 1.25]), v = d / w * 100;
    return { q: `A town has ${num(d)} thousand dependants and ${w} thousand people of working age. Calculate the dependency ratio as a percentage.`, a: v, u: "%", w: [round(w / d * 100, 1), round(d / (w + d) * 100, 1), v + 10], s: ["Dependency ratio = dependants ÷ working population × 100", `= ${num(d)}/${w} × 100 = ${num(v)}%`], c: `${d}/${w}*100`, m: "Dividing by the total population." };
  });
  add("economics", "Public finance", 4, "tax", r => {
    const y = int(r, 6, 20) * 10000, free = pick(r, [20000, 30000]), k = pick(r, [10, 15, 20]), v = (y - free) * k / 100;
    return { q: `A worker earns ${naira(y)}. The first ${naira(free)} is free of tax and the rest is taxed at ${k}%. Find the tax.`, a: v, f: naira, w: [y * k / 100, free * k / 100, y - v], s: [`Taxable income = ${naira(y - free)}`, `Tax = ${k}% of ${naira(y - free)} = ${naira(v)}`], c: `(${y}-${free})*${k}/100`, m: "Taxing the whole income." };
  });
  const acc = "financial-accounts book-keeping commerce";
  add(acc, "Final accounts of a sole trader|Final accounts and depreciation|Business capital and profits", 4, "gross-profit", r => {
    const o = int(r, 5, 20) * 1000, p = int(r, 40, 90) * 1000, c = int(r, 5, 18) * 1000, cogs = o + p - c, g = int(r, 10, 40) * 1000;
    return { q: `Opening stock ${naira(o)}, purchases ${naira(p)}, closing stock ${naira(c)}, sales ${naira(cogs + g)}. Find the gross profit.`, a: g, f: naira, w: [cogs, g - c, cogs + g - p], s: [`Cost of goods sold = ${num(o)} + ${num(p)} − ${num(c)} = ${naira(cogs)}`, `Gross profit = ${naira(cogs + g)} − ${naira(cogs)} = ${naira(g)}`], c: `${cogs + g}-(${o}+${p}-${c})`, m: "Subtracting only the purchases from the sales." };
  });
  add("financial-accounts book-keeping", "Provisions, reserves and depreciation|Final accounts and depreciation", 4, "straight-line", r => {
    const y = int(r, 4, 8), d = int(r, 5, 30) * 1000, s = int(r, 1, 6) * 5000, c = y * d + s;
    return { q: `A van that cost ${naira(c)} is expected to last ${y} years and then be sold for ${naira(s)}. Find the yearly depreciation by the straight line method.`, a: d, f: naira, w: [c / y, (c + s) / y, d * 2], s: ["Depreciation = (cost − scrap value) ÷ life", `= (${num(c)} − ${num(s)}) ÷ ${y} = ${naira(d)}`], c: `(${c}-${s})/${y}`, m: "Leaving out the scrap value." };
  });
  add("financial-accounts book-keeping", "Provisions, reserves and depreciation|Final accounts and depreciation", 5, "reducing", r => {
    const k = pick(r, [10, 20]), c = int(r, 2, 9) * 100000, v = c * (1 - k / 100) * k / 100;
    return { q: `A machine cost ${naira(c)} and is depreciated at ${k}% a year by the reducing balance method. Find the depreciation for the second year.`, a: v, f: naira, w: [c * k / 100, c * k / 50, c * (1 - k / 100)], s: [`First-year depreciation = ${naira(c * k / 100)}; book value = ${naira(c * (1 - k / 100))}`, `Second year = ${k}% of ${naira(c * (1 - k / 100))} = ${naira(v)}`], c: `${c}*(1-${k}/100)*${k}/100`, m: "Using the original cost again. That is the straight line method." };
  });
  add("financial-accounts book-keeping", "Introduction to accounting|Introduction to book keeping", 3, "equation", r => {
    const l = int(r, 10, 60) * 1000, c = int(r, 30, 150) * 1000;
    return { q: `A business has assets of ${naira(l + c)} and liabilities of ${naira(l)}. Find its capital.`, a: c, f: naira, w: [l + c + l, l, c + 10000], s: ["Capital = assets − liabilities", `= ${num(l + c)} − ${num(l)} = ${naira(c)}`], c: `${l + c}-${l}`, m: "Adding liabilities to assets." };
  });
  add("financial-accounts book-keeping", "Manufacturing accounts|Manufacturing, departmental and branch accounts", 4, "prime-cost", r => {
    const m = int(r, 40, 90) * 1000, w = int(r, 20, 60) * 1000, x = int(r, 2, 10) * 1000, o = int(r, 10, 30) * 1000;
    return { q: `Raw materials used ${naira(m)}, direct wages ${naira(w)}, royalties ${naira(x)}, factory rent ${naira(o)}. Find the prime cost.`, a: m + w + x, f: naira, w: [m + w + x + o, m + w, w + x + o], s: ["Prime cost is the total of direct costs; factory rent is an overhead", `= ${num(m)} + ${num(w)} + ${num(x)} = ${naira(m + w + x)}`], c: `${m}+${w}+${x}`, m: "Adding factory rent, which is an indirect cost." };
  });
  add("financial-accounts book-keeping", "Trial balance, bank reconciliation and errors|Cash book and bank reconciliation", 6, "reconcile", r => {
    const c = int(r, 20, 80) * 1000, u = int(r, 3, 12) * 1000, d = int(r, 2, 9) * 1000 + 500, v = c + u - d;
    return { q: `The cash book shows a bank balance of ${naira(c)}. Cheques of ${naira(u)} are not yet presented and lodgements of ${naira(d)} are not yet credited. Find the balance on the bank statement.`, a: v, f: naira, w: [c - u + d, c + u + d, c - u - d], s: ["Add unpresented cheques, because the bank has not paid them", "Subtract uncredited lodgements, because the bank has not received them", `${num(c)} + ${num(u)} − ${num(d)} = ${naira(v)}`], c: `${c}+${u}-${d}`, m: "Turning the two adjustments round." };
  });
  add("financial-accounts", "Value added tax", 3, "vat", r => {
    const s = int(r, 10, 90) * 1000, p = Math.round(s * 0.6 / 1000) * 1000, v = (s - p) * 0.075;
    return { q: `Sales are ${naira(s)} and purchases ${naira(p)}, both before tax. At a VAT rate of 7.5%, find the VAT payable.`, a: v, f: naira, w: [s * 0.075, p * 0.075, (s + p) * 0.075], s: [`Output tax = ${naira(s * 0.075)}; input tax = ${naira(p * 0.075)}`, `VAT payable = ${naira(v)}`], c: `(${s}-${p})*7.5/100`, m: "Leaving out the input tax already paid." };
  });
  add("financial-accounts book-keeping", "Partnership accounts|Partnership and joint venture", 5, "partners", r => {
    const p = int(r, 2, 4), q = int(r, 1, 3), k = int(r, 10, 30) * 1000, sal = int(r, 2, 6) * 10000, t = (p + q) * k + sal;
    return { q: `Ade and Bisi share profits in the ratio ${p} : ${q}. The net profit is ${naira(t)}, and Bisi is first paid a salary of ${naira(sal)}. Find Ade's share of the profit.`, a: p * k, f: naira, w: [t * p / (p + q), q === p ? p * k + 5000 : q * k, p * k + sal], s: [`Profit left = ${naira(t - sal)}`, `Ade's share = ${p}/${p + q} × ${naira(t - sal)} = ${naira(p * k)}`], c: `(${t}-${sal})*${p}/${p + q}`, m: "Sharing the profit before taking out the salary." };
  });
  add("book-keeping financial-accounts", "Company accounts and ratios|Company accounts", 3, "current-ratio", r => {
    const l = int(r, 10, 40) * 1000, k = pick(r, [1.5, 2, 2.5, 3]);
    return { q: `Current assets are ${naira(l * k)} and current liabilities ${naira(l)}. Find the current ratio.`, a: `${k} : 1`, w: [`1 : ${k}`, `${k - 1} : 1`, `${k + 1} : 1`], s: ["Current ratio = current assets ÷ current liabilities", `= ${num(l * k)}/${num(l)} = ${k} : 1`], c: `${l * k}/${l}`, m: "Dividing the liabilities by the assets." };
  });
  add("commerce", "Purchase and sale of goods", 4, "discounts", r => {
    const p = int(r, 5, 40) * 1000, t = pick(r, [10, 20]), c = 5, v = p * (1 - t / 100) * 0.95;
    return { q: `Goods have a list price of ${naira(p)}. A trader gets a trade discount of ${t}% and a cash discount of ${c}% for prompt payment. How much is paid?`, a: v, f: naira, w: [p * (1 - (t + c) / 100), p * (1 - t / 100), p * 0.95], s: [`After trade discount: ${naira(p * (1 - t / 100))}`, `After cash discount: 95% of that = ${naira(v)}`], c: `${p}*(1-${t}/100)*(1-${c}/100)`, m: "Adding the two rates together. The second discount is taken on the reduced price." };
  });
  add("commerce store-management", "Business capital and profits|Book keeping", 4, "stock-turn", r => {
    const a = int(r, 2, 9) * 1000, n = int(r, 4, 9), o = a - 500, c = a + 500;
    return { q: `Opening stock is ${naira(o)}, closing stock ${naira(c)} and cost of goods sold ${naira(a * n)}. Find the rate of stock turn.`, a: n, u: "times", w: [n * 2, n + 1, n - 1], s: [`Average stock = (${num(o)} + ${num(c)}) ÷ 2 = ${naira(a)}`, `Rate of stock turn = ${num(a * n)} ÷ ${num(a)} = ${n} times`], c: `${a * n}/((${o}+${c})/2)`, m: "Dividing by the total of the two stocks and not by their average." };
  });
  add("business-management", "Finance and financial institutions", 4, "working-capital", r => {
    const a = int(r, 60, 150) * 1000, l = int(r, 20, 50) * 1000;
    return { q: `A firm has current assets of ${naira(a)} and current liabilities of ${naira(l)}. Find its working capital.`, a: a - l, f: naira, w: [a + l, a, l], s: ["Working capital = current assets − current liabilities", `= ${naira(a - l)}`], c: `${a}-${l}`, m: "Adding the two figures." };
  });

  /* ---------- Geography, electricity, computing, home subjects ---------- */
  add("geography", "Maps and map reading", 3, "map-scale", r => {
    const k = pick(r, [50000, 100000]), d = int(r, 3, 14), v = d * k / 100000;
    return { q: `On a map with a scale of 1:${num(k)}, two towns are ${d} cm apart. Find the distance on the ground.`, a: v, u: "km", w: [v * 10, v / 10, v * 2], s: [`1 cm stands for ${num(k)} cm = ${k / 100000} km`, `${d} × ${k / 100000} = ${num(v)} km`], c: `${d}*${k}/100000`, m: "Changing centimetres to kilometres wrongly. There are 100,000 cm in 1 km." };
  });
  add("geography", "Maps and map reading", 5, "map-gradient", r => {
    const h = int(r, 1, 4) * 100, n = pick(r, [10, 20, 25, 50]), d = h * n / 1000;
    return { q: `Two points on a map are ${num(d)} km apart on the ground. Their heights are ${100 + h} m and 100 m. Find the gradient between them.`, a: `1 in ${n}`, w: [`1 in ${n * 2}`, `1 in ${n / 2}`, `${n} in 1`], s: [`Vertical interval = ${h} m; horizontal equivalent = ${num(d * 1000)} m`, `Gradient = ${h}/${num(d * 1000)} = 1 in ${n}`], c: `${d}*1000/${h}`, m: "Not changing kilometres to metres." };
  });
  add("geography", "The earth as a planet", 4, "local-time", r => {
    const a = pick(r, [15, 30, 45, 60]), h = int(r, 8, 11), v = h + a / 15, f = t => t < 12 ? t + ".00 a.m." : t === 12 ? "12 noon" : t - 12 + ".00 p.m.";
    return { q: `It is ${f(h)} at Greenwich (0°). What is the local time at a place on longitude ${a}°E?`, a: f(v), w: [f(h - a / 15), f(v + 1), f(v - 1 === h ? v + 2 : v - 1)], s: ["The earth turns 15° in one hour, and places to the east are ahead", `${a} ÷ 15 = ${a / 15} hour(s)`, `Local time = ${f(v)}`], c: `${h}+${a}/15`, m: "Subtracting the hours. The time to the east is later." };
  });
  add("geography", "Population and settlement", 3, "density-people", r => {
    const a = int(r, 2, 9) * 100, d = int(r, 5, 40) * 10;
    return { q: `A district has ${num(a * d)} people on ${num(a)} km² of land. Find its population density.`, a: d, u: "people per km²", w: [round(a / d, 1), d * 10, d + 50], s: ["Density = population ÷ area", `= ${num(a * d)}/${num(a)} = ${d} people per km²`], c: `${a * d}/${a}`, m: "Dividing the area by the population." };
  });
  add("geography", "Weather and climate", 4, "lapse", r => {
    const t = int(r, 25, 32), h = pick(r, [1000, 2000, 3000]), v = round(t - 6.5 * h / 1000, 1);
    return { q: `The temperature at sea level is ${t}°C. Estimate the temperature at a height of ${num(h)} m, if temperature falls by 6.5°C for each 1,000 m.`, a: v, dp: 1, u: "°C", w: [round(t + 6.5 * h / 1000, 1), round(6.5 * h / 1000, 1), v - 2], s: [`Fall = 6.5 × ${h / 1000} = ${num(6.5 * h / 1000)}°C`, `Temperature = ${t} − ${num(6.5 * h / 1000)} = ${num(v)}°C`], c: `${t}-6.5*${h}/1000`, m: "Adding the fall. It gets colder with height." };
  });
  add("applied-electricity computer-studies data-processing", "Digital electronics|Input, output, storage and logic|Data and information", 3, "binary", r => {
    const n = int(r, 9, 31), b = n.toString(2);
    if (b.length > 5) return null;
    return { q: `Convert the binary number ${b} to a decimal number.`, a: n, w: [n + 1, n - 2, n + 4], s: [[...b].map((x, i) => `${x} × ${2 ** (b.length - 1 - i)}`).join(" + "), `= ${n}`], c: `base(${b},2)`, m: "Starting the place values from 2 at the right-hand end. They start from 1." };
  });
  add("applied-electricity", "Electrical machines", 5, "synchronous", r => {
    const p = pick(r, [1, 2, 3, 4]), v = 50 * 60 / p;
    return { q: `Find the synchronous speed of a ${2 * p}-pole a.c. machine on a 50 Hz supply.`, a: v, u: "rev/min", w: [50 / p, 50 * 60 / (2 * p), v * 2], s: ["N = 60f/p, where p is the number of pairs of poles", `= 60 × 50 ÷ ${p} = ${num(v)} rev/min`], c: `60*50/${p}`, m: "Using the number of poles and not the number of pairs." };
  });
  add("applied-electricity", "Electrical machines", 4, "machine-efficiency", r => {
    const o = int(r, 3, 9) * 100, e = pick(r, [60, 75, 80]), i = o * 100 / e;
    return { q: `A motor takes in ${num(i)} W and gives out ${o} W. Find its efficiency.`, a: e, u: "%", w: [round(i / o * 100, 0), 100 - e, e + 10], s: ["Efficiency = output ÷ input × 100", `= ${o}/${num(i)} × 100 = ${e}%`], c: `${o}/${i}*100`, m: "Dividing the input by the output." };
  });
  add("home-management", "Money and wealth creation", 3, "family-budget", r => {
    const y = int(r, 8, 30) * 10000, k = pick(r, [30, 40, 45]);
    return { q: `A family with an income of ${naira(y)} a month spends ${k}% of it on food. How much is left for other needs?`, a: y * (100 - k) / 100, f: naira, w: [y * k / 100, y * k / 100 + 10000, y * (90 - k) / 100], s: [`Food = ${k}% of ${naira(y)} = ${naira(y * k / 100)}`, `Left = ${naira(y * (100 - k) / 100)}`], c: `${y}*(100-${k})/100`, m: "Giving the amount spent on food." };
  });
  add("auto-mechanics", "The engine", 5, "compression", r => {
    const c = pick(r, [50, 60, 80]), k = int(r, 7, 10), s = c * (k - 1);
    return { q: `A cylinder has a swept volume of ${s} cm³ and a clearance volume of ${c} cm³. Find its compression ratio.`, a: `${k} : 1`, w: [`${k - 1} : 1`, `${k + 1} : 1`, `1 : ${k}`], s: ["Ratio = (swept volume + clearance volume) ÷ clearance volume", `= ${s + c}/${c} = ${k} : 1`], c: `(${s}+${c})/${c}`, m: "Leaving the clearance volume out of the total." };
  });
  add("insurance", "Insurance terms", 5, "average-clause", r => {
    const v = int(r, 4, 10) * 100000, k = pick(r, [0.5, 0.75]), l = int(r, 4, 20) * 10000;
    return { q: `Goods worth ${naira(v)} are insured for ${naira(v * k)}. If the policy has an average clause, how much is paid on a loss of ${naira(l)}?`, a: l * k, f: naira, w: [l, v * k, l * (1 - k)], s: ["Claim = sum insured ÷ value × loss", `= ${num(v * k)}/${num(v)} × ${num(l)} = ${naira(l * k)}`], c: `${v * k}/${v}*${l}`, m: "Paying the whole loss although the goods were under-insured." };
  });

  const api = { templates, num, naira, frac, round, int, pick };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GradePathWaecCalc = api;
})(globalThis);
