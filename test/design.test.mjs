// The design rules every page shares (docs/DESIGN.md). One scale for space, corners, weight and text, so screens can't drift apart again.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const FILES = ["styles", "feedback", "404", "surfaces", "learn", "landing", "cbt", "practice", "notes", "waec", "demo", "school-app"];
const css = name => readFileSync(new URL("../" + name + ".css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const each = (pattern, check) => { const wrong = []; for (const f of FILES) for (const m of css(f).matchAll(pattern)) { const bad = check(m[1]); if (bad) wrong.push(f + ".css: " + m[0].trim() + " (" + bad + ")"); } assert.deepEqual(wrong, []); };

test("space comes from one scale: 4, 8, 12, 16, 24, 32, 48, 64, 96", () => each(/(?<![\w-])(?:gap|row-gap|column-gap|margin(?:-\w+)*|padding(?:-\w+)*):\s*([^;}]+)/g, value => value.includes("calc") ? "" : [...value.matchAll(/(?<![\w.-])(\d*\.?\d+)px/g)].map(m => Number(m[1])).filter(n => n > 2 && n < 100 && ![4, 8, 12, 16, 24, 32, 48, 64, 96].includes(n)).join()));
test("corners come from one family: 2, 4, 8, 12, 16 or fully round", () => each(/border(?:-\w+)*-radius:\s*([^;}]+)/g, value => [...value.matchAll(/(\d+)px/g)].map(m => Number(m[1])).filter(n => ![0, 2, 4, 8, 12, 16].includes(n)).join()));
test("text has three weights: 400, 500 and 600", () => each(/font(?:-weight)?:\s*(?:italic\s+)?(\d{3})\b/g, value => ["400", "500", "600"].includes(value) ? "" : value));
test("small text and body text use the shared sizes", () => each(/font-size:\s*(\d*\.?\d+)rem\b/g, value => Number(value) > 1.7 || [1, 1.125, 1.25, 1.5].includes(Number(value)) ? "" : value));

/* WCAG contrast of the tokens people read, in every theme. */
const light = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
function theme(...blocks) {
  const all = {}; for (const text of blocks) for (const m of text.matchAll(/--([\w-]+):\s*([^;]+);/g)) all[m[1]] = m[2].trim();
  const value = name => { let v = all[name]; for (let i = 0; i < 5 && /^var\(/.test(v); i++) v = all[v.slice(6, -1)]; return v.length === 4 ? "#" + [...v.slice(1)].map(c => c + c).join("") : v; };
  return value;
}
test("text is easy to read: at least 4.5 to 1 in light and dark, on the study site and in School Box", () => {
  const tokens = css("tokens"), box = css("school-app"), part = (text, selector) => text.split(selector + " {")[1].split("}")[0], root = part(tokens, "\n:root"), dark = part(tokens, ':root[data-theme="dark"]'), second = part(tokens, ':root[data-mode="secondary"]'), both = part(tokens, ':root[data-theme="dark"][data-mode="secondary"]');
  const boxLight = part(box, ":root, :root[data-mode]"), boxDark = part(box, ':root[data-theme="dark"], :root[data-theme="dark"][data-mode]');
  for (const [name, value] of Object.entries({ light: theme(root), "secondary light": theme(root, second), dark: theme(root, dark), "secondary dark": theme(root, dark, both), "School Box light": theme(root, boxLight), "School Box dark": theme(root, dark, boxDark) }))
    for (const [text, on] of [["ink", "bg"], ["ink", "surface"], ["muted", "bg"], ["muted", "surface"], ["muted", "surface-2"], ["accent-ink", "surface"], ["accent-ink", "accent-soft"], ["on-accent", "accent"], ["bad", "surface"], ["good", "surface"], ["warn", "surface"]]) {
      const got = contrast(value(text), value(on)); assert.ok(got >= 4.5, `${name}: ${text} on ${on} is ${got.toFixed(2)} to 1`);
    }
});
