// Copies the web app's shared engines into school-box/shared/ before packaging the desktop app.
// They are CommonJS files, but this package is "type": "module", so shared/ gets its own package.json
// marking it CommonJS; without it, require() would load them as empty ES modules in the packaged app.
import { copyFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const target = new URL("../shared/", import.meta.url);
mkdirSync(target, { recursive: true });
for (const file of ["cbt.js", "bank.js", "bank-jamb.js", "bank-content.js", "learn-core.js", "learn-content.js", "formulas-more.js", "motion-lib.js", "motion-ui.js"]) copyFileSync(new URL("../../" + file, import.meta.url), new URL(file, target));
/* The syllabus questions travel with the box, so a school needs no internet to use them. Those no teacher has reviewed yet are
   included and stay labelled as drafts; the staff page says how many there are. */
const { writePacks } = await import("../../scripts/qbank/pack.mjs");
const { fileURLToPath } = await import("node:url");
const count = writePacks(fileURLToPath(new URL("qbank/", target)), { drafts: true });
/* The study tutor, and the whole website for the Study room. */
mkdirSync(new URL("server/", target), { recursive: true });
for (const file of ["app-error.mjs", "stream.mjs", "tutor-core.mjs"]) copyFileSync(new URL("../../server/" + file, import.meta.url), new URL("server/" + file, target));
execFileSync(process.execPath, [fileURLToPath(new URL("../../scripts/build.mjs", import.meta.url)), fileURLToPath(new URL("site/", target))], { stdio: "inherit" });
/* School management on this computer: the website's server with every file it serves or loads. It reads nothing outside this folder. */
const school = new URL("school/", target), from = new URL("../../", import.meta.url), { staticFiles } = await import("../../server.mjs");
rmSync(school, { recursive: true, force: true });
const list = new Set([...staticFiles.values(), "server.mjs", "cbt.js", "bank.js", "bank-content.js", "bank-jamb.js", "qbank.js", "retention.js", "school-brand.js", "practice-centre-core.js", "core.js", "routes.js", "scripts/bundles.mjs", "scripts/pages.mjs"]);
for (const file of list) { const to = new URL(file, school); mkdirSync(new URL(".", to), { recursive: true }); copyFileSync(new URL(file, from), to); }
for (const [folder, keep] of [["server/", /^(?!admin-|waec-office).*\.mjs$|^waec-data\.json$/], ["migrations/postgres/", /\.up\.sql$/]]) {
  mkdirSync(new URL(folder, school), { recursive: true });
  for (const file of readdirSync(new URL(folder, from))) if (keep.test(file)) copyFileSync(new URL(folder + file, from), new URL(folder + file, school));
}
writeFileSync(new URL("package.json", target), JSON.stringify({ type: "commonjs" }) + "\n");
/* The copy is tried before it is packaged: 0.3.3 went out with a study helper that couldn't find its files. */
execFileSync(process.execPath, [fileURLToPath(new URL("check-shared.mjs", import.meta.url))], { stdio: "inherit" });
console.log("Copied the exam, question and study files into school-box/shared/, with " + count + " syllabus questions.");
