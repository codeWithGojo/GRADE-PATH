# GradePath Mobile

The official GradePath app for Android and iPhone, in `mobile/`. It uses the same server, accounts and database as the website. It is **tested in a phone-sized browser and builds for Android and the iPhone simulator on GitHub. It has not run on a real phone and is not published in any store.**

## What each person gets

| Who | Tabs | What they can do |
|---|---|---|
| Student | Home, Learn, Practice, Exams, Profile | Results and report cards, timetable, attendance, fees, assignments (hand in with a photo or file), materials, 16 subjects of notes, practice, school JAMB mocks, course registration and CGPA where the school or student uses them |
| Student with no school | The same tabs | Notes and practice, with or without an account |
| Teacher | Home, Classes, Students, Notifications, Profile | Register, class results and weak topics, assignments and marking, materials, messages with families, announcements to their own class |
| School office | Overview, Academics, Examinations, Approvals, Profile | School figures, fees summary, trends, mock reports, decisions on leave, money, journals and results, announcements |
| Parent | Children, Notifications, Profile | Each child's record, and messages with the school |
| Invigilator | Sittings, Profile | ID check, check-in, starting and ending a sitting, incidents |

Someone with several roles switches between them under Profile. Super Admin stays a separate app and isn't in here. Setting up a school, entering scores, payroll and accounts stay on the website, and the app says so where it matters.

## How it is made

- `src/` TypeScript with no interface framework: the whole app is about 290 KB of script. `www/` is built and never committed.
- Practice, marking, the question bank, the free limit and CGPA are the website's own files (`practice-centre-core.js`, `bank.js`, `bank-content.js`, `quota.js`, `core.js`), bundled in. They can't drift apart.
- The app's pages are inside the app. It never loads pages from a website.
- `src/exam-sheet.ts` holds mock answers, `src/records.ts` homework drafts and downloads, `src/store.ts` saved copies, `src/native.ts` everything that touches the phone, `src/app.ts` sign-in and moving between screens.

### New dependencies (`mobile/package.json` only; the website has none added)

| Package | For |
|---|---|
| `@capacitor/core`, `android`, `ios`, `cli` | The app shell |
| `@capacitor/app`, `browser`, `network`, `status-bar`, `splash-screen`, `keyboard`, `preferences` | Back button and links, opening the website, connection changes, looks, settings |
| `@capacitor/camera`, `filesystem`, `file-viewer`, `share` | Photo of written work, downloads, opening and sharing files |
| `@capacitor/local-notifications` | Reminders set on the phone |
| `@aparajita/capacitor-secure-storage` | The sign-in token, in Android Keystore or iPhone Keychain |
| `@aparajita/capacitor-biometric-auth` | Fingerprint, face or phone passcode lock |
| `esbuild`, `typescript`, `playwright` | Building and testing (not in the app) |

## Changes to the server

No database change. The website behaves as before.

- Sign in and register return a session token when the request carries `X-GradePath-Client: mobile`. The app then sends `Authorization: Bearer`. It lasts 14 days, and only its hash is stored, as with website cookies.
- `POST /api/account/sign-out-everywhere` ends every session.
- `/api/status` can carry `mobileApp { latest, minimum }`.
- CBT centre exams (`/api/exam/start` and `/save`) refuse the app with 403.

**The live site must be updated with this branch before the app can sign anyone in.** Until then notes and practice work and signing in says the server isn't ready.

| Setting | Where | Meaning |
|---|---|---|
| `GRADEPATH_MOBILE_LATEST` | Server | Newest version, such as `1.1.0`. Older apps offer the update |
| `GRADEPATH_MOBILE_MINIMUM` | Server | Oldest version that may be used. Older apps stop and ask for the update |
| `GRADEPATH_API` | When building | The server's address. Must be `https://`. Default: the live website |
| `GRADEPATH_IOS_STORE` | When building | The app's App Store address, once it has one |

## Security

- The password is sent once and never kept. The token is only in the phone's secure storage, for this device alone, and is removed on signing out.
- The server checks every request. Hiding a button is never the protection. No service key or database secret is in the app.
- Signing out removes that person's saved records and files. Answers and homework never sent are kept and the person is told.
- An optional lock asks for fingerprint, face or passcode on opening, and after two minutes away.
- Links can only open a listed screen or carry a one-use code, which the person must still confirm. HTTPS only. Phone backups are off. Photos have their location details removed.

## With a poor or no connection

- Notes and practice need no internet. School screens open from the last saved copy and say they are saved.
- Reading is tried again by itself. Changes are sent once, except mock answers and homework, where repeats are safe.
- **Mocks:** the clock and marking are the server's. Each answer is written to the phone first and stays until the server has it. Answers that reach the server after time runs out can't be counted; the result page says how many, so the student can tell the teacher.

**What a phone can't do:** it can't lock out other apps, watch the room or prove who is writing. A mock on a phone is practice. Exams that need supervision belong on managed CBT computers, and the app refuses to open centre exams.

## Working on it

```
cd mobile
npm ci
npm run dev         # the app in a browser, with a pretend school in memory
npm run typecheck
npm test            # unit tests
npm run e2e         # 15 journeys (the first time: npx playwright install chromium)
node scripts/walk.mjs 320 dark student   # opens every screen and reports faults
npm run assets      # icons, splash, store pictures and the iPhone version, from the logo drawing
```

The version is the one in `mobile/package.json`. Raise it for every store upload, then run `npm run assets`. 1.2.3 becomes build 10203.

## Build the Android app

On a computer with JDK 21 and the Android SDK (Android Studio brings both), with `ANDROID_HOME` set:

```
npm run android:debug     # APK to try: android/app/build/outputs/apk/debug/
npm run android:apk       # signed APK for the website: android/app/build/outputs/apk/release/
npm run android:bundle    # signed AAB for Google Play: android/app/build/outputs/bundle/release/
```

Or let GitHub do it: pushing the branch starts **GradePath Mobile** (`.github/workflows/gradepath-mobile.yml`), which tests the app and gives an APK to download from the run. It also builds the iPhone app for the simulator.

### Sign the Android app

`npm run android:key` makes the key and the two GitHub secrets it needs, with no Java (`docs/DOWNLOADS.md`, "The Android app"). Or make one by hand:

Make the key once and keep it and its passwords somewhere safe, outside the project. With Play App Signing a lost upload key can be reset, slowly.

```
keytool -genkeypair -v -keystore gradepath-upload.keystore -alias gradepath -keyalg RSA -keysize 2048 -validity 10000
```

Put these in `mobile/android/keystore.properties` (git ignores it): `storeFile`, `storePassword`, `keyAlias`, `keyPassword`. For GitHub, add the secrets `GRADEPATH_KEYSTORE_BASE64`, `GRADEPATH_KEYSTORE_PASSWORD`, `GRADEPATH_KEY_ALIAS`, `GRADEPATH_KEY_PASSWORD` (the last two only if they differ from `gradepath` and the keystore password) and start the workflow by hand.

## Build the iPhone app

Needs a Mac with Xcode, and an Apple Developer account to put it on phones or in the store. Windows can't build it.

```
npm ci && npm run build && npx cap sync ios && npx cap open ios
```

`cap sync ios` must be run on the Mac first: it writes the list of plugins (`CapApp-SPM/Package.swift`), which this Windows computer couldn't finish. In Xcode choose your team, then Product, Archive, Distribute.

## Store checklist

| Item | State |
|---|---|
| App id `com.gradepath.app` on both. It can't be changed after the first upload | Owner to confirm |
| Icon, splash, Play icon and feature picture (`mobile/store/`) | Done |
| Store screenshots | Take from a real phone. Use pretend people, never a real student |
| Short description | "School and study, in your pocket." |
| Privacy policy at a public address | **Missing. The website has no privacy page.** Both stores refuse an app without one |
| Data safety (Play) and App Privacy (Apple) | Collected, linked to the person, for the app to work: name, email, account id, school work, photos chosen. No adverts, no tracking, nothing sold. Encrypted when sent. The account can be deleted in the app |
| A sign-in for the reviewers | Owner to make, on a pretend school |
| Children | Pupils use this. Answer the stores' age questions honestly; Play's Families rules may apply |
| Google Play and Apple Developer accounts | Owner. Both charge a fee |

**Permissions.** Android: internet, network state, notifications (asked only when Reminders is turned on), restart (to put reminders back), biometrics. Camera opens the phone's own camera app. iPhone: camera, photos, Face ID, each asked when first used.

**Plus is sold only in the APK from the website.** Google and Apple take a share of digital goods sold in apps and restrict pointing to other ways to pay, so the Google Play and iPhone copies don't sell or mention it (`sellsHere` in `src/links.ts`). Someone who already has Plus keeps it in every copy.

## Paying for Plus (website copy)

- Profile, **GradePath Plus**, or the sheet that opens when the 3 free sets of the day are used. Choose weekly or monthly, slide all the way, and pay on Paystack's page. Letting go early does nothing. A tap, keyboard or screen reader gets a question with a button instead (`src/slide.ts`).
- The app uses the website's own `/api/billing` routes: same plans, prices and checks. No database change. It never sees a card.
- Coming back to the app, or opening it again, checks the payment. Only the server can turn Plus on, after asking Paystack.
- It appears only when the server has Paystack keys. In test mode the sheet says so.
- Known limit, the same as on the website: once Paystack's page has been opened for one plan, the other can't be chosen until that payment ends.

## Updates

Profile, **Updates**: the version on the phone, the newest, what's new, and a button that downloads the APK from GradePath's GitHub release. Android installs it. The Google Play and iPhone copies open their store. What's new comes from `mobile/whats-new.json`: every version needs an entry, and a test checks it.

## Tests, 26 Dec 2026

| Check | Result |
|---|---|
| Strict type check | Clean |
| Unit tests | 9 of 9 |
| Journeys in a phone-sized browser | 13 of 13 |
| Every tab and its rows, seven kinds of person | No faults at 360 px, 320 px and in dark mode |
| Text contrast and control names, on those same screens, light and dark | No faults |
| Website tests, lint and build with the server changes | 466 of 466; lint and build clean |

The journeys: signing in and out; an ended session and deleting the account; practice offline as a guest, then moving it to an account; a mock through a lost connection, a closed app and a lost reply, counted once; homework handed in offline, marked by the teacher and seen by the student; a teacher's register and assignment; office approvals and announcements; parent and teacher messages; an invigilator's sitting; permission limits for six roles; the app with no connection; a very slow connection; an app too old to use.

Faults these found, now fixed: a guest's practice was lost on restart; the app waited for the network before opening; homework waiting to be sent didn't say so; a mistyped password while deleting an account signed the person out; the notice count stayed after signing out.

### Not tested

- **Any real phone, the Android emulator or the iPhone simulator.** This computer has no Java, Android SDK or Mac. So these have been written but never run: secure storage, fingerprint and face lock, camera, opening and sharing downloads, reminders, the back button, `gradepath://` links and the splash screen.
- A signed release bundle (AAB) and an iPhone build for real phones: both need the owner's keys. The debug APK and the simulator app build on GitHub.
- The live server, which doesn't have the changes yet. School accounts are also still off there.

## Known gaps

- **Push notifications.** The server has nothing to send them with. It needs a table of devices (a database change) and the owner's Firebase and Apple keys. For now the app has its inbox, and reminders set on the phone for work due, mocks and exam days.
- **"Desktop only" exams.** The server has no such setting for mocks. Every school mock can be written on a phone. Centre exams can't.
- **A list of signed-in devices.** The server doesn't keep one. Signing out everywhere works.
- **School announcements for students.** The server gives these to parents only.
- **Links from emails opening the app.** They open the website. `https://` links need two small files on the website holding the owner's signing fingerprint and Apple team id.
- **Report card PDF.** The app shows the results and shares a summary; the official one with its code is on the website.
- The notes and questions are still marked as drafts awaiting teacher review, as on the website.
