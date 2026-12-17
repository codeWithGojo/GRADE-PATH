import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { staticFiles } from "../server.mjs";

// Three places list public files: the Vercel build, the service worker and the local Node server.
// Every script and stylesheet the page loads must be in all three, or the page breaks on that host.
const read = file => readFile(new URL("../" + file, import.meta.url), "utf8");

test("every local script and stylesheet in index.html is published by the build, cached by the SW and served locally", async () => {
  const html = await read("index.html");
  const assets = [...html.matchAll(/<(?:script[^>]+src|link[^>]+rel="stylesheet"[^>]+href)="([^":]+)"/g)].map(match => match[1]);
  assert.ok(assets.length > 20, "found the page's assets");
  const build = await read("scripts/build.mjs");
  const worker = await read("sw.js");
  for (const asset of assets) {
    assert.ok(build.includes("'" + asset + "'"), asset + " missing from scripts/build.mjs");
    assert.ok(worker.includes('"/' + asset + '"'), asset + " missing from sw.js");
    assert.equal(staticFiles.get("/" + asset), asset, asset + " missing from server.mjs staticFiles");
  }
});

test("index.html has no duplicate element ids", async () => {
  const html = await read("index.html");
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
  const dupes = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
  assert.deepEqual(dupes, [], "duplicate ids: " + dupes.join(", "));
});
