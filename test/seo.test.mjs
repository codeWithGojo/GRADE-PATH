/* What search engines and link previews get: addresses, page heads, the sitemap, robots.txt and what stays out of search. */
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import Routes from "../routes.js";
import { SITE_URL } from "../server/site.mjs";
import { headFor, pageAt, pageHtml, publicPages, robotsTxt, sitemapXml, titleOf } from "../scripts/pages.mjs";
import { contentFor } from "../scripts/page-content.mjs";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const read = file => readFile(new URL("../" + file, import.meta.url), "utf8");
const one = (html, pattern) => { const found = [...html.matchAll(pattern)]; assert.equal(found.length, 1, String(pattern)); return found[0][1]; };
const all = [Routes.home, ...Routes.routes, ...Routes.demos];
const PRIVATE = ["/workspace", "/my-courses", "/past-questions", "/saved", "/school-results", "/study-room", "/study-calendar", "/parents", "/my-school", "/apply", "/cbt-centres", "/exam-hall", "/account", "/demo/student", "/demo/parent"];

test("the public address is one constant, and the old one is left only where apps reach the service", async () => {
  assert.equal(SITE_URL, "https://www.gradepath.name.ng");
  assert.ok((await read("school-box/student/main.mjs")).includes('ONLINE = "' + SITE_URL + '/workspace"'), "the Windows student app opens the same website");
  const old = execFileSync("git", ["grep", "-lF", "gradepath-theta.vercel.app", "--", ".", ":!*.md", ":!test/seo.test.mjs"], { cwd: new URL("../", import.meta.url), encoding: "utf8" }).trim().split("\n").sort();
  assert.deepEqual(old, [".github/workflows/gradepath-android-release.yml", ".github/workflows/gradepath-mobile.yml", "mobile/scripts/build.mjs", "school-box/src/cloud.js"]);
});

test("every page has its own title, description, address and link preview", async () => {
  const shell = await read("index.html"), demo = await read("demo.html"), titles = new Set(), descriptions = new Set();
  for (const route of all) {
    const html = pageHtml(Routes.demos.includes(route) ? demo : shell, route), url = SITE_URL + route.path;
    const title = one(html, /<title>([^<]*)<\/title>/g), description = one(html, /<meta name="description" content="([^"]*)"/g);
    assert.equal(one(html, /<link rel="canonical" href="([^"]*)"/g), url);
    assert.equal(one(html, /<meta property="og:url" content="([^"]*)"/g), url);
    assert.equal(one(html, /<meta property="og:title" content="([^"]*)"/g), title);
    assert.equal(one(html, /<meta property="og:image" content="([^"]*)"/g), SITE_URL + "/brand/og-image.png");
    assert.equal(one(html, /<meta name="twitter:card" content="([^"]*)"/g), "summary_large_image");
    assert.match(html, /<html lang="en-NG">/);
    assert.equal(/<meta name="robots" content="noindex">/.test(html), Boolean(route.noindex), route.path);
    if (!route.noindex) { assert.ok(title.length <= 62, title); assert.ok(description.length >= 110 && description.length <= 165, route.path + " " + description.length); }
    titles.add(title); descriptions.add(description);
  }
  assert.equal(titles.size, all.length); assert.equal(descriptions.size, all.length);
  const png = await readFile(new URL("../brand/og-image.png", import.meta.url));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
});

test("each page's file opens on that page, with one heading 1 showing", async () => {
  const shell = await read("index.html");
  for (const route of Routes.routes) {
    const html = pageHtml(shell, route);
    assert.ok(html.includes('<div id="landing" class="landing" hidden>') && html.includes('<div class="shell">'), route.path);
    const shown = [...html.matchAll(/<section class="page[^>]*>/g)].map(match => match[0]).filter(tag => !/ hidden>/.test(tag));
    assert.equal(shown.length, 1, route.path); assert.ok(shown[0].includes(' id="' + route.page + '"'), route.path);
    assert.equal(html.split("<h1").length - 1, 32, "one for the home page and one for each of the 31 sections");
    for (const [image] of html.matchAll(/<img src="\/brand\/site[^>]*>/g)) assert.match(image, / width="\d+" height="\d+"(?=.* loading="lazy")(?!.*fetchpriority)/, "the home page's pictures wait");
  }
  const home = pageHtml(shell, Routes.home);
  assert.ok(home.includes('<div id="landing" class="landing">') && home.includes('<div class="shell" hidden>'));
  const landing = home.slice(home.indexOf('id="landing"'), home.indexOf("END LANDING PAGE"));
  assert.equal(landing.split("<h1").length - 1, 1);
  assert.doesNotMatch(landing, /href="#[a-z]/, "links on the home page are real addresses, so they can be followed without running the app");
  for (const [, path] of landing.matchAll(/href="(\/[^"]*)"/g)) assert.ok(pageAt(path), path);
});

test("each public page carries its own text and real links, inside its own section, and private pages carry none", async () => {
  const shell = await read("index.html"), words = text => text.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean), texts = new Map();
  for (const route of Routes.routes) {
    const reading = contentFor(route);
    if (route.noindex) { assert.equal(reading, "", route.path); continue; }
    const html = pageHtml(shell, route, reading), start = html.indexOf(' id="' + route.page + '" aria-labelledby'), next = html.indexOf('<section class="page', start), at = html.indexOf('class="card page-about"');
    assert.ok(at > start && (next < 0 || at < next), route.path + " has its text in its own section");
    assert.equal(html.length, pageHtml(shell, route).length + reading.length, "nothing else changes");
    for (const tag of ["section", "details", "ul", "ol", "li", "table", "p"]) assert.equal(reading.split(new RegExp("<" + tag + "[ >]")).length, reading.split("</" + tag + ">").length, route.path + " closes every " + tag);
    assert.doesNotMatch(reading, /\bundefined\b|\bnull\b|\bNaN\b|\[object|<h1|<script/, route.path);
    const links = [...reading.matchAll(/href="([^"]*)"/g)].map(match => match[1]);
    assert.ok(links.length >= 3, route.path);
    for (const path of links) assert.ok(pageAt(path) && !pageAt(path).noindex && path !== route.path, route.path + " links to " + path);
    if (!["schools", "download"].includes(route.page)) assert.ok(words(reading).length >= 150, route.path + " has " + words(reading).length + " words");
    texts.set(route.path, reading);
  }
  assert.equal(new Set(texts.values()).size, publicPages().length - 1);
  const linked = new Set([...texts.values()].flatMap(text => [...text.matchAll(/href="([^"]*)"/g)].map(match => match[1])));
  for (const path of texts.keys()) assert.ok(linked.has(path), "another page links to " + path);
  for (const draft of ["/nigerian-history", "/study-notes", "/formulas", "/exam-prep", "/jamb-cbt", "/question-library", "/practice"]) assert.match(texts.get(draft), /draft/, draft + " says it is a draft");
});

test("private pages and sign-in stay out of search, and robots.txt doesn't hide the mark", async () => {
  for (const path of PRIVATE) assert.equal(pageAt(path).noindex, true, path);
  for (const page of ["school.html", "404.html", "admin/index.html", "admin/404.html"]) assert.match(await read(page), /<meta name="robots" content="noindex/, page);
  const listed = [...sitemapXml().matchAll(/<loc>([^<]*)<\/loc>/g)].map(match => match[1]);
  assert.deepEqual(listed, publicPages().map(route => SITE_URL + route.path));
  for (const path of [...PRIVATE, "/school", "/study-pal"]) assert.ok(!listed.includes(SITE_URL + path), path);
  assert.deepEqual(robotsTxt().match(/^Disallow: .*$/gm), ["Disallow: /api/"]);
  assert.ok(robotsTxt().endsWith("Sitemap: " + SITE_URL + "/sitemap.xml\n"));
});

test("structured data is valid JSON and claims nothing the site can't show", () => {
  for (const route of all) {
    const block = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(headFor(route));
    if (route.noindex) { assert.equal(block, null); continue; }
    const data = JSON.parse(block[1]), text = JSON.stringify(data);
    assert.equal(data["@context"], "https://schema.org");
    assert.equal(data["@graph"].find(item => item["@type"] === "WebPage").name, titleOf(route));
    assert.doesNotMatch(text, /aggregateRating|ratingValue|"reviews?"|numberOf|vercel\.app/i);
  }
});

test("the local server gives each page its own head, the sitemap, robots.txt and a real 404", async () => {
  const folder = await mkdtemp(join(tmpdir(), "gradepath-seo-"));
  const { server } = createApp(settings({ DATA_DIR: folder }));
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const get = path => fetch("http://127.0.0.1:" + server.address().port + path, { headers: { accept: "text/html" } });
  try {
    assert.match(await (await get("/formulas")).text(), /<link rel="canonical" href="https:\/\/www\.gradepath\.name\.ng\/formulas">/);
    const map = await get("/sitemap.xml"); assert.equal(map.status, 200); assert.match(map.headers.get("content-type"), /^application\/xml/); assert.equal(await map.text(), sitemapXml());
    const robots = await get("/robots.txt"); assert.match(robots.headers.get("content-type"), /^text\/plain/); assert.equal(await robots.text(), robotsTxt());
    assert.equal((await get("/brand/og-image.png")).headers.get("content-type"), "image/png");
    const missing = await get("/no-such-page"); assert.equal(missing.status, 404); assert.match(await missing.text(), /noindex/);
  } finally { await new Promise(done => server.close(done)); await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
