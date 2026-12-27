// Builds every GradePath logo file from one drawing: node scripts/brand.mjs
// SVGs need nothing. PNG and ICO files need Playwright (falls back to School Box's copy); pass --svg to skip them, or --share for the link preview picture alone.
// The wordmark is Inter SemiBold (SIL Open Font License), hand-spaced and stored as outlines, so no font is needed to show it.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
const root = new URL("../", import.meta.url), at = path => new URL(path, root);

export const COLOURS = { navy: "#14243A", amber: "#F2B544", white: "#F8F7F3", slate: "#667085" };
const { navy, amber, white } = COLOURS;

/* ---------- the symbol, on a 64 grid ----------
   One road of constant width forms the G. It is also the front of a bus: windscreen above the crossbar, lights below, wheels
   under the body. The gap between the wheels widens towards you, like a road. */
const n = value => +value.toFixed(2);
function body({ stroke: w, base: B, bar, end, inner, taper }) {
  const r = 14, q = n(r - w + 0.3);
  return `M58 ${end}V18A14 14 0 0 0 44 4H20A14 14 0 0 0 6 18V${B - 12}A12 12 0 0 0 11 ${n(B - 2.27)}V57.5A2.5 2.5 0 0 0 13.5 60H18.7A2.5 2.5 0 0 0 21.1 58.3L${n(21.1 + taper)} ${B}`
    + `H${n(42.9 - taper)}L42.9 58.3A2.5 2.5 0 0 0 45.3 60H50.5A2.5 2.5 0 0 0 53 57.5V${n(B - 2.27)}A12 12 0 0 0 58 ${B - 12}V${bar + 2.5}A2.5 2.5 0 0 0 55.5 ${bar}H${inner}V${bar + w}H${58 - w}`
    + `V${n(B - w - q)}A${q} ${q} 0 0 1 ${n(58 - w - q)} ${B - w}H${n(6 + w + q)}A${q} ${q} 0 0 1 ${6 + w} ${n(B - w - q)}V${n(4 + w + q)}A${q} ${q} 0 0 1 ${n(6 + w + q)} ${4 + w}H${n(58 - w - q)}A${q} ${q} 0 0 1 ${58 - w} ${n(4 + w + q)}V${end}Z`;
}
/* A pair of lights, mirrored about the centre line. */
const lights = (x, y, w, h) => [x, 64 - x - w].map(left => `M${n(left + h / 2)} ${y}h${n(w - h)}a${h / 2} ${h / 2} 0 0 1 0 ${h}h${n(h - w)}a${h / 2} ${h / 2} 0 0 1 0-${h}z`).join("");
export const MARK = { body: body({ stroke: 8, base: 54, bar: 24, end: 17.8, inner: 32, taper: 2 }), lights: lights(17.4, 35.8, 10.2, 5.6) };
/* Redrawn for 16 to 32 px: a shallower wheel gap and larger lights, so they don't blur away. */
export const SMALL = { body: body({ stroke: 8, base: 55, bar: 23, end: 16.5, inner: 33, taper: 1.2 }), lights: lights(16, 34.5, 13, 8) };

const WORD = "M37.65 1.17Q27.49 1.17 19.73-3.54Q11.96-8.25 7.62-16.70Q3.27-25.15 3.27-36.33Q3.27-47.85 7.71-56.30Q12.16-64.75 19.92-69.34Q27.69-73.93 37.50-73.93Q43.65-73.93 49.12-72.09Q54.59-70.26 58.81-66.87Q63.04-63.48 65.77-58.84Q68.51-54.20 69.24-48.49L54.83-48.49Q54.20-51.37 52.73-53.74Q51.27-56.10 49.07-57.81Q46.88-59.52 44.07-60.45Q41.26-61.38 37.89-61.38Q31.59-61.38 27.03-58.28Q22.46-55.18 20-49.58Q17.53-43.99 17.53-36.33Q17.53-28.71 20.02-23.12Q22.51-17.53 27.10-14.45Q31.69-11.38 37.99-11.38Q43.26-11.38 47.27-13.45Q51.27-15.53 53.54-19.19Q55.81-22.85 55.81-27.69L59.28-27.44L39.55-27.44L39.55-38.38L69.73-38.38L69.73-29.30Q69.73-20.31 65.60-13.45Q61.47-6.59 54.25-2.71Q47.02 1.17 37.65 1.17M90.29 0L76.71 0L76.71-51.56L89.80-51.56L89.80-42.82L89.94-42.82Q91.36-47.41 94.39-49.68Q97.41-51.95 102.49-51.95Q103.76-51.95 104.79-51.90Q105.81-51.86 106.64-51.81L106.64-40.09Q105.91-40.19 104.18-40.28Q102.44-40.38 100.64-40.38Q97.66-40.38 95.31-39.06Q92.97-37.74 91.63-35.08Q90.29-32.42 90.29-28.47M126.70 0.83Q121.58 0.83 117.57-0.88Q113.57-2.59 111.25-6.03Q108.93-9.47 108.93-14.55Q108.93-18.95 110.57-21.85Q112.20-24.76 115.01-26.51Q117.82-28.27 121.45-29.17Q125.09-30.08 129.14-30.47Q133.88-30.96 136.69-31.37Q139.50-31.79 140.69-32.62Q141.89-33.45 141.89-35.16L141.89-35.50Q141.89-37.55 140.84-39.09Q139.79-40.62 137.79-41.50Q135.79-42.38 133.10-42.38Q130.27-42.38 128.17-41.50Q126.07-40.62 124.82-39.01Q123.58-37.40 123.38-35.35L110.49-35.35Q110.83-40.62 113.62-44.48Q116.40-48.34 121.43-50.49Q126.46-52.64 133.44-52.64Q138.57-52.64 142.67-51.42Q146.77-50.20 149.56-47.90Q152.34-45.61 153.83-42.36Q155.32-39.11 155.32-35.06L155.32 0L142.04 0L142.04-7.28L141.84-7.28Q140.52-4.88 138.52-3.03Q136.52-1.17 133.64-0.17Q130.76 0.83 126.70 0.83M130.32-8.79Q133.98-8.79 136.62-10.13Q139.25-11.47 140.62-13.77Q141.99-16.06 141.99-18.95L141.99-24.32Q141.40-23.93 140.30-23.61Q139.20-23.29 137.79-23Q136.37-22.71 134.69-22.41Q133-22.12 131.20-21.87Q128.66-21.48 126.58-20.65Q124.51-19.82 123.24-18.41Q121.97-16.99 121.97-14.89Q121.97-12.94 122.99-11.60Q124.02-10.25 125.90-9.52Q127.78-8.79 130.32-8.79M183.69 1.07Q176.95 1.07 171.92-2.29Q166.89-5.66 164.11-11.72Q161.32-17.77 161.32-25.83Q161.32-33.74 164.15-39.79Q166.99-45.85 171.99-49.24Q177-52.64 183.59-52.64Q186.96-52.64 189.81-51.73Q192.67-50.83 194.96-49Q197.26-47.17 198.92-44.34L198.97-44.34L198.97-72.75L212.54-72.75L212.54 0L199.16 0L199.16-7.91L199.12-7.91Q197.60-4.88 195.28-2.91Q192.96-0.93 190.03 0.07Q187.10 1.07 183.69 1.07M187.10-10.06Q190.91-10.06 193.72-12.01Q196.53-13.96 198.09-17.50Q199.65-21.04 199.65-25.83Q199.65-30.62 198.09-34.13Q196.53-37.65 193.70-39.60Q190.86-41.55 187.10-41.55Q183.44-41.55 180.76-39.72Q178.07-37.89 176.56-34.40Q175.04-30.91 175.04-25.83Q175.04-20.80 176.53-17.29Q178.02-13.77 180.73-11.91Q183.44-10.06 187.10-10.06M244.03 1.17Q236.27 1.17 230.51-2.29Q224.75-5.76 221.60-11.84Q218.45-17.92 218.45-25.73Q218.45-33.59 221.67-39.70Q224.89-45.80 230.56-49.27Q236.22-52.73 243.55-52.73Q249.21-52.73 253.82-50.81Q258.44-48.88 261.76-45.29Q265.08-41.70 266.86-36.79Q268.64-31.88 268.64-25.98L268.64-22.31L223.53-22.31L223.53-31.25L262.05-31.25L255.95-29.05Q255.95-33.11 254.43-36.06Q252.92-39.01 250.24-40.62Q247.55-42.24 243.79-42.24Q240.13-42.24 237.42-40.62Q234.71-39.01 233.22-36.06Q231.73-33.11 231.73-29L231.73-23.10Q231.73-18.95 233.19-15.80Q234.66-12.65 237.52-10.91Q240.37-9.18 244.43-9.18Q247.31-9.18 249.58-10.03Q251.85-10.89 253.38-12.45Q254.92-14.01 255.61-16.11L268.11-16.11Q267.13-11.04 263.76-7.15Q260.39-3.27 255.31-1.05Q250.24 1.17 244.03 1.17M290.05 0L275.84 0L275.84-72.75L304.16-72.75Q312.32-72.75 318.23-69.87Q324.13-66.99 327.36-61.69Q330.58-56.40 330.58-49.12Q330.58-41.89 327.33-36.57Q324.08-31.25 318.10-28.37Q312.12-25.49 303.97-25.49L283.65-25.49L283.65-37.45L303.33-37.45Q307.48-37.45 310.44-38.87Q313.39-40.28 315.03-42.92Q316.66-45.56 316.66-49.12Q316.66-52.73 315.03-55.35Q313.39-57.96 310.41-59.37Q307.43-60.79 303.33-60.79L290.05-60.79M350.46 0.83Q345.34 0.83 341.33-0.88Q337.33-2.59 335.01-6.03Q332.69-9.47 332.69-14.55Q332.69-18.95 334.33-21.85Q335.96-24.76 338.77-26.51Q341.58-28.27 345.22-29.17Q348.85-30.08 352.91-30.47Q357.64-30.96 360.45-31.37Q363.26-31.79 364.45-32.62Q365.65-33.45 365.65-35.16L365.65-35.50Q365.65-37.55 364.60-39.09Q363.55-40.62 361.55-41.50Q359.55-42.38 356.86-42.38Q354.03-42.38 351.93-41.50Q349.83-40.62 348.58-39.01Q347.34-37.40 347.14-35.35L334.25-35.35Q334.60-40.62 337.38-44.48Q340.16-48.34 345.19-50.49Q350.22-52.64 357.20-52.64Q362.33-52.64 366.43-51.42Q370.53-50.20 373.32-47.90Q376.10-45.61 377.59-42.36Q379.08-39.11 379.08-35.06L379.08 0L365.80 0L365.80-7.28L365.60-7.28Q364.28-4.88 362.28-3.03Q360.28-1.17 357.40-0.17Q354.52 0.83 350.46 0.83M354.08-8.79Q357.74-8.79 360.38-10.13Q363.01-11.47 364.38-13.77Q365.75-16.06 365.75-18.95L365.75-24.32Q365.16-23.93 364.06-23.61Q362.96-23.29 361.55-23Q360.13-22.71 358.45-22.41Q356.76-22.12 354.96-21.87Q352.42-21.48 350.34-20.65Q348.27-19.82 347-18.41Q345.73-16.99 345.73-14.89Q345.73-12.94 346.75-11.60Q347.78-10.25 349.66-9.52Q351.54-8.79 354.08-8.79M382.53-51.56L415.59-51.56L415.59-40.82L382.53-40.82L382.53-51.56M391.52-13.43L391.52-65.62L405.09-65.62L405.09-15.48Q405.09-12.79 406.17-11.77Q407.24-10.74 410.22-10.74Q411.39-10.74 413.03-10.74Q414.66-10.74 415.59-10.74L415.59 0Q414.27 0 412.05 0Q409.83 0 407.63 0Q399.28 0 395.40-3.25Q391.52-6.49 391.52-13.43M434.39-28.86L434.39 0L420.81 0L420.81-72.75L434.39-72.75L434.39-38.28L431.75-38.28Q434.24-45.12 438.76-48.88Q443.27-52.64 450.16-52.64Q455.67-52.64 459.73-50.27Q463.78-47.90 466.07-43.38Q468.37-38.87 468.37-32.28L468.37 0L454.80 0L454.80-29.93Q454.80-35.25 452.23-38.04Q449.67-40.82 444.98-40.82Q441.91-40.82 439.51-39.58Q437.12-38.33 435.75-35.69Q434.39-33.06 434.39-28.86";
const WORD_AT = "translate(69 48.6) scale(.46)", WIDTH = 278.6;

const mark = (ink, light, shape = MARK) => `<path fill="${ink}" d="${shape.body}"/><path fill="${light}" d="${shape.lights}"/>`;
const svg = (viewBox, inside, title = "GradePath") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" role="img" aria-label="${title}"><title>${title}</title>${inside}</svg>\n`;
const symbolBox = "4 4 56 56", logoBox = `6 4 ${WIDTH} 56`;
const logo = (ink, light) => mark(ink, light) + `<path fill="${ink}" transform="${WORD_AT}" d="${WORD}"/>`;
/* tile: size of the symbol inside the 64 px tile; radius 0 for icons the phone cuts to shape itself. */
const tile = (scale, radius, shape = MARK) => `<rect width="64" height="64" rx="${radius}" fill="${navy}"/><g transform="translate(${n(32 - 32 * scale)} ${n(32 - 32 * scale)}) scale(${scale})">${mark(white, amber, shape)}</g>`;

export const FILES = {
  "brand/logo-light.svg": svg(logoBox, logo(navy, amber)),
  "brand/logo-dark.svg": svg(logoBox, logo(white, amber)),
  "brand/logo-mono-dark.svg": svg(logoBox, logo(navy, navy)),
  "brand/logo-mono-light.svg": svg(logoBox, logo(white, white)),
  "brand/symbol-light.svg": svg(symbolBox, mark(navy, amber)),
  "brand/symbol-dark.svg": svg(symbolBox, mark(white, amber)),
  "brand/app-icon.svg": svg("0 0 64 64", tile(0.66, 15)),
  "favicon.svg": svg("0 0 64 64", tile(0.8, 14, SMALL)),
  "school-box/public/favicon.svg": svg("0 0 64 64", tile(0.8, 14, SMALL))
};

/* Pages carry the logo inline, so it takes the text colour of the theme it sits in. */
const inline = { "gp-logo": [logoBox, logo("currentColor", amber)], "gp-mark": [symbolBox, mark("currentColor", amber)] };
const PAGES = ["index.html", "demo.html", "school-box/public/index.html", "school-box/public/admin.html", "school-box/desktop/panel.html", "school-box/desktop/splash.html"];
export const place = html => html.replace(/<svg class="(gp-logo|gp-mark)"[^>]*>[\s\S]*?<\/svg>/g, (_, name) => `<svg class="${name}" viewBox="${inline[name][0]}" aria-hidden="true">${inline[name][1]}</svg>`);

/* An .ico is a short directory followed by whole PNG files. */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, png }, i) => { const o = 6 + 16 * i; head[o] = head[o + 1] = size % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(png.length, o + 8); head.writeUInt32LE(offset, o + 12); offset += png.length; });
  return Buffer.concat([head, ...images.map(image => image.png)]);
}

async function openBrowser() {
  const require = createRequire(import.meta.url);
  let playwright; try { playwright = require("playwright"); } catch { playwright = createRequire(at("school-box/package.json"))("playwright"); }
  return playwright.chromium.launch();
}

/* The picture shown when someone shares a GradePath link, 1200 by 630. Its words are the home page's own. */
async function shareImage(browser) {
  const font = async (name, file, type) => `@font-face{font-family:${name};src:url(data:font/${type};base64,${(await readFile(at("vendor/fonts/" + file))).toString("base64")})}`;
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(`<style>${await font("Fraunces", "fraunces.woff2", "woff2")}${await font("Inter", "inter.woff", "woff")}
    body{margin:0;box-sizing:border-box;width:1200px;height:630px;padding:76px 84px;background:${navy};color:${white};display:flex;flex-direction:column;justify-content:space-between}
    svg{width:360px;display:block} h1{margin:0;font:600 92px/1.04 Fraunces,serif;letter-spacing:-.025em} em{font-style:normal;color:${amber}} p{margin:0;font:400 33px/1.4 Inter,sans-serif}</style>
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="${logoBox}">${logo(white, amber)}</svg><h1>Pass the exam.<br><em>Know your grade.</em></h1><p>Free JAMB, WAEC, NECO and BECE practice, and a CGPA calculator</p>`);
  await page.evaluate(() => document.fonts.ready);
  await writeFile(at("brand/og-image.png"), await page.screenshot());
}

async function pictures() {
  const browser = await openBrowser(), page = await browser.newPage();
  const draw = async (size, inside) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0"><svg style="display:block" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">${inside}</svg>`);
    return page.screenshot({ omitBackground: true });
  };
  const icon = async size => ({ size, png: await draw(size, size <= 32 ? tile(0.8, 14, SMALL) : tile(0.66, 15)) });
  await writeFile(at("brand/icon-192.png"), await draw(192, tile(0.66, 15)));
  await writeFile(at("brand/icon-512.png"), await draw(512, tile(0.66, 15)));
  await writeFile(at("brand/icon-maskable-512.png"), await draw(512, tile(0.54, 0)));
  await writeFile(at("brand/apple-touch-icon.png"), await draw(180, tile(0.62, 0)));
  await writeFile(at("favicon.ico"), ico([await icon(16), await icon(32), await icon(48)]));
  await mkdir(at("school-box/build/"), { recursive: true });
  const sizes = []; for (const size of [16, 24, 32, 48, 64, 128, 256]) sizes.push(await icon(size));
  await writeFile(at("school-box/build/icon.ico"), ico(sizes));
  await shareImage(browser);
  await browser.close();
}

if (process.argv[1] && import.meta.url.endsWith("/" + process.argv[1].replaceAll("\\", "/").split("/").pop())) {
  if (process.argv.includes("--share")) { const browser = await openBrowser(); await shareImage(browser); await browser.close(); console.log("Share picture written."); process.exit(0); }
  await mkdir(at("brand/"), { recursive: true });
  for (const [path, text] of Object.entries(FILES)) await writeFile(at(path), text);
  for (const path of PAGES) { const html = await readFile(at(path), "utf8"), next = place(html); if (next !== html) await writeFile(at(path), next); }
  if (!process.argv.includes("--svg")) await pictures();
  console.log("Brand files written.");
}
