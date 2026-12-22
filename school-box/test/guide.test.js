import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { createServer } from "../src/server.js";

const page = name => readFileSync(new URL("../public/" + name, import.meta.url), "utf8");

test("the answer-faster guide is served without signing in and teaches the keys the exam really uses", async () => {
  const box = createServer(), http = await box.listen(0, "127.0.0.1");
  try {
    const response = await fetch("http://127.0.0.1:" + http.address().port + "/guide.html");
    assert.equal(response.status, 200);
    const text = await response.text(), { keyAction } = createRequire(import.meta.url)("../../cbt.js");
    for (const [key, type] of [["A", "answer"], ["D", "answer"], ["N", "next"], ["P", "prev"], ["S", "submit"]]) {
      assert.match(text, new RegExp("<kbd>" + key + "</kbd>"));
      assert.equal(keyAction(key).type, type);
    }
    assert.equal(keyAction("ArrowRight").type, "next"); assert.equal(keyAction("ArrowLeft").type, "prev");
    assert.doesNotMatch(text, /<kbd>F<\/kbd>|style=|<script>/); // no flag key here, and nothing the page's security policy would block
  } finally { await box.close(); }
});

test("students can find the guide before an exam, and see the keys during one", () => {
  const html = page("index.html");
  assert.equal(html.split('href="/guide.html"').length - 1, 2);
  assert.match(html, /class="key-help"/);
});

test("the lesson video, its picture and its captions ship with the app", async () => {
  const box = createServer(), http = await box.listen(0, "127.0.0.1"), base = "http://127.0.0.1:" + http.address().port + "/";
  try {
    const html = page("guide.html");
    for (const [file, type] of [["media/exam-keys.mp4", "video/mp4"], ["media/exam-keys.png", "image/png"], ["media/exam-keys.vtt", "text/vtt"]]) {
      assert.ok(html.includes('"' + file + '"'));
      const response = await fetch(base + file, { method: "HEAD" });
      assert.equal(response.status, 200); assert.ok(response.headers.get("content-type").startsWith(type));
    }
  } finally { await box.close(); }
});
