// How GradePath behaves with a large school in it: 2,000 students in 50 classes, 60 staff, a term of marks, 30 days of registers and
// every bill, beside a second school of the same size. Every School Box page is opened as the owner, a teacher and a guardian and every
// answer from the server is timed; then many people ask at once.
// The database is PGlite, one connection inside this process, so times are for comparing pages, not a promise about Neon.
// Usage: node scripts/load-check.mjs   (LOAD_REPORT=file.json keeps the numbers)
import { writeFileSync } from "node:fs";
import { pg, base, call, person, problems, open, settle, pages, step, finish } from "./e2e-kit.mjs";
const report = process.env.LOAD_REPORT;
const SLOW = 1000, times = new Map(), took = async work => { const t = performance.now(); await work(); return Math.round(performance.now() - t); };
const middle = (list, at = .5) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * at))];

/* One whole school, written straight to the tables: what matters here is reading it back. */
async function fill(id, prefix, owner, teacher) {
  const now = Date.now(), run = sql => pg.exec(sql);
  await run(`RESET ROLE; SET search_path = gradepath; SET session_replication_role = replica;
    INSERT INTO academic_sessions(id, school_id, name, created_at) VALUES ('${prefix}y', '${id}', '2026/2027', ${now});
    INSERT INTO terms(id, school_id, session_id, number, starts_on, ends_on, is_current, created_at) VALUES ('${prefix}t', '${id}', '${prefix}y', 1, '2026-09-07', '2026-12-18', true, ${now});
    INSERT INTO classes(id, school_id, campus_id, name, level, form_teacher_id, created_at, updated_at) SELECT '${prefix}c' || n, '${id}', (SELECT id FROM campuses WHERE school_id = '${id}'), 'Class ' || n, (ARRAY['JSS1','JSS2','JSS3','SS1','SS2','SS3'])[1 + n % 6], CASE WHEN n = 1 THEN '${teacher}' END, ${now}, ${now} FROM generate_series(1, 50) n;
    INSERT INTO subjects(id, school_id, name, created_at) SELECT '${prefix}s' || n, '${id}', 'Subject ' || n, ${now} FROM generate_series(1, 12) n;
    INSERT INTO class_subjects(school_id, class_id, subject_id, teacher_id, created_at) SELECT '${id}', c.id, s.id, CASE WHEN c.id IN ('${prefix}c1', '${prefix}c2') THEN '${teacher}' END, ${now} FROM classes c JOIN subjects s ON s.school_id = c.school_id WHERE c.school_id = '${id}';
    INSERT INTO assessment_components(id, school_id, name, max_score, position, created_at) SELECT '${prefix}k' || n, '${id}', 'Part ' || n, CASE n WHEN 3 THEN 60 ELSE 20 END, n, ${now} FROM generate_series(1, 3) n;
    INSERT INTO students(id, school_id, campus_id, admission_no, full_name, gender, created_at, updated_at) SELECT '${prefix}p' || n, '${id}', (SELECT id FROM campuses WHERE school_id = '${id}'), 'A/' || n, 'Load Student ' || n, CASE n % 2 WHEN 0 THEN 'F' ELSE 'M' END, ${now}, ${now} FROM generate_series(1, 2000) n;
    INSERT INTO enrolments(school_id, student_id, session_id, class_id, created_at, updated_at) SELECT '${id}', '${prefix}p' || n, '${prefix}y', '${prefix}c' || (1 + n % 50), ${now}, ${now} FROM generate_series(1, 2000) n;
    INSERT INTO scores(school_id, term_id, class_id, subject_id, student_id, component_id, score, updated_at) SELECT '${id}', '${prefix}t', e.class_id, s.id, e.student_id, k.id, floor(random() * k.max_score), ${now} FROM enrolments e JOIN subjects s ON s.school_id = e.school_id JOIN assessment_components k ON k.school_id = e.school_id WHERE e.school_id = '${id}';
    INSERT INTO attendance_registers(id, school_id, class_id, term_id, day, created_at, updated_at) SELECT c.id || '-' || d, '${id}', c.id, '${prefix}t', '2026-10-01'::date + d, ${now}, ${now} FROM classes c, generate_series(0, 29) d WHERE c.school_id = '${id}';
    INSERT INTO attendance_marks(school_id, register_id, student_id, status) SELECT '${id}', r.id, e.student_id, CASE WHEN random() < .93 THEN 'present' ELSE 'absent' END FROM attendance_registers r JOIN enrolments e ON e.class_id = r.class_id WHERE r.school_id = '${id}';
    INSERT INTO invoices(id, school_id, number, term_id, student_id, class_id, total_kobo, issued_at, campus_id) SELECT '${prefix}i' || n, '${id}', 'INV-' || n, '${prefix}t', '${prefix}p' || n, '${prefix}c' || (1 + n % 50), 5000000, ${now}, (SELECT id FROM campuses WHERE school_id = '${id}') FROM generate_series(1, 2000) n;
    INSERT INTO invoice_lines(id, school_id, invoice_id, name, amount_kobo) SELECT '${prefix}l' || n, '${id}', '${prefix}i' || n, 'Tuition', 5000000 FROM generate_series(1, 2000) n;
    INSERT INTO fee_payments(id, school_id, invoice_id, student_id, receipt_number, amount_kobo, method, paid_on, request_key, recorded_by, recorded_at) SELECT '${prefix}f' || n, '${id}', '${prefix}i' || n, '${prefix}p' || n, 'RCP-' || n, 2500000, 'cash', '2026-10-02', '${prefix}-load-check-' || lpad(n::text, 8, '0'), '${owner}', ${now} FROM generate_series(1, 1400) n;
    INSERT INTO users(id, email, salt, password_hash, created) SELECT '${prefix}u' || n, '${prefix}u' || n || '@example.com', 's', 'h', 0 FROM generate_series(1, 58) n;
    INSERT INTO school_memberships(school_id, user_id, role, status, created_at, updated_at) SELECT '${id}', '${prefix}u' || n, 'teacher', 'active', ${now}, ${now} FROM generate_series(1, 58) n;
    INSERT INTO staff_profiles(school_id, user_id, full_name, created_at, updated_at) SELECT '${id}', '${prefix}u' || n, 'Load Staff ' || n, ${now}, ${now} FROM generate_series(1, 58) n;
    SET session_replication_role = origin; ANALYZE; SET ROLE gradepath_app`);
}
/* Opens every page of the menu and times each answer the server gives while it does. */
async function tour(who, label) {
  const page = await open(who, "/school"); page.setDefaultTimeout(60_000); let where = "opening";
  // The browser's own clock: this process is also the server, so its events arrive late.
  page.on("requestfinished", async r => { if (!r.url().includes("/api/")) return; const t = r.timing(), ms = Math.round(t.responseEnd - Math.max(0, t.requestStart)), res = await r.response(), size = (await res.body().catch(() => "")).length;
    const key = label + " | " + where + " | " + r.method() + " " + new URL(r.url()).pathname.replace(/[0-9a-f-]{20,}|[ab][a-z]\d+/g, ":id"); const old = times.get(key); if (!old || old.ms < ms) times.set(key, { ms, kb: Math.round(size / 1024), status: res.status() }); });
  const shown = [], ready = async () => { await page.waitForFunction(() => document.querySelector("#sb-nav a[aria-current]")); await settle(page); };
  shown.push(["opening", await took(ready)]);
  for (const name of await pages(page)) { where = name; shown.push([name, await took(async () => { await page.locator("#sb-nav").getByRole("link", { name, exact: true }).click(); await settle(page); })]); }
  await page.context().close(); return shown;
}

let out = {};
try {
  const [owner, teacher, other, parent] = await Promise.all(["owner", "teacher", "other", "parent"].map(n => person("load-" + n + "@example.com")));
  const make = async (who, name, slug) => (await call("/schools", { method: "POST", cookie: who.cookie, body: { name, slug } })).data.school.id;
  const a = await make(owner, "Load College", "load-a"), b = await make(other, "Other College", "load-b");
  await pg.exec("RESET ROLE"); await pg.query("INSERT INTO gradepath.school_memberships(school_id, user_id, role, status, created_at, updated_at) VALUES ($1, $2, 'teacher', 'active', 1, 1)", [a, teacher.id]);
  const filled = await took(async () => { await fill(a, "a", owner.id, teacher.id); await fill(b, "b", other.id, other.id); });
  await pg.exec(`RESET ROLE; INSERT INTO gradepath.guardians(id, school_id, user_id, full_name, email, status, created_at, updated_at) VALUES ('ag1', '${a}', '${parent.id}', 'Load Parent', 'load-parent@example.com', 'active', 1, 1);
    INSERT INTO gradepath.guardian_links(school_id, guardian_id, student_id, relationship, status, consent_at, consent_by, consent_version, created_at) VALUES ('${a}', 'ag1', 'ap1', 'mother', 'active', 1, '${parent.id}', 'load', 1); SET ROLE gradepath_app`);
  step("two schools of 2,000 students written in " + Math.round(filled / 1000) + " s");

  out.pages = { owner: await tour(owner, "owner"), teacher: await tour(teacher, "teacher") }; step("every page opened as the owner and a teacher");
  const ask = async (who, path) => { const r = await fetch(base + "/api" + path, { headers: { cookie: who.cookie, connection: "close" } }); await r.arrayBuffer(); return r.status; };
  const child = []; for (let n = 0; n < 5; n++) child.push(await took(() => ask(parent, "/guardian/children/ap1"))); out.guardian = middle(child);
  const at = "/schools/" + a + "/", mix = [[owner, "/schools"], [teacher, at + "dashboard"], [owner, at + "students"], [parent, "/guardian/children/ap1"], [teacher, at + "timetable"]];
  out.together = {}; for (const [who, path] of mix) { const status = await ask(who, path); if (status !== 200) problems.push(path + " answered " + status); }
  for (const people of [1, 25, 100]) { const list = [], bad = []; const all = await took(() => Promise.all(Array.from({ length: people }, async (_, n) => { for (let k = 0; k < 4; k++) { const [who, path] = mix[(n + k) % mix.length], t = performance.now(), status = await ask(who, path); list.push(performance.now() - t); if (status !== 200) bad.push(status); } })));
    out.together[people] = { requests: list.length, failed: bad.length, statuses: [...new Set(bad)], perSecond: Math.round(list.length / all * 1000), middle: Math.round(middle(list)), slowest20th: Math.round(middle(list, .95)) }; }
  step("many people at once"); out.slowest = [...times].map(([k, v]) => ({ what: k, ...v })).sort((x, y) => y.ms - x.ms).slice(0, 25); out.biggest = [...times].map(([k, v]) => ({ what: k, ...v })).sort((x, y) => y.kb - x.kb).slice(0, 8);
  console.table(out.slowest); console.table(out.biggest); console.log(JSON.stringify(out.together)); console.log("guardian's child page", out.guardian, "ms");
  for (const [who, list] of Object.entries(out.pages)) console.log(who + ": " + list.map(([n, ms]) => n + " " + ms).join(", "));
  const slow = [...times].filter(([, v]) => v.ms > SLOW); if (slow.length) problems.push(slow.length + " answers took more than a second: " + slow.map(([k, v]) => k + " " + v.ms + " ms").join("; "));
  for (const [k, v] of times) if (v.status >= 400) problems.push(k + " answered " + v.status);
} catch (error) { problems.push(error.stack + (error.cause ? " because " + error.cause.stack : "")); }
if (report) writeFileSync(report, JSON.stringify(out, null, 1));
await finish("Load check passed.");
