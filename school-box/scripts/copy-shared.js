// Copies the web app's shared engines into school-box/shared/ before packaging the desktop app.
// They are CommonJS files, but this package is "type": "module", so shared/ gets its own package.json
// marking it CommonJS; without it, require() would load them as empty ES modules in the packaged app.
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
const target = new URL("../shared/", import.meta.url);
mkdirSync(target, { recursive: true });
for (const file of ["cbt.js", "bank.js", "bank-jamb.js", "bank-content.js"]) copyFileSync(new URL("../../" + file, import.meta.url), new URL(file, target));
/* Published syllabus questions travel with the box, so a school needs no internet to use them. */
const { writePacks } = await import("../../scripts/qbank/pack.mjs");
const { fileURLToPath } = await import("node:url");
const published = writePacks(fileURLToPath(new URL("qbank/", target)));
writeFileSync(new URL("package.json", target), JSON.stringify({ type: "commonjs" }) + "\n");
console.log("Copied cbt.js, bank.js, bank-jamb.js and bank-content.js into school-box/shared/, with " + published + " published syllabus questions.");
