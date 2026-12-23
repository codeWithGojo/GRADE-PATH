// public/brand.js is a plain browser script inside an ES-module package, so Node loads it here by hand.
import { readFileSync } from "node:fs";
const holder = { exports: {} };
new Function("module", readFileSync(new URL("../public/brand.js", import.meta.url), "utf8"))(holder);
export const Brand = holder.exports;
