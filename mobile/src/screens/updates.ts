/* Updates: the version on this phone, the newest one, what changed, and getting it. */
import { live, me, type View } from "../app.ts";
import { apkLink, older } from "../links.ts";
import * as phone from "../native.ts";
import type { Apps } from "../types.ts";
import { button, card, h, note, section, small, stat, stats } from "../ui.ts";
import News from "../../whats-new.json";

const changes = (lines: string[] = []) => lines.length ? h("ul", {}, lines.map(t => h("li", {}, t))) : null;
const mine = () => { const own = changes((News as Record<string, string[]>)[__VERSION__]); return own ? section("What's new in " + __VERSION__, card(own)) : null; };
const some = (list: (Node | null)[]) => list.filter(n => n !== null);
const size = (bytes: number) => (bytes / 1_000_000).toFixed(1) + " MB";
export const updateWaiting = () => older(__VERSION__, me.status?.mobileApp?.latest);

/* The website's copy: the APK comes straight from GradePath's release on GitHub. Android checks it was signed with the same key before replacing the app. */
function fromWebsite(): View {
  const data = live<Apps>("/download/apps", ({ android }) => {
    const link = android && older(__VERSION__, android.version) ? apkLink(android.url) : "", page = button("Open the download page", () => void phone.openStore(), "quiet");
    return some([stats(stat("On this phone", __VERSION__), stat("Newest", android?.version || "–")),
      link ? section(`Version ${android!.version} is ready`, card(changes(android!.notes), button(`Download update (${size(android!.size)})`, () => void phone.openWeb(link), "primary"), phone.lowData() ? small("You're on mobile data.") : null),
        h("ol", { class: "steps" }, ["Wait for the download to finish in your browser.", "Open the file, then tap Update. Android may first ask you to allow installs from your browser.", "Open GradePath again. Your work stays on this phone."].map(t => h("li", {}, t)))) : android ? note("good", h("p", {}, "You have the newest version.")) : note("info", h("p", {}, "The newest version couldn't be checked just now.")),
      link ? null : mine(), page]);
  }, { rows: 2 });
  return { title: "Updates", el: data.el, show: () => void data.load() };
}
/* A store's copy is updated by the store. */
function fromStore(): View {
  const latest = me.status?.mobileApp?.latest, shop = phone.platform === "ios" ? "the App Store" : "Google Play";
  return { title: "Updates", el: h("div", { class: "stack" }, stats(stat("On this phone", __VERSION__), latest ? stat("Newest", latest) : null), updateWaiting() ? note("info", h("p", {}, `Version ${latest} is ready in ${shop}.`)) : null, button("Open " + shop, () => void phone.openStore(), updateWaiting() ? "primary" : "plain"), mine()) };
}
export const updates = () => __FROM_WEBSITE__ ? fromWebsite() : fromStore();
