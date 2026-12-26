/* Icons, splash and store pictures, all drawn from GradePath's one logo drawing (scripts/brand.mjs), plus the iPhone version number. npm run assets
   Android's are vectors, so they stay sharp on any phone and add almost nothing to the download. */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { COLOURS, FILES, MARK } from "../../scripts/brand.mjs";
import { openBrowser } from "./browser.mjs";
const at = p => fileURLToPath(new URL("../" + p, import.meta.url)), res = at("android/app/src/main/res/drawable/"), { navy, amber, white } = COLOURS;
/* The symbol sits on a 64 grid. scale 0.8 on Android's 108 canvas keeps it inside the part no phone cuts away. */
const vector = (size, scale, ink, light) => { const move = +(size / 2 - 32 * scale).toFixed(2), dp = size === 24 ? 24 : 108; return `<?xml version="1.0" encoding="utf-8"?>
<!-- Made by scripts/assets.mjs. Change scripts/brand.mjs instead. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="${dp}dp" android:height="${dp}dp" android:viewportWidth="${size}" android:viewportHeight="${size}">
    <group android:translateX="${move}" android:translateY="${move}" android:scaleX="${scale}" android:scaleY="${scale}">
        <path android:fillColor="${ink}" android:pathData="${MARK.body}" />
        <path android:fillColor="${light}" android:pathData="${MARK.lights}" />
    </group>
</vector>
`; };
await mkdir(res, { recursive: true });
await writeFile(res + "ic_launcher_foreground.xml", vector(108, 0.8, white, amber));
await writeFile(res + "ic_launcher_mono.xml", vector(108, 0.8, white, white));
await writeFile(res + "ic_stat_gradepath.xml", vector(24, 0.375, white, white));

const symbol = FILES["brand/symbol-dark.svg"], logo = FILES["brand/logo-dark.svg"], browser = await openBrowser();
const draw = async (file, width, height, inside) => { const p = await browser.newPage({ viewport: { width, height } }); await p.setContent(`<body style="margin:0;background:${navy};height:100vh;display:grid;place-items:center">${inside}`); await p.screenshot({ path: at(file) }); await p.close(); };
const icons = "ios/App/App/Assets.xcassets/";
await draw(icons + "AppIcon.appiconset/AppIcon-512@2x.png", 1024, 1024, symbol.replace("<svg", '<svg style="width:66%"'));
for (const n of ["", "-1", "-2"]) await draw(`${icons}Splash.imageset/splash-2732x2732${n}.png`, 2732, 2732, symbol.replace("<svg", '<svg style="width:420px"'));
await mkdir(at("store"), { recursive: true });
await draw("store/play-icon-512.png", 512, 512, symbol.replace("<svg", '<svg style="width:66%"'));
await draw("store/play-feature-1024x500.png", 1024, 500, `<div style="text-align:center;font:500 34px Georgia,serif;color:#fff">${logo.replace("<svg", '<svg style="width:560px"')}<div style="margin-top:34px">School and study, in your pocket.</div></div>`);
await browser.close();

const project = at("ios/App/App.xcodeproj/project.pbxproj"), { version } = JSON.parse(await readFile(at("package.json"), "utf8")), [a, b, c] = version.split(".").map(Number);
await writeFile(project, (await readFile(project, "utf8")).replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`).replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${a * 10000 + b * 100 + c};`));
console.log("Icons, splash, store pictures and the iPhone version are up to date.");
