/* Opens every tab and every row on it, as every kind of person, and reports anything that breaks. Pictures go to test-output/. node scripts/walk.mjs [width] [dark] [role...] */
import { mkdir } from "node:fs/promises";
import { startSchool, PASSWORD } from "./school.mjs";
import { openBrowser } from "./browser.mjs";
const args = process.argv.slice(2), width = Number(args.find(a => /^\d+$/.test(a))) || 360, dark = args.includes("dark"), only = args.filter(a => !/^\d+$/.test(a) && a !== "dark");
const s = await startSchool(), browser = await openBrowser(); await mkdir("test-output", { recursive: true });
const faults = [], seen = [];
async function person(who) {
  const c = await browser.newContext({ viewport: { width, height: 740 }, deviceScaleFactor: 1.5, hasTouch: true, isMobile: true, colorScheme: dark ? "dark" : "light" }), p = await c.newPage(); p.setDefaultTimeout(3000);
  const bad = t => faults.push(who + " @ " + where + ": " + t); let where = "opening";
  p.on("pageerror", e => bad(e.message)); p.on("console", m => { if (["error", "warning"].includes(m.type()) && !/403/.test(m.text())) bad(m.text() + " " + (m.location().url || "")); }); p.on("response", r => { if (r.status() >= 400 && !(r.status() === 403 && ((who === "student" && /courses$/.test(r.url())) || (who === "bursar" && /broadsheet|insights/.test(r.url()))))) bad(r.status() + " " + r.url().replace(s.url, "")); });
  const look = async name => {
    where = name; await p.waitForTimeout(250);
    await p.screenshot({ path: `test-output/${who}-${name.replace(/\W+/g, "-").slice(0, 60)}${dark ? "-dark" : ""}.png` });
    const r = await p.evaluate(() => { const m = document.getElementById("main") || document.body, w = document.documentElement.clientWidth; return { wide: document.documentElement.scrollWidth > w || [...m.querySelectorAll("*")].some(e => e.getBoundingClientRect().right > w + 1 && !e.closest(".choices,.marks,.numbers,.scroll,.sr")), small: [...document.querySelectorAll("button,a,input:not([type=file]),select,summary")].filter(e => e.checkVisibility() && (e.getBoundingClientRect().height < 40 || e.getBoundingClientRect().width < 40) && !["checkbox", "radio"].includes(e.type)).map(e => (e.textContent || e.ariaLabel || e.type).slice(0, 30)), faint: (() => { // text below the 4.5 to 1 (3 to 1 when large) that people with weak sight need
        const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true }), rgb = v => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; }, lum = a => { const [r, g, b] = a.map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; }, out = new Set();
        for (const e of document.querySelectorAll("#app *")) { if (![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || !e.checkVisibility({ opacityProperty: true }) || e.closest(":disabled,.sr,option")) continue; const st = getComputedStyle(e); let b = null; for (let p = e; p; p = p.parentElement) { const v = rgb(getComputedStyle(p).backgroundColor); if (v[3] === 255) { b = v; break; } } b ||= [255, 255, 255]; const x = lum(rgb(st.color).slice(0, 3)), y = lum(b.slice(0, 3)), ratio = (Math.max(x, y) + .05) / (Math.min(x, y) + .05), big = parseFloat(st.fontSize) >= 24 || (parseFloat(st.fontSize) >= 18.6 && st.fontWeight >= 700); if (ratio < (big ? 3 : 4.5) - .01) out.add(e.textContent.trim().slice(0, 24) + " " + ratio.toFixed(1)); } return [...out]; })(), names: [...document.querySelectorAll("button,input,select,textarea")].filter(e => e.checkVisibility() && !(e.getAttribute("aria-label") || e.innerText?.trim() || e.labels?.length)).length, text: m.innerText.replace(/\s+/g, " ").slice(0, 420), title: document.querySelector("h1")?.textContent, bad: /undefined|NaN|\[object|null/.test(m.innerText) }; });
    if (r.wide) bad("wider than the screen"); if (r.small.length) bad("small targets: " + [...new Set(r.small)].join(" | ")); if (r.faint.length) bad("faint text: " + r.faint.join(" | ")); if (r.names) bad(r.names + " controls with no name"); if (r.bad) bad("broken words: " + r.text); seen.push(`${who} / ${name} [${r.title}] ${r.text}`);
  };
  await p.goto(s.url); await look("welcome");
  await p.getByRole("button", { name: /^sign in/i }).first().click(); await look("sign in");
  await p.getByLabel("Email").fill(s.people[who].email); await p.getByLabel("Password", { exact: true }).fill(PASSWORD); await p.locator("form button[type=submit]").click();
  await p.locator("nav button").first().waitFor(); await p.waitForTimeout(600);
  const root = async () => { await p.bringToFront(); for (let k = 0; k < 3 && await p.locator("dialog[open], .sheet").count(); k++) await p.keyboard.press("Escape"); /* closing one question can ask another */ if (!await p.locator("nav button").first().isVisible() && !await p.getByRole("button", { name: "Back", exact: true }).count()) await p.goto(s.url); await p.locator("#app").waitFor(); for (let k = 0; k < 6 && !await p.locator("nav button").first().isVisible(); k++) { await p.getByRole("button", { name: "Back", exact: true }).click(); await p.waitForTimeout(150); } };
  const tabs = p.locator("nav button"), n = await tabs.count();
  for (let i = 0; i < n; i++) {
    await root(); const tab = (await tabs.nth(i).innerText()).trim().split("\n").pop(); await tabs.nth(i).click(); await look(tab);
    const rows = await p.locator("#main button.row, #main button.shortcut").allInnerTexts();
    for (let j = 0; j < Math.min(rows.length, 9); j++) {
      const name = rows[j].split("\n")[0]; if (/website|\.pdf|sheet|Cell structure|CBT Hall|Unity College|^Study$|^My children$/i.test(name)) continue;
      try { await root(); await tabs.nth(i).click(); await p.waitForTimeout(120); const row = p.locator("#main button.row, #main button.shortcut").nth(j); if (!await row.count()) continue; await row.click(); await look(tab + "-" + name);
        const inner = await p.locator(".sheet").count() ? [] : await p.locator("#main button.row").allInnerTexts(); /* a sheet covers the rows */ if (inner.length && !/Biology|Notes/.test(name)) { const second = inner[0].split("\n")[0]; if (!/website|\.pdf|sheet|Cell structure/i.test(second)) { await p.locator("#main button.row").first().click(); await look(`${tab}-${name}-${second}`); } } }
      catch (e) { bad(name + " wouldn't open: " + e.message.split("\n")[0]); await p.goto(s.url); await p.locator("nav button").first().waitFor(); }
    }
  }
  await c.close();
}
await Promise.all(["student", "teacher", "owner", "bursar", "parent", "invigilator", "newcomer"].filter(w => !only.length || only.includes(w)).map(w => person(w).catch(e => faults.push(w + " stopped: " + e.message.slice(0, 400)))));
await browser.close(); await s.stop();
console.log(seen.join("\n")); console.log("\nFAULTS " + faults.length + "\n" + [...new Set(faults)].join("\n")); process.exit(faults.length ? 1 : 0);
