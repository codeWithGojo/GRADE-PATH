import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { FILES, MARK, place } from "../scripts/brand.mjs";
import { staticFiles } from "../server.mjs";
const read = path => readFile(new URL("../" + path, import.meta.url), "utf8").then(text => text.replaceAll("\r\n", "\n"));

test("logo files and the logos inside pages match the one drawing in scripts/brand.mjs", async () => {
  for (const [path, text] of Object.entries(FILES)) {
    assert.equal(await read(path), text, path + " is out of date: run node scripts/brand.mjs");
    assert.doesNotMatch(text, /<image|<text|base64|gradient|filter/i, path + " must be plain vector shapes");
  }
  for (const page of ["index.html", "demo.html", "school-box/public/index.html", "school-box/public/admin.html", "school-box/desktop/panel.html", "school-box/desktop/splash.html"]) {
    const html = await read(page);
    assert.ok(html.includes(MARK.body), page + " shows the logo");
    assert.equal(place(html), html, page + " is out of date: run node scripts/brand.mjs");
    assert.match(html, /Developed by Dev Boyz/);
    assert.doesNotMatch(html, /class="(mark|brand-mark)"/);
  }
});

test("the web manifest and page icons are served, with the sizes phones need", async () => {
  const manifest = JSON.parse(await read("site.webmanifest")), html = await read("index.html");
  for (const icon of manifest.icons) assert.ok(staticFiles.has(icon.src), icon.src);
  assert.ok(manifest.icons.some(icon => icon.sizes === "192x192") && manifest.icons.some(icon => icon.purpose === "maskable"));
  for (const [, href] of html.matchAll(/<link rel="(?:icon|apple-touch-icon|manifest)" href="([^"]+)"/g)) assert.ok(staticFiles.has("/" + href), href);
  for (const [path, width] of [["brand/icon-192.png", 192], ["brand/icon-512.png", 512], ["brand/icon-maskable-512.png", 512], ["brand/apple-touch-icon.png", 180]]) {
    const png = await readFile(new URL("../" + path, import.meta.url));
    assert.deepEqual([png.toString("latin1", 1, 4), png.readUInt32BE(16), png.readUInt32BE(20)], ["PNG", width, width], path);
  }
});
