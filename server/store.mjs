import { DatabaseSync } from "node:sqlite";
import * as nodeCrypto from "node:crypto";
import { createHash, randomBytes, randomUUID, scrypt as deriveKey, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { migrate } from "./migrations.mjs";
import { AppError, clean } from "./app-error.mjs";

export { AppError, clean };

const scrypt = promisify(deriveKey);
const sessionAge = 14 * 24 * 60 * 60;
const cookieName = "gradepath_session";
const benchmarkMin = 25;
const scryptSettings = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

/* Passwords. New hashes are Argon2id (OWASP: m=19 MiB, t=2, p=1) in the standard PHC string
   "$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>", with a fresh 16-byte salt each time; users.salt is then "".
   Older rows hold a hex scrypt hash and a hex salt: they still verify, and are rehashed to Argon2id at the next
   successful sign-in. Node's built-in argon2 (24.7+) is used; if a runtime lacks it, new hashes fall back to scrypt. */
export const ARGON2 = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 };
const argon2 = typeof nodeCrypto.argon2 === "function" ? promisify(nodeCrypto.argon2) : null;
const b64 = buffer => buffer.toString("base64").replace(/=+$/, "");
const PHC = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

async function argon2id(password, nonce, { memory, passes, parallelism, tagLength }) {
  return argon2("argon2id", { message: Buffer.from(String(password)), nonce, memory, passes, parallelism, tagLength });
}

export async function hashPassword(password) {
  if (!argon2) {
    const salt = randomBytes(16).toString("hex");
    return { salt, hash: (await scrypt(password, salt, 64, scryptSettings)).toString("hex") };
  }
  const nonce = randomBytes(16);
  const tag = await argon2id(password, nonce, ARGON2);
  return { salt: "", hash: `$argon2id$v=19$m=${ARGON2.memory},t=${ARGON2.passes},p=${ARGON2.parallelism}$${b64(nonce)}$${b64(tag)}` };
}

/* Constant-time check against either format. A malformed stored value never matches. */
export async function checkPassword(password, salt, stored) {
  const phc = PHC.exec(stored || "");
  if (phc) {
    if (!argon2) throw new AppError(503, "Sign-in is unavailable on this server. Please try again later.");
    const expected = Buffer.from(phc[5], "base64");
    const actual = await argon2id(password, Buffer.from(phc[4], "base64"),
      { memory: Number(phc[1]), passes: Number(phc[2]), parallelism: Number(phc[3]), tagLength: expected.length });
    return expected.length > 0 && timingSafeEqual(actual, expected);
  }
  const expected = /^[0-9a-f]{128}$/.test(stored || "") ? Buffer.from(stored, "hex") : Buffer.alloc(64);
  const actual = await scrypt(String(password), salt || "gradepath-missing-account", 64, scryptSettings);
  return timingSafeEqual(actual, expected) && /^[0-9a-f]{128}$/.test(stored || "");
}

export function needsRehash(stored) {
  if (!argon2) return false;
  const phc = PHC.exec(stored || "");
  return !phc || Number(phc[1]) !== ARGON2.memory || Number(phc[2]) !== ARGON2.passes || Number(phc[3]) !== ARGON2.parallelism;
}
// Compared against when the email has no account, so a missing account takes as long as a wrong password.
let decoyHash = null;

export const digest = value => createHash("sha256").update(value).digest("hex");

export async function transaction(db, callback) {
  if (typeof db.transaction === "function") return db.transaction(callback);
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = await callback();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function createDatabase(path) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;");
  migrate(db);
  return db;
}

export async function createUser(db, email, password) {
  const { salt, hash } = await hashPassword(password);
  const user = { id: randomUUID(), email };
  const result = await db.prepare(`
    INSERT INTO users(id, email, salt, password_hash, created) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING
  `).run(user.id, email, salt, hash, Date.now());
  if (!result.changes) throw new AppError(409, "An account already uses this email. Try signing in.");
  return user;
}

export async function verifyUser(db, email, password) {
  const user = await db.prepare("SELECT id, email, salt, password_hash, suspended_at, suspend_reason FROM users WHERE email = ?").get(email);
  if (!user) decoyHash ??= (await hashPassword("gradepath-decoy")).hash;
  const ok = await checkPassword(password, user?.salt ?? "", user?.password_hash ?? decoyHash);
  if (!ok || !user) throw new AppError(401, "Email or password is incorrect.");
  if (user.suspended_at) throw new AppError(403, "GradePath has suspended this account." + (user.suspend_reason ? " Reason: " + user.suspend_reason : "") + " Contact GradePath if you think this is wrong.");
  if (needsRehash(user.password_hash)) {
    // Upgrade the stored hash now that we hold the correct password. Only if it is still the row we checked.
    const fresh = await hashPassword(password);
    try {
      await db.prepare("UPDATE users SET salt=?, password_hash=? WHERE id=? AND password_hash=?")
        .run(fresh.salt, fresh.hash, user.id, user.password_hash);
    } catch { /* the old hash still works; try again next sign-in */ }
  }
  return { id: user.id, email: user.email };
}

export async function setPassword(db, userId, password) {
  const { salt, hash } = await hashPassword(password);
  await transaction(db, async () => {
    await db.prepare("UPDATE users SET salt=?, password_hash=? WHERE id=?").run(salt, hash, userId);
    await db.prepare("DELETE FROM sessions WHERE user_id=?").run(userId);
  });
}

async function newSession(db, user) {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now(), expires = now + sessionAge * 1000;
  await db.prepare("DELETE FROM sessions WHERE expires <= ?").run(now);
  await db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(digest(token), user.id, expires);
  return { token, expires };
}

export async function issueSession(db, user, secure) {
  return sessionCookie((await newSession(db, user)).token, sessionAge, secure);
}

/* GradePath Mobile has no cookie jar of its own. It gets the same kind of session as a browser, keeps it in the phone's
   keystore, and sends it back as Authorization: Bearer (docs/MOBILE_APP.md). */
export const issueAppSession = newSession;

export const endAllSessions = (db, userId) => db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);

/* A web page can't add this header to a request to another site without that site agreeing first, and GradePath never agrees.
   So a request that carries it didn't come from someone else's page. */
export const fromApp = request => request.headers["x-gradepath-client"] === "mobile";

function sessionCookie(token, age, secure) {
  return cookieName + "=" + token + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" + age + (secure ? "; Secure" : "");
}

export function sessionToken(request) {
  /* The app's requests never use a cookie, so a cookie can't be borrowed by adding the header. */
  if (fromApp(request)) return /^Bearer ([\w-]{43})$/.exec(request.headers.authorization || "")?.[1] ?? "";
  const value = request.headers.cookie?.split(";").map(part => part.trim())
    .find(part => part.startsWith(cookieName + "="))?.slice(cookieName.length + 1);
  return value && /^[\w-]{43}$/.test(value) ? value : "";
}

export async function userFromSession(db, request) {
  const token = sessionToken(request);
  if (!token) return null;
  return await db.prepare(`
    SELECT users.id, users.email FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.hash = ? AND sessions.expires > ? AND users.suspended_at IS NULL
  `).get(digest(token), Date.now()) ?? null;
}

export async function clearSession(db, request, secure) {
  const token = sessionToken(request);
  if (token) await db.prepare("DELETE FROM sessions WHERE hash = ?").run(digest(token));
  return sessionCookie("", 0, secure);
}

export async function saveBenchmark(db, userId, input) {
  const school = clean(input.school, 90).replace(/\s+/g, " ");
  const programme = clean(input.programme, 80).replace(/\s+/g, " ");
  const level = clean(input.level, 3);
  const { scale, cgpa, points, replace, consent } = input;
  if (!school || !programme || !/^[1-7]00$/.test(level) || ![4, 5].includes(scale)
    || !Number.isFinite(cgpa) || cgpa < 0 || cgpa > scale || !Array.isArray(points)
    || points.length !== 6 || points.some(point => !Number.isFinite(point) || point < 0 || point > scale)
    || typeof replace !== "boolean" || consent !== true) {
    throw new AppError(400, "Enter your cohort, save your grades, and confirm consent to share your CGPA.");
  }
  const grading = JSON.stringify([points, replace]);
  await db.prepare(`
    INSERT INTO benchmarks VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET school=excluded.school, programme=excluded.programme, level=excluded.level,
      scale=excluded.scale, grading=excluded.grading, cgpa=excluded.cgpa
  `).run(userId, school.toLowerCase(), programme.toLowerCase(), level, scale, grading, Math.round(cgpa * 100));
  return await getBenchmark(db, userId);
}

export async function getBenchmark(db, userId) {
  const own = await db.prepare("SELECT * FROM benchmarks WHERE user_id = ?").get(userId);
  if (!own) return null;
  const cohort = await db.prepare(`
    SELECT COUNT(*) AS count, COUNT(CASE WHEN cgpa > ? THEN 1 END) AS above,
      COUNT(CASE WHEN cgpa >= ? THEN 1 END) AS "atOrAbove"
    FROM benchmarks WHERE school = ? AND programme = ? AND level = ? AND scale = ? AND grading = ?
  `).get(own.cgpa, own.cgpa, own.school, own.programme, own.level, own.scale, own.grading);
  return {
    school: own.school, programme: own.programme, level: own.level, scale: own.scale, cgpa: own.cgpa / 100,
    count: cohort.count, minimum: benchmarkMin,
    rank: cohort.count >= benchmarkMin ? cohort.above + 1 : null,
    top: cohort.count >= benchmarkMin ? Math.ceil(100 * cohort.atOrAbove / cohort.count) : null
  };
}
