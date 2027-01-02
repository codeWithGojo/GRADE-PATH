/* Reads GradePath-Question-Bank/waec/facts/*.txt and checks them against the syllabus. `node scripts/waec/facts.mjs` prints a summary. */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { waecDir } from "./build.mjs";

const split = text => text.split(";").map(x => x.trim()).filter(Boolean);
const marked = text => split(text).map(item => { const m = /^(.*):(\d+(?:\.5)?)$/.exec(item); return m ? { text: m[1].trim(), marks: Number(m[2]) } : { text: item, marks: NaN }; });
const plain = text => text.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
export const subjects = () => JSON.parse(readFileSync(join(waecDir, "subjects.json"), "utf8")).subjects.map(s => JSON.parse(readFileSync(join(waecDir, "subjects", s.slug + ".json"), "utf8")));

/* { facts: { slug: [fact] }, problems: [text] }. Each fact names its topic code. */
export function readFacts() {
  const facts = {}, problems = [], byslug = Object.fromEntries(subjects().map(s => [s.slug, s])), dir = join(waecDir, "facts");
  for (const file of readdirSync(dir).filter(f => f.endsWith(".txt")).sort()) {
    let subject = null, topic = "", passage = null;
    readFileSync(join(dir, file), "utf8").split(/\r?\n/).forEach((raw, i) => {
      const line = raw.trim(), bad = why => problems.push(`${file}:${i + 1} ${why}: ${line.slice(0, 90)}`);
      if (!line) return;
      const put = fact => { if (!subject || !topic) return bad("no subject or topic"); (facts[subject.slug] ||= []).push({ ...fact, topic }); return true; };
      if (line.startsWith("== ")) { subject = byslug[line.slice(3).trim()]; topic = ""; passage = null; if (!subject) bad("unknown subject"); return; }
      if (line.startsWith("@ ")) { topic = subject?.topics.find(t => t.title === line.slice(2).trim())?.code || ""; passage = null; if (!topic) bad("topic is not in the syllabus"); return; }
      const cells = line.slice(2).split("|").map(x => x.trim());
      if (line.startsWith("* ")) {
        const [phrase, right, wrong] = cells, r = split(right || ""), w = split(wrong || "");
        if (cells.length !== 3 || r.length < 2 || w.length < 2) return bad("a list needs a phrase, at least two right and two wrong items");
        if (new Set([...r, ...w].map(plain)).size !== r.length + w.length) return bad("repeated item");
        put({ t: "list", phrase, right: r, wrong: w });
      } else if (line.startsWith("? ")) {
        const [q, a, wrong, why] = cells, w = split(wrong || "");
        if (cells.length !== 4 || w.length !== 3 || !why || new Set([a, ...w].map(x => x.toLowerCase())).size !== 4) return bad("a question needs an answer, three different wrong answers and an explanation");
        put({ t: "mcq", q, a, w, why });
      } else if (line.startsWith("E ")) {
        const [style, q, points, model] = cells, p = marked(points || "");
        if (cells.length !== 4 || p.some(x => !x.marks) || !model) return bad("a task needs a style, prompt, marked points and a model answer");
        put({ t: "task", style, q, points: p, model });
      } else if (line.startsWith("P ")) { passage = { t: "passage", title: cells[0], text: cells[1], parts: [] }; if (!cells[1] || !put(passage)) bad("a passage needs a title and text"); else passage = facts[subject.slug].at(-1); }
      else if (line.startsWith("- ")) {
        const [q, points, model] = cells, p = marked(points || "");
        if (!passage || cells.length !== 3 || p.some(x => !x.marks)) return bad("a passage question needs a passage, marked points and a model answer");
        passage.parts.push({ q, points: p, model });
      } else {
        const at = line.indexOf(" = "), term = line.slice(0, at).trim(), def = line.slice(at + 3).trim();
        if (at < 1 || !def) return bad("not understood");
        if (new RegExp("(^| )" + plain(term) + "( |$)").test(plain(def))) return bad("the definition contains the term");
        put({ t: "def", term, def });
      }
    });
  }
  for (const [slug, list] of Object.entries(facts)) {
    const seen = new Map();
    for (const f of list) if (f.t === "def") { for (const key of [plain(f.term), plain(f.def)]) { if (seen.has(key)) problems.push(`${slug}: "${f.term}" repeats an earlier term or definition`); seen.set(key, 1); } }
  }
  return { facts, problems };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { facts, problems } = readFacts();
  for (const s of subjects()) {
    const list = facts[s.slug] || [], missing = s.topics.filter(t => !list.some(f => f.topic === t.code)).map(t => t.title);
    console.log(s.slug.padEnd(38), String(list.length).padStart(4), missing.length ? "no facts: " + missing.join("; ") : "");
  }
  for (const p of problems) console.error(p);
  if (problems.length) process.exitCode = 1;
}
