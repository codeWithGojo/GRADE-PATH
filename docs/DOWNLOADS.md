# Downloads

The `/download` page gives out the newest Windows apps and the Android app from GitHub Releases.

| App | Who can get it |
|---|---|
| GradePath Student | Anyone |
| GradePath for Android | Anyone, once it is published |
| School Box (the exam server) | Anyone with the code the owner gives out |

## The School Box code
- Set `GRADEPATH_SCHOOL_BOX_CODE` in the website's environment (Vercel, Settings, Environment Variables), then redeploy. Never write the code in this repository: it is public.
- With no code set, the page says the download isn't open yet. Nothing falls open.
- Changing the variable changes the code for everybody. Ten tries an hour are allowed from one internet address.
- `GET /api/download/apps` gives the version, the Student installer and the Android app (`null` until there is one). `POST /api/download/school-box` gives School Box's address only for the right code.

## What the code can't do
The installers are on a public GitHub release, so somebody who already has the direct link, or looks at the repository's Releases page, can download School Box without the code. Closing that needs the installer kept privately, or School Box asking for the code when it is first opened.

## The Android app
Until a version is published, the page says the Android app isn't out yet. It appears by itself, within ten minutes, once one is.

**Once, before the first version** (the owner):
1. In `mobile/`, run `npm run android:key`. It makes the signing key in a folder called `GradePath signing key` in your user folder. Keep a second copy somewhere safe: without it, phones that have the app can't be updated.
2. Add the two secrets in that folder's `github-secrets.txt` to GitHub (Settings, Secrets and variables, Actions). Never put them in this repository or a chat.

**For every version:** raise `version` in `mobile/package.json`, say what's new in `mobile/whats-new.json`, commit, then push a tag that matches it, such as `android-v1.0.0`. The **GradePath Android release** workflow tests, builds and signs the app, checks that the key is the same as last time, opens the app on an Android emulator, and only then publishes it. If a step fails, nothing on the website changes.

All versions sit on one GitHub release, `gradepath-android`. Don't mark it latest: the Windows apps look for their updates on the latest release.

To tell people who have the app about a new version, set `GRADEPATH_MOBILE_LATEST` (such as `1.0.1`) on the website and redeploy. From 1.1.0 this copy opens its own Updates page, which downloads the APK (1.0.0 opens `/download`); the Google Play copy's opens Google Play. A phone can't change from one copy to the other unless both are signed with the same key.

To take the app off the page, delete `android.json` from that release.

## Updates
Both apps look for updates when they open and every six hours. GradePath Student also has **Check for updates** in its top bar, which becomes **Restart to update** when a new version is ready. It won't restart while a school exam window is open.
Installed copies up to 0.3.7 don't have the button; they get it with the next release.
