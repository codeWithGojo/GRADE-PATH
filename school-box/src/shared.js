// cbt.js and bank.js are shared with the GradePath web app. In the repo they live two folders up;
// in the packaged desktop app they are copied into school-box/shared/ (scripts/copy-shared.js).
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const bundled = new URL("../shared/", import.meta.url);
const repo = new URL("../../", import.meta.url);
export const sharedDir = existsSync(fileURLToPath(new URL("cbt.js", bundled))) ? bundled : repo;
export const sharedPath = name => fileURLToPath(new URL(name, sharedDir));
const require = createRequire(import.meta.url);
export const CBT = require(sharedPath("cbt.js"));
export const Bank = require(sharedPath("bank.js"));
/* GradePath's own labelled questions (bank-content.js, which includes the JAMB-style set in bank-jamb.js). */
export const questionPack = () => require(sharedPath("bank-content.js"));
