# Downloads

The `/download` page gives out the newest Windows apps from GitHub Releases.

| App | Who can get it |
|---|---|
| GradePath Student | Anyone |
| School Box (the exam server) | Anyone with the code the owner gives out |

## The School Box code
- Set `GRADEPATH_SCHOOL_BOX_CODE` in the website's environment (Vercel, Settings, Environment Variables), then redeploy. Never write the code in this repository: it is public.
- With no code set, the page says the download isn't open yet. Nothing falls open.
- Changing the variable changes the code for everybody. Ten tries an hour are allowed from one internet address.
- `GET /api/download/apps` gives the version and the Student installer. `POST /api/download/school-box` gives School Box's address only for the right code.

## What the code can't do
The installers are on a public GitHub release, so somebody who already has the direct link, or looks at the repository's Releases page, can download School Box without the code. Closing that needs the installer kept privately, or School Box asking for the code when it is first opened.

## Updates
Both apps look for updates when they open and every six hours. GradePath Student also has **Check for updates** in its top bar, which becomes **Restart to update** when a new version is ready. It won't restart while a school exam window is open.
Installed copies up to 0.3.7 don't have the button; they get it with the next release.
