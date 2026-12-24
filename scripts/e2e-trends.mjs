// Drives the Trends page in Chromium: charts, the table, one campus, fees by programme, a phone, and who can't see what.
// Usage: node scripts/e2e-trends.mjs [screenshot-folder]
import assert from "node:assert/strict";
import { call, person, pg, problems, open, shot, settle, tab, tidy, openMore, step, overflow, finish } from "./e2e-kit.mjs";

try {
  const [owner, bursar, teacher] = await Promise.all(["owner", "bursar", "teacher"].map(n => person("e2e-" + n + "@example.com")));
  const post = async (path, body, who = owner) => { const r = await call(path, { method: "POST", body, cookie: who.cookie }); if (r.data.error) throw new Error(path + ": " + r.data.error); return r.data; };
  const { school } = await post("/schools", { name: "Unity College", slug: "unity" }), S = school.id, at = "/schools/" + S + "/", terms = [];
  for (const name of ["2024/2025", "2025/2026", "2026/2027"]) { const { session } = await post(at + "sessions", { name }); for (const number of [1, 2, 3]) terms.push((await post(at + "terms", { sessionId: session.id, number })).term.id); }
  const staff = async (who, options) => { const page = await open(who, "/school", options); await page.locator("#school-ops").waitFor(); await settle(page); return page; };
  const o = await staff(owner), ob = o.locator("#school-ops"); await post(at + "terms/" + terms[0] + "/current", {}); await o.reload(); await ob.waitFor(); await settle(o);
  await tab(o, "Trends"); assert.match(await ob.innerText(), /Charts appear once two terms have figures/); step("a new school is told when charts will appear");

  for (const [email, roleId] of [["bursar", "bursar"], ["teacher", null]]) { const { token } = await post(at + "invites", { email: "e2e-" + email + "@example.com", role: "teacher", ...(roleId ? { roleId } : {}) }); await post("/invites/accept", { token }, email === "bursar" ? bursar : teacher); }
  await post(at + "campuses", { name: "North" }); await post(at + "modules/programmes", { enabled: true }); const [science, arts] = [await post(at + "programmes", { name: "Science", code: "SCI", levels: ["SS1"] }), await post(at + "programmes", { name: "Arts", code: "ART", levels: ["SS1"] })].map(r => (r.programme || r).id);
  const { class: klass } = await post(at + "classes", { name: "SS1 A", level: "SS1" });
  // Made-up records in this throwaway database, for seven terms, so there is something to draw.
  await pg.exec("RESET ROLE; SET session_replication_role = replica");
  const q = (text, params) => pg.query(text, params), [{ id: campus }] = (await q("SELECT id FROM gradepath.campuses WHERE is_default AND school_id = $1", [S])).rows;
  for (let i = 0; i < 30; i++) { const id = "st" + i; await q("INSERT INTO gradepath.students(id, school_id, campus_id, admission_no, full_name, created_at, updated_at) VALUES ($1, $2, $3, upper($1), 'Student ' || $1, 0, 0)", [id, S, campus]); await q("INSERT INTO gradepath.student_programmes(id, school_id, student_id, programme_id, level, started_at, updated_at) VALUES ('sp' || $1, $2, $1, $3, 'SS1', 0, 0)", [id, S, i % 3 ? science : arts]); }
  await q("INSERT INTO gradepath.subjects(id, school_id, name, created_at) VALUES ('sub', $1, 'Mathematics', 0)", [S]); await q("INSERT INTO gradepath.assessment_components(id, school_id, name, max_score, position, created_at) VALUES ('all', $1, 'Exam', 100, 0, 0)", [S]);
  for (let t = 0; t < 7; t++) {
    const T = terms[t], size = 20 + Math.floor(t / 3) * 5; await q("INSERT INTO gradepath.attendance_registers(id, school_id, class_id, term_id, day, created_at, updated_at) VALUES ('r' || $1::text, $2, $3, $4, '2025-01-01'::date + $1::int, 0, 0)", [t, S, klass.id, T]);
    if (t < 6) await q("INSERT INTO gradepath.result_locks(school_id, term_id, class_id, status, locked_at, published_at) VALUES ($1, $2, $3, 'published', 1, 1)", [S, T, klass.id]);
    for (let i = 0; i < size; i++) {
      const st = "st" + i; if (t % 3 === 0) await q("INSERT INTO gradepath.enrolments(school_id, student_id, session_id, class_id, created_at, updated_at) SELECT $1, $2, session_id, $3, 0, 0 FROM gradepath.terms WHERE id = $4", [S, st, klass.id, T]);
      await q("INSERT INTO gradepath.attendance_marks(school_id, register_id, student_id, status) VALUES ($1, 'r' || $2::text, $3, $4)", [S, t, st, i % (4 + t) ? "present" : "absent"]);
      await q("INSERT INTO gradepath.scores(school_id, term_id, class_id, subject_id, student_id, component_id, score, updated_at) VALUES ($1, $2, $3, 'sub', $4, 'all', $5, 0)", [S, T, klass.id, st, 40 + t * 3 + i % 20]);
      await q("INSERT INTO gradepath.invoices(id, school_id, number, term_id, student_id, class_id, campus_id, total_kobo, issued_at) VALUES ($1, $2, $1, $3, $4, $5, $6, 5000000, 1)", ["i" + t + "-" + i, S, T, st, klass.id, campus]);
      if (i % (3 + t)) await q("INSERT INTO gradepath.fee_payments(id, school_id, invoice_id, student_id, receipt_number, amount_kobo, method, paid_on, request_key, recorded_at) VALUES ($1, $2, $3, $4, $1, 4000000, 'cash', '2026-01-01', 'request-' || $1, 0)", ["p" + t + "-" + i, S, "i" + t + "-" + i, st]);
    }
  }
  await pg.exec("SET session_replication_role = origin; SET ROLE gradepath_app"); await post(at + "terms/" + terms[6] + "/current", {});

  await o.reload(); await ob.waitFor(); await settle(o); await tab(o, "Trends"); assert.equal(await ob.locator(".chart").count(), 3); assert.equal(await ob.locator(".chart").first().locator(".bar").count(), 7);
  const top = await ob.locator(".ws-stats").innerText(); assert.match(top, /30\s+5 more than 2025\/2026/); assert.match(top, /First term, 2026\/2027\. .* points higher than in 2025\/2026/); await tidy(o, "Trends"); await shot(o, "trends"); step("charts, and this term against the same term last year");
  const chart = ob.locator(".chart", { hasText: "Average mark" }); await chart.locator(".bar").last().focus(); assert.match(await chart.locator(".bars-now").innerText(), /2026\/2027: nothing published so far/); await o.keyboard.press("ArrowLeft"); assert.match(await chart.locator(".bars-now").innerText(), /Third term, 2025\/2026: [\d.]+ out of 100/); step("the arrow keys read each term out");
  assert.equal(await ob.getByRole("region", { name: "Every number" }).locator("tbody tr").count(), 7);
  const fees = ob.getByRole("region", { name: "Fees by programme" }); assert.match(await fees.innerText(), /Arts[\s\S]*Science/); const before = await fees.innerText(); await ob.locator("label", { hasText: /^Term/ }).locator("select").selectOption({ index: 6 }); assert.notEqual(await fees.innerText(), before); step("fees by programme, for any term");
  const [file] = await Promise.all([o.waitForEvent("download"), ob.getByRole("button", { name: "Download" }).click()]); assert.match(file.suggestedFilename(), /trends.*\.csv/); step("the numbers download");
  await ob.locator("label", { hasText: /^Campus/ }).locator("select").selectOption({ label: "North" }); await o.waitForTimeout(400); await settle(o); assert.equal(await ob.locator(".chart").count(), 0); assert.match(await ob.locator(".ws-stats").innerText(), /Students this year\s+0/); step("one campus at a time");
  await tab(o, "School fees"); const d = await openMore(o, "Totals by class, programme and method"); assert.match(await d.innerText(), /Science/); await tidy(o, "School fees"); step("School fees also splits by programme");

  const b = await staff(bursar), bb = b.locator("#school-ops"); await tab(b, "Trends"); const text = await bb.innerText(); assert.match(text, /Fees collected/); assert.doesNotMatch(text, /Average mark/); await tidy(b, "Trends, bursar"); step("a bursar sees fees, not results");
  const t = await staff(teacher); assert.ok(!(await t.locator("#sb-nav a").allTextContents()).includes("Trends")); step("a teacher without these permissions has no Trends page");
  const m = await staff(owner, { viewport: { width: 360, height: 780 }, colorScheme: "dark" }); await tab(m, "Trends"); await overflow(m, "phone trends"); await tidy(m, "phone trends"); await shot(m, "trends-phone"); step("360 px wide in dark theme");
} catch (error) { problems.push(error.stack); }
await finish("The Trends page passed.");
