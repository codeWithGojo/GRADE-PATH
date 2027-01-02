/* A made-up school in memory for developing and testing the app: the real GradePath server and rules, a throwaway database,
   no internet, email or payments. A small front door serves the built app and passes /api on, and can pretend the network is bad. */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "../../server.mjs";
import { settings } from "../../server/config.mjs";
import { createTenancy } from "../../server/tenancy.mjs";
import { CONSENT_VERSION } from "../../server/guardians.mjs";
import { migratedDatabase, addUser } from "../../test/helpers/pglite.mjs";

export const PASSWORD = "correct horse battery"; // for this pretend school only
const WWW = fileURLToPath(new URL("../www/", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff": "font/woff", ".woff2": "font/woff2" };
const DAY = 86_400_000;
export const lagos = (offset = 0) => new Date(Date.now() + 3_600_000 + offset * DAY).toISOString().slice(0, 10);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF").toString("base64");

/* Paystack and GitHub, pretended. A payment stays unpaid until paystack.finish says how it ended; paysItself: every payment goes through after a few seconds, for trying the app by hand. */
function outside(paysItself) {
  const charges = new Map(), PLANS = { PLN_week: ["weekly", 50_000, 1], PLN_month: ["monthly", 100_000, 2] }, reply = data => ({ ok: true, status: 200, json: async () => ({ status: true, data }), text: async () => data });
  const finish = (status = "success") => { for (const c of charges.values()) if (c.status === "abandoned") Object.assign(c, { status, paid_at: new Date().toISOString() }); };
  return { paystack: { charges, finish }, fetcher: async (url, options) => {
    const { host, pathname } = new URL(url), last = decodeURIComponent(pathname.split("/").pop());
    if (host === "github.com") return reply(last === "android.json" ? JSON.stringify({ version: "9.1.0", size: 3_900_000, notes: ["A new timetable", "Faster mocks"] }) : "version: 0.3.11\npath: GradePath-School-Box-Setup-0.3.11.exe\n");
    if (host !== "api.paystack.co") throw new Error("The pretend school has no internet.");
    if (pathname.startsWith("/plan/")) { const [interval, amount, id] = PLANS[last]; return reply({ id, plan_code: last, amount, interval, currency: "NGN" }); }
    if (pathname === "/transaction/initialize") { const b = JSON.parse(options.body); charges.set(b.reference, { id: charges.size + 1, status: "abandoned", reference: b.reference, amount: b.amount, currency: "NGN", domain: "test", plan: b.plan, customer: { id: charges.size + 1, customer_code: "CUS_test" + (charges.size + 1), email: b.email } }); if (paysItself) setTimeout(finish, 6000); return reply({ reference: b.reference, authorization_url: "https://checkout.paystack.com/pretend" }); }
    if (pathname.startsWith("/transaction/verify/")) return reply(charges.get(last));
    throw new Error("The pretend Paystack doesn't know " + pathname);
  } };
}

export async function startSchool({ port = 0, host = "127.0.0.1", schools = true, paysItself = false } = {}) {
  const { db, pg } = await migratedDatabase();
  const { paystack, fetcher } = outside(paysItself), config = settings({ PAYSTACK_SECRET_KEY: "sk_test_synthetic", PAYSTACK_PLAN_CODE: "PLN_month", PAYSTACK_WEEKLY_PLAN_CODE: "PLN_week" }); config.database = ":memory:";
  const { server, db: accounts } = createApp(config, fetcher, schools ? { tenancy: createTenancy(db) } : {});
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  const network = { down: false, delay: 0, log: [] };

  const call = async (path, { method = "GET", body, token } = {}) => {
    const response = await fetch(origin + "/api" + path, { method, headers: { "x-gradepath-client": "mobile", ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(method + " " + path + " " + response.status + " " + data.error), { status: response.status });
    return data;
  };
  const people = {};
  async function person(name) {
    const email = name + "@school.example", made = await call("/register", { method: "POST", body: { email, password: PASSWORD } });
    await addUser(pg, made.account.id, email);
    return people[name] = { id: made.account.id, email, token: made.session.token };
  }
  for (const name of ["owner", "teacher", "bursar", "student", "parent", "invigilator", "newcomer"]) await person(name);
  const { owner, teacher, bursar, student, parent, invigilator } = people;
  const post = (path, body = {}, who = owner) => call(path, { method: "POST", body, token: who.token }), get = (path, who = owner) => call(path, { token: who.token });
  let ids = {};
  if (schools) {
    const { school } = await post("/schools", { name: "Unity College", slug: "unity" }), at = "/schools/" + school.id + "/";
    for (const [who, roleId] of [[teacher, null], [bursar, "bursar"]]) await post("/invites/accept", { token: (await post(at + "invites", { email: who.email, role: "teacher", ...(roleId ? { roleId } : {}) })).token }, who);
    for (const [who, fullName, jobTitle] of [[owner, "Bola Ige", "School owner"], [teacher, "Tolu Ade", "Class teacher"], [bursar, "Hauwa Bello", "Bursar"]]) await post(at + "directory/" + who.id, { fullName, jobTitle });
    const { session } = await post(at + "sessions", { name: "2026/2027" }), terms = [];
    for (const number of [1, 2]) terms.push((await post(at + "terms", { sessionId: session.id, number, startsOn: number === 1 ? lagos(-90) : lagos(95), endsOn: number === 1 ? lagos(90) : lagos(180) })).term);
    await post(at + "terms/" + terms[0].id + "/current");
    const subjects = [];
    for (const name of ["English Language", "Mathematics", "Biology"]) subjects.push((await post(at + "subjects", { name })).subject);
    const klass = (await post(at + "classes", { name: "SS3 Gold", level: "SS3", formTeacherId: teacher.id })).class;
    const second = (await post(at + "classes", { name: "SS2 Blue", level: "SS2" })).class;
    await post(at + "classes/" + klass.id + "/subjects", { subjects: subjects.map(s => ({ subjectId: s.id, teacherId: teacher.id })) });
    const { students } = await post(at + "students", { students: ["Ada Obi", "Bayo Ojo", "Chika Eze", "Danladi Musa"].map((fullName, i) => ({ admissionNo: "UC/00" + (i + 1), fullName, classId: klass.id })) });
    await post(at + "students", { students: [{ admissionNo: "UC/010", fullName: "Zainab Bala", classId: second.id }] });
    const ada = students.find(s => s.fullName === "Ada Obi");
    await post("/student/link", { code: (await post(at + "students/" + ada.id + "/code")).code }, student);
    await post("/guardian/accept", { token: (await post(at + "guardians", { fullName: "Ngozi Obi", email: parent.email, children: [{ studentId: ada.id, relationship: "mother" }] })).token, consent: true, consentVersion: CONSENT_VERSION }, parent);
    const { components } = await post(at + "assessment", { components: [{ name: "Test", maxScore: 40 }, { name: "Exam", maxScore: 60 }] });
    for (const [s, subject] of subjects.entries()) await post(at + "scores", { classId: klass.id, subjectId: subject.id, entries: students.flatMap((child, i) => [{ studentId: child.id, componentId: components[0].id, score: 22 + (i * 7 + s * 5) % 17 }, { studentId: child.id, componentId: components[1].id, score: 30 + (i * 11 + s * 9) % 28 }]) }, teacher);
    await post(at + "result-locks", { classId: klass.id, termId: terms[0].id, status: "locked" }).catch(() => {});
    const published = await post(at + "result-locks", { classId: klass.id, termId: terms[0].id, status: "published" }).catch(error => ({ error: error.message }));
    /* The register needs a school day, so use the last weekday. */
    let back = 0; while ([0, 6].includes(new Date(lagos(-back) + "T00:00:00Z").getUTCDay())) back += 1;
    await post(at + "attendance", { classId: klass.id, date: lagos(-back), marks: students.map((s, i) => ({ studentId: s.id, status: i === 1 ? "absent" : "present" })) }, teacher).catch(error => { published.attendance = error.message; });
    const { periods } = await post(at + "periods", { periods: [{ label: "Period 1", starts: "08:00", ends: "08:40" }, { label: "Break", starts: "08:40", ends: "09:00", isBreak: true }, { label: "Period 2", starts: "09:00", ends: "09:40" }] });
    for (const [weekday, subject, period] of [[1, 0, 0], [1, 1, 2], [2, 2, 0], [3, 1, 0], [4, 0, 2], [5, 2, 2]]) await post(at + "lessons", { classId: klass.id, subjectId: subjects[subject].id, teacherId: teacher.id, periodId: periods[period].id, weekday });
    await post(at + "timetable", { status: "published" });
    await post(at + "calendar", { kind: "exam", title: "Mock examinations", startsOn: lagos(12) });
    await post(at + "announcements", { title: "Open day on Friday", body: "Parents and guardians are welcome from 10 am." });
    const { assignment } = await post(at + "assignments", { classId: klass.id, subjectId: subjects[1].id, title: "Quadratic equations", instructions: "Answer questions 1 to 5.", dueAt: Date.now() + 3 * DAY, maxScore: 20 }, teacher);
    await post(at + "assignments/" + assignment.id + "/attach", { name: "sheet.pdf", data: PDF }, teacher);
    await post(at + "assignments/" + assignment.id, { status: "published" }, teacher);
    await post(at + "resources", { classId: klass.id, subjectId: subjects[2].id, title: "Cell structure notes", name: "cells.pdf", data: PDF, file: { name: "cells.pdf", data: PDF } }, teacher).catch(error => { published.resource = error.message; });
    await post(at + "resources", { classId: klass.id, subjectId: subjects[1].id, title: "Graph paper", url: "https://example.org/graph" }, teacher);
    await post(at + "fees", { name: "Tuition", amount: "50000" });
    await post(at + "invoices", { classId: klass.id });
    await post(at + "leave-types", { name: "Annual leave", days: 10 });
    const type = (await get(at + "leave", teacher)).types[0].id; let ahead = 14; while (new Date(lagos(ahead) + "T00:00:00Z").getUTCDay() !== 1) ahead += 1;
    await post(at + "leave", { typeId: type, startsOn: lagos(ahead), endsOn: lagos(ahead), reason: "Family matter" }, teacher);
    const year = new Date().getUTCFullYear() + 1;
    await post(at + "jamb-candidates", { studentIds: [ada.id], subjects: ["Physics", "Chemistry", "Biology"], examYear: year, target: 260 });
    const planned = await post(at + "jamb-mocks", { title: "First mock", examYear: year, minutes: 60, opensAt: Date.now() - 60_000, closesAt: Date.now() + 6 * 3_600_000 });
    /* A CBT centre with one sitting this invigilator runs. */
    const centre = (await post("/centres", { name: "Unity CBT Hall", slug: "unity-hall", address: "1 Main Road", city: "Enugu", state: "Enugu", contactPhone: "08030000000", phone: "08030000000", email: owner.email, capacity: 20 })).centre;
    /* GradePath approves centres in its own app. Here the database owner does it. */
    await pg.exec("RESET ROLE; UPDATE gradepath.centres SET status = 'approved'; SET ROLE gradepath_app");
    const c = "/centres/" + centre.id + "/";
    await post("/centre-invites/accept", { code: (await post(c + "people", { email: invigilator.email, role: "invigilator", fullName: "Musa Garba" })).code }, invigilator);
    const lab = (await post(c + "labs", { name: "Main hall", capacity: 10 })).lab;
    const exam = (await post(c + "exams", { title: "Mathematics placement", source: "gradepath", minutes: 30, subjects: [{ name: "Mathematics", count: 5 }] })).exam;
    await post(c + "exams/" + exam.id, { status: "open" });
    const sitting = (await post(c + "sessions", { examId: exam.id, labId: lab.id, startsAt: Date.now() + 5 * 60_000, capacity: 5 })).session;
    const booking = (await post(c + "bookings", { sessionId: sitting.id, fullName: "Ife Balogun", phone: "08031111111" })).booking;
    const [seat] = (await get(c + "sessions/" + sitting.id)).bookings;
    await post(c + "candidates/" + seat.candidateId, { verification: "verified" });
    await post(c + "sessions/" + sitting.id + "/assign", { userIds: [invigilator.id] });
    ids = { school: school.id, at, class: klass.id, second: second.id, term: terms[0].id, subjects: subjects.map(s => s.id), ada: ada.id, students, assignment: assignment.id, mock: (await get(at + "jamb")).mocks[0].id, centre: centre.id, sitting: sitting.id, booking, notes: published };
  }

  const front = createServer(async (request, response) => {
    const path = new URL(request.url, "http://x").pathname;
    if (path.startsWith("/api/")) {
      network.log.push(request.method + " " + path);
      if (network.delay) await new Promise(resolve => setTimeout(resolve, network.delay));
      if (network.down) { request.socket.destroy(); return; }
      const chunks = []; for await (const chunk of request) chunks.push(chunk);
      const headers = {}; for (const name of ["authorization", "x-gradepath-client", "content-type", "accept"]) if (request.headers[name]) headers[name] = request.headers[name];
      const answer = await fetch(origin + request.url, { method: request.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
      if (network.loseReply?.(request.method, path)) { network.loseReply = null; request.socket.destroy(); return; } // it arrived, but the phone never hears so
      response.writeHead(answer.status, { "content-type": answer.headers.get("content-type") || "application/json", "cache-control": "no-store" });
      response.end(Buffer.from(await answer.arrayBuffer())); return;
    }
    const file = normalize(join(WWW, path === "/" ? "index.html" : path));
    if (!file.startsWith(normalize(WWW))) { response.writeHead(404).end(); return; }
    try { const data = await readFile(file); response.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream", "cache-control": "no-store" }).end(data); }
    catch { response.writeHead(404).end("Not found"); }
  });
  await new Promise(resolve => front.listen(port, host, resolve));
  return { url: "http://127.0.0.1:" + front.address().port, origin, people, ids, call, get, post, network, paystack, accounts, pg,
    stop: async () => { for (const s of [front, server]) { s.closeAllConnections(); await new Promise(resolve => s.close(resolve)); } await pg.close?.(); } };
}
