/* Reads and writes the files schools keep their lists in: Excel (.xlsx) and CSV. No library: an .xlsx is a zip of small XML files.
   The file is opened on the person's own computer; only the rows go to the server, which checks every one again. docs/IMPORT_EXPORT.md. */
(function (root) {
  "use strict";
  const MOST_BYTES = 5_242_880, MOST_XML = 40_000_000, MOST_ROWS = 20_000, MOST_COLUMNS = 60;
  const problem = text => new Error(text);

  /* ---------- zip ---------- */
  const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc32 = bytes => { let c = 0xffffffff; for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

  /* Stops as soon as too much comes out, so a small file that unpacks to something enormous can't use up the computer's memory. */
  async function pipe(bytes, stream, most = Infinity) {
    const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader(), parts = []; let size = 0;
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.length; if (size > most) { reader.cancel().catch(() => {}); throw problem("That file is too large to open here. Split it into smaller files."); }
      parts.push(value);
    }
    const all = new Uint8Array(size); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } return all;
  }

  function openZip(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), broken = () => problem("That Excel file is damaged. Open it in Excel, save it again and try once more.");
    let end = bytes.length - 22; while (end >= 0 && end > bytes.length - 65_558 && view.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0 || view.getUint32(end, true) !== 0x06054b50) throw broken();
    const files = new Map(), count = view.getUint16(end + 10, true); let at = view.getUint32(end + 16, true), left = MOST_XML;
    for (let i = 0; i < count && i < 5000; i++) {
      if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw broken();
      const nameLength = view.getUint16(at + 28, true), name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
      files.set(name.replace(/^\//, ""), { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), start: view.getUint32(at + 42, true) });
      at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
    return { has: name => files.has(name), async text(name) {
      const f = files.get(name); if (!f) return "";
      if (f.start + 30 > bytes.length || view.getUint32(f.start, true) !== 0x04034b50) throw broken();
      const from = f.start + 30 + view.getUint16(f.start + 26, true) + view.getUint16(f.start + 28, true), raw = bytes.subarray(from, from + f.size);
      if (![0, 8].includes(f.method)) throw broken();
      let out; try { out = f.method === 8 ? await pipe(raw, new DecompressionStream("deflate-raw"), left) : raw; } catch (error) { throw /too large/.test(error.message) ? error : broken(); }
      left -= out.length; return new TextDecoder().decode(out);
    } };
  }

  async function makeZip(files) {
    const parts = [], index = []; let at = 0;
    const header = (bytes, fields) => { const v = new DataView(new ArrayBuffer(bytes)); let i = 0; for (const [size, value] of fields) { size === 4 ? v.setUint32(i, value, true) : v.setUint16(i, value, true); i += size; } return new Uint8Array(v.buffer); };
    for (const [name, text] of files) {
      const plain = new TextEncoder().encode(text), packed = await pipe(plain, new CompressionStream("deflate-raw")), title = new TextEncoder().encode(name);
      const common = [[2, 20], [2, 0x800], [2, 8], [2, 0], [2, 0x5c21], [4, crc32(plain)], [4, packed.length], [4, plain.length], [2, title.length], [2, 0]];
      parts.push(header(30, [[4, 0x04034b50], ...common]), title, packed);
      index.push(header(46, [[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]]), title);
      at += 30 + title.length + packed.length;
    }
    const size = index.reduce((n, p) => n + p.length, 0);
    return new Uint8Array(await new Blob([...parts, ...index, header(22, [[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, at], [2, 0]])]).arrayBuffer());
  }

  /* ---------- xml ---------- */
  const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  const plainText = s => s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, dec, name) => { if (name) return NAMED[name] ?? all; const n = hex ? parseInt(hex, 16) : Number(dec); return n <= 0x10ffff ? String.fromCodePoint(n) : ""; }).replace(/_x000D_/g, "");
  // eslint-disable-next-line no-control-regex
  const xmlText = v => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").slice(0, 32_000).replace(/[&<>"]/g, c => "&" + { "&": "amp", "<": "lt", ">": "gt", '"': "quot" }[c] + ";");
  const attr = (tag, name) => { const m = new RegExp("(?:^|\\s)(?:\\w+:)?" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')").exec(tag); return m ? plainText(m[1] ?? m[2]) : null; };
  const each = (xml, name) => xml.matchAll(new RegExp("<(?:\\w+:)?" + name + "(?=[\\s/>])((?:\"[^\"]*\"|'[^']*'|[^>\"'])*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?" + name + "\\s*>)", "g"));
  /* The words of a cell. Pronunciation guides (rPh) aren't part of them. */
  const wordsIn = xml => [...each(xml.replace(/<(?:\w+:)?rPh[\s>][\s\S]*?<\/(?:\w+:)?rPh>/g, ""), "t")].map(m => plainText(m[2] ?? "")).join("");

  /* ---------- Excel ---------- */
  const columnNumber = ref => { let n = 0; for (const c of /^[A-Z]*/.exec(ref)[0]) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
  const columnName = n => { let s = ""; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
  const serialDate = (serial, from1904) => { const day = Math.floor(serial) + (from1904 ? 1462 : 0); return new Date(Date.UTC(1899, 11, day < 60 ? 31 : 30) + day * 86_400_000).toISOString().slice(0, 10); };
  const looksLikeDate = code => { const plain = code.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, ""); return /[dy]/i.test(plain) || /m/i.test(plain) && !/[hs0#]/i.test(plain); };

  async function readXlsx(bytes) {
    const zip = openZip(bytes);
    if (!zip.has("xl/workbook.xml")) throw problem("That isn't an Excel workbook. Choose an .xlsx or .csv file.");
    const book = await zip.text("xl/workbook.xml"), links = new Map([...each(await zip.text("xl/_rels/workbook.xml.rels"), "Relationship")].map(m => [attr(m[1], "Id"), attr(m[1], "Target")]));
    const shared = [...each(await zip.text("xl/sharedStrings.xml"), "si")].map(m => wordsIn(m[2] ?? "")), styles = await zip.text("xl/styles.xml");
    const formats = new Map([...each(styles, "numFmt")].map(m => [attr(m[1], "numFmtId"), attr(m[1], "formatCode") || ""]));
    const dated = [...each([...each(styles, "cellXfs")][0]?.[2] ?? "", "xf")].map(m => { const id = attr(m[1], "numFmtId") || "0", n = Number(id); return (n >= 14 && n <= 17) || n === 22 || formats.has(id) && looksLikeDate(formats.get(id)); });
    const from1904 = /date1904\s*=\s*["'](1|true)["']/.test(book), sheets = [];
    for (const m of each(book, "sheet")) {
      if (["hidden", "veryHidden"].includes(attr(m[1], "state"))) continue;
      const target = links.get(attr(m[1], "id")); if (!target) continue;
      const path = target.startsWith("/") ? target.slice(1) : "xl/" + target.replace(/^\.\//, ""); if (!zip.has(path) || !/worksheet/.test(path)) continue;
      const rows = [], xml = await zip.text(path);
      for (const r of each(xml, "row")) {
        const number = Number(attr(r[1], "r")) || rows.length + 1; if (number > MOST_ROWS * 50) break;
        const cells = []; let next = 0;
        for (const c of each(r[2] ?? "", "c")) {
          const ref = attr(c[1], "r"), at = ref ? columnNumber(ref) : next, type = attr(c[1], "t"), inner = c[2] ?? "", raw = plainText([...each(inner, "v")][0]?.[2] ?? "");
          next = at + 1; if (at < 0 || at >= MOST_COLUMNS) continue;
          let value = type === "s" ? shared[Number(raw)] ?? "" : type === "inlineStr" ? wordsIn(inner) : type === "b" ? (raw === "1" ? "TRUE" : "FALSE") : type === "e" ? "" : raw;
          if ((!type || type === "n") && raw !== "") { const n = Number(raw); if (Number.isFinite(n)) value = dated[Number(attr(c[1], "s") || 0)] && n > 0 && n < 2_958_466 ? serialDate(n, from1904) : Number.isInteger(n) && Math.abs(n) < 1e21 ? BigInt(n).toString() : String(Number(n.toPrecision(15))); }
          if (type === "d") value = raw.slice(0, 10);
          cells[at] = value;
        }
        if (cells.some(v => String(v ?? "").trim())) rows.push({ line: number, cells: Array.from(cells, v => String(v ?? "")) });
        if (rows.length > MOST_ROWS) throw problem("That file has more than " + MOST_ROWS.toLocaleString("en-GB") + " rows. Split it into smaller files.");
      }
      sheets.push({ name: attr(m[1], "name") || "Sheet " + (sheets.length + 1), rows });
    }
    return sheets;
  }

  /* sheets: [{ name, columns: [heading] , rows: [[value]] }]. Numbers stay numbers. Everything else is written as text, so an admission number
     like 0012 keeps its zeros and nothing typed by a person can run as a formula. */
  async function writeXlsx(sheets) {
    const used = new Set(), named = sheets.map(s => { const base = String(s.name).replace(/[[\]:*?/\\]/g, " ").replace(/^'+|'+$/g, "").trim().slice(0, 28) || "Sheet"; let name = base, n = 2; while (used.has(name.toLowerCase())) name = base + " " + n++; used.add(name.toLowerCase()); return name; });
    const cell = (value, x, y, style) => value === null || value === undefined || value === "" ? "" : typeof value === "number" && Number.isFinite(value) ? `<c r="${columnName(x)}${y}"><v>${value}</v></c>`
      : `<c r="${columnName(x)}${y}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlText(value)}</t></is></c>`;
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', main = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", pack = "http://schemas.openxmlformats.org/package/2006/";
    const pages = sheets.map(s => {
      const widths = s.columns.map((c, x) => Math.min(48, Math.max(String(c).length, ...s.rows.slice(0, 200).map(r => String(r[x] ?? "").length)) + 3));
      return head + `<worksheet ${main}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, x) => `<col min="${x + 1}" max="${x + 1}" width="${w}" style="1" customWidth="1"/>`).join("")}</cols><sheetData>`
        + [s.columns, ...s.rows].map((r, y) => `<row r="${y + 1}">${r.map((v, x) => cell(v, x, y + 1, y ? 1 : 2)).join("")}</row>`).join("") + "</sheetData></worksheet>";
    });
    return makeZip([
      ["[Content_Types].xml", head + `<Types xmlns="${pack}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${pages.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
      ["_rels/.rels", head + `<Relationships xmlns="${pack}relationships"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ["xl/workbook.xml", head + `<workbook ${main} xmlns:r="${office}"><sheets>${named.map((n, i) => `<sheet name="${xmlText(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
      ["xl/_rels/workbook.xml.rels", head + `<Relationships xmlns="${pack}relationships">${pages.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${office}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${pages.length + 1}" Type="${office}/styles" Target="styles.xml"/></Relationships>`],
      ["xl/styles.xml", head + `<styleSheet ${main}><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs></styleSheet>`],
      ...pages.map((p, i) => ["xl/worksheets/sheet" + (i + 1) + ".xml", p])
    ]);
  }

  /* ---------- CSV ---------- */
  /* Commas, semicolons or tabs, whichever the first line uses; quoted fields may hold any of them, and line breaks. */
  function readCsv(text) {
    const source = String(text).replace(/^\ufeff/, "").replace(/^sep=(.)\r?\n/i, ""), first = source.split(/\r?\n/).find(l => l.trim()) ?? "", bare = first.replace(/"[^"]*"/g, "");
    const mark = ["\t", ";", ","].reduce((best, m) => bare.split(m).length > bare.split(best).length ? m : best, ",");
    const rows = []; let cells = [], field = "", quoted = false, line = 1, started = 1;
    const endRow = () => { cells.push(field); if (cells.some(v => v.trim())) rows.push({ line: started, cells: cells.slice(0, MOST_COLUMNS) }); cells = []; field = ""; if (rows.length > MOST_ROWS) throw problem("That file has more than " + MOST_ROWS.toLocaleString("en-GB") + " rows. Split it into smaller files."); };
    for (let i = 0; i < source.length; i++) {
      const c = source[i];
      if (quoted) { if (c === '"' && source[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else { if (c === "\n") line++; field += c; } }
      else if (c === '"' && !field.trim()) { quoted = true; field = ""; }
      else if (c === mark) { cells.push(field); field = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && source[i + 1] === "\n") i++; endRow(); line++; started = line; }
      else field += c;
    }
    if (field || cells.length) endRow();
    return rows;
  }
  /* Text that starts like a formula gets an apostrophe, so a spreadsheet shows it instead of running it. clean() takes it off again. */
  const writeCsv = rows => "\ufeff" + rows.map(r => r.map(v => { const s = String(v ?? ""), safe = typeof v !== "number" && /^[=+\-@\t\r]/.test(s) ? "'" + s : s; return '"' + safe.replace(/"/g, '""') + '"'; }).join(",")).join("\r\n");
  const clean = value => String(value ?? "").replace(/^'(?=[=+\-@\t\r])/, "").replace(/[\s\u00a0]+/g, " ").trim();

  /* Any file or pasted text to [{ name, rows: [{ line, cells }] }]. The file's own first bytes decide what it is, not its name. */
  async function read(input) {
    if (typeof input === "string") return [{ name: "", rows: readCsv(input) }];
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(await input.arrayBuffer());
    if (bytes.length > MOST_BYTES) throw problem("Choose a file up to 5 MB.");
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsx(bytes);
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw problem("That is an older Excel file, or it has a password. In Excel, choose Save As, pick Excel Workbook (.xlsx) without a password, and try again.");
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return [{ name: "", rows: readCsv(new TextDecoder("utf-16le").decode(bytes)) }];
    if (bytes.subarray(0, 4000).includes(0)) throw problem("That isn't a spreadsheet. Choose an .xlsx or .csv file.");
    let text; try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { text = new TextDecoder("windows-1252").decode(bytes); }
    return [{ name: "", rows: readCsv(text) }];
  }

  /* Matches a sheet's first row to the fields wanted. fields: [{ key, names: [heading, other headings…] }].
     Returns { rows: [{ line, key: value }], missing: [heading], ignored: [heading] }. */
  const plainHeading = v => String(v ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  function match(sheet, fields) {
    const [head, ...body] = sheet.rows, headings = (head?.cells ?? []).map(plainHeading), at = {};
    for (const f of fields) { const i = f.names.map(plainHeading).map(n => headings.indexOf(n)).find(n => n >= 0); if (i !== undefined) at[f.key] = i; }
    const taken = new Set(Object.values(at));
    return { found: Object.keys(at), missing: fields.filter(f => f.required && !(f.key in at)).map(f => f.names[0]), ignored: (head?.cells ?? []).filter((v, i) => clean(v) && !taken.has(i)).map(clean),
      rows: body.map(r => ({ line: r.line, ...Object.fromEntries(Object.entries(at).map(([key, i]) => [key, clean(r.cells[i])])) })).filter(r => Object.keys(at).some(k => r[k])) };
  }

  const api = { read, readCsv, writeCsv, writeXlsx, match, clean, serialDate };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.GradePathSheets = api;
})(globalThis);
