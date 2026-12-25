// Uses the files in school-box/shared/ the way the packaged apps do, and stops the build if anything is missing. Run by copy-shared.js.
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { studyLibrary, siteDir, sharedDir, questionPack } from "../src/shared.js";
import { openSchoolHere } from "../src/school-here.js";
import { createOfflineHelper } from "../src/offline-helper.js";
const need = (ok, problem) => { if (!ok) { console.error("The packaged copy is broken: " + problem); process.exit(1); } };
need(sharedDir.href.endsWith("/shared/"), "shared/ isn't the copy in use.");
const site = siteDir();
for (const file of ["index.html", "pages.json", "app-start.js", "app-tools.js", "app-reading.js", "app-styles.css", "appearance.js"]) need(site && existsSync(join(site, file)), "the study site has no " + file + ".");
const library = studyLibrary();
for (const part of ["questions", "formulas", "notes"]) need(library[part].length, "the study helper has no " + part + ".");
need(createOfflineHelper(library)({ mode: "explain", question: "What is Ohm's law?", extracts: [] }).answer, "the study helper gave no answer.");
const trial = mkdtempSync(join(tmpdir(), "school-box-check-"));
try {
  const here = await openSchoolHere({ dataDir: join(trial, "database"), port: 0 }), get = path => fetch(here.url + path, { headers: { cookie: here.cookie } });
  const page = await (await get("/school")).text(), parts = [...page.matchAll(/(?:src|href)="(\/[^"#?]+\.(?:js|css))/g)].map(m => m[1]), missing = [];
  for (const part of parts) if ((await get(part)).status !== 200) missing.push(part);
  const { schools } = await (await get("/api/schools")).json(); await here.close();
  need(parts.length > 3 && !missing.length, "School management has missing files: " + missing.join(", "));
  need(schools?.length === 1, "School management didn't open its school.");
} finally { rmSync(trial, { recursive: true, force: true }); }
need(questionPack().questions.length > 2000, "the question bank is short.");
