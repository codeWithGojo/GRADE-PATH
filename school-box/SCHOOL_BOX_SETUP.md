# School Box Exam Server: setup guide

School Box runs computer-based tests (CBT) on your school's own network. One Windows computer runs the
exam server; students use lab PCs, tablets or phones connected to the same Wi-Fi or LAN. **No internet is
needed during an exam.**

## What you need
- **Server PC:** Windows 10 or 11 (64-bit), 4 GB RAM or more, 2 GB free disk. A laptop is fine; its battery
  helps during power cuts.
- **Network:** a Wi-Fi router or switch. Plan on **about 30–50 phones per decent Wi-Fi router**. For bigger
  halls use more access points, or wired LAN for lab PCs. The server PC should be **wired** to the router if possible.
- **Power:** a **UPS** (inverter/backup supply) for the server PC *and* the router. Students' answers are saved
  on the server the moment they tap, so a phone dying loses nothing, but the server and router must stay up or
  restart quickly.
- **Students' devices:** any modern browser (Chrome, Edge, Firefox, Safari). Nothing to install.

## 1. Install
1. Run **GradePath School Box Setup x.y.z.exe**. Choose the install folder if asked.
   Windows SmartScreen may say "Windows protected your PC" because the app is not yet code-signed:
   click **More info → Run anyway**.
2. Open **School Box Exam Server** (called GradePath School Box up to version 0.3.2) from the desktop or Start menu.

A portable version (zip) is also available: unzip it anywhere and run `GradePath School Box.exe`.

## 2. Allow it through Windows Firewall (important)
The first time the exam server starts, Windows asks whether to allow it on networks.
- Tick **Private networks** and click **Allow access**.
- If your school network is marked *Public* in Windows, either change it to *Private*
  (Settings → Network & Internet → your network → Network profile: **Private**) or also tick Public.
- If you clicked Cancel by mistake: Windows Security → Firewall & network protection →
  *Allow an app through firewall* → Change settings → tick **GradePath School Box** for Private.

## 3. Create the first admin
The first time, the window asks you to create an **admin** (staff ID, name and a 6–8 digit PIN). This can only
be done on the server PC itself, not over the network. Keep the PIN safe.
Other staff (teachers, invigilators) are added later. From a command prompt in the app folder you can also run
`node src/create-staff.js --id TCH-1 --pin 123456 --name "Mr Eze" --role teacher` (developer installs).

## 4. Give the server a fixed address (recommended)
Students type the address shown in the window (for example `http://192.168.0.10:3000`) or scan its QR code.
If the router gives the PC a different address each day, printed instructions go out of date.
- **Best:** in the router's admin page, reserve an IP for the server PC (often called *DHCP reservation* or
  *static lease*), using the PC's MAC address.
- **Or** set a static IPv4 address in Windows (Settings → Network → your adapter → IP assignment: Manual),
  outside the router's automatic range, with the router as gateway.

## 5. Run an exam
1. In the School Box window, make sure it says **Exam server running**.
2. Click **Open staff page**, sign in, then:
   - **Question bank (optional):** the box comes with GradePath's own practice questions in 11 subjects, labelled
     "not an official exam". To add your school's questions, download the template (one row per question) and import it.
   - **Students:** import your class list (Excel or CSV) and **print the login cards straight away**
     (PINs are not stored in readable form; a lost PIN can be reset).
   - **New exam:** pick a template (JAMB mock, WAEC objectives, term exam, weekly test) and subjects.
     For a **JAMB mock**, every subject starts ticked: untick any your school doesn't offer. Each student then picks
     their own 3 subjects to write with Use of English before their timer starts. (Tick exactly 4 to give everyone
     the same combination.)
3. When students are seated and signed in, open the exam from the **Live room**.
4. During the exam, the live room shows who is online, how far each student has got, time left and
   screen-exit warnings. You can pause everyone or one student, add time, or reset a student's login if their
   phone dies (they continue on another device with their answers intact).
5. **Close exam and submit all** at the end, then open **Results** to print the ranked list.

## 6. Power cuts
- Every answer is written to the server's disk before the student's screen confirms it.
- If the **server** loses power, restart it and School Box: students sign in again and continue with the
  time they had left. The outage is not charged to them.
- If a **phone** dies, the student signs in on another device after an invigilator presses **Reset login**.
- If the **Wi-Fi** drops briefly, answers wait on the phone and are sent automatically when it reconnects.

## 7. Backups
In the window, click **Choose folder and back up now** and pick a USB flash drive or second disk. While the server
runs, a new copy is made every **10 minutes**; the newest 20 are kept in a "GradePath backups" folder.
Backups are safe to take during an exam.

**To put exams back** (on this computer or a spare one with School Box installed):
1. Stop the exam server.
2. Open **Backups**, press **Choose an exam copy** under "Put exams back", and pick a file named `gradepath-box-…`. The time in the name is in UTC, one hour behind Nigeria.
3. Check the date and the numbers School Box shows, then press **Use this copy**.
4. Start the exam server. On a spare computer the address is different, so show students the new QR code.

Students sign in again and continue with the time they had when the copy was made. Answers given after that copy must be given again.
What was on the computer before is kept in its `exam-copies` folder. If the exams can't be read at all, School Box offers a backup when it opens.

## 8. Troubleshooting
| Problem | What to do |
|---|---|
| Students can't open the address | Same Wi-Fi as the server? Firewall allowed (step 2)? Try the "Other addresses" shown. Some routers block devices from seeing each other ("AP/client isolation"): turn it off in the router settings. |
| "Port 3000 is already in use" | Another program is using it. Close it or restart the PC. |
| Window shows "No network found" | Connect the server PC to the Wi-Fi or LAN, then stop and start the server. |
| A student is "on another device" | Invigilator: Live room → **Reset login** for that student. |
| Too many wrong PINs | Wait 10 minutes, or reset the student's PIN from the staff page. |
| Very slow with many phones | Add an access point, move the router closer, or wire lab PCs. |

## Data and privacy
All data stays on the server PC (and your backups). Nothing is sent to the internet. Student PINs and staff
PINs are stored hashed. Results go online only if you link the box to your school on GradePath.
