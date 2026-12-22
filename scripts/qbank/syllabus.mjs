/* Builds the subject catalogue, syllabus records and topic maps from topic-maps.txt.
   Every topic heading is searched for in the text of the supplied JAMB syllabus PDF; the page is recorded,
   and a heading that cannot be found stops the run, so no topic can be invented.
   Usage: node scripts/qbank/syllabus.mjs <folder with the jamb-*-syllabus-2027.pdf files>   (needs pdftotext) */
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { TARGET, bankDir, slug } from "./lib.mjs";

const folder = process.argv[2];
if (!folder) { console.error("Give the folder that holds the syllabus PDFs."); process.exit(1); }
const flat = text => text.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^A-Za-z0-9]+/g, " ").toLowerCase().trim();
const subjects = [];
for (const line of readFileSync(new URL("topic-maps.txt", import.meta.url), "utf8").split(/\r?\n/)) {
  if (!line.trim() || line.startsWith("#")) continue;
  if (line.startsWith("==")) {
    const [name, code, pdf] = line.slice(2).split("|").map(x => x.trim());
    subjects.push({ name, code, pdf, topics: [] });
  } else {
    const [code, title, weight, heading] = line.split("|").map(x => x.trim());
    subjects.at(-1).topics.push({ code, title, weight: Number(weight), heading });
  }
}

/* Largest-remainder split, so each subject's allocations add up to exactly TARGET. */
function allocate(topics) {
  const total = topics.reduce((sum, t) => sum + t.weight, 0);
  const parts = topics.map(t => ({ t, exact: t.weight / total * TARGET }));
  parts.forEach(p => { p.t.target = Math.floor(p.exact); });
  let left = TARGET - topics.reduce((sum, t) => sum + t.target, 0);
  for (const p of parts.sort((a, b) => (b.exact % 1) - (a.exact % 1))) { if (!left) break; p.t.target += 1; left -= 1; }
}

const problems = [], catalogue = [];
for (const subject of subjects) {
  const file = `jamb-${subject.pdf}-syllabus-2027.pdf`;
  const run = spawnSync("pdftotext", ["-layout", "-enc", "UTF-8", join(folder, file), "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
  if (run.status !== 0) { problems.push(file + ": could not be read"); continue; }
  const pages = run.stdout.split("\f").map(flat);
  allocate(subject.topics);
  const topics = subject.topics.map(({ code, title, target, heading }) => {
    const page = pages.findIndex(text => (" " + text + " ").includes(" " + flat(heading) + " ")) + 1;
    if (!page) problems.push(`${subject.name} ${code}: heading "${heading}" not found in ${file}`);
    return { code: `${subject.code}-${code}`, title, target, syllabus_heading: heading, syllabus_pdf_page: page };
  });
  const id = slug(subject.name);
  const record = { subject: subject.name, code: subject.code, slug: id };
  const syllabus = {
    ...record, cycle: "2027 UTME", publisher: "Joint Admissions and Matriculation Board (JAMB)", file,
    sha256: createHash("sha256").update(readFileSync(join(folder, file))).digest("hex"),
    retrieved: "2026-12-17", retrieval: "Downloaded by the GradePath owner; not re-downloaded from ibass.jamb.gov.ng by this tool",
    status: "owner_supplied_2027_syllabus"
  };
  writeFileSync(join(bankDir, "syllabus", id + ".json"), JSON.stringify(syllabus, null, 2) + "\n");
  writeFileSync(join(bankDir, "topics", id + ".json"), JSON.stringify({ ...record, target: TARGET, topics }, null, 2) + "\n");
  catalogue.push({ ...record, compulsory: subject.name === "Use of English", mock_questions: subject.name === "Use of English" ? 60 : 40, bank_target: TARGET, topics: topics.length });
}
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
writeFileSync(join(bankDir, "subjects", "catalogue.json"), JSON.stringify({ cycle: "2027 UTME", source: "The 25 subject syllabuses JAMB issued for 2027", not_offered: ["Further Mathematics"], subjects: catalogue }, null, 2) + "\n");
console.log(`${catalogue.length} subjects, ${catalogue.reduce((n, s) => n + s.topics, 0)} topics, every heading found in its syllabus.`);
