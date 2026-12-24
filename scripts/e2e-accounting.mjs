// Drives accounting in Chromium: the owner opens the books, money records reach them, the bookkeeper asks for journals, the owner
// approves, statements are read and downloaded, and a period is closed. Usage: node scripts/e2e-accounting.mjs [screenshot-folder]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { call, person, problems, open, shot, settle, tab, tidy, openMore, send, step, overflow, finish } from "./e2e-kit.mjs";

try {
  const [owner, keeper, bursar] = await Promise.all(["owner", "keeper", "bursar"].map(n => person("e2e-" + n + "@example.com")));
  const post = async (path, body, who = owner) => { const r = await call(path, { method: "POST", body, cookie: who.cookie }); if (r.data.error) throw new Error(path + ": " + r.data.error); return r.data; };
  const { school } = await post("/schools", { name: "Unity College", slug: "unity" }), at = "/schools/" + school.id + "/";
  for (const [who, email, roleId] of [[keeper, "keeper", "bookkeeper"], [bursar, "bursar", "bursar"]]) { const { token } = await post(at + "invites", { email: "e2e-" + email + "@example.com", role: "teacher", roleId }); await post("/invites/accept", { token }, who); }
  const { session } = await post(at + "sessions", { name: "2026/2027" }), { term } = await post(at + "terms", { sessionId: session.id, number: 1 }); await post(at + "terms/" + term.id + "/current", {}).catch(() => post(at + "current-term", { termId: term.id }));
  const { class: cls } = await post(at + "classes", { name: "SS1", level: "SS1" }); await post(at + "students", { students: ["Ada Obi", "Bola Ade"].map((fullName, i) => ({ admissionNo: "A/" + i, fullName, classId: cls.id })) });
  await post(at + "fees", { name: "Tuition", amount: "50000" }); await post(at + "finance-categories", { kind: "expense", names: ["Fuel"] });
  const pause = async (page, ms = 700) => { await page.waitForTimeout(ms); await settle(page); }, staff = async (who, options) => { const page = await open(who, "/school", options); await page.locator("#school-ops").waitFor(); await settle(page); return page; };
  const names = page => page.locator("#sb-nav a").allTextContents(), today = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10), before = plus => new Date(Date.now() + 3_600_000 - plus * 86_400_000).toISOString().slice(0, 10);

  const k = await staff(keeper), kb = k.locator("#school-ops"); await tab(k, "Accounting"); assert.match(await kb.innerText(), /The school owner opens them/); assert.equal(await kb.getByRole("button", { name: "Open the books" }).count(), 0);
  const b = await staff(bursar); assert.ok((await names(b)).includes("Money") && !(await names(b)).includes("Accounting")); await assert.rejects(call(at + "ledger", { cookie: bursar.cookie }).then(r => { if (r.data.error) throw new Error(r.data.error); }));
  const o = await staff(owner), ob = o.locator("#school-ops"); await tab(o, "Accounting"); await ob.getByLabel("First day").fill(before(10)); await ob.getByLabel(/^Cash in hand/).fill("15,000"); await ob.getByLabel(/^Money in the bank/).fill("200000"); await shot(o, "accounting-start");
  await send(ob, "Open the books"); await pause(o); assert.match(await ob.innerText(), /₦215,000[\s\S]*the books agree with your invoices/); step("only the owner opens the books; the bursar has no page for them");

  await post(at + "invoices", { classId: cls.id }, bursar); const inv = (await call(at + "invoices", { cookie: bursar.cookie })).data.invoices[0]; await post(at + "invoices/" + inv.id + "/pay", { amount: "20000", method: "cash", requestKey: "e2e-pay-0001" }, bursar);
  const cat = (await call(at + "finance-setup", { cookie: bursar.cookie })).data.categories[0]; const { request } = await post(at + "finance-requests", { kind: "expense", title: "Diesel", amount: "9000", categoryId: cat.id, reason: "Generator" }, bursar); await post(at + "finance-requests/" + request.id + "/decision", { decision: "approve" });
  await k.reload(); await kb.waitFor(); await settle(k); await tab(k, "Accounting"); assert.match(await kb.innerText(), /₦235,000[\s\S]*₦80,000[\s\S]*₦9,000/); let d = await openMore(k, "Bills to pay"); assert.match(await d.innerText(), /Diesel/); step("fees, a payment and an expense reach the books by themselves");

  d = await openMore(k, "Accounts ("); assert.equal(await d.locator("tr", { hasText: "Bank" }).getByRole("button", { name: "Rename" }).count(), 0); await d.getByLabel("New account").fill("School bus"); await send(d, "Add account"); await pause(k, 1300);
  d = await openMore(k, "Accounts ("); await d.locator("tr", { hasText: "Cash in hand" }).getByRole("button", { name: "Open" }).click(); await kb.locator(".ws-box").waitFor(); assert.match(await kb.locator(".ws-box").innerText(), /Opening balances[\s\S]*Fees received[\s\S]*₦35,000/); await shot(k, "accounting-account");
  d = await openMore(k, "Journals"); await d.getByLabel("What is it for?").fill("Bought a bus"); await d.getByLabel("Account, line 1").selectOption({ label: "1200 School bus" }); await d.getByLabel("Debit, line 1").fill("150,000"); await d.getByLabel("Account, line 2").selectOption({ label: "1010 Bank" }); await d.getByLabel("Credit, line 2").fill("140000"); assert.match(await d.innerText(), /They must be equal/); await d.getByLabel("Credit, line 2").fill("150000"); assert.match(await d.innerText(), /Debits ₦150,000, credits ₦150,000\./); await shot(k, "accounting-journal");
  await send(d, "Ask for approval"); await pause(k); d = await openMore(k, "Journals"); assert.match(await d.innerText(), /JNL-\d{4}-00001[\s\S]*waiting/i); assert.equal(await d.getByRole("button", { name: "Approve" }).count(), 0); step("the bookkeeper adds an account and asks for a journal");

  await o.reload(); await ob.waitFor(); await settle(o); await tab(o, "Today"); assert.match(await ob.innerText(), /1\s+journal to approve/); await tab(o, "Accounting"); assert.match(await ob.innerText(), /Waiting for you[\s\S]*Bought a bus/); await send(ob, "Approve"); await pause(o); assert.match(await ob.innerText(), /₦85,000/); step("the owner sees it on Today and approves it");
  const box = ob.locator(".ws-box"), show = async label => { await ob.locator("select[name=kind]").selectOption({ label }); await send(ob, "Show"); await box.getByRole("heading", { name: label }).waitFor(); return box.innerText(); };
  assert.match(await show("Income statement"), /Total income\s*₦100,000[\s\S]*Fuel\s*₦9,000[\s\S]*Surplus\s*₦91,000/); await tidy(o, "Income statement"); await shot(o, "accounting-income");
  assert.match(await show("Balance sheet"), /School bus\s*₦150,000[\s\S]*Total assets\s*₦315,000[\s\S]*Liabilities and equity\s*₦315,000/); await shot(o, "accounting-balance"); assert.match(await show("Cash flow"), /start\s*₦215,000[\s\S]*Fees received from families, less refunds\s*₦20,000[\s\S]*end\s*₦85,000/); await shot(o, "accounting-cash");
  assert.match(await show("Trial balance"), /Total\s*₦324,000\s*₦324,000/); const [file] = await Promise.all([o.waitForEvent("download"), box.getByRole("button", { name: "Download" }).click()]); assert.match(file.suggestedFilename(), /^trial-balance-.*\.csv$/); assert.match(await readFile(await file.path(), "utf8"), /"Total","324000","324000"/); step("four statements agree and download");

  d = await openMore(o, "Every entry"); await d.getByText("Opening balances").first().waitFor(); await d.getByLabel(/^Receipt/).fill("diesel"); await send(d, "Search"); assert.equal(await d.locator("tbody tr").count(), 1);
  d = await openMore(o, "Close or reopen"); await d.getByLabel("Last day of the period").fill(before(1)); await send(d, "Close up to this day"); await pause(o, 1500); assert.match(await ob.innerText(), /Closed to/); d = await openMore(o, "Close or reopen"); await d.getByLabel("Why?").fill("Correction"); await send(d, "Reopen"); await pause(o, 1500); assert.doesNotMatch(await ob.locator(".ws-stats").first().innerText(), /Closed to/);
  await tab(o, "Activity log"); assert.match(await ob.innerText(), /Reopened an accounting period[\s\S]*Opened the books/); step("a period closes and reopens, and the activity log shows it");

  const m = await staff(owner, { viewport: { width: 360, height: 780 }, colorScheme: "dark" }), mb = m.locator("#school-ops"); await tab(m, "Accounting"); await mb.locator("select[name=kind]").selectOption({ label: "Balance sheet" }); await send(mb, "Show"); await openMore(m, "Journals"); await openMore(m, "Accounts ("); await overflow(m, "phone accounting"); await tidy(m, "Phone accounting"); await shot(m, "accounting-phone"); step("it fits a phone in dark mode");
  assert.equal(today.length, 10);
} catch (error) { problems.push(error.stack); }
await finish("All accounting screens passed.");
