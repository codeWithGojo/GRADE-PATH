/* Joins a page's scripts and stylesheets into a few files, so a slow connection isn't asked for one file after another.
   The page says which: every deferred script after <!-- bundle: name --> and before <!-- /bundle --> goes into name.js,
   and every stylesheet into name.css. "high" asks for it first; "later" leaves only its address on the page. Sources stay separate files; the build and the local server both join them here. */
const BLOCK = /[ \t]*<!-- bundle: ([a-z-]+)(?: (high|later))? -->\r?\n([\s\S]*?)<!-- \/bundle -->/g;
const SCRIPT = /<script src="\/?([\w.-]+\.js)" defer><\/script>/g, STYLE = /<link rel="stylesheet" href="\/?([\w.-]+\.css)">/g;

/* → { html, bundles: Map(file name → source file names) } */
export function bundlePage(html) {
  const bundles = new Map();
  const joined = html.replace(BLOCK, (_, name, priority, inside) => {
    const scripts = [...inside.matchAll(SCRIPT)].map(match => match[1]), styles = [...inside.matchAll(STYLE)].map(match => match[1]);
    const left = inside.replace(SCRIPT, "").replace(STYLE, "").trim();
    if (left || Boolean(scripts.length) === Boolean(styles.length)) throw new Error("The " + name + " bundle must hold only deferred scripts or only stylesheets.");
    const file = name + (scripts.length ? ".js" : ".css");
    if (bundles.has(file)) throw new Error(file + " is listed twice.");
    bundles.set(file, scripts.length ? scripts : styles);
    if (priority === "later") return '  <meta name="' + name + '" content="/' + file + '">'; // app.js fetches it
    return scripts.length ? '  <script src="/' + file + '" defer' + (priority ? ' fetchpriority="' + priority + '"' : "") + "></script>"
      : '  <link rel="stylesheet" href="/' + file + '">';
  });
  return { html: joined, bundles };
}

/* Separate scripts fail separately. Joined ones must too, so an error in one is reported and the next still runs. */
export function joinSources(file, sources) {
  return sources.map(([name, text]) => {
    const plain = text.replace(/^\uFEFF/, "");
    return file.endsWith(".css") ? "/* " + name + " */\n" + plain + "\n"
      : "/* " + name + " */\ntry {\n" + plain + "\n} catch (error) { setTimeout(() => { throw error; }); }\n";
  }).join("");
}

/* The service worker keeps the joined files, not the parts. */
export function bundleWorker(worker, bundles) {
  const parts = new Set([...bundles.values()].flat());
  return worker.replace(/const assets = \[([\s\S]*?)\];/, (_, list) => {
    const kept = [...list.matchAll(/"([^"]+)"/g)].map(match => match[1]).filter(path => !parts.has(path.slice(1)));
    return "const assets = " + JSON.stringify([...kept, ...[...bundles.keys()].map(file => "/" + file)]) + ";";
  });
}
