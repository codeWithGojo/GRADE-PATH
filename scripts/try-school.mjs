/* A practice school on this computer, for trying School Box online by hand. Everything is made up and kept in memory:
   stop it and the school is gone; start it again for a fresh one. It never reaches a real database, email or payment.
   Run: open TRY-SCHOOL.cmd, or npm run try-school and then http://127.0.0.1:4299 */
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { createApp } from "../server.mjs";
import { settings } from "../server/config.mjs";
import { createTenancy } from "../server/tenancy.mjs";
import { CONSENT_VERSION } from "../server/guardians.mjs";
import { migratedDatabase, addUser } from "../test/helpers/pglite.mjs";

const PORT = 4300, DOOR = 4299, base = "http://127.0.0.1:" + PORT;
const { db, pg } = await migratedDatabase();
const config = settings({}); config.database = ":memory:";
const { server } = createApp(config, async () => { throw new Error("The practice school has no internet services."); }, { tenancy: createTenancy(db) });
const show = () => { if (process.argv.includes("--open") && process.platform === "win32") spawn("explorer.exe", ["http://127.0.0.1:" + DOOR], { detached: true, stdio: "ignore" }).unref(); };
const listen = (target, port) => new Promise((done, fail) => target.once("error", fail).listen(port, "127.0.0.1", done));
try { await listen(server, PORT); } catch { console.log("The practice school is already running: http://127.0.0.1:" + DOOR); show(); process.exit(0); }

async function call(path, { method = "GET", body, cookie } = {}) {
  const response = await fetch(base + "/api" + path, { method, headers: { "content-type": "application/json", ...(method === "GET" ? {} : { origin: base }), ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json();
  if (!response.ok) throw new Error(path + " " + response.status + " " + data.error);
  return { data, cookie: response.headers.get("set-cookie")?.split(";")[0] };
}
/* Nobody types these passwords: the front page signs you in. */
async function person(name) {
  const email = name + "@practice.example", made = await call("/register", { method: "POST", body: { email, password: randomBytes(18).toString("base64url") } });
  await addUser(pg, made.data.account.id, email);
  return { id: made.data.account.id, email, cookie: made.cookie };
}
const people = {}; for (const name of ["owner", "teacher", "bursar", "student", "parent"]) people[name] = await person(name);
const { owner, teacher, bursar, student, parent } = people;
const post = async (path, body = {}, who = owner) => (await call(path, { method: "POST", body, cookie: who.cookie })).data;
const day = back => new Date(Date.now() + 3_600_000 - back * 86_400_000).toISOString().slice(0, 10);

const { school } = await post("/schools", { name: "Practice College", slug: "practice" }), at = "/schools/" + school.id + "/";
for (const [who, roleId] of [[teacher, null], [bursar, "bursar"]]) await post("/invites/accept", { token: (await post(at + "invites", { email: who.email, role: "teacher", ...(roleId ? { roleId } : {}) })).token }, who);
for (const [who, fullName, jobTitle] of [[owner, "Mrs Bola Ige", "School owner"], [teacher, "Mr Tolu Ade", "Class teacher"], [bursar, "Mrs Hauwa Bello", "Bursar"]]) await post(at + "directory/" + who.id, { fullName, jobTitle });
const { session } = await post(at + "sessions", { name: "2026/2027" }), terms = [];
for (const number of [1, 2, 3]) terms.push((await post(at + "terms", { sessionId: session.id, number })).term);
await post(at + "terms/" + terms[0].id + "/current");
const subjects = []; for (const name of ["English Language", "Mathematics", "Biology"]) subjects.push((await post(at + "subjects", { name })).subject);
const names = ["Ada Obi", "Bola Ade", "Chika Eze", "Danladi Musa", "Efe Okoro", "Fatima Sani", "Gbenga Alabi", "Halima Yusuf", "Ifeanyi Nwosu", "Joy Etim"], classes = [], students = [];
for (const [index, name] of ["SS1 Gold", "SS2 Gold"].entries()) {
  const klass = (await post(at + "classes", { name, level: name.slice(0, 3), formTeacherId: teacher.id })).class; classes.push(klass);
  await post(at + "classes/" + klass.id + "/subjects", { subjects: subjects.map(subject => ({ subjectId: subject.id, teacherId: teacher.id })) });
  students.push(...(await post(at + "students", { students: names.slice(index * 5, index * 5 + 5).map((fullName, i) => ({ admissionNo: "PC/" + String(index * 5 + i + 1).padStart(3, "0"), fullName, classId: klass.id })) })).students);
}
const { components } = await post(at + "assessment", { components: [{ name: "Test", maxScore: 40 }, { name: "Exam", maxScore: 60 }] }), first = students.filter(s => names.indexOf(s.fullName) < 5);
for (const [s, subject] of subjects.entries()) await post(at + "scores", { classId: classes[0].id, subjectId: subject.id, entries: first.flatMap((child, i) => [{ studentId: child.id, componentId: components[0].id, score: 20 + (i * 7 + s * 5) % 19 }, { studentId: child.id, componentId: components[1].id, score: 28 + (i * 11 + s * 9) % 30 }]) }, teacher);
await post(at + "fees", { name: "Tuition", amount: "50000" });
for (const klass of classes) await post(at + "invoices", { classId: klass.id });
const ada = students.find(s => s.fullName === "Ada Obi"), { invoices } = (await call("/schools/" + school.id + "/invoices", { cookie: owner.cookie })).data;
for (const [child, amount] of [[ada, "20000"], [students.find(s => s.fullName === "Bola Ade"), "50000"]]) await post(at + "invoices/" + invoices.find(i => i.studentId === child.id).id + "/pay", { amount, method: "cash", paidOn: day(0), requestKey: crypto.randomUUID() }, bursar);
await post("/student/link", { code: (await post(at + "students/" + ada.id + "/code")).code }, student);
await post("/guardian/accept", { token: (await post(at + "guardians", { fullName: "Mrs Obi", email: parent.email, children: [{ studentId: ada.id, relationship: "mother" }] })).token, consent: true, consentVersion: CONSENT_VERSION }, parent);

/* The front page: one button for each person. Only this computer can open it. */
const doors = {
  owner: ["School owner", "Sees everything: students, staff, results, fees and settings.", "/school"], teacher: ["Teacher", "Marks registers and enters scores for SS1 Gold and SS2 Gold.", "/school"],
  bursar: ["Bursar", "Handles school fees, payments and spending.", "/school"], student: ["Student (Ada Obi)", "Sees only their own school records.", "/my-school"], parent: ["Parent (Mrs Obi)", "Sees only their own child.", "/parents"]
};
const page = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Practice school</title><style>
body{font:16px/1.5 system-ui,"Segoe UI",sans-serif;background:#f6f4ee;color:#141414;margin:0;padding:32px 20px}main{max-width:620px;margin:auto}h1{font-size:28px;margin:0 0 8px}ul{list-style:none;padding:0;display:grid;gap:12px;margin:24px 0}
a{display:block;padding:16px 18px;border:1px solid #8a857a;border-radius:12px;background:#fff;color:inherit;text-decoration:none}a:hover,a:focus-visible{border-color:#8c1d40;outline:2px solid #8c1d40}strong{display:block;font-size:18px;color:#8c1d40}
</style></head><body><main><h1>Practice College</h1><p>A pretend school on this computer. Choose who to be. To change person, come back to this page.</p><ul>${Object.entries(doors).map(([key, [title, about]]) => `<li><a href="/${key}"><strong>${title}</strong>${about}</a></li>`).join("")}</ul><p>Nothing here is real, and it all goes away when the practice school is stopped.</p></main></body></html>`;
await listen(createServer((request, response) => {
  const key = request.url.slice(1), door = Object.hasOwn(doors, key) && doors[key];
  if (request.headers.host !== "127.0.0.1:" + DOOR) { response.writeHead(403).end(); return; }
  if (door) { response.writeHead(303, { "Set-Cookie": people[key].cookie + "; Path=/; HttpOnly; SameSite=Lax", Location: base + door[2], "Cache-Control": "no-store" }).end(); return; }
  response.writeHead(request.url === "/" ? 200 : 404, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }).end(request.url === "/" ? page : "Not found");
}), DOOR);
console.log("The practice school is ready. Open http://127.0.0.1:" + DOOR);
show();
