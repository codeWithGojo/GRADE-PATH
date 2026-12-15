import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseCsv, studentsFromCsv, studentsFromXlsx } from "../src/import.js";
import { createServer } from "../src/server.js";

const fixture = readFileSync(new URL("./fixtures/students.xlsx", import.meta.url));

test("CSV parsing handles quotes, commas in names, CRLF and a BOM", () => {
  assert.deepEqual(parseCsv('﻿Name,Class\r\n"Okafor, Adaeze",SS3 Gold\r\n"He said ""hi""",SS3\n'),
    [["Name", "Class"], ["Okafor, Adaeze", "SS3 Gold"], ['He said "hi"', "SS3"]]);
  const { rows, problems } = studentsFromCsv("Full name,Arm\nAda , SS3 Gold\n,,\n,SS3 Blue\n");
  assert.deepEqual(rows, [{ name: "Ada", className: "SS3 Gold", loginId: "" }]);
  assert.deepEqual(problems, ["Row 4: no name."]);
  assert.match(studentsFromCsv("Surname,Class\nA,B").problems[0], /header row with a "Name" column/);
});

test("Excel: every sheet is read, blank lines skipped, missing names reported", async () => {
  const { rows, problems } = await studentsFromXlsx(fixture);
  assert.deepEqual(rows.map(r => [r.name, r.className, r.loginId]), [["Adaeze Okafor", "SS3 Gold", ""], ["Bayo Adeyemi", "SS3 Gold", ""], ["Chinedu Eze", "SS3 Blue", "SS3B-777"]]);
  assert.deepEqual(problems, ['Sheet "SS3" row 6: no name.']);
  assert.match((await studentsFromXlsx(Buffer.from("not a workbook"))).problems[0], /isn't a readable .xlsx/);
});

test("import generates login IDs and PINs, is all-or-nothing, and the printed PINs work", async () => {
  const box = createServer();
  const http = await box.listen(0, "127.0.0.1");
  const base = "http://127.0.0.1:" + http.address().port;
  const call = async (path, body, token) => {
    const response = await fetch(base + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { code: response.status, data: await response.json() };
  };
  try {
    box.service.addStaff({ loginId: "TCH-1", pin: "135790", name: "T", role: "teacher" });
    box.service.addStaff({ loginId: "INV-1", pin: "135790", name: "I", role: "invigilator" });
    box.service.addStudent({ loginId: "SS3GOLD-001", pin: "1111", name: "Existing" });
    const teacher = (await call("/api/staff/login", { loginId: "TCH-1", pin: "135790" })).data.token;
    const invigilator = (await call("/api/staff/login", { loginId: "INV-1", pin: "135790" })).data.token;

    const messy = await call("/api/staff/students/import", { format: "xlsx", base64: fixture.toString("base64") }, teacher);
    assert.equal(messy.code, 400, "rows without names stop the import");
    assert.match(messy.data.error, /row 6: no name/);
    assert.equal(box.service.listStudents().length, 1, "nothing was half-imported");

    assert.equal((await call("/api/staff/students/import", { format: "csv", text: "Name\nX" }, invigilator)).code, 403);
    const csv = "Name,Class,Login ID\nAdaeze Okafor,SS3 Gold,\nBayo Adeyemi,SS3 Gold,\nChinedu Eze,SS3 Blue,ss3b-777\n";
    const imported = await call("/api/staff/students/import", { format: "csv", text: csv }, teacher);
    assert.equal(imported.code, 201);
    const cards = imported.data.cards;
    assert.deepEqual(cards.map(c => c.loginId), ["SS3GOLD-002", "SS3GOLD-003", "SS3B-777"], "numbering continues after existing students");
    assert.ok(cards.every(c => /^\d{4}$/.test(c.pin)));
    const login = await call("/api/login", { loginId: cards[0].loginId, pin: cards[0].pin, device: "phone-abc123" });
    assert.equal(login.data.student.name, "Adaeze Okafor");

    const again = await call("/api/staff/students/import", { format: "csv", text: "Name,Login ID\nDup,SS3B-777\n" }, teacher);
    assert.match(again.data.error, /SS3B-777 is already used/);

    const students = (await call("/api/staff/students", undefined, teacher)).data;
    assert.deepEqual(students.map(s => s.className), ["", "SS3 Blue", "SS3 Gold", "SS3 Gold"]);
    const chinedu = students.find(s => s.name === "Chinedu Eze");
    const fresh = (await call(`/api/staff/students/${chinedu.id}/reset-pin`, {}, invigilator)).data;
    assert.equal(fresh.loginId, "SS3B-777");
    assert.equal((await call("/api/login", { loginId: "SS3B-777", pin: cards[2].pin, device: "phone-abc123" })).code, fresh.pin === cards[2].pin ? 200 : 401, "old PIN stops working");
    assert.equal((await call("/api/login", { loginId: "SS3B-777", pin: fresh.pin, device: "phone-abc123" })).code, 200);
  } finally { await box.close(); }
});
