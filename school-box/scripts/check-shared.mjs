// Uses the files in school-box/shared/ the way the packaged apps do, and stops the build if anything is missing. Run by copy-shared.js.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { studyLibrary, siteDir, sharedDir, questionPack } from "../src/shared.js";
import { createOfflineHelper } from "../src/offline-helper.js";
const need = (ok, problem) => { if (!ok) { console.error("The packaged copy is broken: " + problem); process.exit(1); } };
need(sharedDir.href.endsWith("/shared/"), "shared/ isn't the copy in use.");
const site = siteDir();
for (const file of ["index.html", "pages.json", "app-start.js", "app-tools.js", "app-reading.js", "app-styles.css", "appearance.js"]) need(site && existsSync(join(site, file)), "the study site has no " + file + ".");
const library = studyLibrary();
for (const part of ["questions", "formulas", "notes"]) need(library[part].length, "the study helper has no " + part + ".");
need(createOfflineHelper(library)({ mode: "explain", question: "What is Ohm's law?", extracts: [] }).answer, "the study helper gave no answer.");
need(questionPack().questions.length > 2000, "the question bank is short.");
