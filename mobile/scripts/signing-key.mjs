/* Makes the key that signs the Android app: npm run android:key [-- "a folder"]
   Run once, by the owner. Every later version must be signed with the same key, or phones refuse to install it over the old one.
   The key and its password go in a folder outside the project, with the two values GitHub needs. Nothing is sent anywhere. */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const stop = text => { console.error(text); process.exit(1); };
const folder = resolve(process.argv[2] || join(homedir(), "GradePath signing key")), project = fileURLToPath(new URL("../../", import.meta.url));
const inside = relative(project, folder);
if (!inside.startsWith("..") && resolve(inside) !== inside) stop("Choose a folder outside the project. The project is public on GitHub.");
const key = join(folder, "gradepath-upload.p12"), note = join(folder, "github-secrets.txt");
if (existsSync(key) || existsSync(note)) stop(`There is already a key in ${folder}. Keep it: a new one can't update phones that have the app.`);

const openssl = ["openssl", "C:\\Program Files\\Git\\usr\\bin\\openssl.exe"].find(p => spawnSync(p, ["version"]).status === 0);
if (!openssl) stop("This needs OpenSSL, which comes with Git for Windows (git-scm.com).");
const password = randomBytes(24).toString("base64url"), work = mkdtempSync(join(tmpdir(), "gradepath-key-"));
const run = args => { const r = spawnSync(openssl, args, { env: { ...process.env, GRADEPATH_KEY_PW: password }, encoding: "utf8" }); if (r.status) throw new Error(r.stderr || "OpenSSL failed."); };
try {
  const secret = join(work, "key.pem"), cert = join(work, "cert.pem");
  run(["req", "-x509", "-newkey", "rsa:2048", "-sha256", "-days", "10000", "-passout", "env:GRADEPATH_KEY_PW", "-keyout", secret, "-out", cert, "-subj", "/CN=GradePath"]);
  mkdirSync(folder, { recursive: true });
  run(["pkcs12", "-export", "-inkey", secret, "-passin", "env:GRADEPATH_KEY_PW", "-in", cert, "-name", "gradepath", "-out", key, "-passout", "env:GRADEPATH_KEY_PW"]);
  writeFileSync(note, `GradePath's Android signing key. Keep this folder private, and keep a second copy somewhere safe.

In GitHub: the repository, Settings, Secrets and variables, Actions, New repository secret. Add these two:

Name:   GRADEPATH_KEYSTORE_PASSWORD
Secret: ${password}

Name:   GRADEPATH_KEYSTORE_BASE64
Secret: ${readFileSync(key).toString("base64")}
`, { mode: 0o600, flag: "wx" });
} catch (error) { rmSync(key, { force: true }); stop("The key could not be made. " + error.message); }
finally { rmSync(work, { recursive: true, force: true }); }
console.log(`The key is made. Open ${note} and add its two secrets to GitHub.\nThen copy the folder somewhere safe, such as a USB stick. If it is lost, phones with the app can't be updated.`);
