// The school's records kept on this computer: the same school software as GradePath online (server.mjs), with its own Postgres database in a
// folder (PGlite) and no internet. It answers only on 127.0.0.1, and only to the session it hands to the School Box window, so nobody types a
// password and no other program or browser gets in. docs/SCHOOL_ON_THIS_PC.md
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";

/* shared/school/ in the packaged app (scripts/copy-shared.js), the repository itself otherwise. */
const packed = new URL("../shared/school/", import.meta.url), root = existsSync(new URL("server.mjs", packed)) ? packed : new URL("../../", import.meta.url);
const load = path => import(new URL(path, root));
const OWNER = "owner@this-computer.invalid", PORT = 43117, PATTERN = /^gradepath-school-\d{8}-\d{6}\.tar\.gz$/;
const unusable = () => randomBytes(24).toString("base64url");
const niceName = name => String(name || "").replace(/\s+/g, " ").trim().slice(0, 120);

export const listSchoolBackups = folder => { try { return readdirSync(folder).filter(name => PATTERN.test(name)).sort().reverse().map(name => ({ name, path: join(folder, name), bytes: statSync(join(folder, name)).size })); } catch { return []; } };
export const hasSchoolRecords = dataDir => existsSync(join(dataDir, "PG_VERSION"));

export async function openSchoolHere({ dataDir, name = "", port = PORT }) {
  const { createApp } = await load("server.mjs"), { settings } = await load("server/config.mjs"), { createTenancy } = await load("server/tenancy.mjs"), { tenancySchema } = await load("server/tenancy-schema.mjs"),
    { issueSession } = await load("server/store.mjs"), { migratePostgres } = await load("server/pg-migrations.mjs");
  mkdirSync(dirname(dataDir), { recursive: true });
  const pg = new PGlite(dataDir), query = async (text, values) => (await pg.query(text, values)).rows;
  let server = null, changed = false;
  try {
    /* An update of School Box may bring new migrations. Each one is a single transaction. */
    await migratePostgres({ exec: script => pg.exec(script), query });
    await query("UPDATE gradepath.platform_settings SET value = 'false' WHERE key = 'schools.approval'"); // nobody at GradePath has to approve a school on its own computer
    await query("INSERT INTO gradepath.users(id, email, salt, password_hash, created) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (email) DO NOTHING", [randomUUID(), OWNER, unusable(), unusable(), Date.now()]);
    const people = await query("SELECT id, email, salt, password_hash, created FROM gradepath.users ORDER BY created");
    await pg.exec("SET ROLE gradepath_app"); // from here on the row-level security of the online version applies
    const tenancy = createTenancy(drizzle(pg, { schema: tenancySchema }));

    /* Accounts live in memory and are filled from the school's database, so there is one file to back up. Nobody can sign up or sign in with a password. */
    const config = { ...settings({}), database: ":memory:", inviteCode: unusable(), thisComputer: true };
    const remember = (db, p) => db.prepare("INSERT INTO users(id, email, salt, password_hash, created) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING").run(p.id, p.email, p.salt, p.password_hash, Number(p.created));
    /* Staff can't open a link to this computer, so someone added here belongs to the school straight away. */
    const joinNow = async ({ email, token }, accept) => {
      const found = db => db.prepare("SELECT id, email FROM users WHERE email = ?").get(email);
      if (!found(app.db)) { const p = { id: randomUUID(), email, salt: unusable(), password_hash: unusable(), created: Date.now() }; await query("INSERT INTO gradepath.users(id, email, salt, password_hash, created) VALUES ($1, $2, $3, $4, $5)", [p.id, p.email, p.salt, p.password_hash, p.created]); remember(app.db, p); }
      await accept(found(app.db), { token });
    };
    const app = createApp(config, async () => { throw new Error("The school on this computer doesn't use the internet."); }, { tenancy, joinNow });
    server = app.server;
    for (const person of people) remember(app.db, person);
    const owner = app.db.prepare("SELECT id, email FROM users WHERE email = ?").get(OWNER);
    app.db.prepare("UPDATE users SET display_name = 'School owner' WHERE id = ?").run(owner.id);
    const first = !(await tenancy.schoolsFor(owner.id)).length;
    if (first) { await tenancy.createSchool(owner, { name: niceName(name).length > 1 ? niceName(name) : "My school", slug: "my-school" }); changed = true; }
    server.on("request", request => { if (!["GET", "HEAD"].includes(request.method)) changed = true; });
    const listen = at => new Promise((done, fail) => { server.once("error", fail); server.listen(at, "127.0.0.1", () => { server.off("error", fail); done(); }); });
    /* The same port each time keeps the window's own choices, such as pinned pages. */
    await listen(port).catch(error => { if (error.code !== "EADDRINUSE") throw error; return listen(0); });
    const cookie = issueSession(app.db, owner, false), school = async () => (await tenancy.schoolsFor(owner.id))[0];

    if (first) await fetch("http://127.0.0.1:" + server.address().port + "/api/schools/" + (await school()).id + "/directory/" + owner.id, { method: "POST", headers: { cookie: (await cookie).split(";")[0], origin: "http://127.0.0.1:" + server.address().port, "content-type": "application/json" }, body: JSON.stringify({ fullName: "School owner", jobTitle: "Owner" }) });

    let closing = null;
    return {
      url: "http://127.0.0.1:" + server.address().port, cookie: (await cookie).split(";")[0], school,
      changed: () => changed,
      async rename(next) {
        const wanted = niceName(next); if (wanted.length < 2) throw new Error("Enter your school's name.");
        const { id } = await school();
        await pg.transaction(async tx => { await tx.exec("SET LOCAL ROLE NONE"); await tx.query("UPDATE gradepath.schools SET name = $1 WHERE id = $2", [wanted, id]); });
        changed = true; return wanted;
      },
      /* A whole copy of the database in one file. Keeps the newest `keep` in that folder. */
      async backup(folder, { now = new Date(), keep = 20 } = {}) {
        changed = false;
        try {
          mkdirSync(folder, { recursive: true });
          const file = join(folder, "gradepath-school-" + now.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15) + ".tar.gz"), part = file + ".part";
          writeFileSync(part, Buffer.from(await (await pg.dumpDataDir("gzip")).arrayBuffer())); renameSync(part, file);
          for (const old of listSchoolBackups(folder).slice(keep)) rmSync(old.path, { force: true });
          return file;
        } catch (error) { changed = true; throw error; }
      },
      close: () => closing ??= (async () => { server.closeAllConnections(); await new Promise(done => server.close(done)); await pg.close(); })()
    };
  } catch (error) { server?.close(); await pg.close().catch(() => {}); throw error; }
}

/* Puts a copy back. The copy is opened first, and the records it replaces are kept beside it, never deleted. */
export async function restoreSchool({ dataDir, file, now = new Date() }) {
  const copy = new Blob([readFileSync(file)]);
  let trial = null, name = "";
  try { trial = new PGlite({ loadDataDir: copy }); name = (await trial.query("SELECT name FROM gradepath.schools ORDER BY created_at LIMIT 1")).rows[0]?.name; } catch { /* said below */ } finally { await trial?.close().catch(() => {}); }
  if (!name) throw new Error("That file isn't a School Box copy of school records.");
  const next = dataDir + ".new"; rmSync(next, { recursive: true, force: true });
  const made = new PGlite({ dataDir: next, loadDataDir: copy }); await made.waitReady; await made.close();
  let kept = "";
  if (existsSync(dataDir)) { kept = dataDir + "-replaced-" + now.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15); renameSync(dataDir, kept); }
  try { renameSync(next, dataDir); } catch (error) { if (kept) renameSync(kept, dataDir); throw error; }
  return { name, kept: kept && basename(kept) };
}
