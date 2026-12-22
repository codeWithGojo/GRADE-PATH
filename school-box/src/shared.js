// cbt.js and bank.js are shared with the GradePath web app. In the repo they live two folders up;
// in the packaged desktop app they are copied into school-box/shared/ (scripts/copy-shared.js).
import { createRequire } from "node:module";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const bundled = new URL("../shared/", import.meta.url);
const repo = new URL("../../", import.meta.url);
export const sharedDir = existsSync(fileURLToPath(new URL("cbt.js", bundled))) ? bundled : repo;
export const sharedPath = name => fileURLToPath(new URL(name, sharedDir));
const require = createRequire(import.meta.url);
export const CBT = require(sharedPath("cbt.js"));
export const Bank = require(sharedPath("bank.js"));
/* GradePath's own labelled questions (bank-content.js, which includes the JAMB-style set in bank-jamb.js). */
/* Plus the syllabus question bank: shared/qbank/ in the packaged box (written by copy-shared.js), read straight from
   GradePath-Question-Bank/ when the box runs from the repo. */
function syllabusPacks() {
  const folder = sharedPath("qbank");
  if (existsSync(folder)) return readdirSync(folder).filter(name => name.endsWith(".json") && name !== "index.json").map(name => JSON.parse(readFileSync(folder + "/" + name, "utf8")));
  if (sharedDir !== repo) return [];
  const { buildIndex, buildPack } = require(sharedPath("scripts/qbank/pack.mjs"));
  return buildIndex().subjects.map(subject => buildPack(subject.slug, { drafts: true }));
}
export function questionPack() {
  const base = require(sharedPath("bank-content.js")), packs = syllabusPacks();
  return { ...base, passages: Object.assign({}, base.passages, ...packs.map(pack => pack.passages)), questions: base.questions.concat(...packs.map(pack => pack.questions)) };
}
