# Mikkun's Secret Santa

A small Secret Santa web app for 11–15 coworkers, starring Mikkun, a mikan in a Santa suit with a dark side.

- **Site:** static Vite + React + TypeScript + Tailwind, on Vercel: **https://mikkun-santa.vercel.app** (the real game) and **https://mikkun-santa-staging.vercel.app** (testing, fake people, STAGING banner). Hash routing, so refreshes never 404.
- **Data and logic:** Supabase (free tier). Every table has row-level security with **no policies**; the browser can only call the database functions in [`supabase/migrations`](supabase/migrations).
- **Spec and designs:** [`design/HANDOFF.md`](design/HANDOFF.md) and [`design/screens`](design/screens).

## Status

Build order and plan: [`HANDOVER.md`](HANDOVER.md) section 8.

| Step | State |
| --- | --- |
| HANDOFF 1 to 3: setup, Mikkun, invite code, teaser, join, wishlist, Santa HQ, FAQ | Done |
| A1. Supabase projects, secrets, `setup_event` (Tayyab) | Waiting on Tayyab |
| A2. Staging site, seed script, manual production migrate | Done |
| A3. Snapshots, restore, backup download | Done (staging round trip passed Dec 5) |
| A4. Event logging, error reporting | Done |
| A5. Wishlist local draft, wipe lock | Done |
| A6. Copy changes, test updates | Done |
| A7. Check on production, post the invite code | |
| B. The secret deal, Santa HQ person drawer, pairs, health | |
| C. Waiting room, draw night, unwrap, repair tools, rehearsal | |
| D. Hints, bought it, exchange-day TV, test checklist | |

## One-time setup

There are two Supabase projects: `mikkun` (production, the real game) and `mikkun-staging` (testing and rehearsal, with fake people). Production never migrates on its own.

### 1. Supabase (do it twice: `mikkun`, then `mikkun-staging`)
1. Create a project at [supabase.com](https://supabase.com), region **Northeast Asia (Tokyo)**, Free plan. Generate the database password and save it in a password manager.
2. Note the **project ref** (the part before `.supabase.co` in the Project URL) and the **publishable key** (Project Settings, API Keys).
3. Once, for both: **Account, Access Tokens**: create one token for GitHub Actions.

### 2. Project refs in the repo
Put both refs in [`supabase/projects.json`](supabase/projects.json) and push. Refs aren't secret (they're in the built site). The workflows and the seed script compare every secret against this file, so a swapped secret fails instead of touching the wrong project.

### 3. GitHub
1. **Settings, Secrets and variables, Actions**, add:

   | Secret | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | production Project URL |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | production publishable key |
   | `SUPABASE_PROJECT_REF` | production ref |
   | `SUPABASE_DB_PASSWORD` | production database password |
   | `SUPABASE_ACCESS_TOKEN` | the access token (works for both projects) |
   | `STAGING_VITE_SUPABASE_URL` | staging Project URL |
   | `STAGING_VITE_SUPABASE_PUBLISHABLE_KEY` | staging publishable key |
   | `STAGING_SUPABASE_PROJECT_REF` | staging ref |
   | `STAGING_SUPABASE_DB_PASSWORD` | staging database password |

### 4. Schema
- **Staging:** run the **Database** workflow by hand with the input empty (later, every push to `main` that changes `supabase/` does this).
- **Production:** only after staging is checked, run the **Database** workflow by hand and type `PRODUCTION`. It refuses if staging is missing any migration.
- **Sites (Vercel):** two projects, `mikkun-santa` and `mikkun-santa-staging`, both built from `main` with `vercel.json`. Each has its own env vars set in Vercel: `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for its Supabase project, plus `VITE_STAGING=true` on staging. `.vercelignore` is an allowlist, so a CLI deploy never uploads `.env`. Auto-deploy on push needs the Vercel GitHub app to have access to this repo (GitHub, Settings, Applications, Vercel, Configure). Without it, deploy by hand: `vercel deploy --prod` from a folder linked to each project.
- The **Check** workflow lints and builds every push. GitHub Pages is switched off (it was the old home).

### 5. Invite code and admin (on each project, in its SQL Editor)
Use a different code for staging. Type it yourself, never paste it anywhere else:

```sql
select app_private.setup_event('YOUR-INVITE-CODE', 'YourFirstName');
```

Then open the site, enter the invite code, pick your name and set your PIN. You're the admin. Re-running the line changes the code.

### 6. Fake people on staging
Put `STAGING_DB_URL` in `.env` (see `.env.example`), then:

```bash
npm run seed:staging
```

It adds 12 fake people (fruit names) with wishlists and finished deals. `-- --fresh` also deletes every non-admin person and the draw. It refuses to run against anything but the staging ref (or a local database).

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

**Invite link:** `https://mikkun-santa.vercel.app/#/?code=YOUR-CODE` fills in the code for people.

| Command | What it does |
| --- | --- |
| `npm run build` | Type-check and build to `dist/` |
| `npm run seed:staging` | 12 fake people on staging (refuses production) |
| `npm run lint` | oxlint |
| `npm run test:sql` | Runs every migration and the SQL test suite against a local Postgres (`PGHOST`, `PGPORT`, `PGUSER`) |
| `npm run faq` | Copies `src/content/faq.json` into the FAQ section below |
| `npm run port:mikkun` | Regenerates `MikkunArt.tsx` from `design/screens/Mikkun.dc.html` after a design change |
| `npm run backup` | Local backup (see below) |

## How the data is protected

- All access goes through `security definer` functions with a fixed `search_path`. They work out who you are from your session token, never from an ID the phone sends. Every table has row-level security with no policies, and the browser role has no table rights at all.
- PINs are 4 digits, stored only as bcrypt hashes, never readable. 5 wrong tries locks the name for 10 minutes. Session tokens are stored as SHA-256 hashes; the token itself stays on the phone. The backup file leaves PIN hashes out.
- The invite code is stored as a SHA-256 hash and is needed to see the name list, join or log in. First names only, and every page is `noindex`.
- **One super user:** the organizer's own admin account sees everything, only to fix problems. The pairs stay hidden behind a **Show pairs (spoils your fun)** tap, and every show is saved to the admin log. The admin overview never includes pairs or nudges.
- **Everything is saved,** so a person (or Claude) can finish any step by hand from the data: every wishlist add, edit and delete (old and new values), every deal answer, nudges (kept until the wipe), logins, errors, and which phone and browser. **No IP addresses** are ever stored: the database reads only the user agent and the app's own device header.
- Logging and error reports are fire-and-forget: they never block or break what someone is doing, even offline.
- The draw runs on the server in one transaction: once only, one random loop, nobody gets themselves, "don't match" pairs respected, and only when everyone is done. Deal nudges (0.5 or 2) shift the odds a little. A snapshot is taken first.
- **Production data is never touched destructively:** migrations are additive, each one starts with a snapshot, staging gets them first, and production only migrates by hand (the word `PRODUCTION`).
- `supabase/tests/tests.sql` checks all of this, including 1,000 test draws, the backup round trip, the event log and that the browser role can't read any table.

## Data wipe and backups

Supabase Free has no automatic backups, so the app keeps its own.

- **Snapshots in the database** (`app_private.snapshots`): a full copy of every table, taken automatically before the draw, before removing a person, before every restore and at the start of every migration, plus one a day (the keep-alive's `ping()` takes one when the newest is over 20 hours old; the newest 30 daily ones are kept). Santa HQ lists them under **Backups**.
- **Download full backup** (Santa HQ, Backups): one JSON file with every table, plus an `about` field that explains it. It leaves out PIN hashes (a 4-digit PIN can be cracked from its hash) and sessions, so after restoring from a file everyone sets a new PIN on the Join screen, like a PIN reset. Nothing else is lost. Every download is logged. Keep the file private: it has wishlists, deal answers and the pairs.
- **Restore** (Supabase SQL editor only, never from the site). Both take a `before restore` snapshot first, so a restore can be undone:

  ```sql
  -- from a snapshot (ids are listed in Santa HQ, Backups)
  select app_private.restore_snapshot(42);
  -- from a downloaded file: paste the whole file between the $backup$ markers
  select app_private.restore_from_backup($backup$ {...the file...} $backup$::jsonb);
  ```

- **Round trip check** (on staging, before registration opens): seed staging, download a backup in Santa HQ, wipe (or delete a few rows by hand in the SQL editor), run `restore_from_backup` with the file, then check Santa HQ shows the same people, wishlists and settings, and log in again with a new PIN. `supabase/tests/tests.sql` (section 13b) runs the same round trip on every push.
- **Wipe:** everything is deleted 14 days after exchange day, including the logs and snapshots. The server refuses it any earlier, and exchange day can't be moved into the past. Press **Wipe all data** on the admin page (type `WIPE`). From that day on, the **Keep-alive** workflow fails on purpose so GitHub emails you a reminder.
- **Laptop backup (optional):** `npm run backup` writes `backups/mikkun-<date>.sql` with `pg_dump`. It needs `SUPABASE_DB_URL` in `.env` and the PostgreSQL 17 client tools. Never commit or upload it.
- **Keep-alive:** free Supabase projects pause after a week of low activity, so a GitHub Actions cron calls `ping()` on both projects every day.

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

It's a prank. Mikkun offers to "rig" the draw for you.

Fine print (yes, really): your final answer can nudge the odds a tiny bit. The app saves your answers so the organizer can fix things if something breaks. He can see them, but he promised not to look. Everything is wiped 14 days after exchange day.

Want to take an answer back? Play the deal again. Only your last run counts.

### Who can see the matches?

The draw is random and done by the app. The organizer can see everything in the app, only to fix problems, and he promised not to peek. Every time the pairs are shown on his page, it's logged. Everyone else only ever sees their own person.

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

Only first names, your wishlist, and what the game needs. The app also logs what happens (logins, saves, errors, which phone and browser) so the organizer can fix problems. No IP addresses, and nobody can see your PIN. Sent over HTTPS and stored encrypted by our database provider (Supabase). Everything is wiped 14 days after exchange day. Mata ne!

<!-- FAQ:END -->
