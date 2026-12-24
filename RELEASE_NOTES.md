## BOVI — Build · Organize · Visualize · Improve

A planner for college students and their own projects, built around a simple month calendar. Android only. No account, no ads, no servers: everything stays on your phone.

### New in 1.14
- **A normal calendar.** The calendar tab is now a month view you already know how to use: tap a day to see its schedule (with start and end times, and what's on now highlighted) and its to-do list underneath. Dots mark exams (red), things due (dark) and events (green). The spinning dial is gone.
- **Widgets follow your phone's light or dark mode**, use your launcher's rounded corners on Android 12+, and have roomier rows.
- The phone-use card has its own arrows to move six hours at a time.

### New in 1.13
- **Tasks tab shows your to-dos**, not just assignments: every open task, overdue first, with a tick to finish it. A timed task you missed now carries over to today instead of disappearing once its day has passed.
- Claude connector, much more capable:
  - **Mark done, edit and delete**: Claude can finish tasks and assignments, rename or move tasks, assignments, exams and ideas, and delete them.
  - **Attendance and marks**: Claude can update your official attendance from portal screenshots (it never creates subjects), record IA marks, and fill in the IPCC calculator.
  - **Delivery receipts**: BOVI tells the connector which changes it applied or rejected and why, so Claude can confirm they arrived.
  - **Fresher data**: while BOVI is closed, Android lets it send fresh data about every 15 minutes.
  - Update your server too: `git pull`, then `npx.cmd wrangler deploy` in `server`.

### New in 1.12
- Claude connector: Claude can now **add projects** to your projects tab, including past ones with the dates you worked on them (they become devlog entries). Update your server too: `git pull`, then `npx.cmd wrangler deploy` in `server`.

### New in 1.11
- **IPCC calculator** (BMSIT, 2025 scheme, semester 3+), under Study and Marks & grades. Enter your IA, lab experiment, lab test and SEE marks per subject to see CIE, SEE and total, pass / fail against every rule (with *F, reappear for both* when theory or lab fails), and the SEE theory marks you need to pass. Marks you don't have yet show as pending, never 0.

### Fixed in 1.10.1
- The attendance calendar and the calendar tab no longer stay on yesterday's date when BOVI was left open overnight. "Today" now moves on by itself at midnight and whenever you come back to the app.

### New in 1.10
- **Marks charts.** Marks & grades now shows your internal % overall with your best and weakest subjects, internals per subject against your target, what each final needs (green comfortable, amber over 80%, red out of reach), your average per assessment (IA1 vs IA2…) and across semesters.

### New in 1.9
- **Study charts.** The Study tab now has a study heatmap (tap any day), hours per week against your average, totals, sessions, longest session and best day for 7, 30 or 90 days, time per subject (and which subjects you haven't touched), when in the day you study, and a readiness bar for each exam in the next 3 weeks.

### New in 1.8
- **Focus mode for college.** A new **Study** tab (where Exams was) puts a study timer first. It suggests the subject with the nearest exam and that exam's unrevised topics as one-tap goals. **Full screen** shows just the countdown and your goal and keeps the screen on. Afterwards, note what you covered and tick the topic as revised. The tab also shows study time today and this week, your study streak, and all your exams with readiness, flashcards and marks.

### New in 1.7
- **Courses.** Follow self-paced courses (Udemy, YouTube, books) like a college subject, from the Projects tab. Paste the curriculum to get sections and lessons, tick them off, and set weekly study times: they show on the calendar dial, where one tap marks the session done. A finish date tells you how many lessons a week you need and when you'll actually finish at your current pace.

### New in 1.6
- **Phone use on the dial, explained.** A card under the calendar shows phone use for the hours you're looking at: the total, today against your limit, minutes per hour, the busiest hour and which apps took it (tap an hour for its top apps). The dial's outer ring now uses the same colours: grey under 15 min, amber 15–30 min, red 30+ min.

### New in 1.5
- **Semesters.** Give your semester a name and dates, and classes only show between them. When it ends, start a new one: the old semester is saved with its subjects, timetable, attendance, exams and marks, and you can keep the same subjects and timetable if they don't change. Switch back to any saved semester any time (Classes → Semester).
- Claude connector: Claude now knows which semester and week you're in. The setup also works when your Cloudflare account has no workers.dev subdomain yet.

### New in 1.4
- **Attendance, day by day.** A month calendar showing which days you were present, absent or missed some classes. Tap a day to see each class and mark it. Also new: your attendance streak, this month's %, the weekday you miss most, perfect days, an 8-week trend, and each subject's last 12 classes.
- **Connect BOVI to Claude (optional).** Ask Claude *"can I skip Friday's class?"* or *"what's due this week?"*, and let it add tasks, assignments, exams and ideas. It runs on your own free server, set up with one command. Guide: [docs/claude-connector.md](https://github.com/krishkumarravidas/BOVI-Build-Organize-Visualize-Improve/blob/main/docs/claude-connector.md)

### New in 1.3
- **The keyboard no longer covers what you're typing.** Every screen scrolls the field you tap into view above the keyboard.
- **Clock and calendar pickers.** Times and dates (classes, exams, tasks, habits, deadlines…) open Android's clock and calendar dialogs instead of asking you to type `08:30` or `2026-11-23`. They follow BOVI's black-and-white look and your light/dark setting.

### New in 1.2
- **Black and white.** A new 3D abstract logo and a monochrome look across the app, widgets and splash screen. Only red (problems), green (done) and amber (warnings) keep a colour, plus your subject colours on the calendar. A purple subject turns charcoal automatically.

### New in 1.1
- **A new look.** A calmer "ink & iris" palette, tonal buttons and chips, a flat bottom bar and a refreshed calendar dial, all checked for readable contrast in light and dark mode. Existing subjects move to the new colours automatically.
- Website: https://krishkumarravidas.github.io/BOVI-Build-Organize-Visualize-Improve/

### Install
1. Download **BOVI.apk** below (on your phone).
2. Open it. If Android asks, allow *Install unknown apps* for your browser or Files app.
3. Open BOVI. A short setup asks for your college, subjects and what to call your second tab (Projects, Game dev, Work…). Every step can be skipped.

Works on Android 7.0+ (64-bit and 32-bit ARM phones).

### What's inside
- **Universal calendar:** a rotating clock dial with your classes, exams, events, habits and tasks. Spin it through the day and past midnight into the next.
- **College:** timetable with one-off changes, exams with countdowns and readiness scores, attendance (import from your college portal with an AI-made file), assignments, marks, a study timer, flashcards and a revision planner.
- **Your second tab:** projects, milestones, a focus timer with session notes, devlog, ideas, weekly planning, streaks and a heatmap. Optional extras: bugs, playtests, builds, assets, reference board, Steam launch checklist, game jams.
- **Tasks and habits** with reminders, a morning briefing, weekly review and monthly report.
- **10 home-screen widgets**, **Share to BOVI** from any app, app-icon shortcuts, auto-backup to a folder you choose, and an app lock.

### Import your attendance
Attendance → *Update from portal* explains it step by step: screenshot your portal, send the built-in prompt to ChatGPT / Claude / Gemini with the screenshots, then paste or open the JSON it gives you.

### Notes
- This APK is signed with a development key (fine for installing yourself; Play Store builds would use a private key).
- Your data never leaves your phone unless you export a backup.
