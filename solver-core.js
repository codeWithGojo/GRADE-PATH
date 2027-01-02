/* Works common problems out exactly, one step at a time, with the reason for each step. No AI and no network.
   Every answer is put back into the question before it is returned; one that doesn't fit is an error, never a guess.
   solve(text) → { kind, title, formulas, steps: [{ do, math, why, simple }], answer, check, other, mistakes, similar } */
(function (root) {
  "use strict";

  /* ---------- exact fractions ---------- */
  const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
  function fr(n, d = 1) {
    if (!d) throw new Error("This needs a division by zero, which has no value.");
    if (![n, d].every(Number.isSafeInteger)) throw new Error("The numbers here are too large to work out exactly.");
    const g = gcd(n, d) * (d < 0 ? -1 : 1);
    return { n: n / g || 0, d: d / g };
  }
  const add = (a, b) => fr(a.n * b.d + b.n * a.d, a.d * b.d), mul = (a, b) => fr(a.n * b.n, a.d * b.d), neg = a => fr(-a.n, a.d), sub = (a, b) => add(a, neg(b)), div = (a, b) => fr(a.n * b.d, a.d * b.n), num = a => a.n / a.d, ZERO = fr(0), ONE = fr(1);
  const minus = text => String(text).replace(/-/g, "−"), show = a => minus(a.d === 1 ? a.n : a.n + "/" + a.d), wrap = a => a.n < 0 || a.d !== 1 ? "(" + show(a) + ")" : show(a);
  const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹", up = n => String(n).split("").map(c => SUP[c] ?? "⁻").join("");
  const round = (x, places = 4) => minus(String(Number(x.toFixed(places))));

  /* ---------- reading algebra ---------- */
  const tidy = text => String(text).replace(/[−–—]/g, "-").replace(/[×·]/g, "*").replace(/÷/g, "/").replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, s => "^" + [...s].map(c => SUP.indexOf(c)).join("")).replace(/(\d),(?=\d{3}\b)/g, "$1").trim();
  /* A polynomial is a list of fractions: index = power. */
  const trim = p => { const out = [...p]; while (out.length > 1 && !out.at(-1).n) out.pop(); return out; };
  const pAdd = (a, b) => trim(Array.from({ length: Math.max(a.length, b.length) }, (_, i) => add(a[i] || ZERO, b[i] || ZERO)));
  const pMul = (a, b) => { const out = Array.from({ length: a.length + b.length - 1 }, () => ZERO); a.forEach((x, i) => b.forEach((y, j) => { out[i + j] = add(out[i + j], mul(x, y)); })); return trim(out); };
  const pNeg = p => p.map(neg), pSub = (a, b) => pAdd(a, pNeg(b)), pAt = (p, x) => p.reduceRight((sum, c) => add(mul(sum, x), c), ZERO), pNum = (p, x) => p.reduceRight((sum, c) => sum * x + num(c), 0);

  function read(source, variable) {
    const tokens = tidy(source).match(/\d+(?:\.\d+)?|[a-z]|[-+*/^()]|\S/gi) || [];
    let at = 0;
    const peek = () => tokens[at], bad = what => new Error("I couldn't read " + (what ? "“" + what + "”" : "the end of the expression") + ". Write it like 2x^2 - 3x + 1.");
    const number = text => { const [whole, part = ""] = text.split("."); return fr(Number(whole + part), 10 ** part.length); };
    function atom() {
      const t = tokens[at++];
      if (t === undefined) throw bad("");
      if (/^\d/.test(t)) return [number(t)];
      if (t === "(") { const inside = sum(); if (tokens[at++] !== ")") throw new Error("A bracket isn't closed."); return inside; }
      if (/^[a-z]$/i.test(t)) { if (t !== variable) throw new Error("This has more than one letter (" + variable + " and " + t + "). Use one unknown."); return [ZERO, ONE]; }
      throw bad(t);
    }
    function power() {
      const base = atom();
      if (peek() !== "^") return base;
      at++;
      const n = tokens[at++];
      if (!/^\d$/.test(n || "") || Number(n) > 8) throw new Error("Use whole-number powers from 0 to 8.");
      let out = [ONE];
      for (let i = 0; i < Number(n); i++) out = pMul(out, base);
      return out;
    }
    function signed() { if (peek() === "-") { at++; return pNeg(signed()); } if (peek() === "+") { at++; return signed(); } return power(); }
    function product() {
      let out = signed();
      while (peek() !== undefined && !/^[-+)]$/.test(peek())) {
        if (peek() === "*") { at++; out = pMul(out, signed()); }
        else if (peek() === "/") { at++; const by = signed(); if (by.length > 1) throw new Error("Dividing by an expression with " + variable + " in it isn't covered here."); out = out.map(c => div(c, by[0])); }
        else if (/^[\da-z(]/i.test(peek())) out = pMul(out, power());
        else throw bad(peek());
      }
      return out;
    }
    function sum() { let out = product(); while (peek() === "+" || peek() === "-") { const minus = tokens[at++] === "-", next = product(); out = minus ? pSub(out, next) : pAdd(out, next); } return out; }
    const out = sum();
    if (at < tokens.length) throw bad(peek());
    return trim(out);
  }
  const letters = text => [...new Set((text.match(/[a-z]/gi) || []))];
  function poly(p, v) {
    const parts = [];
    for (let i = p.length - 1; i >= 0; i--) {
      const c = p[i]; if (!c.n) continue;
      const size = fr(Math.abs(c.n), c.d), name = i ? v + (i > 1 ? up(i) : "") : "", front = i && size.n === 1 && size.d === 1 ? "" : i && size.d !== 1 ? "(" + show(size) + ")" : show(size);
      parts.push((parts.length ? (c.n < 0 ? " − " : " + ") : c.n < 0 ? "−" : "") + front + name);
    }
    return parts.join("") || "0";
  }
  const step = (what, math, why, simple) => ({ do: what, math, why, simple });
  const pickInt = (random, low, high) => low + Math.floor(random() * (high - low + 1)), nonzero = (random, low, high) => pickInt(random, low, high) || 1;
  const signedText = n => n < 0 ? "- " + -n : "+ " + n;
  const plainOnes = text => text.replace(/(^|[^\d.])1(?=[a-z])/g, "$1");

  /* ---------- one unknown ---------- */
  function equation(text, random) {
    const sides = tidy(text).split("="), found = letters(text);
    if (sides.length !== 2 || !sides[0].trim() || !sides[1].trim()) throw new Error("Write one equation with one equals sign, such as 3x + 5 = 20.");
    if (found.length !== 1) throw new Error(found.length ? "Use one unknown, or give two equations for two unknowns." : "There is no unknown letter to solve for.");
    const v = found[0], left = read(sides[0], v), right = read(sides[1], v), all = pSub(left, right);
    if (all.length === 1) throw new Error(all[0].n ? "The two sides can never be equal, so there is no solution." : "The two sides are always equal, so every value works.");
    if (all.length === 2) return linear(left, right, all, v, random);
    if (all.length === 3) return quadratic(left, right, all, v, random);
    throw new Error("Equations with powers above 2 aren't covered here yet.");
  }
  function linear(left, right, all, v, random) {
    const l = left, r = right, a = all[1], c = neg(all[0]), answer = div(c, a), steps = [];
    steps.push(step("Simplify both sides", poly(l, v) + " = " + poly(r, v), "Open any brackets and join like terms, so each side is as short as possible.", "Tidy up each side first."));
    if ((r[1] || ZERO).n) steps.push(step("Bring the " + v + " terms together", poly([l[0], a], v) + " = " + show(r[0]), "Subtract " + poly([ZERO, r[1]], v) + " from both sides. Doing the same to both sides keeps them equal.", "Take the " + v + " part away from both sides so it is only on the left."));
    if (l[0].n) steps.push(step("Bring the numbers together", poly([ZERO, a], v) + " = " + show(c), (l[0].n > 0 ? "Subtract " + show(l[0]) + " from" : "Add " + show(neg(l[0])) + " to") + " both sides, so only the " + v + " term is left on the left.", "Undo the plain number on the left by doing the opposite to both sides."));
    if (a.n !== a.d) steps.push(step("Divide by " + show(a), v + " = " + show(c) + " ÷ " + wrap(a) + " = " + show(answer), "The left side is " + show(a) + " times " + v + ". Dividing both sides by " + show(a) + " leaves " + v + " alone.", "Share both sides equally to find just one " + v + "."));
    if (num(sub(pAt(left, answer), pAt(right, answer)))) throw new Error("The answer failed its check.");
    const similar = Array.from({ length: 3 }, () => { const x = pickInt(random, -6, 9), m = pickInt(random, 2, 9), n = pickInt(random, 1, m - 1), b = pickInt(random, -12, 12) || 4; return m + v + " " + signedText(b) + " = " + n + v + " " + signedText(m * x + b - n * x); });
    return { kind: "linear", title: "Linear equation in " + v, formulas: ["Do the same thing to both sides"], steps, answer: v + " = " + show(answer), check: "Left side: " + show(pAt(left, answer)) + ". Right side: " + show(pAt(right, answer)) + ". They are equal.",
      other: "Plot y = " + poly(left, v) + " and y = " + poly(right, v) + ". The lines cross where " + v + " = " + show(answer) + ".", mistakes: ["Moving a term across the equals sign without changing its sign.", "Multiplying only the first term when opening a bracket."], similar };
  }
  function surd(n) { let out = 1; for (let i = Math.floor(Math.sqrt(n)); i > 1; i--) if (n % (i * i) === 0) { out = i; break; } return [out, n / (out * out)]; }
  function quadratic(left, right, all, v, random) {
    const lcm = all.reduce((m, c) => m * c.d / gcd(m, c.d), 1), whole = all.map(c => c.n * lcm / c.d), g = whole.reduce((m, n) => gcd(m, n), 0) * (whole[2] < 0 ? -1 : 1), [c, b, a] = whole.map(n => n / g || 0), P = [c, b, a].map(n => fr(n)), D = b * b - 4 * a * c;
    if (!Number.isSafeInteger(D)) throw new Error("The numbers here are too large to work out exactly.");
    const steps = [step("Write it in standard form", poly(P, v) + " = 0", "Move everything to one side" + (g !== 1 || lcm !== 1 ? " and divide out the common factor" : "") + ". The formula and factorising both need zero on the other side.", "Get everything on the left so the right is 0."),
      step("Name the coefficients", "a = " + minus(a) + ", b = " + minus(b) + ", c = " + minus(c), "a is the number with " + v + "², b is the number with " + v + ", and c is the number alone. Keep their signs.", "Read the three numbers from the equation, with their signs."),
      step("Find the discriminant", "b² − 4ac = " + minus("(" + b + ")² − 4(" + a + ")(" + c + ") = " + D), D > 0 ? "It is positive, so there are two different real roots." : D === 0 ? "It is zero, so the two roots are equal." : "It is negative, and no real number has a negative square, so there are no real roots.", "This number tells us how many answers there are.")];
    let answer, check, other;
    const root = Math.round(Math.sqrt(Math.max(0, D)));
    if (D >= 0 && root * root === D) {
      const r1 = fr(-b + root, 2 * a), r2 = fr(-b - root, 2 * a);
      steps.push(step("Use the quadratic formula", v + " = " + minus("(" + -b + " ± √" + D + ") / " + 2 * a + " = (" + -b + " ± " + root + ") / " + 2 * a), "The formula comes from completing the square on ax² + bx + c = 0, so it works for every quadratic.", "Put a, b and c into the formula."),
        step(D ? "Take each sign in turn" : "Simplify", D ? "+ gives " + show(r1) + "; − gives " + show(r2) : v + " = " + show(r1), D ? "± means two calculations, one with + and one with −." : "Adding or subtracting 0 gives the same value, so the root is repeated.", D ? "Work it out once with plus and once with minus." : "Both answers are the same."));
      if (pAt(P, r1).n || pAt(P, r2).n) throw new Error("The answer failed its check.");
      answer = D ? v + " = " + show(r1) + " or " + v + " = " + show(r2) : v + " = " + show(r1) + " (twice)";
      check = "Putting " + show(r1) + (D ? " and " + show(r2) : "") + " into " + poly(P, v) + " gives 0.";
      const factor = r => "(" + poly([fr(-r.n), fr(r.d)], v) + ")", k = a / (r1.d * r2.d);
      other = "Factorise: " + poly(P, v) + " = " + (k === 1 ? "" : minus(k)) + (D ? factor(r1) + factor(r2) : factor(r1) + "²") + " = 0, so one bracket must be 0.";
    } else {
      const [k, m] = surd(Math.abs(D)), h = gcd(gcd(b, k), 2 * a), B = -b / h, K = k / h, A = 2 * a / h, inside = "√" + m, size = (K === 1 ? "" : K) + (m === 1 ? (K === 1 ? "1" : "") : inside), top = (B ? minus(B) + " ± " : "±") + size + (D < 0 ? "i" : "");
      const exact = A === 1 ? top : "(" + top + ") / " + A;
      if (D < 0) {
        steps.push(step("State the result", "No real roots", "The graph of y = " + poly(P, v) + " never meets the " + v + "-axis.", "There is no ordinary number that works."));
        answer = "No real roots. The complex roots are " + v + " = " + exact; check = "The least size of the discriminant for real roots is 0, and here it is " + minus(D) + "."; other = "Complete the square: the squared bracket would have to equal a negative number.";
      } else {
        const x1 = (-b + Math.sqrt(D)) / (2 * a), x2 = (-b - Math.sqrt(D)) / (2 * a);
        steps.push(step("Use the quadratic formula", v + " = " + minus("(" + -b + " ± √" + D + ") / " + 2 * a), "The formula comes from completing the square on ax² + bx + c = 0, so it works for every quadratic.", "Put a, b and c into the formula."),
          step("Simplify the surd", v + " = " + exact, k > 1 ? "√" + D + " = √(" + k * k + " × " + m + ") = " + k + "√" + m + ". Then divide top and bottom by any common factor." : D + " has no square factor, so the surd is already in its simplest form.", "Take any perfect square out of the root."),
          step("Find decimal values", v + " ≈ " + round(x1) + " or " + v + " ≈ " + round(x2), "Work out the + and the − separately. Keep the surd form when the question asks for an exact answer.", "Use a calculator for each sign."));
        if ([x1, x2].some(x => Math.abs(pNum(P, x)) > 1e-6 * Math.max(1, Math.abs(c), b * b))) throw new Error("The answer failed its check.");
        answer = v + " = " + exact + ", which is about " + round(x1) + " or " + round(x2); check = "Sum of the roots ≈ " + round(x1 + x2) + " = −b/a, and their product ≈ " + round(x1 * x2) + " = c/a.";
        other = "Complete the square: write it as (" + v + " " + signedText(num(fr(b, 2 * a))).replace("-", "−") + ")² = " + show(fr(D, 4 * a * a)) + " and take the square root of both sides.";
      }
    }
    const similar = Array.from({ length: 3 }, () => { const p = nonzero(random, -7, 7), q = nonzero(random, -7, 7), m = pickInt(random, 1, 2); return (m === 1 ? "" : m) + v + "^2 " + signedText(-(m * q + p)) + v + " " + signedText(p * q) + " = 0"; });
    return { kind: "quadratic", title: "Quadratic equation in " + v, formulas: ["x = (−b ± √(b² − 4ac)) / 2a"], steps, answer, check, other, mistakes: ["Losing the sign of b. With b = −5, −b is +5.", "Dividing only the square root by 2a. The whole top is divided.", "Reading the coefficients before one side is zero."], similar };
  }

  /* ---------- two unknowns ---------- */
  function simultaneous(lines, random) {
    const names = letters(lines.join(" ")).sort();
    if (names.length !== 2) throw new Error("Two equations need exactly two unknowns, such as 2x + y = 7 and x − y = 2.");
    const [x, y] = names;
    const plain = (text, off) => { const p = read(text.replace(new RegExp(off, "g"), "(0)"), off === x ? y : x); if (p.length > 2) throw new Error("Only straight-line equations are covered for two unknowns."); return p; };
    const rows = lines.map(line => {
      const sides = tidy(line).split("="); if (sides.length !== 2) throw new Error("Each line needs one equals sign.");
      if (new RegExp(x + "\\s*\\*?\\s*" + y + "|" + y + "\\s*\\*?\\s*" + x).test(line)) throw new Error("Equations that multiply the two unknowns aren't covered here.");
      const [l, r] = sides, px = pSub(plain(l, y), plain(r, y)), py = pSub(plain(l, x), plain(r, x));
      return [px[1] || ZERO, py[1] || ZERO, neg(px[0])];
    });
    const [[a, b, e], [c, d, f]] = rows, D = sub(mul(a, d), mul(b, c)), line = ([p, q, k]) => { const first = p.n ? poly([ZERO, p], x) : "", second = q.n ? poly([ZERO, q], y) : ""; return (first && second ? first + (q.n < 0 ? " − " + second.slice(1) : " + " + second) : first || second || "0") + " = " + show(k); };
    if (!D.n) throw new Error(sub(mul(a, f), mul(e, c)).n || sub(mul(b, f), mul(e, d)).n ? "These two lines are parallel, so there is no solution." : "These are the same line written twice, so there are endless solutions.");
    const X = div(sub(mul(e, d), mul(b, f)), D), Y = div(sub(mul(a, f), mul(e, c)), D);
    for (const [p, q, k] of rows) if (sub(add(mul(p, X), mul(q, Y)), k).n) throw new Error("The answer failed its check.");
    const top = rows[0].map(n => mul(n, d)), low = rows[1].map(n => mul(n, b)), use = b.n ? rows[0] : rows[1];
    const steps = [step("Write both in the form ax + by = c", "(1) " + line(rows[0]) + "\n(2) " + line(rows[1]), "The same letters stand under each other, so they are easy to compare.", "Put the letters on the left and the numbers on the right.")];
    if (b.n && d.n) steps.push(step("Make the " + y + " terms match", "(1) × " + wrap(d) + ": " + line(top) + "\n(2) × " + wrap(b) + ": " + line(low), "Multiplying every term of an equation by the same number doesn't change its solution. Both now have the same " + y + " term.", "Multiply until both lines have the same amount of " + y + "."), step("Subtract to remove " + y, poly([ZERO, D], x) + " = " + show(sub(top[2], low[2])), "The equal " + y + " terms cancel, which leaves one equation with one unknown.", "Take one line from the other so " + y + " disappears."));
    else steps.push(step("One equation already has only " + x, line(b.n ? rows[1] : rows[0]), "Its " + y + " term is missing, so it can be solved at once.", "This line has just one letter. Start there."));
    steps.push(step("Solve for " + x, x + " = " + show(X), "Divide both sides by the number in front of " + x + ".", "Find just one " + x + "."), step("Put " + x + " back to find " + y, line(use) + " becomes " + (use[1].n ? poly([ZERO, use[1]], y) + " = " + show(sub(use[2], mul(use[0], X))) : "") + ", so " + y + " = " + show(Y), "Either original equation works, because the solution fits both.", "Swap " + x + " for its number, then find " + y + "."));
    const similar = Array.from({ length: 3 }, () => { const p = pickInt(random, -5, 6), q = pickInt(random, -5, 6), m = pickInt(random, 2, 5), n = pickInt(random, 1, 4), k = pickInt(random, 1, 3); return `${m}${x} + ${n}${y} = ${m * p + n * q}; ${k}${x} - ${n + 1}${y} = ${k * p - (n + 1) * q}`.replace(/\b1(?=[a-z])/g, ""); });
    return { kind: "simultaneous", title: "Simultaneous equations", formulas: ["Elimination: match one term, then subtract"], steps, answer: x + " = " + show(X) + ", " + y + " = " + show(Y), check: rows.map((r, i) => "(" + (i + 1) + ") gives " + show(add(mul(r[0], X), mul(r[1], Y))) + " = " + show(r[2])).join("; ") + ".",
      other: "Substitution: make one letter the subject of one equation and put it into the other. A graph also works: the lines cross at (" + show(X) + ", " + show(Y) + ").", mistakes: ["Multiplying only the left side when matching terms.", "Adding when the matching terms have the same sign. Same signs: subtract."], similar };
  }

  /* ---------- calculus of polynomials ---------- */
  function calculus(text, how, limits, random) {
    const body = text.replace(/^\s*(?:y|f\s*\(\s*\w\s*\))\s*=\s*/i, "").replace(/\bd[a-z]\b\s*$/i, ""), v = letters(body)[0] || "x", p = read(body, v), terms = p.map((c, i) => [c, i]).filter(([c]) => c.n).reverse(), mono = (c, i) => poly([...Array(i).fill(ZERO), c], v);
    const example = () => { const a = nonzero(random, -4, 6), b = nonzero(random, -8, 8), c = pickInt(random, 1, 9); return a + v + "^3 " + signedText(b) + v + "^2 " + signedText(c) + v; };
    if (how === "differentiate") {
      const out = trim(p.slice(1).map((c, i) => mul(c, fr(i + 1)))); if (!out.length) out.push(ZERO);
      const steps = [step("Write it as separate powers", "y = " + poly(p, v), "A sum is differentiated term by term, so open the brackets first.", "Split it into simple pieces.")];
      for (const [c, i] of terms) steps.push(step("Differentiate " + mono(c, i), i ? "d/d" + v + " (" + mono(c, i) + ") = " + i + " × " + wrap(c) + " × " + v + (i - 1 === 1 ? "" : up(i - 1)) + " = " + mono(mul(c, fr(i)), i - 1) : "d/d" + v + " (" + show(c) + ") = 0", i ? "Bring the power down to multiply, then lower the power by 1." : "A constant doesn't change, so its rate of change is 0.", i ? "Multiply by the power, then take 1 from the power." : "A number on its own disappears."));
      steps.push(step("Put the terms together", "dy/d" + v + " = " + poly(out, v), "The derivative of a sum is the sum of the derivatives.", "Join the pieces."));
      const at = 1.37, h = 1e-5; if (Math.abs((pNum(p, at + h) - pNum(p, at - h)) / (2 * h) - pNum(out, at)) > 1e-3 * Math.max(1, Math.abs(pNum(out, at)))) throw new Error("The answer failed its check.");
      return { kind: "derivative", title: "Differentiation", formulas: ["d/dx (axⁿ) = naxⁿ⁻¹"], steps, answer: "dy/d" + v + " = " + poly(out, v), check: "At " + v + " = 1 the gradient is " + show(pAt(out, ONE)) + ". Integrating the answer gives back " + poly([ZERO, ...p.slice(1)], v) + " + C.", other: "From first principles, find the limit of [f(" + v + " + h) − f(" + v + ")] / h as h → 0.", mistakes: ["Lowering the power without multiplying by it.", "Keeping the constant term. Its derivative is 0."], similar: Array.from({ length: 3 }, () => "differentiate " + example()) };
    }
    const out = [ZERO, ...p.map((c, i) => div(c, fr(i + 1)))], F = trim(out), steps = [step("Write it as separate powers", poly(p, v), "A sum is integrated term by term.", "Split it into simple pieces.")];
    for (const [c, i] of terms) steps.push(step("Integrate " + mono(c, i), "∫ " + mono(c, i) + " d" + v + " = " + mono(div(c, fr(i + 1)), i + 1), "Raise the power by 1, then divide by the new power. This reverses differentiation.", "Add 1 to the power and divide by it."));
    const base = { kind: "integral", title: limits ? "Definite integral" : "Integration", formulas: ["∫ axⁿ dx = axⁿ⁺¹ / (n + 1) + C"], mistakes: ["Dividing by the old power instead of the new one.", limits ? "Subtracting in the wrong order. It is upper limit minus lower limit." : "Leaving out + C."], similar: Array.from({ length: 3 }, () => "integrate " + example() + (limits ? " from 0 to " + pickInt(random, 1, 3) : "")) };
    if (!limits) { steps.push(step("Add the constant", poly(F, v) + " + C", "Many functions have the same derivative, because constants vanish. C stands for the unknown one.", "Always finish with + C.")); return { ...base, steps, answer: poly(F, v) + " + C", check: "Differentiating " + poly(F, v) + " gives " + poly(p, v) + ".", other: "Think backwards: which function has this derivative?" }; }
    const [a, b] = limits.map(t => read(t, "\u0000")[0]), Fa = pAt(F, a), Fb = pAt(F, b), result = sub(Fb, Fa);
    let area = 0; const n = 2000, w = (num(b) - num(a)) / n; for (let i = 0; i < n; i++) area += pNum(p, num(a) + (i + 0.5) * w) * w;
    if (Math.abs(area - num(result)) > 1e-3 * Math.max(1, Math.abs(num(result)))) throw new Error("The answer failed its check.");
    steps.push(step("Put in the upper limit", "F(" + show(b) + ") = " + show(Fb), "F is the integral without C, which would cancel.", "Swap " + v + " for the top number."), step("Put in the lower limit", "F(" + show(a) + ") = " + show(Fa), "The same function at the other end.", "Swap " + v + " for the bottom number."), step("Subtract", show(Fb) + " − " + wrap(Fa) + " = " + show(result), "The fundamental theorem of calculus: upper value minus lower value.", "Top answer take away bottom answer."));
    return { ...base, steps, answer: show(result) + (result.d > 1 ? " (about " + round(num(result)) + ")" : ""), check: "Adding 2,000 thin strips under the curve gives about " + round(area) + ".", other: "Sketch the curve. The integral is the area above the axis minus the area below it." };
  }

  /* ---------- statistics, bases, matrices, arithmetic ---------- */
  function statistics(text, random) {
    const list = (tidy(text).match(/-?\d+(?:\.\d+)?/g) || []).map(t => read(t, "\u0000")[0]);
    if (list.length < 2) throw new Error("Give at least two numbers, separated by commas or spaces.");
    if (list.length > 60) throw new Error("Give up to 60 numbers.");
    const sorted = [...list].sort((a, b) => num(a) - num(b)), n = list.length, total = list.reduce(add), mean = div(total, fr(n)), half = n >> 1, median = n % 2 ? sorted[half] : div(add(sorted[half - 1], sorted[half]), fr(2));
    const counts = new Map(); for (const x of sorted) counts.set(show(x), (counts.get(show(x)) || 0) + 1);
    const most = Math.max(...counts.values()), modes = most === 1 ? [] : [...counts].filter(([, c]) => c === most).map(([x]) => x), squares = list.map(x => { const d = num(x) - num(mean); return d * d; }), S = squares.reduce((a, b) => a + b), variance = S / n, range = sub(sorted.at(-1), sorted[0]);
    const steps = [step("Put the values in order", sorted.map(show).join(", "), "The median and range need ordered values.", "Line them up from smallest to largest."), step("Mean", show(total) + " ÷ " + n + " = " + show(mean) + (mean.d > 1 ? " ≈ " + round(num(mean)) : ""), "Add all the values and divide by how many there are.", "Share the total equally."),
      step("Median", n % 2 ? "Value number " + (half + 1) + " = " + show(median) : "(" + show(sorted[half - 1]) + " + " + show(sorted[half]) + ") ÷ 2 = " + show(median), n % 2 ? "With an odd number of values, one is exactly in the middle." : "With an even number of values, take the mean of the two in the middle.", "Find the middle."), step("Mode and range", "Mode: " + (modes.join(", ") || "none") + ". Range: " + show(range), "The mode is the most frequent value. The range is the largest minus the smallest.", "Most common, and the gap from end to end."),
      step("Standard deviation", "√(" + round(S) + " ÷ " + n + ") = √" + round(variance) + " ≈ " + round(Math.sqrt(variance)), "Square each distance from the mean, average the squares and take the square root. This divides by n, for a whole population.", "It measures how far values usually are from the mean.")];
    return { kind: "statistics", title: "Averages and spread", formulas: ["Mean = Σx / n", "Standard deviation = √(Σ(x − mean)² / n)"], steps, answer: "Mean " + show(mean) + ", median " + show(median) + ", mode " + (modes.join(" and ") || "none") + ", range " + show(range) + ", standard deviation ≈ " + round(Math.sqrt(variance)), check: "The distances from the mean add up to 0.", other: "For a sample, divide by n − 1 instead of n: the standard deviation is then about " + round(Math.sqrt(S / (n - 1))) + ".", mistakes: ["Finding the median before ordering the values.", "Forgetting the final square root for the standard deviation."], similar: Array.from({ length: 3 }, () => "mean of " + Array.from({ length: 6 }, () => pickInt(random, 1, 20)).join(", ")) };
  }
  function bases(digits, from, to, random) {
    const text = digits.toUpperCase(), DIG = "0123456789ABCDEF";
    if (from < 2 || from > 16 || to < 2 || to > 16) throw new Error("Use bases from 2 to 16.");
    if ([...text].some(c => DIG.indexOf(c) < 0 || DIG.indexOf(c) >= from)) throw new Error("A digit in " + text + " doesn't exist in base " + from + ".");
    const values = [...text].map(c => DIG.indexOf(c)), ten = values.reduce((n, d) => n * from + d, 0), result = ten.toString(to).toUpperCase(), steps = [];
    if (!Number.isSafeInteger(ten)) throw new Error("That number is too long.");
    if (from !== 10) steps.push(step("Write the place values", values.map((d, i) => d + " × " + from + up(values.length - 1 - i)).join(" + "), "Each place is worth " + from + " times the place to its right.", "Give each digit its place value."), step("Add to get base ten", values.map((d, i) => d * from ** (values.length - 1 - i)).join(" + ") + " = " + ten, "Adding the place values gives the ordinary number.", "Add them up."));
    if (to !== 10) { const lines = []; let n = ten; do { lines.push(n + " ÷ " + to + " = " + Math.floor(n / to) + " remainder " + DIG[n % to]); n = Math.floor(n / to); } while (n); steps.push(step("Divide by " + to + " again and again", lines.join("\n"), "Each remainder is the next digit, starting from the right.", "Keep dividing and write down what is left over."), step("Read the remainders upwards", result, "The last remainder has the greatest place value, so it comes first.", "Read from bottom to top.")); }
    if (parseInt(result, to) !== ten) throw new Error("The answer failed its check.");
    return { kind: "bases", title: "Changing number base", formulas: ["Place value = digit × baseⁿ"], steps, answer: text + " in base " + from + " = " + result + " in base " + to, check: "Both equal " + ten + " in base ten.", other: from === 2 && [8, 16].includes(to) ? "Group the binary digits in " + (to === 8 ? "threes" : "fours") + " from the right and change each group." : "Subtract the largest power of the new base that fits, again and again.", mistakes: ["Reading the remainders from top to bottom.", "Starting the powers at 1. The rightmost place is power 0."], similar: Array.from({ length: 3 }, () => "convert " + pickInt(random, 20, 200).toString(from).toUpperCase() + " from base " + from + " to base " + to) };
  }
  function matrix(text, random) {
    const rows = tidy(text).replace(/^[[(\s]+|[\])\s]+$/g, "").split(/\]\s*,\s*\[|;|\n/).map(r => r.trim().split(/[\s,]+/).filter(Boolean).map(t => { if (!/^-?\d+(\.\d+)?(\/\d+)?$/.test(t)) throw new Error("Use numbers only, with rows separated by ; as in 1 2; 3 4."); return read(t, "\u0000")[0]; }));
    const n = rows.length; if (![2, 3].includes(n) || rows.some(r => r.length !== n)) throw new Error("Give a 2 × 2 or 3 × 3 matrix, with rows separated by ; as in 1 2; 3 4.");
    const two = (a, b, c, d) => sub(mul(a, d), mul(b, c)), steps = [], [a, b, c] = rows[0]; let D, answer, check;
    if (n === 2) {
      const [d, e] = rows[1]; D = two(a, b, d, e);
      steps.push(step("Multiply the diagonals", show(a) + " × " + wrap(e) + " = " + show(mul(a, e)) + " and " + show(b) + " × " + wrap(d) + " = " + show(mul(b, d)), "For rows (a, b) and (c, d) the determinant is ad − bc.", "Multiply down to the right, then up to the right."), step("Subtract", show(mul(a, e)) + " − " + wrap(mul(b, d)) + " = " + show(D), "The leading diagonal comes first.", "First answer minus second."));
      answer = "Determinant = " + show(D);
      if (D.n) { const inv = [[div(e, D), div(neg(b), D)], [div(neg(d), D), div(a, D)]]; steps.push(step("Find the inverse", "(1/" + wrap(D) + ") × rows (" + show(e) + ", " + show(neg(b)) + ") and (" + show(neg(d)) + ", " + show(a) + ")", "Swap a and d, change the signs of b and c, and divide by the determinant.", "Swap, change signs, divide.")); if (sub(add(mul(a, inv[0][0]), mul(b, inv[1][0])), ONE).n) throw new Error("The answer failed its check."); answer += "; inverse has rows " + inv.map(r => "(" + r.map(show).join(", ") + ")").join(" and "); check = "The matrix times its inverse gives the identity matrix."; }
      else check = "The determinant is 0, so the matrix is singular and has no inverse.";
    } else {
      const [d, e, f] = rows[1], [g, h, i] = rows[2], M = [two(e, f, h, i), two(d, f, g, i), two(d, e, g, h)]; D = add(sub(mul(a, M[0]), mul(b, M[1])), mul(c, M[2]));
      steps.push(step("Expand along the first row", show(a) + " × " + wrap(M[0]) + " − " + wrap(b) + " × " + wrap(M[1]) + " + " + wrap(c) + " × " + wrap(M[2]), "Each number is multiplied by the determinant left when its row and column are covered. The signs go +, −, +.", "Cover the row and column, and work out the small determinant."), step("Work it out", show(mul(a, M[0])) + " − " + wrap(mul(b, M[1])) + " + " + wrap(mul(c, M[2])) + " = " + show(D), "Take care with double negatives.", "Add and subtract."));
      const again = add(sub(mul(a, M[0]), mul(d, two(b, c, h, i))), mul(g, two(b, c, e, f))); if (sub(again, D).n) throw new Error("The answer failed its check.");
      answer = "Determinant = " + show(D); check = "Expanding down the first column also gives " + show(again) + "." + (D.n ? "" : " The matrix is singular.");
    }
    return { kind: "matrix", title: "Determinant of a " + n + " × " + n + " matrix", formulas: ["2 × 2: ad − bc"], steps, answer, check, other: "Row operations: adding a multiple of one row to another doesn't change the determinant.", mistakes: ["Adding the diagonals instead of subtracting.", "Forgetting the minus sign on the middle term of a 3 × 3."], similar: Array.from({ length: 3 }, () => "determinant " + Array.from({ length: n }, () => Array.from({ length: n }, () => pickInt(random, -5, 7)).join(" ")).join("; ")) };
  }
  function arithmetic(text, random) {
    let line = tidy(text).replace(/=\s*\??\s*$/, "").replace(/\s+/g, ""), guard = 0; const steps = [], N = "(?:\\d+(?:\\.\\d+)?(?:~\\d+)?)", val = t => { const [a, b] = t.split("~"); return b ? fr(Number(a), Number(b)) : read(a, "\u0000")[0]; }, put = f => (f.n < 0 ? "(-" + Math.abs(f.n) + (f.d > 1 ? "~" + f.d : "") + ")" : f.n + (f.d > 1 ? "~" + f.d : "")), pretty = t => minus(t.replace(/~/g, "/").replace(/\*/g, " × ").replace(/(?<=[\d)])\/(?=[\d(])/g, " ÷ ").replace(/(?<=[\d)])([+-])/g, " $1 "));
    if (!/^[\d.+\-*/^()]+$/.test(line) || !/\d/.test(line)) throw new Error("I can't work this one out by rule.");
    const answer = read(line, "\u0000"); line = line.replace(/\d+(?:\.\d+)?/g, t => put(read(t, "\u0000")[0]));
    const A = "(\\(-" + N + "\\)|" + N + ")", value = t => t.startsWith("(-") ? neg(val(t.slice(2, -1))) : val(t);
    const rules = [[new RegExp(A + "\\^(\\d)"), (a, b) => Array(Number(b)).fill(value(a)).reduce(mul, ONE), "Powers first", "Powers come before × ÷ + −."], [new RegExp(A + "([*/])" + A), (a, o, b) => o === "*" ? mul(value(a), value(b)) : div(value(a), value(b)), "Multiply or divide", "× and ÷ have equal rank, so work from left to right."], [new RegExp(A + "([+-])" + A), (a, o, b) => o === "+" ? add(value(a), value(b)) : sub(value(a), value(b)), "Add or subtract", "+ and − have equal rank, so work from left to right."]];
    while (guard++ < 60) {
      line = line.replace(new RegExp("\\((" + N + ")\\)", "g"), "$1").replace(new RegExp("\\(\\((-" + N + ")\\)\\)", "g"), "($1)").replace(new RegExp("^-(" + N + ")(?!\\^)"), "(-$1)").replace(new RegExp("\\(-(" + N + ")(?=[*/+-])", "g"), "((-$1)");
      if (new RegExp("^" + A + "$").test(line)) break;
      const inner = /\((?!-[\d.~]+\))((?:[^()]|\(-[\d.~]+\))+)\)/.exec(line), part = inner ? inner[1] : line, rule = rules.find(([pattern]) => pattern.test(part)); if (!rule) break;
      const m = rule[0].exec(part), out = rule[1](...m.slice(1)); line = inner ? line.slice(0, inner.index + 1) + part.replace(m[0], () => put(out)) + line.slice(inner.index + 1 + part.length) : line.replace(m[0], () => put(out));
      steps.push(step((inner ? "Inside the bracket: " : "") + rule[2], pretty(m[0]) + " = " + show(out), rule[3] + (inner ? " Brackets are done before anything outside them." : ""), "One small sum at a time."));
    }
    if (!new RegExp("^" + A + "$").test(line) || sub(value(line), answer[0]).n) steps.splice(0, steps.length, step("Work it out in order", pretty(tidy(text)) + " = " + show(answer[0]), "Brackets, then powers, then × and ÷, then + and −.", "Follow the order of operations."));
    if (!steps.length) throw new Error("Type a question, such as 3x + 5 = 20.");
    return { kind: "arithmetic", title: "Order of operations", formulas: ["Brackets, powers, × ÷, + −"], steps, answer: show(answer[0]) + (answer[0].d > 1 ? " (about " + round(num(answer[0])) + ")" : ""), check: "Working the whole line out at once gives the same value.", other: "Estimate first by rounding each number. The answer should be close.", mistakes: ["Working strictly from left to right and ignoring × and ÷.", "Reading −3² as (−3)². The power is done first, so −3² = −9."], similar: Array.from({ length: 3 }, () => pickInt(random, 2, 9) + " + " + pickInt(random, 2, 9) + " × (" + pickInt(random, 6, 12) + " − " + pickInt(random, 1, 5) + ")") };
  }

  function solve(input, options) { const out = work(input, options); return { ...out, similar: out.similar.map(plainOnes), steps: out.steps.map(s => ({ ...s, math: s.math.replace(/\^(\d)/g, (_, n) => up(n)) })) }; }
  function work(input, { random = Math.random } = {}) {
    const text = String(input || "").trim().slice(0, 600); let m;
    if (!text) throw new Error("Type a question, such as 3x + 5 = 20.");
    if ((m = /^(?:find |calculate |what is )?(?:the )?(?:differentiate|derivative of|find dy\/dx(?: of| if| when)?|d\/d[a-z])\s*:?\s*(.+)$/is.exec(text))) return calculus(m[1], "differentiate", null, random);
    if ((m = /^(?:find |calculate |evaluate )?(?:the )?(?:integrate|integral of|∫)\s*:?\s*(.+?)(?:\s*,?\s+(?:from|between)\s+(-?[−\d./]+)\s+(?:to|and)\s+(-?[−\d./]+))?\s*$/is.exec(text))) return calculus(m[1], "integrate", m[2] ? [m[2], m[3]] : null, random);
    if (/\b(mean|median|mode|average|standard deviation|variance)\b/i.test(text)) { const list = text.replace(/^.*?(?=-?\d)/s, ""); if (/[a-z]{3,}/i.test(list.replace(/\band\b/gi, " "))) throw new Error("Give just the list of numbers, such as: mean of 4, 7, 9, 12."); return statistics(list, random); }
    if ((m = /([0-9a-f]+)\s*(?:from|in)?\s*\(?base\s*(\d+|two|eight|ten|sixteen)\)?\s*(?:to|into|in)\s*(?:base\s*)?(\d+|two|eight|ten|sixteen)/i.exec(text))) { const base = t => ({ two: 2, eight: 8, ten: 10, sixteen: 16 })[t.toLowerCase()] || Number(t); return bases(m[1], base(m[2]), base(m[3]), random); }
    if ((m = /^(?:find |calculate )?(?:the )?(?:determinant|inverse)(?: of)?\s*:?\s*(.+)$/is.exec(text))) return matrix(m[1], random);
    const body = text.replace(/^(?:please )?(?:solve|evaluate|simplify|calculate|work out|find [a-z](?: if| when)?)\s*:?\s*(?:the equations?|for [a-z]\s*:?)?\s*/i, ""), lines = body.split(/\n|;|\band\b|,(?=[^,]*=)/i).map(s => s.trim()).filter(Boolean);
    if (lines.length === 2 && lines.every(l => l.includes("="))) return simultaneous(lines, random);
    if (/[a-z]{3,}/i.test(body)) throw new Error("I can't work this one out by rule. Write it as an equation, or use one of the examples.");
    if (body.includes("=") && letters(body).length) return equation(body, random);
    if (letters(body).length) throw new Error("This is an expression, not an equation. Add “= 0”, or start with “differentiate” or “integrate”.");
    return arithmetic(body, random);
  }
  const EXAMPLES = [["Linear equation", "5x - 7 = 2x + 11"], ["Quadratic equation", "2x^2 - 5x - 3 = 0"], ["Simultaneous equations", "2x + 3y = 13; x - y = -1"], ["Differentiate", "differentiate 4x^3 - 5x^2 + 7"], ["Definite integral", "integrate 3x^2 + 2x from 1 to 3"], ["Averages and spread", "mean of 4, 8, 6, 5, 3, 4"], ["Number bases", "convert 101101 from base 2 to base 10"], ["Determinant", "determinant 2 -1 3; 0 4 5; 1 2 -2"], ["Order of operations", "7 + 3 × (10 − 4) ÷ 2"]];

  const solver = { solve, EXAMPLES, read, poly, show };
  if (typeof module !== "undefined" && module.exports) module.exports = solver;
  else root.GradePathSolver = solver;
})(globalThis);
