/* Puts walk pictures side by side. node scripts/sheet.mjs out.png a b c */
import { openBrowser } from "./browser.mjs"; import { readFile } from "node:fs/promises";
const [out, ...names] = process.argv.slice(2), b = await openBrowser(), p = await b.newPage({ viewport: { width: 1700, height: 1200 } });
const cells = await Promise.all(names.map(async n => `<img style="width:275px;margin:3px" src="data:image/png;base64,${await readFile(`test-output/${n}.png`, "base64").catch(() => "")}" alt="${n}">`));
await p.setContent(`<body style="margin:0;background:#888">${cells.join("")}`); await p.screenshot({ path: `test-output/${out}`, fullPage: true }); await b.close();
