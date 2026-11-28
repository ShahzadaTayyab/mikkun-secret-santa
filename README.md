# Mikkun's Secret Santa

A small Secret Santa web app for 11–15 coworkers, starring Mikkun, a mikan in a Santa suit with a dark side.

- **Site:** static Vite + React + TypeScript + Tailwind, on GitHub Pages (hash routing, so refreshes never 404).
- **Data and logic:** Supabase (free tier). Every table has row-level security with **no policies**; the browser can only call the database functions in [`supabase/migrations`](supabase/migrations).
- **Spec and designs:** [`design/HANDOFF.md`](design/HANDOFF.md) and [`design/screens`](design/screens).

## Status

| Step (from HANDOFF) | State |
| --- | --- |
| 1. Setup: repo, Pages deploy, schema + RLS + RPCs, keep-alive | Done |
| 2. Mikkun component + `useEvilFlip()` (see `#/dev/mikkun`) | Done |
| 3. Invite code, teaser, join, wishlist, admin (Santa HQ), FAQ menu | Done |
| 4. The secret deal | Next (placeholder screen for now) |
| 5. Waiting room, draw night (Realtime), unwrapping | |
| 6. Hint mission (Edge Function + Gemini) | |
| 7. Exchange-day TV screens | |
| 8. Test checklist | |

## One-time setup

### Supabase
1. Create a project at [supabase.com](https://supabase.com) (region: **Northeast Asia (Tokyo)**). Save the database password in a password manager.
2. **Project Settings → API Keys:** copy the **Project URL** and the **publishable key**.
3. **Account → Access Tokens:** create a token for GitHub Actions.

### GitHub
1. **Settings → Pages → Source:** GitHub Actions.
2. **Settings → Secrets and variables → Actions → New repository secret**, add:

   | Secret | Where it comes from |
   | --- | --- |
   | `VITE_SUPABASE_URL` | Project URL |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | publishable key |
   | `SUPABASE_PROJECT_REF` | the part before `.supabase.co` in the URL |
   | `SUPABASE_DB_PASSWORD` | the database password |
   | `SUPABASE_ACCESS_TOKEN` | the access token |

3. Push to `main` (or run the **Database** workflow by hand). It tests the SQL, then creates every table and function in Supabase. The **Deploy** workflow publishes the site.

### Set the invite code and the admin
In Supabase, open **SQL Editor** and run, with your own code (8+ letters/digits) and your first name:

```sql
select app_private.setup_event('YOUR-INVITE-CODE', 'YourFirstName');
```

Then open the site, enter the invite code, pick your name and set your PIN. You're the admin. Add everyone else from the admin page and post the invite code in the group chat. Re-running the line changes the code.

### Keys
- The **publishable key** ends up in the built site. That's expected: it can only call the RPC functions, never read a table.
- The **database password** and **access token** live only in GitHub secrets (and your password manager).
- The **secret / service-role key** is never used by this app. Never put it in the code or the site.
- Locally, copy `.env.example` to `.env`. It's git-ignored.

## Develop

```bash
npm install
npm run dev
```

Open `http://localhost:5173/#/dev/mikkun` for the Mikkun lab (every mood, outfit and the evil flip).

**Try the whole app without Supabase:** run the migrations into a local Postgres database, then start the
dev API (a tiny stand-in for Supabase's API that calls the same functions as the browser role):

```bash
PGDATABASE=mikkun_dev node scripts/dev-api.mjs
```

```bash
VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_PUBLISHABLE_KEY=dev npm run dev
```

**Invite link:** `https://<user>.github.io/<repo>/#/?code=YOUR-CODE` fills in the code for people.

| Command | What it does |
| --- | --- |
| `npm run build` | Type-check and build to `dist/` |
| `npm run lint` | oxlint |
| `npm run test:sql` | Runs every migration and the SQL test suite against a local Postgres (`PGHOST`, `PGPORT`, `PGUSER`) |
| `npm run faq` | Copies `src/content/faq.json` into the FAQ section below |
| `npm run port:mikkun` | Regenerates `MikkunArt.tsx` from `design/screens/Mikkun.dc.html` after a design change |
| `npm run backup` | Local backup (see below) |

## How the data is protected

- All access goes through `security definer` functions with a fixed `search_path`. They work out who you are from your session token, never from an ID the phone sends.
- PINs are 4 digits, stored as bcrypt hashes. 5 wrong tries locks the name for 10 minutes. Session tokens are stored as SHA-256 hashes; the token itself stays on the phone.
- The invite code is stored as a SHA-256 hash and is needed to see the name list, join or log in.
- Players only ever see their own match. The admin overview never includes matches or nudges. The admin **Matches** tab needs a typed reason, and every look is saved to the audit log shown on the admin page.
- The draw runs on the server in one transaction: once only, one random loop, nobody gets themselves, "don't match" pairs respected, and only when everyone is done. Deal nudges (0.5 or 2) shift the odds a little and are deleted in the same transaction.
- `supabase/tests/tests.sql` checks all of this, including 1,000 test draws and that the browser role can't read any table.

## Data wipe and backups

- **Wipe:** everything is deleted 14 days after exchange day. Press **Wipe all data** on the admin page (type `WIPE`). From that day on, the **Keep-alive** workflow fails on purpose so GitHub emails you a reminder.
- **Backup:** `npm run backup` on your laptop writes `backups/mikkun-<date>.sql`. It needs `SUPABASE_DB_URL` in `.env` and the PostgreSQL 17 client tools (`pg_dump`). The file contains names, wishlists and matches: never commit it or upload it anywhere. Good moments: after registration closes and right after the draw.
- **Keep-alive:** free Supabase projects pause after a week of low activity, so a GitHub Actions cron calls `ping()` every 2 days.

## FAQ ("How it works")

<!-- FAQ:START (generated from src/content/faq.json by `npm run faq`) -->

_Hehe~ you have questions? Mikkun has answers. Mostly honest ones._

### How does the draw work?

The app makes one big gift loop: you give to someone, they give to someone else, and it goes all the way around the room and back to you.

Nobody ever gets themselves. Pairs the organizer marks as "don't match" (couples, people at the same desk) never get each other.

### When is the draw?

Once everyone is done: joined, at least 3 things on their wishlist, and Mikkun's deal finished or skipped.

The organizer runs it once, on draw night. It can't be redone, so nobody gets missed and nobody gets a do-over.

### Budget and wishlist

¥3,000 max per item. Put 3 to 5 things on your list. Every change saves itself.

Type the item and its price. The "Look it up on Amazon" button opens an amazon.co.jp search for it so you can check the price.

You can edit your list until the draw. After that it locks so your Santa can shop.

### Mikkun's secret deal

It's a prank. Mikkun offers to "rig" the draw for you. The chat stays on your phone and is never sent or saved.

Fine print (yes, really): your final answer can nudge the odds a tiny bit. Only the nudge is saved: who it's about and a number. It's deleted the moment the draw runs, and nobody ever sees it, not even the organizer.

Want to take an answer back? Play the deal again. Only your last run counts.

### Who can see the matches?

The draw is random and done by the app.

Only the admin can look up matches, only to fix problems, and every look is logged. The log (when and why) is on the admin page.

Everyone else only ever sees their own person.

### I forgot my PIN

After 5 wrong tries your name locks for 10 minutes. Gomen ne, rules are rules.

Ask the organizer to reset your PIN, then pick your name again and set a new one. Your wishlist, deal and person are all still there. Nothing is lost.

### The hint mission

After the draw, you can send your person up to 3 questions. Mikkun asks them in his own words, so your writing can't give you away.

Your person answers, and Mikkun brings you back a playful hint, not their exact words. They never learn who asked.

### The reveal board

Totally optional. After the draw you can put your own pair on the board ("I'm Haruka's Santa").

You can only see the board after adding your pair. Everyone on the board will see you're your person's Santa, and your person will too if they're on the board. It can't be undone.

It's one big loop, so if almost everyone reveals, the last pairs can be guessed.

### Exchange day

Bring your gift. Before the reveal, guess who your Santa is in the app.

On the big screen, Mikkun walks around the loop one pair at a time, and the detective board shows who guessed right.

Stay for the end. Mikkun has something to confess.

### What happens to my data?

Only first names, your wishlist, and what the game needs. Sent over HTTPS and stored encrypted by our database provider (Supabase).

Everything is wiped 14 days after exchange day. Mata ne!

<!-- FAQ:END -->
