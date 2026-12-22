/* What students receive: one JSON file per subject, holding PUBLISHED questions only, already in the app's question format.
   Used by scripts/build.mjs (dist/qbank/), by the local server and by School Box packaging. */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Q, batches, catalogue } from "./lib.mjs";

export function buildPack(slug) {
  const all = batches(slug), questions = all.flatMap(b => b.data.questions).filter(q => q.verification.status === "published").map(Q.toQuestion);
  const used = new Set(questions.map(q => q.passageId).filter(Boolean));
  return { slug, questions, passages: Object.fromEntries(all.flatMap(b => Object.entries(b.data.passages)).filter(([id]) => used.has(id))) };
}
export const buildIndex = () => ({ subjects: catalogue().subjects.map(s => ({ name: s.subject, slug: s.slug, count: buildPack(s.slug).questions.length })) });

/* The file behind /qbank/<name>.json, or null. */
export function packFile(name) {
  if (name === "index") return buildIndex();
  return catalogue().subjects.some(s => s.slug === name) ? buildPack(name) : null;
}

export function writePacks(folder) {
  mkdirSync(folder, { recursive: true });
  const index = buildIndex();
  writeFileSync(join(folder, "index.json"), JSON.stringify(index));
  for (const s of index.subjects) writeFileSync(join(folder, s.slug + ".json"), JSON.stringify(packFile(s.slug)));
  return index.subjects.reduce((n, s) => n + s.count, 0);
}
