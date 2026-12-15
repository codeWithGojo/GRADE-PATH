// Sends the Sunday "week ahead" email to verified, opted-in users.
// Usage: node scripts/send-week-ahead.mjs [--dry-run] [--today=YYYY-MM-DD]
// Scheduling (cron, Vercel Cron, etc.) is deliberately not set up here: that is an owner decision.
import { settings } from "../server/config.mjs";
import { createDatabase } from "../server/store.mjs";
import { postgres } from "../server/postgres.mjs";
import { createMailer } from "../server/mailer.mjs";
import { createChannels, sendWeekAhead } from "../server/digest.mjs";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const today = args.find(arg => arg.startsWith("--today="))?.slice(8)
  || new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
const config = settings(process.env);
const db = config.databaseUrl ? postgres(config.databaseUrl) : createDatabase(config.database);
const channels = createChannels({ mailer: createMailer(config.mail ?? {}, globalThis.fetch) });
const report = await sendWeekAhead(db, channels, { today, dryRun });
if (dryRun) for (const preview of report.previews) console.log("\n--- " + preview.to + "\n" + preview.subject + "\n\n" + preview.text);
console.log(`week-ahead ${today}${dryRun ? " (dry run)" : ""}: sent ${report.sent}, skipped ${report.skipped}, failed ${report.failed}, previews ${report.previews.length}`);
await db.close?.();
