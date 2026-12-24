// Accessibility checks for the browser scripts, using axe-core (not a dependency: npm install --no-save axe-core, or AXE=path/to/axe.min.js).
// With AXE set, every screen a script photographs is also checked against WCAG 2.2 A and AA. AXE_OUT keeps what was found.
import { appendFileSync, readFileSync } from "node:fs";
const source = process.env.AXE ? readFileSync(process.env.AXE, "utf8") : "", seen = new Set();
export async function audit(page, name, problems) {
  if (!source) return;
  await page.evaluate(source + ";0");
  const found = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"], resultTypes: ["violations"] })).violations
    .map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map(n => n.target.join(" ") + " :: " + n.html.slice(0, 160) + " :: " + (n.any[0]?.message || n.all[0]?.message || n.none[0]?.message || "").slice(0, 200)) })));
  for (const v of found) {
    if (process.env.AXE_OUT) appendFileSync(process.env.AXE_OUT, JSON.stringify({ page: name, ...v }) + "\n");
    const key = v.id + v.nodes[0].replace(/\d+/g, ""); if (seen.has(key)) continue; seen.add(key); problems.push(name + ": " + v.help + " (" + v.nodes.length + "): " + v.nodes[0]);
  }
}
