// Copies the web app's shared engines into school-box/shared/ before packaging the desktop app.
import { copyFileSync, mkdirSync } from "node:fs";
const target = new URL("../shared/", import.meta.url);
mkdirSync(target, { recursive: true });
for (const file of ["cbt.js", "bank.js", "bank-content.js"]) copyFileSync(new URL("../../" + file, import.meta.url), new URL(file, target));
console.log("Copied cbt.js, bank.js and bank-content.js into school-box/shared/.");
