/* What the website and the server need from the WAEC syllabuses and study facts.
   packFile / writePacks: one JSON file per subject at /waec/<slug>.json. The facts go in only when drafts is on, because no
   teacher has checked them yet; without them the page offers published questions only.
   `node scripts/waec/pack.mjs` writes server/waec-data.json, the copy the servers import (they can't read folders when hosted). */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFacts, subjects } from "./facts.mjs";

let held;
const data = () => held ||= { subjects: subjects(), facts: readFacts().facts };
export const buildData = () => ({ note: "Made by scripts/waec/pack.mjs. Do not edit.", subjects: data().subjects.map(({ topics, syllabus, ...s }) => ({ ...s, syllabus: { version: syllabus.version }, topics: topics.map(({ code, title, subtopics, weight }) => ({ code, title, subtopics, weight })) })), facts: data().facts });

export function buildPack(slug, { drafts = false } = {}) {
  const s = data().subjects.find(x => x.slug === slug); if (!s) return null;
  const { syllabus, topics, ...rest } = s;
  return { subject: { ...rest, syllabus: { publisher: syllabus.publisher, version: syllabus.version, pages: syllabus.pages }, topics: topics.map(({ code, title, subtopics, weight, country, verified }) => ({ code, title, subtopics, weight, country, verified })) }, drafts, facts: drafts ? data().facts[slug] || [] : [] };
}
export const buildIndex = ({ drafts = false } = {}) => ({ drafts, subjects: data().subjects.map(s => ({ slug: s.slug, name: s.name, category: s.category, code: s.code, country: s.country || "", topics: s.topics.length, papers: s.papers.map(p => p.kind), ready: drafts && Boolean(data().facts[s.slug]?.length) })) });
export const packFile = (name, options) => name === "index" ? buildIndex(options) : buildPack(name, options);
export function writePacks(folder, options) {
  mkdirSync(folder, { recursive: true });
  const index = buildIndex(options);
  writeFileSync(join(folder, "index.json"), JSON.stringify(index));
  for (const s of index.subjects) writeFileSync(join(folder, s.slug + ".json"), JSON.stringify(buildPack(s.slug, options)));
  return index.subjects.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(fileURLToPath(new URL("../../server/waec-data.json", import.meta.url)), JSON.stringify(buildData()) + "\n");
  console.log("server/waec-data.json written.");
}
