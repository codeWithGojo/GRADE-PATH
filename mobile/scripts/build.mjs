/* Builds the app's web files into www/. npm run build [-- --web]
   GRADEPATH_API  where the app finds GradePath (default: the live website). --web makes a copy that talks to whatever serves it, for testing in a browser. */
import { build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { notesFile, slugs } from "../../scripts/notes.mjs";
import { SITE_URL } from "../../server/site.mjs";

const at = path => fileURLToPath(new URL("../" + path, import.meta.url));
export const alias = Object.fromEntries(Object.entries({ practice: "practice-centre-core.js", bank: "bank.js", "bank-content": "bank-content.js", quota: "quota.js", core: "core.js" }).map(([name, file]) => ["@gradepath/" + name, at("../" + file)]));

/* fromWebsite: the APK on the website, which sells Plus and updates from the website. The browser copy stands in for it. */
export async function buildApp({ web = false, watch = false, fromWebsite = web || process.env.GRADEPATH_FROM_WEBSITE === "1" } = {}) {
  const service = (process.env.GRADEPATH_API || "https://gradepath-theta.vercel.app").replace(/\/+$/, "");
  /* A sign-in token must never travel in the clear. */
  if (!URL.canParse(service) || new URL(service).protocol !== "https:" || new URL(service).origin !== service) throw new Error("GRADEPATH_API must be an https:// address with nothing after the name.");
  const { version } = JSON.parse(await readFile(at("package.json"), "utf8")), out = at("www");
  await rm(out, { recursive: true, force: true }); await mkdir(out + "/notes", { recursive: true });
  const result = await build({
    entryPoints: { app: at("src/main.ts") }, outdir: out, bundle: true, format: "esm", target: ["chrome90", "safari15.4"], minify: !watch, sourcemap: web, metafile: true, logLevel: "warning", alias,
    loader: { ".woff": "file", ".woff2": "file", ".svg": "dataurl" }, assetNames: "fonts/[name]",
    define: { __API__: JSON.stringify(web ? "" : service), __SITE__: JSON.stringify(SITE_URL), __VERSION__: JSON.stringify(version), __IOS_STORE__: JSON.stringify(process.env.GRADEPATH_IOS_STORE || ""), __FROM_WEBSITE__: JSON.stringify(fromWebsite) }
  });
  await cp(at("src/index.html"), out + "/index.html");
  for (const name of ["index", ...slugs()]) await writeFile(`${out}/notes/${name}.json`, JSON.stringify(notesFile(name)));
  return Object.fromEntries(Object.entries(result.metafile.outputs).filter(([name]) => /\.(js|css)$/.test(name)).map(([name, o]) => [name.replace(/^.*www\//, ""), o.bytes]));
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const web = process.argv.includes("--web"), sizes = await buildApp({ web }); console.log((web ? "Browser copy" : "App") + " built in www/: " + Object.entries(sizes).map(([n, b]) => `${n} ${Math.round(b / 1000)} KB`).join(", ")); }
