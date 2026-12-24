// New school, student, CBT centre, organisation and plan routes over real HTTP, and through the Vercel gateway's allow list.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";
import { createTenancy } from "../server/tenancy.mjs";
import { forward } from "../api/gateway.mjs";
import { migratedDatabase, addUser } from "./helpers/pglite.mjs";

let server, base, pg;
before(async () => {
  const database = await migratedDatabase();
  pg = database.pg;
  const config = settings({});
  config.database = ":memory:"; config.siteAdmin = true; // the old admin routes, kept behind GRADEPATH_SITE_ADMIN
  ({ server } = createApp(config, undefined, { tenancy: createTenancy(database.db) }));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  base = "http://127.0.0.1:" + server.address().port;
});
after(() => new Promise(resolve => server.close(resolve)));

async function call(path, { method = "GET", body, cookie, origin = base } = {}) {
  const response = await fetch(base + path, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(method !== "GET" ? { origin } : {}), ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, data: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
}
async function person(email) {
  const signed = await call("/api/register", { method: "POST", body: { email, password: "correct horse battery" } });
  await addUser(pg, signed.data.account.id, email);
  return { cookie: signed.cookie, id: signed.data.account.id };
}

test("an application is sent without an account, reviewed and registered, and the student opens their own page", async () => {
  const { cookie: owner } = await person("api-owner@school.example"), { cookie: pupil } = await person("api-pupil@home.example"), { cookie: stranger } = await person("api-stranger@home.example");
  const schoolId = (await call("/api/schools", { method: "POST", cookie: owner, body: { name: "Api School", slug: "api-school" } })).data.school.id;
  const at = path => "/api/schools/" + schoolId + "/" + path;
  assert.equal((await call(at("admissions"), { method: "POST", cookie: owner, body: { isOpen: true, levels: ["JSS1"] } })).status, 200);
  assert.equal((await call("/api/admissions/api-school")).data.isOpen, true);
  const form = { fullName: "Kemi Lawal", dateOfBirth: "2014-05-01", level: "JSS1", guardianName: "Mrs Lawal", guardianEmail: "lawal@example.com", guardianPhone: "08030000000", relationship: "mother", consent: true };
  assert.equal((await call("/api/admissions/api-school", { method: "POST", body: form, origin: "https://evil.example" })).status, 403, "other websites can't post the form");
  const sent = await call("/api/admissions/api-school", { method: "POST", body: form });
  assert.equal(sent.status, 201, JSON.stringify(sent.data));
  const pdf = Buffer.from("%PDF-1.4 " + "x".repeat(1_900_000)).toString("base64");
  assert.equal((await call("/api/applications/documents", { method: "POST", body: { code: sent.data.code, name: "certificate.pdf", data: pdf } })).status, 201, "a file near 2 MB fits");
  assert.equal((await call("/api/applications/status", { method: "POST", body: { code: sent.data.code } })).data.documents.length, 1);
  assert.equal((await call(at("applications"))).status, 401);
  assert.equal((await call(at("applications"), { cookie: stranger })).status, 403);
  const [application] = (await call(at("applications"), { cookie: owner })).data.applications;
  assert.equal((await call(at("applications/" + application.id), { method: "POST", cookie: owner, body: { status: "approved" } })).status, 200);
  const student = (await call(at("applications/" + application.id + "/register"), { method: "POST", cookie: owner, body: {} })).data.student;
  const { code } = (await call(at("students/" + student.id + "/code"), { method: "POST", cookie: owner })).data;
  assert.equal((await call("/api/student/link", { method: "POST", cookie: pupil, body: { code } })).status, 200);
  assert.equal((await call("/api/student", { cookie: pupil })).data.students.length, 1);
  assert.equal((await call("/api/student/" + student.id, { cookie: pupil })).status, 200);
  assert.equal((await call("/api/student/" + student.id, { cookie: stranger })).status, 404);
  assert.equal((await call(at("dashboard"), { cookie: owner })).status, 200);
  assert.equal((await call("/api/plan/school/" + schoolId, { cookie: owner })).data.state, "free");
  assert.equal((await call("/api/plan/school/" + schoolId + "/checkout", { method: "POST", cookie: owner, body: { plan: "school-monthly" } })).status, 503, "payments are off without a key");
  assert.equal((await call("/api/platform/revenue", { cookie: owner })).status, 403);
  const remove = cookie => call("/api/account", { method: "DELETE", cookie, body: { confirm: true, password: "correct horse battery" } });
  const kept = await remove(owner);
  assert.equal(kept.status, 409); assert.match(kept.data.error, /only owner of Api School/);
  assert.equal((await remove(stranger)).status, 200, "everyone else can still leave");
});

test("a CBT centre goes from registration to a marked exam over HTTP", async () => {
  const { cookie: owner } = await person("api-centre@example.com"), staff = await person("api-platform@example.com");
  await pg.exec("RESET ROLE"); await pg.query("UPDATE gradepath.users SET role = 'admin' WHERE id = $1", [staff.id]); await pg.exec("SET ROLE gradepath_app");
  const details = { name: "Api Hub", address: "1 Road", city: "Ibadan", state: "Oyo", contactName: "Ola", email: "ola@example.com", phone: "08030000000" };
  const id = (await call("/api/centres", { method: "POST", cookie: owner, body: { ...details, slug: "api-hub" } })).data.centre.id, at = path => "/api/centres/" + id + "/" + path;
  assert.equal((await call("/api/centres/" + id, { method: "POST", cookie: owner, body: { ...details, submit: true } })).status, 200);
  assert.equal((await call("/api/platform/centres/" + id, { method: "POST", cookie: owner, body: { status: "approved" } })).status, 403);
  assert.equal((await call("/api/platform/centres/" + id, { method: "POST", cookie: staff.cookie, body: { status: "approved" } })).status, 200);
  const lab = (await call(at("labs"), { method: "POST", cookie: owner, body: { name: "Hall", capacity: 2 } })).data.lab.id;
  const { subjects } = (await call(at("exams"), { cookie: owner })).data, subject = subjects.gradepath.find(s => s.count >= 5).subject;
  const exam = (await call(at("exams"), { method: "POST", cookie: owner, body: { title: "Practice", minutes: 20, subjects: [{ name: subject, count: 5 }], showScore: true } })).data.exam.id;
  assert.equal((await call(at("exams/" + exam), { method: "POST", cookie: owner, body: { status: "open" } })).status, 200);
  const session = (await call(at("sessions"), { method: "POST", cookie: owner, body: { examId: exam, labId: lab, startsAt: Date.now() + 60_000, capacity: 2 } })).data.session.id;
  const booked = await call("/api/centre-page/api-hub", { method: "POST", body: { sessionId: session, fullName: "Uche Eze", phone: "08031111111", consent: true } });
  assert.equal(booked.status, 201, JSON.stringify(booked.data));
  const [row] = (await call(at("sessions/" + session), { cookie: owner })).data.bookings;
  await call(at("candidates/" + row.candidateId), { method: "POST", cookie: owner, body: { verification: "verified" } });
  assert.equal((await call(at("bookings/" + row.id + "/check-in"), { method: "POST", cookie: owner, body: {} })).status, 200);
  assert.equal((await call(at("sessions/" + session + "/status"), { method: "POST", cookie: owner, body: { status: "running" } })).status, 200);
  const { code } = booked.data, paper = await call("/api/exam/start", { method: "POST", body: { code } });
  assert.equal(paper.data.subjects[0].questions.length, 5);
  assert.equal((await call("/api/exam/save", { method: "POST", body: { code, answers: { [paper.data.subjects[0].questions[0].id]: 0 } } })).data.saved, 1);
  const done = await call("/api/exam/save", { method: "POST", body: { code, submit: true } });
  assert.deepEqual([done.data.phase, done.data.maxScore], ["finished", 100]);
  assert.equal((await call(at("results"), { cookie: owner })).data.results.length, 1);
  assert.equal((await call(at("results"), { cookie: staff.cookie })).status, 403, "GradePath staff aren't centre staff");
  assert.equal((await call("/api/exam/view", { method: "POST", body: { code: "nope" } })).status, 404);
});

test("the gateway passes every new route and keeps payment behind the owner's switch", async () => {
  const seen = [], send = async url => { seen.push(url.pathname); return new Response("{}", { headers: { "content-type": "application/json" } }); };
  const go = (service, env = {}) => forward(new Request("https://site.example/?service=" + service, { method: "POST", body: "{}" }), { GRADEPATH_BACKEND_ORIGIN: "https://api.example", ...env }, send);
  const routes = ["admissions/api-school", "applications/status", "applications/documents", "student", "student/link", "student/abc/assignments/def", "student/abc/report-cards/def", "guardian/children/abc/record", "guardian/children/abc/files/def",
    "schools/abc/students/def/code", "schools/abc/staff-attendance", "centres", "centres/abc", "centres/abc/sessions/def/status", "centres/abc/bookings/def/check-in", "centre-invites/accept", "centre-page/api-hub", "exam/save",
    "organisations", "organisations/abc/campuses/def/remove", "organisation-invites/accept", "school-organisation/abc/join", "plan/school/abc", "plan/centre/abc/invoices/def", "platform/plans/school-monthly", "platform/revenue"];
  for (const route of routes) assert.equal((await go(route)).status, 200, route);
  assert.equal(seen.length, routes.length);
  assert.equal((await go("plan/school/abc/checkout")).status, 503);
  assert.equal((await go("plan/school/abc/checkout", { GRADEPATH_ENABLE_HOSTED_CHECKOUT: "true" })).status, 200);
  for (const bad of ["centres/abc/../../x", "exam/paper", "platform/secrets", "plan/student/abc"]) assert.equal((await go(encodeURIComponent(bad))).status, 404, bad);
});

test("a student sees the same class position as the school does, and nothing about classmates", async () => {
  const { cookie: owner, id: ownerId } = await person("rank-owner@school.example"), { cookie: pupil } = await person("rank-pupil@home.example"), { cookie: stranger } = await person("rank-stranger@home.example");
  const get = async (path, cookie) => call("/api/" + path, { cookie }), post = async (path, body, cookie = owner) => { const r = await call("/api/" + path, { method: "POST", cookie, body }); assert.ok(r.status < 300, path + " " + JSON.stringify(r.data)); return r.data; };
  const at = "schools/" + (await post("schools", { name: "Rank School", slug: "rank-school" })).school.id + "/";
  const { session } = await post(at + "sessions", { name: "2026/2027" }), { term } = await post(at + "terms", { sessionId: session.id, number: 1 }); await post(at + "terms/" + term.id + "/current", {});
  const { class: klass } = await post(at + "classes", { name: "SS1 Gold", level: "SS1" }), { subject } = await post(at + "subjects", { name: "Biology" });
  await post(at + "classes/" + klass.id + "/subjects", { subjects: [{ subjectId: subject.id, teacherId: ownerId }] });
  const { students } = await post(at + "students", { students: ["Ada Obi", "Bola Ade", "Chika Eze"].map((fullName, i) => ({ admissionNo: "R/" + i, fullName, classId: klass.id })) }), ada = students.find(s => s.fullName === "Ada Obi");
  const { components } = await post(at + "assessment", { components: [{ name: "Exam", maxScore: 100 }] });
  await post(at + "scores", { classId: klass.id, subjectId: subject.id, entries: students.map(s => ({ studentId: s.id, componentId: components[0].id, score: s.id === ada.id ? 40 : s.fullName === "Bola Ade" ? 90 : 60 })) });
  await post("student/link", { code: (await post(at + "students/" + ada.id + "/code", {})).code }, pupil);
  const mine = "student/" + ada.id, card = mine + "/report-cards/" + term.id;
  assert.deepEqual((await get(mine, pupil)).data.terms, []); assert.equal((await get(card, pupil)).status, 404, "not published yet");
  await post(at + "result-locks", { classId: klass.id, termId: term.id, status: "published" });
  const [seen] = (await get(mine, pupil)).data.terms, open = (await get(card, pupil)).data, school = (await get(at + "report-cards/" + ada.id + "?termId=" + term.id, owner)).data;
  assert.deepEqual([seen.positionText, seen.classSize, seen.average], ["3rd", 3, 40]);
  assert.deepEqual([open.overall, open.classSize, open.subjects[0].positionText, open.subjects[0].classAverage], [school.overall, school.classSize, school.subjects[0].positionText, school.subjects[0].classAverage]);
  assert.ok(!("highest" in open.subjects[0]) && !/Bola|Chika/.test(JSON.stringify([seen, open, (await get(mine, pupil)).data])), "no classmate's name or mark");
  assert.equal((await get(card, stranger)).status, 404); assert.equal((await get("student/" + students.find(s => s.fullName === "Bola Ade").id, pupil)).status, 404, "a classmate's page stays closed");
});
