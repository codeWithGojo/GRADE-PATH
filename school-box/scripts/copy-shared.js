// Copies the web app's shared engines into school-box/shared/ before packaging the desktop app.
// They are CommonJS files, but this package is "type": "module", so shared/ gets its own package.json
// marking it CommonJS; without it, require() would load them as empty ES modules in the packaged app.
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const target = new URL("../shared/", import.meta.url);
mkdirSync(target, { recursive: true });
for (const file of ["cbt.js", "bank.js", "bank-jamb.js", "bank-content.js"]) copyFileSync(new URL("../../" + file, import.meta.url), new URL(file, target));
/* The syllabus questions travel with the box, so a school needs no internet to use them. Those no teacher has reviewed yet are
   included and stay labelled as drafts; the staff page says how many there are. */
const { writePacks } = await import("../../scripts/qbank/pack.mjs");
const { fileURLToPath } = await import("node:url");
const count = writePacks(fileURLToPath(new URL("qbank/", target)), { drafts: true });
/* The study tutor, and the whole website for the Study room. */
mkdirSync(new URL("server/", target), { recursive: true });
for (const file of ["app-error.mjs", "stream.mjs", "tutor-core.mjs"]) copyFileSync(new URL("../../server/" + file, import.meta.url), new URL("server/" + file, target));
execFileSync(process.execPath, [fileURLToPath(new URL("../../scripts/build.mjs", import.meta.url)), fileURLToPath(new URL("site/", target))], { stdio: "inherit" });
writeFileSync(new URL("package.json", target), JSON.stringify({ type: "commonjs" }) + "\n");
console.log("Copied cbt.js, bank.js, bank-jamb.js and bank-content.js into school-box/shared/, with " + count + " syllabus questions.");
