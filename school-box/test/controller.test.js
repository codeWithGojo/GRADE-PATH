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

test("the backup folder is still chosen after School Box restarts", async () => {
  const dir = mkdtempSync(join(tmpdir(), "schoolbox-")), open = () => createController({ databasePath: join(dir, "box.sqlite"), port: 0, host: "127.0.0.1", interfaces: {}, withQuestionPack: false, autoSync: false });
  let controller = open();
  try {
    await controller.backupNow(join(dir, "usb"));
    await controller.close();
    controller = open();
    assert.equal(controller.status().backup.folder, join(dir, "usb"));
    assert.equal((await controller.backupNow()).backup.last.file.startsWith(join(dir, "usb")), true, "and it is used without asking again");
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

test("forgotten admin PIN: reset on the server PC only, old PIN and sessions stop working", async () => {
  const controller = createController({ port: 0, host: "127.0.0.1", interfaces: {} });
  try {
    controller.createAdmin({ loginId: "ADMIN-1", pin: "482916", name: "Mrs Okafor" });
    controller.service.addStaff({ loginId: "TEACH-1", pin: "135790", name: "Mr Bello", role: "teacher" });
    const admins = controller.listAdmins();
    assert.deepEqual(admins.map(a => a.loginId), ["ADMIN-1"]);

    const { port } = await controller.start();
    const login = pin => fetch("http://127.0.0.1:" + port + "/api/staff/login", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loginId: "ADMIN-1", pin })
    });
    const token = (await (await login("482916")).json()).token;
    const me = () => fetch("http://127.0.0.1:" + port + "/api/staff/exams", { headers: { Authorization: "Bearer " + token } });
    assert.equal((await me()).status, 200);

    const reset = controller.resetAdminPin(admins[0].id);
    assert.match(reset.pin, /^\d{8}$/);
    assert.equal((await me()).status, 401, "old session signed out");
    assert.equal((await login("482916")).status, 401, "old PIN rejected");
    assert.equal((await login(reset.pin)).status, 200, "new PIN works");

    const teacher = controller.service.staffLogin("TEACH-1", "135790");
    assert.throws(() => controller.resetAdminPin(teacher.id), /Admin not found/);
  } finally {
    await controller.close();
  }
});
