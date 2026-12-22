import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { createDatabase, createUser, verifyUser, setPassword, hashPassword, checkPassword, needsRehash, ARGON2 } from "../server/store.mjs";
import { assertSafeConnection } from "../server/postgres.mjs";

test("new passwords are Argon2id PHC strings with a unique salt and stored parameters", async () => {
  const a = await hashPassword("correct horse battery");
  const b = await hashPassword("correct horse battery");
  assert.match(a.hash, new RegExp(`^\\$argon2id\\$v=19\\$m=${ARGON2.memory},t=${ARGON2.passes},p=${ARGON2.parallelism}\\$`));
  assert.notEqual(a.hash, b.hash, "fresh salt each time");
  assert.equal(a.salt, "");
  assert.ok(!a.hash.includes("correct horse"));
  assert.equal(await checkPassword("correct horse battery", a.salt, a.hash), true);
  assert.equal(await checkPassword("correct horse batterY", a.salt, a.hash), false);
  assert.equal(needsRehash(a.hash), false);
  assert.equal(needsRehash(a.hash.replace("t=2", "t=1")), true, "outdated parameters are upgraded");
  assert.equal(await checkPassword("x", "", "$argon2id$garbage"), false, "malformed hashes never match");
  assert.equal(await checkPassword("x", "", ""), false);
});

test("existing scrypt accounts still sign in and are rehashed to Argon2id", async () => {
  const db = createDatabase(":memory:");
  const salt = randomBytes(16).toString("hex");
  const legacy = scryptSync("old password 1", salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString("hex");
  db.prepare("INSERT INTO users(id, email, salt, password_hash, created) VALUES ('u1', 'old@example.com', ?, ?, 0)").run(salt, legacy);
  await assert.rejects(verifyUser(db, "old@example.com", "wrong"), { status: 401 });
  assert.equal(db.prepare("SELECT password_hash FROM users WHERE id = 'u1'").get().password_hash, legacy, "a failed sign-in changes nothing");
  assert.deepEqual(await verifyUser(db, "old@example.com", "old password 1"), { id: "u1", email: "old@example.com" });
  const row = db.prepare("SELECT salt, password_hash FROM users WHERE id = 'u1'").get();
  assert.match(row.password_hash, /^\$argon2id\$/);
  assert.equal(row.salt, "");
  assert.deepEqual(await verifyUser(db, "old@example.com", "old password 1"), { id: "u1", email: "old@example.com" });
});

test("sign-up, password change and unknown emails", async () => {
  const db = createDatabase(":memory:");
  const user = await createUser(db, "new@example.com", "first password");
  assert.match(db.prepare("SELECT password_hash FROM users WHERE id = ?").get(user.id).password_hash, /^\$argon2id\$/);
  await setPassword(db, user.id, "second password");
  await assert.rejects(verifyUser(db, "new@example.com", "first password"), { status: 401 });
  await verifyUser(db, "new@example.com", "second password");
  // Same message for an unknown email as for a wrong password (no account enumeration).
  await assert.rejects(verifyUser(db, "nobody@example.com", "whatever"), { status: 401, message: "Email or password is incorrect." });
});

test("remote databases must be reached over verified TLS", () => {
  assert.doesNotThrow(() => assertSafeConnection("postgresql://u:p@ep-x-pooler.eu-central-1.aws.neon.tech/gradepath?sslmode=require&channel_binding=require"));
  assert.doesNotThrow(() => assertSafeConnection("postgresql://u:p@ep-x.neon.tech/db?sslmode=verify-full"));
  assert.doesNotThrow(() => assertSafeConnection("postgres://u:p@localhost:5432/db"));
  assert.throws(() => assertSafeConnection("postgresql://u:p@ep-x.neon.tech/db"), /sslmode/);
  assert.throws(() => assertSafeConnection("postgresql://u:p@ep-x.neon.tech/db?sslmode=disable"), /sslmode/);
  assert.throws(() => assertSafeConnection("postgresql://u:p@ep-x.neon.tech/db?sslmode=no-verify"), /sslmode/);
  assert.throws(() => assertSafeConnection("postgresql://u:p@ep-x.neon.tech/db?sslmode=require&uselibpqcompat=true"), /verify-full/);
  assert.throws(() => assertSafeConnection("not a url"), /valid/);
});

test("passwords are kept exactly as entered: spaces, special and Unicode characters are never changed", async () => {
  const db = createDatabase(":memory:");
  const samples = [" leading and trailing ", "two  inner  spaces", "s¥mb0ls <>&\"'\\%_;--", "ọ̀rọ̀ ìpamọ́ kan", "🔐🔐🔐 emoji pass", "tab\tinside pass"];
  for (const [i, password] of samples.entries()) {
    const email = `u${i}@example.com`;
    await createUser(db, email, password);
    await verifyUser(db, email, password);
    await assert.rejects(verifyUser(db, email, password + " "), { status: 401 }, "an extra space is a different password");
    if (password.trim() !== password) await assert.rejects(verifyUser(db, email, password.trim()), { status: 401 }, "an intended space still counts");
    await assert.rejects(verifyUser(db, email, password.toUpperCase() + "x"), { status: 401 });
  }
});
