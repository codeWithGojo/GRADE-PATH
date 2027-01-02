/* WAEC syllabus data from the owner's PDFs. Reads syllabus-*.txt (our own map of subjects, papers and topics), finds every
   topic heading in the subject's PDF, and writes GradePath-Question-Bank/waec/subjects/<slug>.json with the page it was found on
   and the PDF's SHA-256. A heading that isn't in the PDF stops the run, so no topic is ever invented.
   Usage: node scripts/waec/build.mjs <folder with the PDFs> (needs pdftotext) */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL("./", import.meta.url));
export const waecDir = fileURLToPath(new URL("../../GradePath-Question-Bank/waec/", import.meta.url));
export const flat = text => text.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().toLowerCase();
const parts = line => line.split("|").map(x => x.trim());
const list = text => (text || "").split(";").map(x => x.trim()).filter(Boolean);

/* The text map, as subjects. Papers and topics keep the order they were written in; a topic's code never changes once used. */
export function parseMap(text) {
  const subjects = []; let s = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("== ")) { const [name, slug, category, pdf, code] = parts(line.slice(3)); subjects.push(s = { name, slug, category, pdf, code, country: "", note: "", unverified: [], papers: [], topics: [] }); continue; }
    const setting = /^(note|country|unverified|languagePaper):\s*(.*)$/.exec(line);
    if (setting) { if (setting[1] === "unverified") s.unverified = list(setting[2]); else if (setting[1] === "languagePaper") s.ownLanguage = true; else if (setting[1] === "note" && s.note) s.note += " " + setting[2]; else s[setting[1]] = setting[2]; continue; }
    if (line.startsWith("P ")) {
      const [paper, kind, minutes, marks, sections] = parts(line.slice(2));
      s.papers.push({ paper: Number(paper), kind, minutes: Number(minutes), marks: Number(marks), sections: list(sections).map(x => { const [name, count, m, style] = x.split(":"), [answer, set] = count.split("/").map(Number); return { name: name.trim(), answer, set, marks: Number(m), style: style?.trim() || "objective" }; }) });
      continue;
    }
    if (line.startsWith("T ")) {
      const [title, heading, subtopics, weight, country] = parts(line.slice(2));
      s.topics.push({ code: s.code + "-" + String(s.topics.length + 1).padStart(2, "0"), title, heading: heading || title, subtopics: list(subtopics), weight: Number(weight) || 1, country: country || "" });
      continue;
    }
    throw new Error("Can't read this line: " + line);
  }
  return subjects;
}
export const readMap = () => readdirSync(here).filter(f => /^syllabus-\d\.txt$/.test(f)).sort().flatMap(f => parseMap(readFileSync(join(here, f), "utf8")));

/* The papers must add up. A section people choose from can never ask for more than it sets. */
export function checkSubject(s) {
  const out = [];
  if (!s.topics.length || !s.papers.length) out.push("needs topics and papers");
  for (const p of s.papers) {
    if (p.sections.reduce((n, x) => n + x.marks, 0) !== p.marks) out.push(`paper ${p.paper}: section marks do not add up to ${p.marks}`);
    for (const x of p.sections) if (!(x.answer > 0 && x.answer <= x.set)) out.push(`paper ${p.paper} ${x.name}: answers more than it sets`);
  }
  if (new Set(s.topics.map(t => t.title)).size !== s.topics.length) out.push("a topic title is repeated");
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = process.argv[2], problems = [], index = [], unconfirmed = [];
  if (!folder) { console.error("Give the folder with the WAEC PDFs."); process.exit(1); }
  mkdirSync(join(waecDir, "subjects"), { recursive: true });
  for (const s of readMap()) {
    const path = join(folder, s.pdf + ".pdf");
    const read = args => { const run = spawnSync("pdftotext", [...args, "-enc", "UTF-8", path, "-"], { encoding: "utf8", maxBuffer: 1 << 26 }); if (run.status !== 0) throw new Error(s.pdf + ".pdf could not be read"); return run.stdout.split("\f").map(flat); };
    /* Tables read differently each way: by layout, or in the order the text was drawn. Either is WAEC's own text. */
    const readings = [read(["-layout"]), read([])];
    const find = heading => { for (const pages of readings) { const at = pages.findIndex(t => (" " + t + " ").includes(" " + flat(heading) + " ")); if (at >= 0) return at + 1; } return 0; };
    problems.push(...checkSubject(s).map(p => s.name + ": " + p));
    const topics = s.topics.map(({ heading, ...t }) => {
      if (heading === "!") { unconfirmed.push(`${s.name}: ${t.title}`); return { ...t, verified: false }; }
      const page = find(heading);
      if (!page) problems.push(`${s.name} ${t.code}: "${heading}" is not in ${s.pdf}.pdf`);
      return { ...t, heading, page, verified: true };
    });
    const { pdf, unverified, ...rest } = s;
    const record = { ...rest, exam: "WAEC", officialCode: null, papers: s.papers.map(p => ({ ...p, verified: !unverified.includes("papers") })), topics,
      syllabus: { publisher: "West African Examinations Council (WAEC)", file: pdf + ".pdf", sha256: createHash("sha256").update(readFileSync(path)).digest("hex"), pages: readings[0].length - 1, version: "2026-12", supplied: "2026-12-28", by: "The GradePath owner; not downloaded from WAEC by this tool" } };
    writeFileSync(join(waecDir, "subjects", s.slug + ".json"), JSON.stringify(record, null, 1) + "\n");
    index.push({ name: s.name, slug: s.slug, category: s.category, country: s.country });
  }
  if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
  writeFileSync(join(waecDir, "subjects.json"), JSON.stringify({ exam: "WAEC", subjects: index }, null, 1) + "\n");
  console.log(`${index.length} subjects. Every topic heading was found in its PDF except these, marked unverified: ${unconfirmed.join("; ") || "none"}.`);
}
