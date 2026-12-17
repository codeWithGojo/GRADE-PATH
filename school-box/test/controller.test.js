import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createController } from "../src/controller.js";

test("desktop controller: first admin, start/stop, LAN address, health and backups", async () => {
  const dir = mkdtempSync(join(tmpdir(), "schoolbox-"));
  const interfaces = { "Wi-Fi": [{ family: "IPv4", address: "192.168.0.10", internal: false }] };
  const controller = createController({ databasePath: join(dir, "box.sqlite"), port: 0, host: "127.0.0.1", interfaces });
  try {
    let s = controller.status();
    assert.deepEqual([s.running, s.needsAdmin], [false, true]);
    assert.throws(() => controller.createAdmin({ loginId: "ADMIN-1", pin: "12", name: "X" }), /6–8 digits/);
    s = controller.createAdmin({ loginId: "ADMIN-1", pin: "482916", name: "Mrs Okafor" });
    assert.equal(s.needsAdmin, false);
    assert.throws(() => controller.createAdmin({ loginId: "ADMIN-2", pin: "482916", name: "Y" }), /already exists/);

    s = await controller.start();
    assert.equal(s.running, true);
    assert.ok(s.port > 0);
    assert.equal(s.studentUrl, "http://192.168.0.10:" + s.port);
    const health = await fetch("http://127.0.0.1:" + s.port + "/api/health");
    assert.equal(health.status, 200);
    assert.deepEqual([s.health.online, s.health.writing], [0, 0]);
    assert.ok(s.health.diskFreeBytes > 0);

    await assert.rejects(controller.backupNow(), /Choose a backup folder/);
    s = await controller.backupNow(join(dir, "usb"));
    assert.equal(s.backup.recent.length, 1);
    assert.match(s.backup.last.file, /gradepath-box-.*\.sqlite$/);

    s = await controller.stop();
    assert.equal(s.running, false);
    await assert.rejects(fetch("http://127.0.0.1:" + health.url.split(":")[2]), /fetch failed/);
  } finally {
    await controller.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a port already in use gives a clear message instead of crashing", async () => {
  const first = createController({ port: 0, host: "127.0.0.1", interfaces: {} });
  const s = await first.start();
  const second = createController({ port: s.port, host: "127.0.0.1", interfaces: {} });
  try {
    const result = await second.start();
    assert.equal(result.running, false);
    assert.match(result.error, /already in use/);
  } finally { await second.close(); await first.close(); }
});
