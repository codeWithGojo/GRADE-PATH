import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lanAddresses } from "../src/lan.js";
import { backupTo, listBackups } from "../src/backups.js";
import { openDatabase } from "../src/db.js";

test("LAN address picks the Wi-Fi/LAN address students can reach", () => {
  const interfaces = {
    lo: [{ family: "IPv4", address: "127.0.0.1", internal: true }],
    "vEthernet (WSL)": [{ family: "IPv4", address: "172.20.0.1", internal: false }],
    "VirtualBox Host-Only Network": [{ family: "IPv4", address: "192.168.56.1", internal: false }],
    Ethernet: [{ family: "IPv4", address: "10.0.0.5", internal: false }, { family: "IPv6", address: "fe80::1", internal: false }],
    "Wi-Fi": [{ family: "IPv4", address: "192.168.0.10", internal: false }],
    Other: [{ family: 4, address: "169.254.3.3", internal: false }]
  };
  assert.deepEqual(lanAddresses(interfaces, 3000).map(a => a.url), ["http://192.168.0.10:3000", "http://10.0.0.5:3000"]);
  assert.equal(lanAddresses(interfaces, 80)[0].url, "http://192.168.0.10");
  assert.deepEqual(lanAddresses({}), []);
});

test("backups are timestamped copies and only the newest are kept", async () => {
  const dir = mkdtempSync(join(tmpdir(), "schoolbox-"));
  try {
    const box = openDatabase(join(dir, "box.sqlite"));
    box.db.insert(box.schema.answers).values({ sessionId: "s", questionId: "q", choice: 1, answeredAt: 1 }).run();
    const usb = join(dir, "usb", "GradePath backups");
    for (let i = 0; i < 4; i++) await backupTo(box.sqlite, usb, { now: new Date(Date.UTC(2027, 0, 10, 9, 0, i)), keep: 3 });
    const list = listBackups(usb);
    assert.deepEqual(list.map(b => b.name), ["gradepath-box-20270110-090003.sqlite", "gradepath-box-20270110-090002.sqlite", "gradepath-box-20270110-090001.sqlite"]);
    assert.ok(list[0].bytes > 0);
    box.close();
    const restored = openDatabase(list[0].path);
    assert.equal(restored.db.select().from(restored.schema.answers).get().choice, 1);
    restored.close();
    assert.deepEqual(listBackups(join(dir, "missing")), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
