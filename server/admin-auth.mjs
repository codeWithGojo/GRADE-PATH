// Signing in to GradePath Super Admin: password, then a code from an authenticator app, then a short session of its own.
// Nothing here is shared with the student site: other cookie, other session table, other rules. docs/SUPER_ADMIN.md.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { AppError, checkPassword, clean, hashPassword } from "./store.mjs";
import { one, rows, num, secretCode, normalCode, guarded } from "./school-kit.mjs";

const MINUTE = 60_000, HOUR = 60 * MINUTE;
export const RULES = { idle: 30 * MINUTE, longest: 8 * HOUR, setup: 15 * MINUTE, confirm: 15 * MINUTE, code: 72 * HOUR };
const digest = value => createHash("sha256").update(value).digest("hex");
const same = (a, b) => timingSafeEqual(Buffer.from(digest(a), "hex"), Buffer.from(digest(b), "hex"));

/* ---------- authenticator codes (RFC 6238: SHA-1, 6 digits, 30 seconds) ---------- */
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(bytes) {
  let bits = "", out = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  for (let i = 0; i < bits.length; i += 5) out += BASE32[parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)];
  return out;
}
export function totp(secret, step) {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", secret).update(counter).digest(), at = mac[19] & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
/* The step this code belongs to, allowing a clock 30 seconds out either way. 0 when it matches none. */
export function stepOf(secret, code, now) {
  const step = Math.floor(now / 30_000);
  let found = 0;
  for (const s of [step - 1, step, step + 1]) if (same(totp(secret, s), code)) found = s;
  return found;
}

/* The secret is stored encrypted, bound to its owner, so a copy of the database can't make codes. */
export function createVault(key) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(key || "")) throw new Error("Set GRADEPATH_ADMIN_KEY to 32 random bytes in base64url (43 characters). See docs/SUPER_ADMIN.md.");
  const bytes = Buffer.from(key, "base64url");
  return {
    seal(secret, userId) {
      const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", bytes, iv).setAAD(Buffer.from(userId));
      return Buffer.concat([iv, cipher.update(secret), cipher.final(), cipher.getAuthTag()]).toString("base64url");
    },
    open(stored, userId) {
      const raw = Buffer.from(stored, "base64url"), decipher = createDecipheriv("aes-256-gcm", bytes, raw.subarray(0, 12)).setAAD(Buffer.from(userId)).setAuthTag(raw.subarray(-16));
      return Buffer.concat([decipher.update(raw.subarray(12, -16)), decipher.final()]);
    }
  };
}

const active = (tx, userId) => one(tx, sql`SELECT s.*, u.email FROM gradepath.platform_staff s JOIN gradepath.users u ON u.id = s.user_id WHERE s.user_id = ${userId} AND s.status = 'active' AND u.suspended_at IS NULL`);
/* Someone may work once their phone is set up. The accounts named in GRADEPATH_ADMIN_PASSWORD_ONLY may work before that,
   on their password alone. It is for building, not for launch. Once they add a phone, its codes are needed again. */
const readyWith = passwordOnly => staff => Boolean(staff && (staff.enrolled_at || passwordOnly.includes(staff.email.toLowerCase())));
/* Used by tenancy.asPlatform in the Super Admin app: the staff list decides, not the student site's admin flag. */
export const staffCheck = (passwordOnly = []) => async (tx, userId) => readyWith(passwordOnly)(await active(tx, userId));

export function createAdminAuth(tenancy, { key, setupCode = "", passwordOnly = [], now = () => Date.now() }) {
  const vault = createVault(key), ready = readyWith(passwordOnly);
  if (setupCode && setupCode.length < 16) throw new Error("GRADEPATH_ADMIN_SETUP_CODE needs at least 16 characters.");
  const platform = (work, userId = "") => tenancy.withContext({ userId, platform: true }, work);
  const wrong = () => new AppError(401, "Those details are incorrect. Check your email, password and code.");
  const log = (tx, userId, action, detail = {}) => tenancy.audit(tx, { actorId: userId, action, target: userId, detail });
  let decoy = null;

  /* Counts tries in the database, so limits hold across servers. */
  async function limit(name, most, span) {
    const id = digest("admin:" + name), at = now();
    const { count } = await platform(async tx => {
      await tx.execute(sql`DELETE FROM gradepath.rate_limits WHERE until_ms <= ${at}`);
      return one(tx, sql`INSERT INTO gradepath.rate_limits VALUES (${id}, 1, ${at + span}) ON CONFLICT (key) DO UPDATE SET count = gradepath.rate_limits.count + 1 RETURNING count`);
    });
    if (count > most) throw new AppError(429, "Too many tries. Wait a few minutes and try again.");
  }

  async function open(tx, userId, stage) {
    const token = randomBytes(32).toString("base64url"), at = now(), until = at + (stage === "full" ? RULES.longest : RULES.setup);
    await tx.execute(sql`DELETE FROM gradepath.platform_sessions WHERE expires_at <= ${at}`);
    await tx.execute(sql`INSERT INTO gradepath.platform_sessions(hash, user_id, stage, created_at, seen_at, expires_at, confirmed_at) VALUES (${digest(token)}, ${userId}, ${stage}, ${at}, ${at}, ${until}, ${at})`);
    return token;
  }

  /* Each code works once: the step must be later than the last one used. */
  async function useCode(tx, staff, code) {
    const typed = clean(code, 60);
    if (/^\d{6}$/.test(typed.replace(/\s/g, ""))) {
      const step = stepOf(vault.open(staff.totp_secret, staff.user_id), typed.replace(/\s/g, ""), now());
      return Boolean(step && await one(tx, sql`UPDATE gradepath.platform_staff SET totp_step = ${step}, updated_at = ${now()} WHERE user_id = ${staff.user_id} AND totp_step < ${step} RETURNING user_id`));
    }
    if (typed.length < 10) return false;
    const used = await one(tx, sql`UPDATE gradepath.platform_recovery_codes SET used_at = ${now()} WHERE hash = ${digest(normalCode(typed))} AND user_id = ${staff.user_id} AND used_at IS NULL RETURNING hash`);
    if (used) await log(tx, staff.user_id, "platform.recovery_code");
    return Boolean(used);
  }

  async function passwordFor(email, password) {
    const person = await platform(tx => one(tx, sql`SELECT u.id, u.salt, u.password_hash FROM gradepath.users u WHERE u.email = ${email}`));
    decoy ??= (await hashPassword("gradepath-decoy")).hash;
    const ok = await checkPassword(String(password ?? "").slice(0, 128), person?.salt ?? "", person?.password_hash ?? decoy);
    return ok && person ? person.id : "";
  }

  /* One answer for every kind of failure, so a guess learns nothing about which part was right. */
  async function login(input = {}, ip = "") {
    const email = clean(input.email, 120).toLowerCase();
    await limit("ip-" + ip, 20, 10 * MINUTE);
    await limit("pair-" + email + ip, 8, 10 * MINUTE);
    await limit("email-" + email, 20, 10 * MINUTE);
    const userId = await passwordFor(email, input.password);
    const result = await platform(async tx => {
      const staff = userId && await active(tx, userId);
      if (!staff) return null;
      if (staff.enrolled_at) {
        if (!await useCode(tx, staff, input.code)) { await log(tx, userId, "platform.login_failed"); return null; }
        await log(tx, userId, "platform.login");
        return { token: await open(tx, userId, "full"), stage: "full" };
      }
      const typed = clean(input.setup, 80);
      if (!typed && ready(staff)) { await log(tx, userId, "platform.login", { passwordOnly: true }); return { token: await open(tx, userId, "full"), stage: "full" }; }
      const theirs = staff.setup_hash && num(staff.setup_expires) > now() && same(staff.setup_hash, digest(normalCode(typed)));
      // The very first Super Admin proves they run the server: the code comes from its settings.
      const first = setupCode && same(setupCode, typed) && !await one(tx, sql`SELECT 1 AS ok FROM gradepath.platform_staff WHERE enrolled_at IS NOT NULL LIMIT 1`);
      if (!typed || !(theirs || first)) { await log(tx, userId, "platform.login_failed"); return null; }
      const secret = randomBytes(20);
      await tx.execute(sql`UPDATE gradepath.platform_staff SET totp_secret = ${vault.seal(secret, userId)}, updated_at = ${now()} WHERE user_id = ${userId}`);
      await tx.execute(sql`DELETE FROM gradepath.platform_sessions WHERE user_id = ${userId}`);
      const text = base32(secret);
      return { token: await open(tx, userId, "setup"), stage: "setup", secret: text, uri: "otpauth://totp/GradePath%20Super%20Admin:" + encodeURIComponent(email) + "?secret=" + text + "&issuer=GradePath%20Super%20Admin" };
    }, userId);
    if (!result) throw wrong();
    return result;
  }

  /* Who this request is from. Reads the staff list every time, so removing someone ends their access at once. */
  async function session(token, stage = "full") {
    if (!/^[\w-]{43}$/.test(token || "")) return null;
    const at = now(), hash = digest(token);
    return platform(async tx => {
      const s = await one(tx, sql`SELECT * FROM gradepath.platform_sessions WHERE hash = ${hash} AND stage = ${stage} AND expires_at > ${at} AND seen_at > ${at - RULES.idle}`);
      const staff = s && await active(tx, s.user_id);
      if (!staff || (stage === "full" ? !ready(staff) : staff.enrolled_at)) return null;
      if (at - num(s.seen_at) > MINUTE) await tx.execute(sql`UPDATE gradepath.platform_sessions SET seen_at = ${at} WHERE hash = ${hash}`);
      return { id: s.user_id, email: staff.email, level: staff.level, phone: Boolean(staff.enrolled_at), hash, confirmed: at - num(s.confirmed_at) < RULES.confirm, expiresAt: num(s.expires_at) };
    });
  }

  /* The first code from the app finishes setup and gives the recovery codes, shown once. */
  async function finishSetup(token, input = {}) {
    const person = await session(token, "setup");
    if (!person) throw new AppError(401, "Setup took too long. Start again.");
    await limit("setup-" + person.id, 10, 10 * MINUTE);
    const codes = Array.from({ length: 8 }, () => secretCode(3));
    const fresh = await platform(async tx => {
      const staff = await active(tx, person.id);
      if (!/^\d{3}\s?\d{3}$/.test(clean(input.code, 10)) || !await useCode(tx, staff, input.code)) return null;
      await tx.execute(sql`UPDATE gradepath.platform_staff SET enrolled_at = ${now()}, setup_hash = NULL, setup_expires = NULL, updated_at = ${now()} WHERE user_id = ${person.id}`);
      await tx.execute(sql`DELETE FROM gradepath.platform_recovery_codes WHERE user_id = ${person.id}`);
      for (const code of codes) await tx.execute(sql`INSERT INTO gradepath.platform_recovery_codes(hash, user_id) VALUES (${digest(code)}, ${person.id})`);
      await tx.execute(sql`DELETE FROM gradepath.platform_sessions WHERE user_id = ${person.id}`);
      await log(tx, person.id, "platform.enrol");
      return open(tx, person.id, "full");
    }, person.id);
    if (!fresh) throw new AppError(400, "That code didn't match. Wait for the next one and try again.");
    return { token: fresh, recoveryCodes: codes };
  }

  /* Asked again before anything that can lock people out, change prices or add staff. */
  async function confirm(person, input = {}) {
    await limit("confirm-" + person.id, 8, 10 * MINUTE);
    if (await passwordFor(person.email, input.password) !== person.id) throw new AppError(400, "That password or code is incorrect.");
    const ok = await platform(async tx => { const staff = await active(tx, person.id); return (staff?.enrolled_at ? await useCode(tx, staff, input.code) : ready(staff)) && Boolean(await one(tx, sql`UPDATE gradepath.platform_sessions SET confirmed_at = ${now()} WHERE hash = ${person.hash} RETURNING hash`)); }, person.id);
    if (!ok) throw new AppError(400, "That password or code is incorrect. Each code works once, so wait for a new one.");
    return { confirmed: true };
  }

  const logout = person => platform(tx => tx.execute(sql`DELETE FROM gradepath.platform_sessions WHERE hash = ${person.hash}`)).then(() => ({ signedOut: true }));

  /* ---------- the staff list ---------- */
  const rulesText = { rules: { platform_staff_last_super: "GradePath needs at least one Super Admin.", platform_staff_not_self: "Ask another Super Admin to change your access." } };
  /* The route has checked the level already; this checks it again in the same transaction as the change. */
  const asSuper = (person, work) => platform(async tx => {
    const staff = await active(tx, person.id);
    if (!ready(staff) || staff.level !== "super") throw new AppError(403, "Only a Super Admin can do this.");
    return work(tx);
  }, person.id);
  const list = person => asSuper(person, async tx => ({ staff: (await rows(tx, sql`SELECT s.*, u.email, u.display_name, (SELECT max(seen_at) FROM gradepath.platform_sessions p WHERE p.user_id = s.user_id AND p.stage = 'full') AS seen
      FROM gradepath.platform_staff s JOIN gradepath.users u ON u.id = s.user_id WHERE s.status = 'active' ORDER BY s.created_at`))
    .map(s => ({ id: s.user_id, email: s.email, name: s.display_name, level: s.level, ready: Boolean(s.enrolled_at), seenAt: num(s.seen), me: s.user_id === person.id })) }));
  const LEVELS = ["super", "support", "billing"];
  const newCode = async (tx, userId) => {
    const code = secretCode(4);
    await tx.execute(sql`UPDATE gradepath.platform_staff SET setup_hash = ${digest(code)}, setup_expires = ${now() + RULES.code}, enrolled_at = NULL, totp_secret = '', totp_step = 0, updated_at = ${now()} WHERE user_id = ${userId}`);
    await tx.execute(sql`DELETE FROM gradepath.platform_sessions WHERE user_id = ${userId}`);
    await tx.execute(sql`DELETE FROM gradepath.platform_recovery_codes WHERE user_id = ${userId}`);
    return { setupCode: code, expiresAt: now() + RULES.code };
  };
  const record = (tx, person, target, action, detail) => tenancy.audit(tx, { actorId: person.id, action, target, detail });
  const add = (person, input = {}) => guarded(() => asSuper(person, async tx => {
    const email = clean(input.email, 120).toLowerCase(), level = LEVELS.includes(input.level) ? input.level : "";
    if (!level) throw new AppError(400, "Choose what this person may do.");
    const user = await one(tx, sql`SELECT id FROM gradepath.users WHERE email = ${email} AND suspended_at IS NULL`);
    if (!user) throw new AppError(404, "No account uses that email. They need a GradePath account first.");
    if (user.id === person.id) throw new AppError(400, "Ask another Super Admin to change your access.");
    const saved = await one(tx, sql`INSERT INTO gradepath.platform_staff(user_id, level, added_by, created_at, updated_at) VALUES (${user.id}, ${level}, ${person.id}, ${now()}, ${now()})
      ON CONFLICT (user_id) DO UPDATE SET level = excluded.level, status = 'active', added_by = excluded.added_by, updated_at = excluded.updated_at WHERE gradepath.platform_staff.status = 'removed' RETURNING user_id`);
    if (!saved) throw new AppError(409, "This person is already on the list.");
    await record(tx, person, user.id, "platform.staff_add", { level });
    return { id: user.id, ...await newCode(tx, user.id) };
  }), rulesText);
  const change = (person, id, input = {}) => guarded(() => asSuper(person, async tx => {
    const staff = await one(tx, sql`SELECT * FROM gradepath.platform_staff WHERE user_id = ${String(id)} AND status = 'active' FOR UPDATE`);
    if (!staff) throw new AppError(404, "That person isn't on the list.");
    if (staff.user_id === person.id) throw new AppError(400, "Ask another Super Admin to change your access.");
    if (input.action === "reset") { await record(tx, person, id, "platform.staff_reset", {}); return newCode(tx, id); }
    if (input.action === "remove") {
      await tx.execute(sql`UPDATE gradepath.platform_staff SET status = 'removed', totp_secret = '', enrolled_at = NULL, setup_hash = NULL, updated_at = ${now()} WHERE user_id = ${id}`);
      await tx.execute(sql`DELETE FROM gradepath.platform_sessions WHERE user_id = ${id}`);
      await record(tx, person, id, "platform.staff_remove", { level: staff.level });
      return { removed: true };
    }
    if (!LEVELS.includes(input.level)) throw new AppError(400, "Choose what this person may do.");
    await tx.execute(sql`UPDATE gradepath.platform_staff SET level = ${input.level}, updated_at = ${now()} WHERE user_id = ${id}`);
    await record(tx, person, id, "platform.staff_level", { from: staff.level, to: input.level });
    return { level: input.level };
  }), rulesText);

  return { login, session, finishSetup, confirm, logout, limit, staff: { list, add, change } };
}
