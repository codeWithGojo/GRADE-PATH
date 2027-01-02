/* Ranking for the student search: words in any order, small spelling mistakes forgiven, better places first. Pure functions; finder.js draws it.
   entry: { title, about, words, cat, uni, code }   cat: one of CATEGORIES   uni: university id or "" */
(function (root) {
  "use strict";
  const CATEGORIES = { pages: "Pages", courses: "Courses and programmes", notes: "Study notes", questions: "JAMB, WAEC and NECO questions", tools: "Illustrations and diagrams", past: "Your past questions", money: "Scholarships and careers", saved: "Saved items" };
  /* Official sites only, each opened and checked on 29 December 2026. GradePath doesn't copy dates or amounts, because they change. */
  const LINKS = [
    { title: "Student loan (NELFUND)", about: "The Federal Government's student loan. Apply on its own site", words: "nelfund scholarship loan funding fees upkeep education bank", url: "https://nelf.gov.ng" },
    { title: "PTDF scholarships", about: "Petroleum Technology Development Fund: undergraduate and postgraduate awards", words: "scholarship funding overseas masters phd oil gas engineering geology", url: "https://scholarship.ptdf.gov.ng" },
    { title: "Federal Ministry of Education", about: "Government education notices, including federal scholarship calls", words: "scholarship bursary bilateral federal award", url: "https://education.gov.ng" },
    { title: "JAMB", about: "UTME registration, results and admission status", words: "utme admission caps brochure ibass registration career", url: "https://www.jamb.gov.ng" },
    { title: "NYSC", about: "National service: registration and call-up", words: "youth service corps mobilisation graduate career job", url: "https://www.nysc.gov.ng" },
    { title: "National Universities Commission", about: "Approved universities and programmes", words: "nuc accreditation university list approved career", url: "https://nuc.edu.ng" }
  ];
  const fold = text => String(text || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/([a-z])(\d{3})\b/g, "$1 $2").replace(/[^a-z0-9]+/g, " ").trim();
  const words = text => fold(text).split(" ").filter(Boolean);
  const ALIAS = { maths: "mathematics", math: "mathematics", chem: "chemistry", bio: "biology", phy: "physics", econs: "economics", govt: "government", lit: "literature", eng: "english", agric: "agricultural", crs: "christian", irs: "islamic", comp: "computer", uni: "university", unibadan: "ibadan", cgpa: "cgpa", os: "operating", dsa: "structures", bursary: "scholarship" };

  /* Letters changed, missing, added or swapped. Stops as soon as it is more than most. */
  function distance(a, b, most) {
    if (Math.abs(a.length - b.length) > most) return most + 1;
    let before = [], row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const next = [i]; let least = i;
      for (let j = 1; j <= b.length; j++) { next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1); least = Math.min(least, next[j]); }
      if (least > most) return most + 1;
      before = row; row = next;
    }
    return row[b.length];
  }
  const allowed = w => /^\d+$/.test(w) || w.length < 4 ? 0 : w.length < 8 ? 1 : 2;
  /* How well one typed word fits one place: 0 is not at all. */
  function fit(word, list) {
    let best = 0;
    for (const w of list) { if (w === word) return 10; if (w.startsWith(word)) best = Math.max(best, word.length > 1 ? 8 : 5); else if (word.length > 2 && w.includes(word)) best = Math.max(best, 4); }
    if (!best && allowed(word)) for (const w of list) { if (w.length < 4 || w[0] !== word[0] && word.length < 6) continue; const d = distance(word, w, allowed(word)); if (d <= allowed(word)) best = Math.max(best, 3.5 - d); else if (w.length > word.length + 1 && word.length > 4 && distance(word, w.slice(0, word.length), 1) <= 1) best = Math.max(best, 2); }
    return best;
  }
  const prepare = entries => entries.map(e => ({ entry: e, title: words(e.title), about: words(e.about), words: words(e.words), whole: fold(e.title) }));

  function search(index, text, { cat = "", uni = "", each = 6 } = {}) {
    const typed = words(text), whole = fold(text); if (!typed.length) return { groups: [], total: 0 };
    const found = [];
    for (const item of index) {
      const e = item.entry; if (cat && e.cat !== cat || uni && e.uni !== uni) continue;
      let score = 0, close = false, ok = true;
      for (const raw of typed) {
        const options = ALIAS[raw] && ALIAS[raw] !== raw ? [raw, ALIAS[raw]] : [raw]; let s = 0;
        for (const w of options) { const t = fit(w, item.title); s = Math.max(s, t * 3, fit(w, item.words) * 1.6, fit(w, item.about) * 1.2); if (t >= 4) close = true; }
        if (!s) { ok = false; break; } score += s;
      }
      if (!ok) continue;
      score /= typed.length; if (item.whole === whole) score += 30; else if (item.whole.startsWith(whole)) score += 12; else if (close) score += 2;
      if (e.cat === "pages") score += 3; if (e.cat === "questions") score -= 6;
      found.push({ entry: e, score });
    }
    found.sort((a, b) => b.score - a.score || a.entry.title.length - b.entry.title.length || a.entry.title.localeCompare(b.entry.title));
    const groups = new Map(); for (const f of found) { const g = groups.get(f.entry.cat) || { cat: f.entry.cat, name: CATEGORIES[f.entry.cat], best: f.score, all: 0, results: [] }; g.all++; if (g.results.length < (cat ? 30 : each)) g.results.push(f.entry); groups.set(f.entry.cat, g); }
    return { groups: [...groups.values()].sort((a, b) => b.best - a.best), total: found.length };
  }
  /* "Did you mean": the nearest known word for each one that nothing starts with. */
  function suggest(index, text) {
    const known = new Set(index.flatMap(i => [...i.title, ...i.about, ...i.words])); let changed = false;
    const better = words(text).map(w => { if (ALIAS[w] || w.length < 4 || known.has(w) || [...known].some(k => k.startsWith(w))) return w; let best = w, least = 4; for (const k of known) { if (k.length < 4) continue; const d = distance(w, k, 3); if (d < least && d <= Math.ceil(w.length / 3)) { least = d; best = k; } } if (best !== w) changed = true; return best; });
    return changed ? better.join(" ") : "";
  }
  /* The last few things looked for, newest first. */
  const remember = (list, text) => { const t = String(text).trim().slice(0, 60); return t.length < 2 ? list : [t, ...list.filter(x => fold(x) !== fold(t))].slice(0, 8); };
  const api = { CATEGORIES, LINKS, fold, distance, prepare, search, suggest, remember };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GradePathSearch = api;
})(globalThis);
