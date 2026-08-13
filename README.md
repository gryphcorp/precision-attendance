# Precision Attendance Ledger — Setup Guide

A live attendance & PTO ledger. Works from any browser and installs on an
iPhone home screen like a real app. Data syncs instantly everywhere through
Firebase (Google's free backend service) and the code lives on GitHub.

10 dummy employees are created automatically the first time the app runs —
edit or remove them from the **Employees** tab any time.

---

## What counts as what

| Status | Counts against PTO? | Shows as a counter? |
|---|---|---|
| **Called Off** | Yes, −1 day | Yes |
| **Vacation** | Yes, −1 day | Yes |
| **Missed** (no call/no show) | No | Yes |
| **Late** | No | Yes |

Change this in `app.js` under the `STATUS` object (`deducts: true/false`) if
you want different rules.

The shop PIN to open the app is set in `app.js` (`SHOP_PIN = "1234"`).
**Change this before you share the link with anyone** — it's a light
deterrent for a small internal tool, not real security (see the Firestore
rules step below for the real protection).

---

## Step 1 — Create a free Firebase project (~5 min)

1. Go to **console.firebase.google.com** and sign in with any Google account.
2. Click **Add project**, name it (e.g. "precision-attendance"), and finish
   the wizard (you can turn off Google Analytics, it's not needed).
3. In the left sidebar, click **Build → Firestore Database → Create database**.
   Choose a location near you and start in **production mode**.
4. Click the **Rules** tab and replace the contents with this, then **Publish**:

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /{document=**} {
         allow read, write: if request.auth != null;
       }
     }
   }
   ```

   This means only signed-in app users can read/write — and the app signs
   people in anonymously and automatically, so nobody sees a login screen.

5. In the left sidebar, click **Build → Authentication → Get started**, then
   enable the **Anonymous** sign-in provider (Sign-in method tab).
6. Click the **gear icon → Project settings**, scroll to **Your apps**,
   click the **</> (Web)** icon, register the app (any nickname), and Firebase
   will show you a `firebaseConfig` object with real keys.
7. Open `firebase-config.js` in this project and paste your real values over
   the `"REPLACE_ME"` placeholders.

---

## Step 2 — Put the code on GitHub

1. Create a new repository at **github.com/new** (e.g. `precision-attendance`).
   Keep it **private** if you don't want the code publicly visible — GitHub
   Pages can still serve it (see note below).
2. Upload all the files in this folder to that repository (drag-and-drop
   works on the GitHub website under **Add file → Upload files**, or use
   `git push` if you're comfortable with git).
3. Go to the repo's **Settings → Pages**, set **Source** to your main branch
   (root folder), and save. GitHub will give you a URL like:

   `https://yourusername.github.io/precision-attendance/`

   *(Note: GitHub Pages sites are publicly reachable at that URL even on a
   private repo, on GitHub's free plan — the PIN screen and Firestore rules
   are your real access control.)*

That URL is now your live, permanent app link — bookmark it.

---

## Step 3 — Add it to your iPhone home screen

1. Open the GitHub Pages URL in **Safari** on your iPhone (must be Safari,
   not Chrome, for this to work).
2. Tap the **Share** icon (square with an arrow) in the toolbar.
3. Tap **Add to Home Screen**, then **Add**.

It now opens full-screen with its own icon, no browser bar — just like a
real app. The same is true for anyone else on your team: send them the same
URL and have them do the same on their phone.

---

## Editing employees & data later

- **Employees tab**: tap **+ Add employee**, tap the pencil to rename or
  adjust starting PTO, use +/− to nudge PTO up or down any time (e.g. after
  a payroll cycle resets balances).
- **Calendar**: tap any day (in Month/Week/Year view) to jump to its Day
  view, then **+ Add entry** to log Called Off / Missed / Vacation / Late
  for anyone. Tap the pencil on an existing entry to edit or delete it —
  PTO and counters adjust automatically.
- **Export CSV**: the download icon in the top bar exports the full ledger
  as a spreadsheet file any time you want a snapshot for payroll or records.

## Updating the app later

Any time you want to change colors, wording, or rules, edit the files and
re-upload them to the same GitHub repo (or push via git) — GitHub Pages
updates automatically within a minute or two.
