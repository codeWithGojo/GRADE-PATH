// Makes motion-lib.js: the few parts of Motion (the plain JavaScript edition of Framer Motion) that GradePath uses, in one small file.
// The page rules allow no outside scripts, so it is kept here. Run after updating the package: node scripts/motion-lib.mjs
import { readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";
const root = new URL("../", import.meta.url), { version } = JSON.parse(await readFile(new URL("node_modules/motion/package.json", root), "utf8"));
const { outputFiles } = await build({ stdin: { contents: 'export { animate } from "motion/mini"; export { stagger, spring } from "motion";', resolveDir: new URL(".", root).pathname.replace(/^\/([A-Z]:)/i, "$1") },
  bundle: true, minify: true, format: "iife", globalName: "MotionLib", target: "es2020", write: false, legalComments: "none", define: { "process.env.NODE_ENV": '"production"' } });
const text = "/* Motion " + version + ", MIT licence, Copyright (c) 2024 Motion (motion.dev) B.V. Only animate (mini), stagger and spring. Made by scripts/motion-lib.mjs. */\n" + outputFiles[0].text;
await writeFile(new URL("motion-lib.js", root), text);
console.log("motion-lib.js: " + (text.length / 1024).toFixed(1) + " KB");
