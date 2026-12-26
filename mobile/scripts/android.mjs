/* Builds the Android app: npm run android:debug (an APK to try), npm run android:apk (the signed APK for the website)
   or npm run android:bundle (the signed AAB for Google Play).
   Needs JDK 21 and the Android SDK (ANDROID_HOME). docs/MOBILE_APP.md says how to get them. */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const task = process.argv[2] || "assembleDebug", android = fileURLToPath(new URL("../android/", import.meta.url)), win = process.platform === "win32";
if (!process.env.ANDROID_HOME && !process.env.ANDROID_SDK_ROOT && !existsSync(android + "local.properties")) { console.error("The Android SDK isn't set up on this computer. See “Build the Android app” in docs/MOBILE_APP.md."); process.exit(1); }
if (/Release/.test(task) && !existsSync(android + "keystore.properties") && !process.env.GRADEPATH_KEYSTORE) { console.error("Release builds must be signed. See “Sign the Android app” in docs/MOBILE_APP.md."); process.exit(1); }
/* The website's copy updates from the website. */
process.env.GRADEPATH_FROM_WEBSITE = task === "assembleRelease" ? "1" : "";
const run = (command, args, cwd) => { const r = spawnSync(command, args, { cwd, stdio: "inherit", shell: win }); if (r.status) process.exit(r.status); };
run("npm", ["run", "build"], android + ".."); run("npx", ["cap", "sync", "android"], android + "..");
run(win ? "gradlew.bat" : "./gradlew", [task, "--no-daemon"], android);
