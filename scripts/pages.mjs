/* What search engines and link previews read: each page's own head, robots.txt and sitemap.xml. The build (build.mjs) and the
   local server (server.mjs) both use this, so a page looks the same in both. Titles and descriptions live in routes.js. */
import Routes from "../routes.js";
import { SITE_URL } from "../server/site.mjs";

const { home, routes, demos } = Routes;
const MARK = /[ \t]*<!-- seo:[^>]*-->/;
const IMAGE = { url: SITE_URL + "/brand/og-image.png", width: 1200, height: 630, alt: "GradePath: free JAMB, WAEC, NECO and BECE practice and a CGPA calculator" };
const escape = text => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/* The page at an address, or null. */
export const pageAt = path => path === "/" || path === "/index.html" ? home : [...routes, ...demos].find(route => route.path === path) ?? null;
export const titleOf = route => route === home ? route.title : route.title + " | GradePath";

/* Only what the pages themselves say: no ratings, reviews or numbers of students. */
function structuredData(route) {
  const url = SITE_URL + route.path, organisation = { "@id": SITE_URL + "/#organization" }, website = { "@id": SITE_URL + "/#website" };
  const page = { "@type": "WebPage", "@id": url + "#webpage", url, name: titleOf(route), description: route.description, inLanguage: "en-NG", isPartOf: website, publisher: organisation };
  if (route !== home) return [page, { "@type": "BreadcrumbList", itemListElement: [
    { "@type": "ListItem", position: 1, name: "GradePath", item: SITE_URL + "/" }, { "@type": "ListItem", position: 2, name: route.title, item: url }
  ] }];
  return [
    { "@type": "Organization", ...organisation, name: "GradePath", url: SITE_URL + "/", slogan: "Smarter Academic Progress", logo: { "@type": "ImageObject", url: SITE_URL + "/brand/icon-512.png", width: 512, height: 512 } },
    { "@type": "WebSite", ...website, name: "GradePath", url: SITE_URL + "/", inLanguage: "en-NG", publisher: organisation },
    { ...page, about: { "@id": SITE_URL + "/#app" } },
    { "@type": "WebApplication", "@id": SITE_URL + "/#app", name: "GradePath student workspace", url: SITE_URL + "/", description: route.description, applicationCategory: "EducationalApplication", operatingSystem: "Any", browserRequirements: "Requires JavaScript", isAccessibleForFree: true, offers: { "@type": "Offer", price: "0", priceCurrency: "NGN" }, publisher: organisation }
  ];
}

export function headFor(route) {
  const title = escape(titleOf(route)), description = escape(route.description), url = SITE_URL + route.path;
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}">`,
    route.noindex ? '<meta name="robots" content="noindex">' : "",
    `<link rel="canonical" href="${url}">`,
    '<meta property="og:site_name" content="GradePath">',
    '<meta property="og:locale" content="en_NG">',
    '<meta property="og:type" content="website">',
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${IMAGE.url}">`,
    `<meta property="og:image:width" content="${IMAGE.width}">`,
    `<meta property="og:image:height" content="${IMAGE.height}">`,
    `<meta property="og:image:alt" content="${IMAGE.alt}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${title}">`,
    `<meta name="twitter:description" content="${description}">`,
    `<meta name="twitter:image" content="${IMAGE.url}">`,
    `<meta name="twitter:image:alt" content="${IMAGE.alt}">`,
    /* Data, not a script: the security policy has nothing to run. "<" is escaped so the text can't end the element. */
    route.noindex ? "" : `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": structuredData(route) }).replace(/</g, "\\u003c")}</script>`
  ].filter(Boolean).map(line => "  " + line).join("\n");
}

function swap(html, from, to) {
  if (!html.includes(from)) throw new Error("pages.mjs can't find " + from + " in the page.");
  return html.replace(from, () => to);
}

/* One page's HTML. index.html holds every page of the app, with the home page showing; an inner page's own file opens on that
   page, so it doesn't arrive showing the home page. app.js makes the same choice again once it runs.
   reading: the page's text from page-content.mjs, put at the end of its section. */
export function pageHtml(shell, route, reading = "") {
  if (!MARK.test(shell)) throw new Error("The page has no <!-- seo --> line.");
  let html = shell.replace(MARK, () => headFor(route));
  if (route === home || !route.page) return html;
  html = swap(html, '<div id="landing" class="landing">', '<div id="landing" class="landing" hidden>');
  html = swap(html, '<div class="shell" hidden>', '<div class="shell">');
  if (route.page !== "overview") {
    html = html.replace(/(<section class="page" id="overview"[^>]*)>/, "$1 hidden>");
    html = html.replace(new RegExp('(<section class="page[^"]*" id="' + route.page + '"[^>]*?) hidden>'), "$1>");
  }
  if (reading) {
    const start = html.search(new RegExp('<section class="page[^"]*" id="' + route.page + '"')), next = html.slice(start + 1).search(/<section class="page[ "]/);
    const end = html.lastIndexOf("</section>", next < 0 ? html.indexOf("</main>", start) : start + 1 + next);
    if (start < 0 || end < start) throw new Error("pages.mjs can't find the end of " + route.page + ".");
    html = html.slice(0, end) + reading + html.slice(end);
  }
  /* The home page's pictures aren't needed here until someone goes there. */
  return html.replace(/<img src="\/brand\/site\/[^>]*>/g, image => image.replace(' fetchpriority="high"', "").replace(/ loading="lazy"|(?=>$)/, ' loading="lazy"'));
}

export const publicPages = () => [home, ...routes.filter(route => !route.noindex)];

/* No lastmod: the pages carry no real "last changed" date. */
export const sitemapXml = () => '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
  + publicPages().map(route => "  <url><loc>" + SITE_URL + route.path + "</loc></url>").join("\n") + "\n</urlset>\n";

/* Pages marked noindex are not blocked here: a search engine has to open a page to see the mark. */
export const robotsTxt = () => "User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: " + SITE_URL + "/sitemap.xml\n";
