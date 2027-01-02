import { randomUUID } from "node:crypto";
import { AppError, transaction } from "./store.mjs";
import { prepareQuestion, answerQuestion } from "./tutor-core.mjs";

export function createTutor(db, config, billing, fetcher) {
  async function allowance(userId) {
    const access = await billing.summary(userId);
    const day = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10);

    const profile = await db.prepare("SELECT role FROM users WHERE id=?").get(userId);
    const tier = profile?.role === "admin" ? "admin" : access.active ? "plus" : "free";
    const bucket = tier === "plus" ? "plus-" + access.paidAt : tier + "-" + day;
    const override = await db.prepare("SELECT allowance FROM ai_limits WHERE tier=?").get(tier);
    const limit = override?.allowance ?? config[tier + "Limit"];
    const used = (await db.prepare("SELECT count(*) AS total FROM ai_uses WHERE user_id=? AND bucket=? AND outcome!='failed'")
      .get(userId, bucket)).total;
    return { bucket, limit, remaining: Math.max(0, limit - used), access };
  }

  async function reserve(userId) {
    return await transaction(db, async () => {
      await db.prepare("UPDATE ai_uses SET outcome='failed' WHERE outcome='pending' AND created < ?").run(Date.now() - 300_000);
      const current = await allowance(userId);
      if (!current.remaining) throw new AppError(402, current.access.active
        ? "You’ve used the tutoring allowance for this paid period." : "You’ve used today’s tutoring allowance. Come back tomorrow.");
      const now = Date.now();
      const day = new Date(now);
      day.setUTCHours(0, 0, 0, 0);
      const count = (await db.prepare("SELECT count(*) AS total FROM ai_uses WHERE created>=?").get(day.getTime())).total;
      if (count >= config.dailyLimit) throw new AppError(429, "The workspace reached its tutor limit for today. Try again tomorrow.");
      const id = randomUUID();
      await db.prepare("INSERT INTO ai_uses VALUES (?, ?, ?, ?, 'pending')").run(id, userId, current.bucket, now);
      return id;
    });
  }

  async function ask(user, input, onText) {
    if (!config.key) throw new AppError(503, "The AI tutor is unavailable right now.");
    const prepared = prepareQuestion(input);
    return metered(user.id, () => answerQuestion(prepared, config, fetcher, onText));
  }

  /* One paid AI request: takes one from the person's allowance, runs work(), notes the cost, and gives it back if it fails. */
  async function metered(userId, work) {
    const started = Date.now();
    const requestId = await reserve(userId);
    let outcome = "failed";
    try {
      const { usage, ...result } = await work();
      if (Number.isSafeInteger(usage?.input_tokens) && Number.isSafeInteger(usage?.output_tokens)) {
        const cost = Number.isFinite(config.inputPrice) && Number.isFinite(config.outputPrice)
          ? (config.inputPrice * usage.input_tokens + config.outputPrice * usage.output_tokens) / 1e6 : null;
        await db.prepare("INSERT INTO tutor_metrics VALUES (?, ?, ?, ?, ?)").run(requestId, usage.input_tokens, usage.output_tokens, Date.now() - started, cost);
      }
      outcome = "completed";
      return result;
    } catch {
      throw new AppError(502, "The tutor could not finish this request. Try again in a moment.");
    } finally {
      await db.prepare("UPDATE ai_uses SET outcome=? WHERE id=?").run(outcome, requestId);
    }
  }

  return { ask, allowance, metered };
}
