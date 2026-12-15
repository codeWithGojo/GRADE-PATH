// Reads student lists from CSV (any spreadsheet can save one) or Excel .xlsx into plain rows.
// Header names are matched loosely ("Student Name", "Full name", "Name"…) because every school's sheet differs.
import readXlsx from "read-excel-file/node";

const HEADERS = {
  name: ["name", "student name", "full name", "student", "names"],
  className: ["class", "class name", "arm", "form", "class/arm"],
  loginId: ["login id", "login", "id", "student id", "admission number", "admission no", "reg no"]
};

function headerIndex(header) {
  const normal = header.map(cell => String(cell ?? "").trim().toLowerCase().replace(/\s+/g, " "));
  const index = {};
  for (const [field, names] of Object.entries(HEADERS)) {
    const at = normal.findIndex(cell => names.includes(cell));
    if (at >= 0) index[field] = at;
  }
  return index;
}

/* Table (array of rows, first row = header) → { rows, problems }. Blank lines are skipped; rows without a name are reported. */
export function rowsFromTable(table, { defaultClass = "", label = "" } = {}) {
  const [header = [], ...body] = table;
  const index = headerIndex(header);
  if (index.name === undefined) return { rows: [], problems: [(label ? label + ": " : "") + "Add a header row with a \"Name\" column (and optionally \"Class\" and \"Login ID\")."] };
  const rows = [], problems = [];
  body.forEach((cells, i) => {
    const get = field => index[field] === undefined ? "" : String(cells[index[field]] ?? "").trim().replace(/\s+/g, " ");
    const row = { name: get("name"), className: get("className") || defaultClass, loginId: get("loginId").toUpperCase() };
    if (!get("name") && !get("className") && !get("loginId")) return; // blank line
    if (!row.name) problems.push((label ? label + " row " : "Row ") + (i + 2) + ": no name.");
    else rows.push(row);
  });
  return { rows, problems };
}

/* Small RFC 4180 CSV parser: quotes, escaped quotes, commas and newlines inside quotes, CRLF. */
export function parseCsv(text) {
  const table = [];
  let row = [], field = "", quoted = false;
  const source = String(text).replace(/^﻿/, "");
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i++;
      row.push(field); table.push(row); row = []; field = "";
    } else field += ch;
  }
  if (field || row.length) { row.push(field); table.push(row); }
  return table;
}

/* Every sheet is read; a sheet without a Class column uses the sheet name as the class (one sheet per class is common). */
export async function studentsFromXlsx(buffer) {
  let sheets;
  try { sheets = await readXlsx(buffer); } catch { return { rows: [], problems: ["That file isn't a readable .xlsx workbook. Save it as Excel Workbook or CSV."] }; }
  const out = { rows: [], problems: [] };
  for (const { sheet, data } of Array.isArray(sheets) ? sheets : []) {
    const { rows, problems } = rowsFromTable(data, { defaultClass: sheet, label: "Sheet \"" + sheet + "\"" });
    out.rows.push(...rows);
    out.problems.push(...problems);
  }
  return out;
}

export function studentsFromCsv(text) {
  return rowsFromTable(parseCsv(text));
}
