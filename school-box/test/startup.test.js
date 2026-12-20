// Guards two Windows setup bugs: `npm start` exiting silently, and `npm ci` trying to compile SQLite.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, existsSync, readFileSync } from "node:fs";
import { createServer as createNetServer } from "node:net";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const freePort = () => new Promise((resolve, reject) => {
  const probe = createNetServer().once("error", reject).listen(0, "127.0.0.1", () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});

test("node src/server.js starts the exam server when run directly (Windows paths too)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "school-box-start-"));
  const port = await freePort();
  const child = spawn(process.execPath, [join(root, "src", "server.js")], {
    cwd: root,
    env: { ...process.env, PORT: String(port), SCHOOL_BOX_DB: join(dir, "box.sqlite") },
    stdio: ["ignore", "pipe", "pipe"]
  });
  try {
    const output = await new Promise((resolve, reject) => {
      let text = "";
      const timer = setTimeout(() => reject(new Error("no ready line after 15 s. Output: " + text)), 15_000);
      const read = chunk => {
        text += chunk;
        if (text.includes("exam server on port " + port)) { clearTimeout(timer); resolve(text); }
      };
      child.stdout.on("data", read);
      child.stderr.on("data", read);
      child.once("exit", code => { clearTimeout(timer); reject(new Error("server exited (code " + code + ") before it was ready. Output: " + text)); });
    });
    assert.match(output, /exam server on port/);
    const response = await fetch("http://127.0.0.1:" + port + "/");
    assert.equal(response.status, 200);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise(resolve => child.once("exit", resolve));
      child.kill();
      await exited;
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

test("npm install uses better-sqlite3's shipped binary instead of compiling it", () => {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const { version } = JSON.parse(readFileSync(join(root, "node_modules", "better-sqlite3", "package.json"), "utf8"));
  // npm runs `node-gyp rebuild` for any package with a binding.gyp unless its install scripts are denied here.
  // That needs Visual Studio with a Windows SDK; the prebuilt N-API binary needs nothing.
  assert.equal(pkg.allowScripts?.["better-sqlite3@" + version], false, "deny better-sqlite3's install step in allowScripts");
  assert.ok(existsSync(join(root, "node_modules", "better-sqlite3", "prebuilds", process.platform + "-" + process.arch + ".node")),
    "better-sqlite3 should ship a prebuilt binary for " + process.platform + "-" + process.arch);
});
