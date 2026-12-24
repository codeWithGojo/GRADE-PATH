import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { bundlePage, bundleWorker, joinSources } from "../scripts/bundles.mjs";

const read = file => readFile(new URL("../" + file, import.meta.url), "utf8");

test("the pages' scripts and stylesheets are joined into a few files, in order, with none lost or repeated", async () => {
  for (const [page, files] of [["index.html", ["app-styles.css", "app-start.js", "app-tools.js", "app-reading.js"]], ["school.html", ["school-styles.css", "school-tools.js"]]]) {
    const source = await read(page), { html, bundles } = bundlePage(source);
    assert.deepEqual([...bundles.keys()], files);
    const listed = [...source.matchAll(/<(?:script src|link rel="stylesheet" href)="\/?([\w.-]+)"/g)].map(match => match[1]).filter(name => !["errors.js", "appearance.js"].includes(name));
    assert.deepEqual([...bundles.values()].flat(), listed, page + ": every file, in the page's order");
    assert.equal(new Set(listed).size, listed.length);
    for (const part of listed) assert.ok(!new RegExp('["/]' + part.replace(".", "\\.") + '"').test(html), part + " is still asked for by itself");
  }
  const { html, bundles } = bundlePage(await read("index.html"));
  assert.match(html, /<meta name="app-reading" content="\/app-reading\.js">/);
  assert.ok(!html.includes('<script src="/app-reading.js"'), "the long reading waits");
  assert.ok(bundles.get("app-start.js").includes("account-lifecycle-ui.js") && bundles.get("app-start.js").indexOf("account-lifecycle-ui.js") < bundles.get("app-start.js").indexOf("app.js"), "sign-in links are read before the address is tidied");
  assert.throws(() => bundlePage('<!-- bundle: x -->\n<script src="a.js"></script>\n<!-- /bundle -->'), /only deferred scripts/);
});

test("an error in one joined script is reported and the next still runs", () => {
  const later = [], context = vm.createContext({ setTimeout: run => later.push(run), seen: [] });
  vm.runInContext(joinSources("x.js", [["a.js", "seen.push('a'); // no line end"], ["b.js", "\uFEFFseen.push('b'); missing();"], ["c.js", "seen.push('c');"]]), context);
  assert.deepEqual([...context.seen], ["a", "b", "c"]);
  assert.equal(later.length, 1);
  assert.throws(later[0], /missing is not defined/);
});

test("no joined script counts on a top-level name of its own reaching the next one", async () => {
  for (const page of ["index.html", "school.html"]) for (const [file, parts] of bundlePage(await read(page)).bundles) if (file.endsWith(".js"))
    for (const part of parts) assert.ok(!/^(?:const|let|class|function|async function)\s/m.test(await read(part)), part);
});

test("the build publishes exactly what the pages and the offline copy ask for", async () => {
  const folder = await mkdtemp(join(tmpdir(), "gradepath-build-"));
  try {
    execFileSync(process.execPath, [fileURLToPath(new URL("../scripts/build.mjs", import.meta.url)), folder]);
    const files = new Set(await readdir(folder)), html = await readFile(join(folder, "index.html"), "utf8"), worker = await readFile(join(folder, "sw.js"), "utf8");
    for (const [, file] of html.matchAll(/(?:src|href|content)="\/?([\w-]+\.(?:js|css))"/g)) assert.ok(files.has(file), file);
    const { bundles } = bundlePage(await read("index.html"));
    const kept = JSON.parse(/const assets = (\[.*?\]);/.exec(worker)[1]);
    for (const file of bundles.keys()) assert.ok(kept.includes("/" + file) && files.has(file), file);
    for (const path of kept) if (/^\/[\w-]+\.\w+$/.test(path)) assert.ok(files.has(path.slice(1)), path + " is kept offline but not published");
    assert.ok(!files.has("history-modern.js"), "joined parts aren't published twice");
    assert.match(await readFile(join(folder, "app-start.js"), "utf8"), /window\.GP = /);
    assert.equal(bundleWorker(await read("sw.js"), bundles).includes('"/app.js"'), false);
  } finally { await rm(folder, { recursive: true, force: true }); }
});
