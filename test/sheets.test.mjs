import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { deflateRawSync, crc32 } from "node:zlib";
const S = createRequire(import.meta.url)("../sheets.js");
const cells = sheet => sheet.rows.map(r => r.cells);

/* A zip written by somebody else's hands: Node's own deflate, as Excel or LibreOffice would. */
function zip(files) {
  const parts = [], index = []; let at = 0;
  for (const [name, content, method = 8] of files) {
    const plain = Buffer.from(content), data = method ? deflateRawSync(plain) : plain, title = Buffer.from(name), head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0); head.writeUInt16LE(method, 4); head.writeUInt32LE(crc32(plain), 10); head.writeUInt32LE(data.length, 14); head.writeUInt32LE(plain.length, 18); head.writeUInt16LE(title.length, 22);
    const sign = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }, tail = Buffer.alloc(14); tail.writeUInt32LE(at, 10);
    parts.push(sign(0x04034b50), head, title, data); index.push(sign(0x02014b50), Buffer.from([20, 0]), head, tail, title); at += 30 + title.length + data.length;
  }
  const list = Buffer.concat(index), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, list, end]));
}
const book = (sheet, { shared = "", styles = "", props = "", name = "Class list" } = {}) => zip([
  ["xl/workbook.xml", `<?xml version="1.0"?><workbook xmlns:r="x">${props}<sheets><sheet name="${name}" sheetId="1" r:id="rId7"/><sheet name="Old" sheetId="2" state="hidden" r:id="rId8"/></sheets></workbook>`],
  ["xl/_rels/workbook.xml.rels", '<Relationships><Relationship Target="worksheets/sheet1.xml" Id="rId7"/><Relationship Id="rId8" Target="/xl/worksheets/sheet2.xml"/></Relationships>'],
  ["xl/worksheets/sheet1.xml", `<worksheet><sheetData>${sheet}</sheetData></worksheet>`], ["xl/worksheets/sheet2.xml", '<worksheet><sheetData><row r="1"><c r="A1" t="str"><v>secret</v></c></row></sheetData></worksheet>', 0],
  ["xl/sharedStrings.xml", `<sst>${shared}</sst>`], ["xl/styles.xml", `<styleSheet>${styles}</styleSheet>`]]);

test("what is written to Excel reads back the same, and nothing in it is a formula", async () => {
  const rows = [["0012", "Ọlá Adébáyọ̀ & <Sons> \"X\"", 12.5], ["=1+1", "+2348012345678", 0], ["", "two\nlines", -3]];
  const file = await S.writeXlsx([{ name: "Students: 2026/2027", columns: ["Number", "Name", "Total"], rows }, { name: "Students: 2026/2027", columns: ["A"], rows: [] }]);
  const [one, two] = await S.read(file);
  assert.equal(one.name, "Students  2026 2027"); assert.notEqual(two.name.toLowerCase(), one.name.toLowerCase());
  assert.deepEqual(cells(one), [["Number", "Name", "Total"], ["0012", "Ọlá Adébáyọ̀ & <Sons> \"X\"", "12.5"], ["=1+1", "+2348012345678", "0"], ["", "two\nlines", "-3"]]);
  assert.ok(!Buffer.from(file).includes("<f>")); assert.ok((await S.read(await S.writeXlsx([{ name: "a\u0001", columns: ["b\u0007c"], rows: [] }])))[0].rows[0].cells[0] === "bc");
});

test("a workbook from Excel: shared words, dates, numbers, gaps, prefixes and hidden sheets", async () => {
  const shared = '<si><t>Admission no</t></si><si><r><t>Ada </t></r><r><rPr><b/></rPr><t xml:space="preserve">Obi</t></r><rPh sb="0" eb="1"><t>zzz</t></rPh></si><si/><si><t>A&amp;B &#8358;5</t></si>';
  const styles = '<numFmts count="2"><numFmt numFmtId="164" formatCode="dd\\/mm\\/yyyy"/><numFmt numFmtId="165" formatCode="&quot;day&quot; 0.00"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="20"/></cellXfs>';
  const sheet = '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>3</v></c></row><row r="2"/><row r="4"><c r="A4" t="s"><v>1</v></c><c r="B4" s="1"><v>40627</v></c><c r="C4" s="2"><v>40627.5</v></c><c r="D4" s="3"><v>40627</v></c><c r="E4"><v>2.348012345678E12</v></c><c r="F4"><v>0.1</v></c><c r="G4" t="b"><v>1</v></c><c r="H4" t="e"><v>#REF!</v></c><c r="I4"><f>1+1</f><v>2</v></c><c r="J4" s="4"><v>0.5</v></c><c r="K4" t="s"><v>2</v></c></row>';
  const [page, ...rest] = await S.read(book(sheet, { shared, styles, name: "A &amp; B" })); assert.equal(rest.length, 0, "the hidden sheet stays out"); assert.equal(page.name, "A & B");
  assert.deepEqual(page.rows, [{ line: 1, cells: ["Admission no", "", "A&B ₦5"] }, { line: 4, cells: ["Ada Obi", "2011-03-25", "2011-03-25", "40627", "2348012345678", "0.1", "TRUE", "", "2", "0.5", ""] }]);
  assert.equal((await S.read(book('<row><c s="1"><v>39165</v></c></row>', { styles, props: '<workbookPr date1904="1"/>' })))[0].rows[0].cells[0], "2011-03-25");
  assert.deepEqual([1, 59, 61].map(n => S.serialDate(n)), ["1900-01-01", "1900-02-28", "1900-03-01"]);
  assert.deepEqual(cells((await S.read(zip([["xl/workbook.xml", '<x:workbook><x:sheets><x:sheet name="S" r:id="a"/></x:sheets></x:workbook>'], ["xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="a" Target="worksheets/sheet1.xml"/></Relationships>'], ["xl/worksheets/sheet1.xml", '<x:worksheet><x:sheetData><x:row r="1"><x:c r="B1" t="inlineStr"><x:is><x:t>hi</x:t></x:is></x:c></x:row></x:sheetData></x:worksheet>']])))[0]), [["", "hi"]]);
});

test("files that aren't lists are refused in plain words, and a zip bomb is stopped", async () => {
  await assert.rejects(S.read(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2])), /older Excel file, or it has a password/);
  await assert.rejects(S.read(new Uint8Array([0x50, 0x4b, 3, 4, 1, 2])), /damaged/); await assert.rejects(S.read(zip([["word/document.xml", "<a/>"]])), /isn't an Excel workbook/);
  await assert.rejects(S.read(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0])), /isn't a spreadsheet/); await assert.rejects(S.read(new Uint8Array(5_300_000)), /up to 5 MB/);
  const good = book('<row r="1"><c r="A1"><v>1</v></c></row>'), cut = good.slice(); cut.fill(7, 30, 120); await assert.rejects(S.read(cut), /damaged/);
  await assert.rejects(S.read(book(Buffer.alloc(45_000_000, 32).toString("latin1"))), /too large/);
  assert.throws(() => S.readCsv("a\n".repeat(20_002)), /more than 20,000 rows/);
});

test("CSV: quotes, separators, line numbers, encodings, and the apostrophe put on by a download comes off again", async () => {
  assert.deepEqual(S.readCsv('\ufeffNo,Name\r\n1,"Obi, ""Ada"""\r\n\r\n"2","two\nlines"\r\n3,x'), [{ line: 1, cells: ["No", "Name"] }, { line: 2, cells: ["1", 'Obi, "Ada"'] }, { line: 4, cells: ["2", "two\nlines"] }, { line: 6, cells: ["3", "x"] }]);
  assert.deepEqual(S.readCsv('No;"Name, all";Class\n1;x')[1].cells, ["1", "x"]); assert.deepEqual(S.readCsv("No\tName\n1\tx, y")[1].cells, ["1", "x, y"]); assert.deepEqual(S.readCsv("sep=;\r\nNo;Name")[0].cells, ["No", "Name"]);
  assert.equal((await S.read(Uint8Array.from([0x4a, 0x6f, 0x73, 0xe9])))[0].rows[0].cells[0], "José"); assert.equal((await S.read(new Uint8Array(Buffer.from("\ufeffAdé", "utf16le"))))[0].rows[0].cells[0], "Adé");
  const back = S.readCsv(S.writeCsv([["+2348012345678", "-x", "=1+1", -5, "O'Neil"]]))[0].cells; assert.deepEqual(back, ["'+2348012345678", "'-x", "'=1+1", "-5", "O'Neil"]); assert.deepEqual(back.map(S.clean), ["+2348012345678", "-x", "=1+1", "-5", "O'Neil"]);
});

test("headings are matched loosely, blank rows skipped, and extra or missing columns named", () => {
  const fields = [{ key: "no", names: ["Admission no", "Reg number"], required: true }, { key: "name", names: ["Full name", "Name"], required: true }, { key: "born", names: ["Date of birth"] }];
  const sheet = text => ({ rows: S.readCsv(text) });
  assert.deepEqual(S.match(sheet("NAME,Reg. Number ,House\n Ada   Obi ,A/1,Blue\n,,Red\nBen,A/2,"), fields), { found: ["no", "name"], missing: [], ignored: ["House"], rows: [{ line: 2, no: "A/1", name: "Ada Obi" }, { line: 4, no: "A/2", name: "Ben" }] });
  assert.deepEqual(S.match(sheet("Name\nAda"), fields).missing, ["Admission no"]); assert.deepEqual(S.match({ rows: [] }, fields).missing, ["Admission no", "Full name"]);
});
