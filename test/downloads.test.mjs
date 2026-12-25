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

test("School Box needs the owner's code; the Student app doesn't", async () => {
  const fetcher = async () => ({ ok: true, text: async () => yml });
  const open = createDownloads(fetcher, { code: "test-24" });
  const list = await open.list();
  assert.equal(list.student.url, "https://github.com/codeWithGojo/GRADE-PATH/releases/download/school-box-v0.2.1/GradePath-Student-Setup-0.2.1.exe");
  assert.ok(!JSON.stringify(list).includes("School-Box-Setup"), "the public list never carries the School Box address");
  assert.equal(list.codeReady, true);
  for (const wrong of ["test-25", "TEST-24", "test-2", { a: 1 }, 7]) await assert.rejects(open.withCode(wrong), error => [400, 403].includes(error.status));
  await assert.rejects(open.withCode(""), error => error.status === 400);
  assert.match((await open.withCode(" test-24 ")).url, /School-Box-Setup-0\.2\.1\.exe$/);
  const closed = createDownloads(fetcher);
  assert.equal((await closed.list()).codeReady, false);
  for (const any of ["", undefined, "test-24"]) await assert.rejects(closed.withCode(any), error => error.status === 503);
});
