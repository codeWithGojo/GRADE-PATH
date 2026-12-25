/* Unit tests. They import the app's TypeScript, which imports the website's modules, so each file is bundled first. npm test */
import { build } from "esbuild";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { alias } from "./build.mjs";
const from = fileURLToPath(new URL("../test/", import.meta.url)), out = await mkdtemp(join(tmpdir(), "gradepath-mobile-"));
const files = (await readdir(from)).filter(f => f.endsWith(".test.ts"));
await build({ entryPoints: files.map(f => join(from, f)), outdir: out, bundle: true, platform: "node", format: "esm", target: "node24", alias, outExtension: { ".js": ".mjs" }, logLevel: "warning" });
const run = spawnSync(process.execPath, ["--test", ...files.map(f => join(out, f.replace(/\.ts$/, ".mjs")))], { stdio: "inherit" });
await rm(out, { recursive: true, force: true }); process.exit(run.status ?? 1);
