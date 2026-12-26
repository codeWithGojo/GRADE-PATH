// Checks the School Box theme colours against WCAG AA in both themes: node scripts/check-contrast.mjs
import { readFileSync } from "node:fs";
const css = readFileSync(new URL("../school-box/public/theme.css", import.meta.url), "utf8");
const read = block => Object.fromEntries([...block.matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map(m => [m[1], m[2]]));
const [head, rest] = css.split(':root[data-theme="dark"] {');
const light = read(head), dark = { ...light, ...read(rest.split("\n}")[0]) };
const lum = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
export const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + .05) / (lo + .05); };
const text = [["ink", "bg"], ["ink", "surface"], ["ink-2", "surface-2"], ["muted", "surface"], ["muted", "surface-2"], ["muted", "bg"], ["on-solid", "solid"], ["on-solid", "solid-hover"], ["good", "good-soft"], ["warn", "warn-soft"], ["bad", "bad-soft"], ["bad", "surface"], ["info", "surface"], ["ink", "warn-soft"], ["ink", "info-soft"]];
const parts = [["line-strong", "surface"], ["focus", "bg"], ["focus", "surface"], ["chart", "surface"], ["brand", "surface"]];
/* The navy parts are the same words on their own surfaces, in either theme (.night). */
const [, nightText] = css.split('.night, :root[data-theme="dark"] .night {'), night = { ...light, ...read(nightText.split("\n}")[0]) };
night.brand = night.solid = night.light; night["solid-hover"] = "#ffcb68";
const nightDark = { ...night, ...read(css.split(':root[data-theme="dark"] .night { --bg')[1].split("}")[0]), };
let bad = 0;
for (const [name, theme] of [["light", light], ["dark", dark], ["navy", night], ["navy, dark", nightDark]]) for (const [pairs, need] of [[text, 4.5], [parts, 3]]) for (const [a, b] of pairs) {
  const value = ratio(theme[a], theme[b]);
  if (value < need) { bad++; console.error(`${name}: ${a} on ${b} is ${value.toFixed(2)}, needs ${need}`); }
}
console.log(bad ? bad + " failed" : "All " + 4 * (text.length + parts.length) + " colour pairs pass AA.");
process.exitCode = bad ? 1 : 0;
