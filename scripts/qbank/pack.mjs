/* One JSON file per subject, already in the app's question format. The website (scripts/build.mjs, server.mjs) gets PUBLISHED
   questions only. School Box also gets the ones still waiting for a teacher (drafts: true): its staff see how many of each
   subject are unreviewed before they set an exam, and every such question keeps its "draft" label. */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Q, batches, catalogue } from "./lib.mjs";

const WAITING = ["draft", "pending_review", "approved"];
export function buildPack(slug, { drafts = false } = {}) {
  const all = batches(slug), questions = all.flatMap(b => b.data.questions).filter(q => q.verification.status === "published" || (drafts && WAITING.includes(q.verification.status))).map(Q.toQuestion);
  const used = new Set(questions.map(q => q.passageId).filter(Boolean));
  return { slug, questions, passages: Object.fromEntries(all.flatMap(b => Object.entries(b.data.passages)).filter(([id]) => used.has(id))) };
}
export const buildIndex = options => ({ subjects: catalogue().subjects.map(s => ({ name: s.subject, slug: s.slug, count: buildPack(s.slug, options).questions.length })) });

/* The file behind /qbank/<name>.json, or null. */
export function packFile(name) {
  if (name === "index") return buildIndex();
  return catalogue().subjects.some(s => s.slug === name) ? buildPack(name) : null;
}

export function writePacks(folder, options) {
  mkdirSync(folder, { recursive: true });
  const index = buildIndex(options);
  writeFileSync(join(folder, "index.json"), JSON.stringify(index));
  for (const s of index.subjects) writeFileSync(join(folder, s.slug + ".json"), JSON.stringify(buildPack(s.slug, options)));
  return index.subjects.reduce((n, s) => n + s.count, 0);
}
