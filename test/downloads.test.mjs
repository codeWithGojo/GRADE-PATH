import test from "node:test";
import assert from "node:assert/strict";
import { createDownloads, parseLatest } from "../server/downloads.mjs";

const yml = "version: 0.2.1\nfiles:\n  - url: GradePath-School-Box-Setup-0.2.1.exe\n    sha512: abc==\n    size: 132848426\npath: GradePath-School-Box-Setup-0.2.1.exe\nsha512: abc==\nreleaseDate: '2026-12-01T00:00:00.000Z'\n";

test("the newest installer is read from latest.yml", () => {
  assert.deepEqual(parseLatest(yml), { version: "0.2.1", size: 132848426, url: "https://github.com/codeWithGojo/GRADE-PATH/releases/download/school-box-v0.2.1/GradePath-School-Box-Setup-0.2.1.exe" });
  assert.equal(parseLatest(yml.replace("path: GradePath", "path: ../../evil/GradePath")), null);
  assert.equal(parseLatest("Not found"), null);
});

test("the answer is kept for ten minutes and survives GitHub being down", async () => {
  let calls = 0, up = true, now = 0;
  const downloads = createDownloads(async () => { calls += 1; if (!up) throw new Error("down"); return { ok: true, text: async () => yml }; }, { now: () => now });
  await downloads.schoolBox(); await downloads.schoolBox();
  assert.equal(calls, 1);
  now = 11 * 60_000; up = false;
  assert.equal((await downloads.schoolBox()).version, "0.2.1");
  await assert.rejects(createDownloads(async () => ({ ok: false })).schoolBox(), error => error.status === 503);
});
