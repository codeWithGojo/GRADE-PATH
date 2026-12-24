// Drives Import and export in Chromium with real files: the template, an Excel list with mistakes, the corrected list, an update, staff codes that
// work, and every download, which is read back and imported again. Then the smaller roles, and a phone in dark mode.
// Usage: node scripts/e2e-import.mjs [screenshot-folder]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { call, person, problems, open, shot, settle, tab, pages, tidy, openMore, step, overflow, finish } from "./e2e-kit.mjs";
const Sheets = createRequire(import.meta.url)("../sheets.js");

try {
  const [owner, registrar, teacher, nina] = await Promise.all(["owner", "registrar", "teacher", "nina"].map(n => person("e2e-" + n + "@example.com")));
  const post = async (path, body, who = owner) => { const r = await call(path, { method: "POST", body, cookie: who.cookie }); if (r.data.error) throw new Error(path + ": " + r.data.error); return r.data; };
  const { school } = await post("/schools", { name: "Unity College", slug: "unity" }), at = "/schools/" + school.id + "/";
  for (const [who, name, roleId] of [[registrar, "registrar", "registrar"], [teacher, "teacher"]]) { const { token } = await post(at + "invites", { email: "e2e-" + name + "@example.com", role: "teacher", roleId }); await post("/invites/accept", { token }, who); }
  const { session } = await post(at + "sessions", { name: "2026/2027" }), { term } = await post(at + "terms", { sessionId: session.id, number: 1 }); await post(at + "terms/" + term.id + "/current"); await post(at + "classes", { name: "SS1 Gold", level: "SS1" });

  const pause = async page => { await page.waitForTimeout(400); await settle(page); }, staff = async (who, options) => { const page = await open(who, "/school", options); await page.locator("#school-ops").waitFor(); await settle(page); return page; };
  const o = await staff(owner), box = o.locator("#school-ops"); await tab(o, "Import and export");
  const pressed = async (page, name, nth = 0) => { const [file] = await Promise.all([page.waitForEvent("download"), page.locator("#school-ops").getByRole("button", { name, exact: true }).nth(nth).click()]); await settle(page); return { name: file.suggestedFilename(), bytes: new Uint8Array(await readFile(await file.path())) }; };
  const give = async (name, sheets) => { await box.getByLabel("Excel or CSV file").setInputFiles({ name, mimeType: "application/octet-stream", buffer: Buffer.from(Array.isArray(sheets) ? await Sheets.writeXlsx(sheets) : sheets) }); await box.getByRole("button", { name: "Check the list" }).click(); await pause(o); };
  const headings = async file => (await Sheets.read(file.bytes))[0].rows[0].cells, template = await pressed(o, "Excel template"); assert.equal(template.name, "students-template.xlsx"); const columns = await headings(template); assert.deepEqual(columns, ["Admission no", "Full name", "Class", "Gender", "Date of birth"]);
  assert.deepEqual(await headings(await pressed(o, "CSV template")), columns); await openMore(o, "What goes in each column"); await tidy(o, "Import and export"); await shot(o, "import-start"); step("the template downloads in Excel and CSV");

  const rows = [["0012", "Ada Obi", "SS1 Gold", "Female", "25/03/2011"], ["0013", "Ben Musa", "SS9", "", ""], ["0012", "Chika Eze", "", "", ""]];
  await give("list.xlsx", [{ name: "Notes", columns: ["Read me"], rows: [["x"]] }, { name: "Class list", columns: [...columns, "House"], rows: rows.map(r => [...r, "Blue"]) }]);
  let text = await box.innerText(); assert.match(text, /2 rows have a problem\. Nothing has been saved/); assert.match(text, /There is no class called SS9/); assert.match(text, /also on row 2/); assert.match(text, /Columns not used: House/); assert.match(text, /sheet “Class list”/); assert.equal(await box.getByRole("button", { name: /^Save / }).count(), 0);
  const wrong = await pressed(o, "Download the problems"); assert.match(Buffer.from(wrong.bytes).toString(), /"3","0013","Ben Musa","There is no class called SS9\."/); await shot(o, "import-problems"); step("mistakes are shown by row, can be downloaded, and nothing can be saved");

  await give("list.xlsx", [{ name: "Class list", columns, rows: [rows[0], ["0013", "Ben Musa", "SS1 Gold", "", ""], ["0014", "Ada Obi", "", "", ""]] }]); text = await box.innerText(); assert.match(text, /Same name as row 2/); assert.match(text, /Date of birth: 2011-03-25/); await shot(o, "import-preview");
  await box.getByRole("button", { name: "Save 3 students" }).click(); await pause(o); assert.match(await box.innerText(), /3 students added/); assert.equal(await box.getByLabel("Excel or CSV file").inputValue(), ""); step("the corrected list is previewed and saved");
  await box.getByLabel("Or paste rows").fill("0012\tAda Obi-Eze\n0015\tDayo Ade\tSS1 Gold"); await box.getByLabel(/Also change students/).check(); await box.getByRole("button", { name: "Check the list" }).click(); await pause(o); text = await box.innerText(); assert.match(text, /No headings were found/); assert.match(text, /Name: Ada Obi → Ada Obi-Eze/);
  await box.getByLabel(/Also change students/).uncheck(); assert.equal(await box.getByRole("button", { name: /^Save / }).count(), 0, "changing an answer clears the old preview"); await box.getByLabel(/Also change students/).check(); await box.getByRole("button", { name: "Check the list" }).click(); await pause(o); await box.getByRole("button", { name: "Save 2 students" }).click(); await pause(o); assert.match(await box.innerText(), /1 student added, 1 student changed/); step("pasted rows work, and a changed answer needs a new check");
  for (const [name, content, says] of [["photo.png", Buffer.from([0x89, 0x50, 0, 0, 0]), /isn't a spreadsheet/], ["old.xls", Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), /older Excel file/], ["names.csv", "Full name,Class\nAda,SS1", /no column called Admission no/]]) { await give(name, content); assert.match(await box.locator("form .status").first().innerText(), says); await box.locator("form .status").first().evaluate(e => { e.textContent = ""; delete e.dataset.tone; }); }
  step("files that can't be used are refused in plain words");

  await box.getByRole("button", { name: "Staff", exact: true }).click(); await give("staff.csv", "Email,Name,Staff ID,Position,Phone,Role\ne2e-nina@example.com,Nina Bello,st/9,Accounts clerk,+234 801 234 5678,Bursar\ne2e-teacher@example.com,,,,,\n"); assert.match(await box.innerText(), /Already works here/); await box.getByRole("button", { name: "Save 1 member of staff" }).click(); await pause(o);
  const codes = (await Sheets.read((await pressed(o, "Download the codes")).bytes))[0].rows; assert.deepEqual(codes[1].cells.slice(0, 2), ["Nina Bello", "e2e-nina@example.com"]); await shot(o, "import-codes"); await post("/invites/accept", { token: codes[1].cells[2] }, nina); step("a staff list gives codes, and a code from the file works");

  const files = {}; for (const [i, name] of (await box.getByRole("region", { name: "Records to download" }).locator("tbody tr td:first-child").allTextContents()).entries()) files[name] = (await Sheets.read((await pressed(o, "Download", i)).bytes))[0].rows.map(r => r.cells); assert.equal(Object.keys(files).length, 9);
  assert.deepEqual(files.Students.slice(1).map(r => r[0]).sort(), ["0012", "0013", "0014", "0015"]); assert.ok(files.Staff.some(r => r[0] === "e2e-nina@example.com" && r[2] === "ST/9" && r[4] === "+234 801 234 5678" && r[7] === "Bursar"));
  await box.getByLabel("File type").selectOption("csv"); const flat = await pressed(o, "Download", 0); assert.match(flat.name, /^unity-college-students-.*\.csv$/); const every = await pressed(o, "Download everything in one Excel file"); assert.deepEqual((await Sheets.read(every.bytes)).map(s => s.name).sort(), Object.keys(files).sort()); await shot(o, "import-downloads"); step("every download opens, and one file holds them all");
  const staffCsv = (await pressed(o, "Download", Object.keys(files).indexOf("Staff"))).bytes; await box.getByLabel(/Also change members of staff/).check(); await give("staff.csv", staffCsv); text = await box.innerText(); assert.match(text, /Nothing to save/); assert.doesNotMatch(text, /problem/i);
  await box.getByRole("button", { name: "Students", exact: true }).click(); await box.getByLabel(/Also change students/).check(); await give("s.csv", flat.bytes); assert.match(await box.innerText(), /Nothing to save: every row is already here/); step("a downloaded file goes back in with no changes");

  const r = await staff(registrar); await tab(r, "Import and export"); const rb = r.locator("#school-ops"); assert.equal(await rb.getByRole("button", { name: "Staff", exact: true }).count(), 0); const theirs = await rb.getByRole("region", { name: "Records to download" }).innerText(); assert.match(theirs, /Students/); assert.doesNotMatch(theirs, /Staff|Scores|Fee/);
  assert.ok(!(await pages(await staff(teacher))).includes("Import and export")); step("a registrar has students only, and a teacher has no page");
  const m = await staff(owner, { viewport: { width: 360, height: 780 }, colorScheme: "dark" }); await tab(m, "Import and export"); await m.locator("#school-ops").getByLabel("Or paste rows").fill("0099, Eve Long Name Of Someone, SS9"); await m.locator("#school-ops").getByRole("button", { name: "Check the list" }).click(); await pause(m); await overflow(m, "Import and export"); await shot(m, "import-phone-dark"); step("a phone in dark mode fits");
  await tab(o, "Activity log"); assert.match(await box.innerText(), /Imported a student list|Downloaded records/); step("the activity log names imports and downloads");
} catch (error) { problems.push(error.stack); }
await finish("All import and export screens passed.");
