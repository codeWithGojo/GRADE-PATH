// A full copy of the hosted database in one encrypted file, kept outside Neon (docs/DATABASE_BACKUP_AND_RECOVERY.md).
//
// The tables themselves come from migrations/postgres, so a copy holds rows only, as text, which every Postgres type reads back exactly.
// Whoever makes a copy needs only the public key and can't open it again. The private key stays with the owner.
import { constants, createCipheriv, createDecipheriv, createHash, generateKeyPairSync, privateDecrypt, publicEncrypt, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open, stat } from "node:fs/promises";
import { StringDecoder } from "node:string_decoder";
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";
import { migratePostgres, pendingFiles } from "./pg-migrations.mjs";

const MAGIC = Buffer.from("GPBACKUP1\n"), IV = 12, TAG = 16, LIMIT = 1n << 256n, BATCH_BYTES = 4_000_000;
const name = value => '"' + String(value).replaceAll('"', '""') + '"';
const table = value => "gradepath." + name(value);
const oaep = key => ({ key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" });

export const newKeys = () => generateKeyPairSync("rsa", { modulusLength: 4096, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });

/* ---- What is in the database. db: { exec(sql), query(sql, values) returning rows }, one connection: a pg client or PGlite. ---- */

async function describe(db) {
  const found = await db.query(`SELECT c.relname AS "table", a.attname AS "column", format_type(a.atttypid, a.atttypmod) AS type
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_attribute a ON a.attrelid = c.oid
    WHERE n.nspname = 'gradepath' AND c.relkind IN ('r', 'p') AND NOT c.relispartition AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '' ORDER BY c.relname, a.attnum`);
  const tables = new Map();
  for (const row of found) { if (!tables.has(row.table)) tables.set(row.table, []); tables.get(row.table).push({ name: row.column, type: row.type }); }
  return tables;
}

/* The order rows come back in doesn't matter: a table's print is the sum of its rows' hashes. */
function counter() {
  let rows = 0, sum = 0n;
  return { add(row) { rows++; sum = (sum + BigInt("0x" + createHash("sha256").update(JSON.stringify(row)).digest("hex"))) % LIMIT; }, result: () => ({ rows, print: sum.toString(16) }) };
}

/* Values are read as text under fixed settings, so the same row always looks the same. With row_security off, Postgres refuses
   to read a table that a rule would filter, instead of quietly leaving rows out. */
const READ = "SET LOCAL row_security = off; SET LOCAL TimeZone = 'UTC'; SET LOCAL DateStyle = 'ISO, MDY'; SET LOCAL IntervalStyle = 'postgres'; SET LOCAL bytea_output = 'hex'; SET LOCAL extra_float_digits = 1; SET LOCAL statement_timeout = 0";

async function* readRows(db, title, columns) {
  const size = columns.some(column => column.type === "bytea") ? 10 : 1000; // files can be 2 MB each
  await db.exec("DECLARE copy_rows NO SCROLL CURSOR FOR SELECT to_json(ARRAY[" + columns.map(column => name(column.name) + "::text").join(", ") + "]::text[])::text AS r FROM " + table(title));
  try { for (let part; (part = await db.query("FETCH " + size + " FROM copy_rows")).length;) for (const { r } of part) yield JSON.parse(r); }
  finally { await db.exec("CLOSE copy_rows").catch(() => {}); }
}

async function readSequences(db) {
  const found = {};
  for (const { s } of await db.query("SELECT sequencename AS s FROM pg_sequences WHERE schemaname = 'gradepath' ORDER BY 1")) {
    const [row] = await db.query("SELECT last_value::text AS last, is_called AS called FROM " + table(s));
    found[s] = row;
  }
  return found;
}

/* One line of JSON at a time: what this is, then each table and its rows, then the totals. Everything is from one moment. */
export async function* exportLines(db, { now = Date.now() } = {}) {
  await db.exec("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    await db.exec(READ);
    const elsewhere = await db.query("SELECT DISTINCT table_schema AS s FROM information_schema.tables WHERE table_type = 'BASE TABLE' AND table_schema NOT IN ('gradepath', 'information_schema') AND table_schema NOT LIKE 'pg\\_%'");
    if (elsewhere.length) throw new Error("There are tables outside gradepath that a copy would miss: " + elsewhere.map(row => row.s).join(", ") + ".");
    const tables = await describe(db);
    if (!tables.has("schema_migrations")) throw new Error("This isn't a GradePath database.");
    const versions = (await db.query("SELECT version FROM gradepath.schema_migrations ORDER BY version")).map(row => Number(row.version));
    yield { format: 1, takenAt: now, version: versions.at(-1), tables: tables.size };
    const totals = {};
    for (const [title, columns] of tables) {
      yield { table: title, columns };
      const count = counter();
      for await (const row of readRows(db, title, columns)) { count.add(row); yield row; }
      totals[title] = count.result();
    }
    yield { end: totals, sequences: await readSequences(db) };
    await db.exec("COMMIT");
  } catch (error) {
    await db.exec("ROLLBACK").catch(() => {});
    if (/row-level security/.test(error.message)) throw new Error("This database account can't read every row, so the copy would be incomplete. Use the account that owns the tables.", { cause: error });
    throw error;
  }
}

/* ---- The file: a header with the locked key, the compressed lines under AES-256-GCM, and a seal that shows any change. ---- */

export async function writeCopy(path, lines, publicKey) {
  const key = randomBytes(32), iv = randomBytes(IV), locked = publicEncrypt(oaep(publicKey), key), size = Buffer.alloc(2);
  size.writeUInt16BE(locked.length);
  const header = Buffer.concat([MAGIC, size, locked, iv]), cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(header);
  const file = createWriteStream(path, { flags: "wx", mode: 0o600 });
  await new Promise((done, fail) => { file.once("error", fail); file.write(header, error => error ? fail(error) : done()); });
  async function* text() { for await (const line of lines) yield JSON.stringify(line) + "\n"; }
  await pipeline(Readable.from(text(), { objectMode: false }), createGzip(), cipher, async function* (source) { yield* source; yield cipher.getAuthTag(); }, file);
  return { key }; // lets the same run check the file it wrote; never saved
}

/* Reads the whole file once to check its seal before any of it is used. */
export async function openCopy(path, { privateKey, key }) {
  const bad = why => new Error("This copy can't be opened: " + why);
  const file = await open(path), size = (await stat(path)).size, start = Buffer.alloc(MAGIC.length + 2);
  let header, tag = Buffer.alloc(TAG);
  try {
    await file.read(start, 0, start.length, 0);
    if (!start.subarray(0, MAGIC.length).equals(MAGIC)) throw bad("it isn't a GradePath database copy.");
    header = Buffer.alloc(start.length + start.readUInt16BE(MAGIC.length) + IV);
    if (size < header.length + TAG) throw bad("it is incomplete.");
    await file.read(header, 0, header.length, 0);
    await file.read(tag, 0, TAG, size - TAG);
  } finally { await file.close(); }
  if (!key) try { key = privateDecrypt(oaep(privateKey), header.subarray(start.length, -IV)); } catch (error) { throw Object.assign(bad("this isn't the private key it was made for."), { cause: error }); }
  const read = () => createReadStream(path, { start: header.length, end: size - TAG - 1 });
  const decipher = () => createDecipheriv("aes-256-gcm", key, header.subarray(-IV)).setAAD(header).setAuthTag(tag);
  try { await pipeline(read(), decipher(), new Writable({ write: (chunk, encoding, done) => done() })); } catch (error) { throw Object.assign(bad("it was changed or damaged."), { cause: error }); }
  return async function* lines() {
    const text = createGunzip(), done = pipeline(read(), decipher(), text);
    done.catch(() => {});
    /* Split only where writeCopy ended a line: readline would also split at some characters that names and notes may hold. */
    const decoder = new StringDecoder("utf8");
    let rest = "";
    for await (const chunk of text) {
      const parts = (rest + decoder.write(chunk)).split("\n");
      rest = parts.pop();
      for (const line of parts) yield JSON.parse(line);
    }
    await done;
  };
}

/* ---- Putting a copy into an empty database ---- */

async function load(db, lines) {
  const today = await describe(db), totals = {};
  let title = "", columns = [], batch = [], bytes = 0, count = null, end = null;
  const flush = async () => {
    if (!batch.length) return;
    await db.query("INSERT INTO " + table(title) + " (" + columns.map(column => name(column.name)).join(", ") + ") OVERRIDING SYSTEM VALUE SELECT " +
      columns.map((column, i) => "(r->>" + i + ")::" + column.type).join(", ") + " FROM json_array_elements($1::json) r", [JSON.stringify(batch)]);
    batch = []; bytes = 0;
  };
  const finish = async () => { await flush(); if (count) totals[title] = count.result(); };
  for await (const line of lines) {
    if (Array.isArray(line)) {
      count.add(line); batch.push(line); bytes += line.reduce((sum, value) => sum + (value?.length ?? 0), 0);
      if (batch.length >= 1000 || bytes > BATCH_BYTES) await flush();
    } else if (line.table) {
      await finish();
      ({ table: title, columns } = line); count = counter();
      const here = today.get(title), same = here && here.length === columns.length && columns.every(column => here.some(other => other.name === column.name && other.type === column.type));
      if (!same) throw new Error("The table " + title + " in the copy doesn't match GradePath's migrations.");
    } else if (line.end) { await finish(); end = line; }
  }
  if (!end) throw new Error("The copy is incomplete.");
  if (Object.keys(end.end).length !== today.size) throw new Error("The copy is missing tables that GradePath's migrations make.");
  return { totals, end };
}

function compare(expected, found) {
  for (const [title, { rows, print }] of Object.entries(expected)) {
    if (found[title]?.rows !== rows) throw new Error("The copy's " + title + " has " + rows + " rows, but " + (found[title]?.rows ?? 0) + " were put back.");
    if (found[title].print !== print) throw new Error("Some rows in " + title + " came back different from the copy.");
  }
}

/* `open` is what openCopy returned. Everything is read back and compared before it is kept. */
export async function restoreCopy(db, open) {
  const { value: info } = await open().next();
  if (info?.format !== 1) throw new Error("This copy was made by a newer GradePath. Update the code first.");
  if (info.version > (await pendingFiles()).at(-1).version) throw new Error("This copy needs migration " + info.version + ", which this code doesn't have. Update the code first.");
  const [{ ready }] = await db.query("SELECT to_regclass('gradepath.schema_migrations') IS NOT NULL AS ready");
  if (ready) {
    if ((await db.query("SELECT 1 FROM gradepath.users LIMIT 1")).length) throw new Error("That database already has GradePath accounts in it. Choose an empty one.");
    if ((await db.query("SELECT max(version) AS v FROM gradepath.schema_migrations"))[0].v > info.version) throw new Error("That database is newer than the copy. Choose an empty one.");
  }
  await migratePostgres(db, { upTo: info.version });
  await db.exec("BEGIN");
  try {
    await db.exec(READ);
    const tables = [...(await describe(db)).keys()];
    /* Rows arrive table by table, so links between tables come off first. Putting them back makes Postgres check every one. */
    const links = await db.query("SELECT c.conname AS name, t.relname AS t, pg_get_constraintdef(c.oid) AS def FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace WHERE n.nspname = 'gradepath' AND c.contype = 'f' ORDER BY c.oid");
    for (const link of links) await db.exec("ALTER TABLE " + table(link.t) + " DROP CONSTRAINT " + name(link.name));
    for (const title of tables) await db.exec("ALTER TABLE " + table(title) + " DISABLE TRIGGER USER");
    await db.exec("TRUNCATE " + tables.map(table).join(", ")); // the migrations' own starting rows; the copy has its own
    const { totals, end } = await load(db, open());
    compare(end.end, totals);
    for (const [s, { last, called }] of Object.entries(end.sequences)) await db.query("SELECT setval($1::regclass, $2::bigint, $3::boolean)", [table(s), last, called]);
    const back = {};
    for (const [title, columns] of await describe(db)) { const count = counter(); for await (const row of readRows(db, title, columns)) count.add(row); back[title] = count.result(); }
    compare(end.end, back);
    for (const title of tables) await db.exec("ALTER TABLE " + table(title) + " ENABLE TRIGGER USER");
    for (const link of links) await db.exec("ALTER TABLE " + table(link.t) + " ADD CONSTRAINT " + name(link.name) + " " + link.def);
    await db.exec("COMMIT");
    return { takenAt: info.takenAt, version: info.version, tables: tables.length, rows: Object.values(back).reduce((sum, item) => sum + item.rows, 0), accounts: back.users.rows };
  } catch (error) { await db.exec("ROLLBACK").catch(() => {}); throw error; }
}
