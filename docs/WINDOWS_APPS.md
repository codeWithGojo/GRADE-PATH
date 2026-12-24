# The Windows apps

| App | For | Installer | Works without internet |
|---|---|---|---|
| School Box | A school: exams, and school management | GitHub Releases | Exams, Study room and backups do. School management doesn't |
| GradePath Student | Students | GitHub Releases | Yes |
| GradePath Super Admin | GradePath's own team | `npm run dist:superadmin` in `school-box/`, then `dist-superadmin/` | No |

## School management in School Box
The owner chose online (25 Dec 2026): the app opens `/school` in its own window, so staff see the same records on every computer and phone, and so do parents and students.
Nothing is copied to the computer. It uses the GradePath address the box is linked to. It stays closed to schools until school accounts are switched on.

## Super Admin
The live Super Admin website in its own window. The app holds no password, key or record, so anyone who gets the installer still needs a team sign-in. It is never put on the public
releases page (`publish: null`, and a test says so): send the installer to the team directly. It needs no updates when the website changes.

## The window both use (`desktop/online-window.js`)
It can't leave its website; other secure links open in the normal browser. The page gets no access to the computer except putting a code on the clipboard. With no internet it says so and offers another try.

## Checked (version 0.3.4, packaged on this PC)
- The study helper answers in GradePath Student. School management opens the live sign-in, and a second press brings the same window forward. Super Admin opens its live sign-in, and an installed copy ignores a different address.
- With the practice school's records, in the same window: 42 pages in the menu, four opened, an Excel download, an outside link, no internet and trying again.

**Not checked:** a real sign-in in either app, printing from them, or the installers on another computer. The installers aren't signed, so Windows warns first.
