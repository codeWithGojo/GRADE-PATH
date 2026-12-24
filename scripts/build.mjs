// Explicit public-file allowlist keeps server code, tests, data and secrets off the site.
import { mkdir, copyFile, rm, readFile, writeFile } from 'node:fs/promises';
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const root = new URL('../', import.meta.url);
/* Another folder can be given: School Box packs its own copy of the site (school-box/scripts/copy-shared.js). */
const output = process.argv[2] ? pathToFileURL(resolve(process.argv[2]) + '/') : new URL('dist/', root);
// Windows can lock a file for a moment (antivirus, indexing), so try again before giving up.
await rm(output, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
await mkdir(new URL('vendor/fonts/', output), { recursive: true });
await mkdir(new URL('brand/', output), { recursive: true });
const files = ['index.html', 'tokens.css', 'styles.css', 'surfaces.css', 'learn.css', 'landing.css', 'surfaces.js', 'errors.js', 'pal-mascot.js', 'favicon.svg', 'favicon.ico', 'site.webmanifest', 'brand/app-icon.svg', 'brand/icon-192.png', 'brand/icon-512.png', 'brand/icon-maskable-512.png', 'brand/apple-touch-icon.png', 'routes.js', 'core.js', 'retention.js', 'quota.js', 'catalog.js', 'bank.js', 'bank-jamb.js', 'bank-content.js', 'qbank.js', 'frequency.js', 'cbt.js', 'cbt-ui.js', 'library-ui.js', 'practice-centre-core.js', 'practice-centre-ui.js', 'practice.css', 'notes-ui.js', 'notes.css', 'schools.js', 'schools-ui.js', 'platform-ui.js', 'parents-ui.js', 'workspace-kit.js', 'school-brand.js', 'school-parts.js', 'support-ui.js', 'programmes-ui.js', 'documents-ui.js','finder.js', 'plans-ui.js', 'exam-screen.js', 'student-ui.js', 'centre-ui.js', 'cbt.css', 'learn-core.js', 'learn-content.js', 'history-study.js', 'history-extra.js', 'history-peoples.js', 'history-modern.js', 'history-diagrams.js', 'formulas-more.js', 'languages-content.js', 'learn.js', 'landing.js', 'account-lifecycle-ui.js', 'app.js', 'grades.js', 'study.js', 'exams.js', 'ai-lab.js', 'ai-lab-ui.js', 'online.js', 'school.js', 'project-ideas.js', 'projects.js', 'appearance.js', 'experience.js', 'robots.txt', 'sitemap.xml', 'vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs', 'vendor/PDFJS-LICENSE.txt', 'vendor/fonts/fraunces.woff2', 'vendor/fonts/fraunces-italic.woff2', 'vendor/fonts/fraunces-OFL.txt', 'vendor/fonts/inter.woff', 'vendor/fonts/inter-OFL.txt'];
/* School Box online: the app a school's staff use, at /school. School Box for Windows has its own, so it doesn't pack this. */
const schoolFiles = ['school-app.css', 'school-app.js', 'school-start.js', 'school-admin-ui.js', 'academics-ui.js', 'insights-ui.js', 'finance-ui.js', 'accounting-ui.js', 'people-ui.js', 'approvals-ui.js', 'trends-ui.js', 'notices-ui.js', 'school-setup-ui.js', 'jamb-ui.js', 'sheets.js', 'import-ui.js', 'school-ops-ui.js'];
const demoFiles = ['demo.css', 'demo-data.js', 'demo.js'];
for (const file of files) await copyFile(new URL(file, root), new URL(file, output));
const digest = createHash("sha256");
for (const file of [...files, "sw.js"]) digest.update(await readFile(new URL(file, root)));
const worker = (await readFile(new URL("sw.js", root), "utf8")).replace("__BUILD__", digest.digest("hex").slice(0, 16));
await writeFile(new URL("sw.js", output), worker);

/* Published syllabus questions, one file per subject (unapproved questions never leave the repository). */
const { writePacks } = await import("./qbank/pack.mjs");
const { fileURLToPath } = await import("node:url");
const published = writePacks(fileURLToPath(new URL("qbank/", output)));
console.log(`Question bank: ${published} published questions.`);

/* Study notes, one file per subject. */
const { writeNotes } = await import("./notes.mjs");
console.log(`Study notes: ${writeNotes(fileURLToPath(new URL("notes/", output)))} topics.`);

/* One HTML file per page (dist/nigerian-history/index.html …) with its own title, description,
   canonical address and link preview, so each page can be found, shared and indexed on its own. */
const { createRequire } = await import("node:module");
const { routes, demos } = createRequire(import.meta.url)("../routes.js");
const site = "https://gradepath-theta.vercel.app";
const shell = await readFile(new URL("index.html", root), "utf8");
const escape = text => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
/* The demo dashboards are for the website only; School Box (which passes its own folder) has no use for them. */
const publicDemos = process.argv[2] ? [] : demos;
if (publicDemos.length) for (const file of demoFiles) await copyFile(new URL(file, root), new URL(file, output));
const demoShell = await readFile(new URL("demo.html", root), "utf8");
for (const route of [...routes, ...publicDemos]) {
  const url = site + route.path;
  const html = (publicDemos.includes(route) ? demoShell : shell)
    .replace(/<title>[^<]*<\/title>/, "<title>" + escape(route.title) + " | GradePath</title>")
    .replace(/(<meta name="description" content=")[^"]*(")/, "$1" + escape(route.description) + "$2")
    .replace(/(<link rel="canonical" href=")[^"]*(")/, "$1" + url + "$2")
    .replace(/(<meta property="og:title" content=")[^"]*(")/, "$1" + escape(route.title) + "$2")
    .replace(/(<meta property="og:description" content=")[^"]*(")/, "$1" + escape(route.description) + "$2")
    .replace(/(<meta property="og:url" content=")[^"]*(")/, "$1" + url + "$2");
  await mkdir(new URL("." + route.path + "/", output), { recursive: true });
  await writeFile(new URL("." + route.path + "/index.html", output), html);
}
if (!process.argv[2]) {
  for (const file of schoolFiles) await copyFile(new URL(file, root), new URL(file, output));
  await mkdir(new URL("school/", output), { recursive: true });
  await copyFile(new URL("school.html", root), new URL("school/index.html", output));
}
/* Page ids and addresses, for School Box's Study room. */
await writeFile(new URL("pages.json", output), JSON.stringify(routes.map(({ page, path }) => ({ page, path }))) + "\n");
const urls = ["/", ...routes.filter(route => !["account", "parents", "myschool", "exam"].includes(route.page)).map(route => route.path)];
await writeFile(new URL("sitemap.xml", output), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
  + urls.map(path => "  <url><loc>" + site + path + "</loc><changefreq>weekly</changefreq></url>").join("\n") + "\n</urlset>\n");
console.log(`GradePath: ${files.length + 1} public files and ${routes.length} pages built.`);
