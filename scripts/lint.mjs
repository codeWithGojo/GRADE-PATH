// Syntax check for every first-party JavaScript file (the repo has no bundler or linter dependency).
import { readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
const roots = [".", "server", "api", "scripts", "scripts/qbank", "test", "admin", "admin/api", "school-box/src", "school-box/test"];
let failed = 0, checked = 0;
for (const dir of roots) {
  for (const name of await readdir(new URL("../" + dir + "/", import.meta.url))) {
    if (!/\.(m?js)$/.test(name)) continue;
    const file = dir + "/" + name;
    const result = spawnSync(process.execPath, ["--check", file], { cwd: new URL("../", import.meta.url), encoding: "utf8" });
    checked += 1;
    if (result.status !== 0) { failed += 1; process.stderr.write(result.stderr); }
  }
}
console.log(`lint: ${checked} files checked, ${failed} failed.`);
process.exit(failed ? 1 : 0);
