# Connect BOVI to Claude

Ask Claude things like *"can I skip Friday's DSA class?"*, *"what's due this week?"* or *"how ready am I for IA2?"*, and let it add, finish, edit and delete tasks, assignments, exams and ideas in BOVI, add projects, and update attendance and marks.

BOVI has no servers of its own, so this works through **your own small server**. It's free, takes about five minutes to set up once, and only you have the key.

```
BOVI on your phone ──sync──▶ your server (Cloudflare, free) ◀──connector── Claude
```

## What Claude can do

| Read | Add | Change |
|---|---|---|
| Today at a glance | Tasks (with a time, they show on the dial) | Mark a task or assignment done (or not done) |
| Timetable, including one-off changes | Assignments | Edit a task, assignment, exam or idea: rename it, move it, change notes |
| Attendance per subject, and how many classes you can still miss | Exams | Delete a task, assignment, exam or idea |
| Exams with syllabus, topics left, readiness, marks and IPCC results | Ideas | Official attendance from your college portal |
| Assignments, tasks and today's habits | Projects (with the dates you worked on them) | Marks (IA1, quizzes, lab record…) |
| Projects, milestones, ideas | | IPCC calculator marks |

Every change waits on your server and BOVI applies it the next time the app syncs. BOVI checks each one against your data first: it won't create a subject from an attendance update, and it rejects an edit to something that no longer exists. Claude can ask `bovi_pending` what's still waiting and whether each change was applied or rejected (and why).

Deleting works on anything, including things you made yourself, so Claude only deletes what you ask it to.

BOVI syncs when you open it, when you leave it, and about 15 seconds after you change something. While it's closed, Android also lets it send fresh data about every 15 minutes (less often on low battery). That only sends; Claude's changes are applied when you next open BOVI. Each answer from Claude says how fresh the data is.

**Updating the connector:** new tools need the server redeployed. In the `server` folder run `git pull`, then `npx wrangler deploy` (Windows: `npx.cmd wrangler deploy`). Your key and data stay as they are.

## Set it up

You need a computer with [Node.js](https://nodejs.org) 20 or newer, and a free [Cloudflare](https://dash.cloudflare.com/sign-up) account.

1. **Get the code.** Download this repository (Code → Download ZIP) and unzip it, or `git clone` it.
2. **Deploy your server.** In a terminal:
   ```sh
   cd server
   npm install
   npm run setup
   ```
   **On Windows PowerShell**, type `npm.cmd` instead of `npm` (PowerShell blocks `npm` by default): `npm.cmd install`, then `npm.cmd run setup`.

   A browser opens: sign in to Cloudflare and allow access. If Cloudflare asks to **register a workers.dev subdomain**, answer yes and pick any name; it becomes part of your address. The script then deploys your server, creates a random key and prints something like:
   ```
   In the BOVI app → Settings → Claude connector:
      Server   https://bovi-connector.your-name.workers.dev
      Key      9fJ3…
   In Claude (Settings → Connectors → Add custom connector):
      Name     BOVI
      URL      https://bovi-connector.your-name.workers.dev/mcp/9fJ3…
   ```
3. **Connect BOVI.** In the app, open Settings → **Claude connector**, paste the server address and the key, then tap **Connect**. You should see *Connected · Last synced just now*.
4. **Add it to Claude.** In Claude (web, desktop or phone), open Settings → **Connectors** → **Add custom connector**. Name it *BOVI*, paste the connector URL, and save. The BOVI screen in the app also shows this address, with a share button.
5. **Try it.** Ask Claude *"What's on today in BOVI?"*

## Privacy and security

- Your data goes only to your own Cloudflare account. The BOVI developer never sees it.
- The key works like a password: anyone with it, or with the connector URL, can read your BOVI data. Don't share either of them.
- To change the key, delete `server/.bovi-secret`, run `npm run setup` again, then update both BOVI and Claude.
- To stop completely, tap **Disconnect** in BOVI and delete the `bovi-connector` Worker in the Cloudflare dashboard.
- The key is never included in BOVI backups.

## Troubleshooting

| You see | Do this |
|---|---|
| *The server rejected the key* | Copy the key again from the setup output, or from `server/.bovi-secret`. |
| *That address isn't a BOVI connector* | Use the `…workers.dev` address only, without `/mcp/…`. |
| *The server isn't finished setting up* | Run `npm run setup` again. |
| *You need to register a workers.dev subdomain* | Open dash.cloudflare.com → Workers & Pages, choose a subdomain, then run `npm run setup` again. |
| PowerShell: *running scripts is disabled* | Use `npm.cmd` instead of `npm`. |
| `cd server` fails | Your copy of BOVI is older than the connector: `git pull`, or download the ZIP again. |
| Claude says the data may be out of date | Open BOVI so it syncs. If it keeps happening, let BOVI run in the background (Android Settings → Apps → BOVI → Battery → Unrestricted). |
| Claude's change didn't show up | Ask Claude to check `bovi_pending`: it says whether it's still waiting or why BOVI rejected it. |
| Claude can't find a subject | It uses BOVI's subject names; ask it to check `bovi_overview`. |

## For developers

The server is a single Cloudflare Worker with one Durable Object (`server/src`):

- `POST /sync`: the app sends its snapshot (`Authorization: Bearer <key>`) and gets back the changes Claude queued. On the next sync it acknowledges them (`handled`) and says which it rejected and why (`rejected`); the server keeps the last 50 as receipts.
- `POST /mcp/<key>`: an MCP server (Streamable HTTP, stateless JSON responses) with 19 tools:
  - read: `bovi_overview`, `bovi_timetable`, `bovi_attendance`, `bovi_exams`, `bovi_tasks`, `bovi_projects`, `bovi_snapshot`, `bovi_pending`
  - add: `bovi_add_task`, `bovi_add_assignment`, `bovi_add_exam`, `bovi_add_idea`, `bovi_add_project`
  - change: `bovi_complete`, `bovi_update`, `bovi_delete`, `bovi_set_attendance`, `bovi_set_mark`, `bovi_set_ipcc`

  Editing or deleting an item that hasn't reached the app yet changes the queue itself.

Run the tests with `npm test`, and run locally with `npm run dev` (put `BOVI_SECRET=...` in `server/.dev.vars`). The app builds the snapshot in `src/lib/agentSync.ts`, so the server needs none of BOVI's logic.
