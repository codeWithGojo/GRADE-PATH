// Syntax check for every first-party JavaScript file (the repo has no bundler or linter dependency).
import { readdir } from "node:fs/promises";
import { execFile } from "node:child_process";
import { availableParallelism } from "node:os";
const roots = [".", "server", "api", "scripts", "scripts/qbank", "test", "admin", "admin/api", "school-box/src", "school-box/test"];
let failed = 0, checked = 0;
const files = [];
for (const dir of roots) {
  for (const name of await readdir(new URL("../" + dir + "/", import.meta.url))) {
    if (!/\.(m?js)$/.test(name)) continue;
    files.push(dir + "/" + name);
  }
}
/* Several at a time, leaving a processor or two for everything else. */
const check = file => new Promise(done => execFile(process.execPath, ["--check", file], { cwd: new URL("../", import.meta.url) }, (error, _out, problems) => {
  checked += 1;
  if (error) { failed += 1; process.stderr.write(problems || error.message + "\n"); }
  done();
}));
await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 2) }, async () => { while (files.length) await check(files.pop()); }));
console.log(`lint: ${checked} files checked, ${failed} failed.`);
process.exit(failed ? 1 : 0);
