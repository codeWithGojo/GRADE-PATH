import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createUpdates } from "../src/updates.js";

function fakeUpdater() {
  const u = new EventEmitter();
  u.checks = 0; u.installed = 0;
  u.checkForUpdates = async () => { u.checks += 1; u.emit("checking-for-update"); };
  u.quitAndInstall = () => { u.installed += 1; };
  return u;
}

test("updates: downloads quietly, never installs while the exam server runs", async () => {
  const updater = fakeUpdater();
  let running = true;
  const seen = [];
  const updates = createUpdates({ updater, enabled: true, isServerRunning: () => running, onChange: s => seen.push(s.status), setTimer: () => null });
  assert.equal(updater.autoInstallOnAppQuit, false);
  updates.start();
  assert.equal(updater.checks, 1);
  assert.throws(() => updates.install(), /No update is ready/);
  updater.emit("update-available", { version: "0.2.0" });
  updater.emit("download-progress", { percent: 41.6 });
  assert.equal(updates.state().percent, 42);
  updater.emit("update-downloaded", { version: "0.2.0" });
  assert.deepEqual([updates.state().status, updates.state().version], ["ready", "0.2.0"]);
  assert.throws(() => updates.install(), /Stop the exam server first/);
  assert.equal(updater.installed, 0);
  running = false;
  updates.install();
  assert.equal(updater.installed, 1);
  assert.ok(seen.includes("downloading"));
});

test("updates: offline errors are quiet, and the portable/dev app never updates", async () => {
  const updater = fakeUpdater();
  updater.checkForUpdates = async () => { throw new Error("net::ERR_INTERNET_DISCONNECTED"); };
  const online = createUpdates({ updater, enabled: true, isServerRunning: () => false, setTimer: () => null });
  assert.equal((await online.check()).status, "offline");
  updater.checkForUpdates = async () => { throw Object.assign(new Error("Unable to find latest version on GitHub"), { code: "ERR_UPDATER_LATEST_VERSION_NOT_FOUND" }); };
  assert.equal((await online.check()).status, "failed", "no release is not the same as no internet");
  updater.emit("error", Object.assign(new Error("getaddrinfo"), { code: "ENOTFOUND" }));
  assert.equal(online.state().status, "offline");
  const off = createUpdates({ updater: fakeUpdater(), enabled: false, isServerRunning: () => false });
  off.start();
  assert.equal(off.state().status, "unavailable");
});
