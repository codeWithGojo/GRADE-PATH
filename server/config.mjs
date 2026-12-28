import { graceDaysFrom } from "./entitlement.mjs";
import { resolve } from "node:path";

function int(raw, fallback, min, max, name) {
  const value = raw ? Number(raw) : fallback;
  if (!Number.isInteger(value) || value < min || value > max) throw new Error("Set " + name + " between " + min + " and " + max + ".");
  return value;
}

function appVersion(raw, name) {
  const value = raw?.trim() || "";
  if (value && !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(value)) throw new Error("Set " + name + " like 1.2.0.");
  return value;
}

export function settings(env = process.env) {
  const port = int(env.PORT, 3000, 1, 65535, "PORT");
  const host = env.BIND_HOST || "127.0.0.1";
  const publicOrigin = env.PUBLIC_URL ? new URL(env.PUBLIC_URL).origin : "";
  if (publicOrigin && !publicOrigin.startsWith("https://") && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(publicOrigin)) {
    throw new Error("Use an HTTPS PUBLIC_URL when hosting GradePath publicly.");
  }
  const paymentMode = env.PAYSTACK_MODE || "test";
  if (!["test", "live"].includes(paymentMode)) throw new Error("Set PAYSTACK_MODE to test or live.");
  const paymentKey = env.PAYSTACK_SECRET_KEY?.trim() || "";
  const paymentPlan = env.PAYSTACK_PLAN_CODE?.trim() || "";
  const weeklyPlan = env.PAYSTACK_WEEKLY_PLAN_CODE?.trim() || "";
  if (paymentKey && !paymentKey.startsWith("sk_" + paymentMode + "_")) throw new Error("Use a Paystack secret key for your configured mode.");
  if (paymentPlan && !/^PLN_[a-zA-Z0-9]+$/.test(paymentPlan)) throw new Error("PAYSTACK_PLAN_CODE must be a Paystack plan code.");
  if (weeklyPlan && !/^PLN_[a-zA-Z0-9]+$/.test(weeklyPlan)) throw new Error("PAYSTACK_WEEKLY_PLAN_CODE must be a Paystack plan code.");
  if (weeklyPlan && weeklyPlan === paymentPlan) throw new Error("Use different Paystack plans for weekly and monthly.");
  if (paymentMode === "live" && paymentKey && !publicOrigin.startsWith("https://")) {
    throw new Error("Set PUBLIC_URL to your public HTTPS origin before enabling live payments.");
  }
  const mailKey = env.RESEND_API_KEY?.trim() || "";
  const mailFrom = env.MAIL_FROM?.trim() || "";
  if (mailKey && !/^[^<>\r\n]+@[^<>\r\n]+$|^[^<>\r\n]+<[^<>\r\n@\s]+@[^<>\r\n]+>$/.test(mailFrom)) throw new Error("Set MAIL_FROM when RESEND_API_KEY is set.");
  const jobSecret = env.CRON_SECRET?.trim() || "";
  if (jobSecret && jobSecret.length < 32) throw new Error("Set CRON_SECRET to at least 32 random characters.");
  return {
    /* Lets Vercel's daily call in (GET /api/jobs/daily). Unset: that address doesn't exist. */
    jobSecret,
    trustProxy: env.TRUST_PROXY === "true", mail: { key: mailKey, from: mailFrom },
    host, port, publicOrigin, database: resolve(env.DATA_DIR || "./data", "gradepath.sqlite"),
    databaseUrl: env.DATABASE_URL || "",
    /* School accounts and School Box sync. Off until the owner has applied migrations 004+005 and switched
       DATABASE_URL to the restricted gradepath_app role (docs/TENANCY.md, docs/PHASE_3_SCHOOL_BOX_SYNC.md). */
    schools: env.GRADEPATH_SCHOOLS === "on",
    /* GradePath Mobile: the newest version in the stores, and the oldest one that may still be used. Unset: the app says nothing. */
    mobileApp: { latest: appVersion(env.GRADEPATH_MOBILE_LATEST, "GRADEPATH_MOBILE_LATEST"), minimum: appVersion(env.GRADEPATH_MOBILE_MINIMUM, "GRADEPATH_MOBILE_MINIMUM") },
    /* GradePath's own admin screens on the student site. Off: they live in the separate Super Admin app (docs/SUPER_ADMIN.md). */
    /* WAEC practice from facts no teacher has checked yet. Off, students see only published questions (docs/WAEC.md). */
    waecDrafts: env.GRADEPATH_WAEC_DRAFTS === "on",
    siteAdmin: env.GRADEPATH_SITE_ADMIN === "on",
    inviteCode: env.SIGNUP_INVITE_CODE || "",
    /* Typed on the download page to get School Box. Without it, that download stays closed. */
    schoolBoxCode: (env.GRADEPATH_SCHOOL_BOX_CODE || "").replace(/\s/g, ""),
    ai: {
      key: env.OPENAI_API_KEY?.trim() || "", model: env.OPENAI_MODEL || "gpt-4.1-mini",
      freeLimit: int(env.AI_FREE_LIMIT, 3, 0, 1000, "AI_FREE_LIMIT"),
      adminLimit: int(env.AI_ADMIN_LIMIT, 60, 0, 10000, "AI_ADMIN_LIMIT"),
      inputPrice: env.AI_INPUT_USD_PER_MILLION ? Number(env.AI_INPUT_USD_PER_MILLION) : null,
      outputPrice: env.AI_OUTPUT_USD_PER_MILLION ? Number(env.AI_OUTPUT_USD_PER_MILLION) : null,
      plusLimit: int(env.AI_PLUS_LIMIT, 60, 1, 1000, "AI_PLUS_LIMIT"),
      dailyLimit: int(env.AI_DAILY_LIMIT, 150, 1, 10000, "AI_DAILY_LIMIT"),
      /* School Boxes linked to GradePath: questions a day for one box, and for all boxes together. */
      boxLimit: int(env.AI_BOX_LIMIT, 50, 0, 10000, "AI_BOX_LIMIT"),
      boxTotalLimit: int(env.AI_BOX_TOTAL_LIMIT, 200, 0, 100000, "AI_BOX_TOTAL_LIMIT")
    },
    payment: {
      key: paymentKey, plan: paymentPlan, mode: paymentMode, graceDays: graceDaysFrom(env.BILLING_GRACE_DAYS),
      /* Prices: ₦1,000/month and ₦500/week (Exam Sprint), owner decision 15 Dec 2026. Amounts in kobo. */
      plans: [
        { key: "weekly", plan: weeklyPlan, amount: 50_000, interval: "weekly" },
        { key: "monthly", plan: paymentPlan, amount: 100_000, interval: "monthly" }
      ].filter(item => item.plan),
      /* Schools, organisations and CBT centres pay one invoice at a time, so they need a key but no Paystack plan code. */
      institutions: Boolean(paymentKey && (paymentMode === "test" || env.GRADEPATH_ENABLE_LIVE_PAYMENTS === "true")),
      enabled: Boolean(paymentKey && (paymentPlan || weeklyPlan) && (paymentMode === "test" || env.GRADEPATH_ENABLE_LIVE_PAYMENTS === "true")) }
  };
}
