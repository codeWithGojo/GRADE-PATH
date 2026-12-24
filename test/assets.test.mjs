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

test("School Box online: everything school.html loads is published and served, and none of its staff screens load on the student site", async () => {
  const html = await read("school.html"), build = await read("scripts/build.mjs"), index = await read("index.html");
  const assets = [...html.matchAll(/<(?:script[^>]+src|link[^>]+rel="stylesheet"[^>]+href)="\/([^":]+)"/g)].map(match => match[1]);
  assert.ok(assets.length > 15);
  for (const asset of assets) { assert.ok(build.includes("'" + asset + "'"), asset + " missing from scripts/build.mjs"); assert.equal(staticFiles.get("/" + asset), asset, asset + " missing from server.mjs"); }
  assert.equal(staticFiles.get("/school"), "school.html");
  for (const staff of ["school-ops-ui.js", "people-ui.js", "finance-ui.js", "accounting-ui.js", "school-admin-ui.js"]) assert.ok(!index.includes('src="' + staff), staff);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, "no duplicate ids");
  assert.ok((await read("vercel.json")).includes("|school)"), "the page gets the content security policy");
  const same = async file => (await read(file)).replace(/\r/g, "");
  assert.ok(await same("school-brand.js") === await same("school-box/public/brand.js"), "one set of badge rules, in both apps");
});

test("index.html has no duplicate element ids", async () => {
  const html = await read("index.html");
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
  const dupes = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
  assert.deepEqual(dupes, [], "duplicate ids: " + dupes.join(", "));
});
