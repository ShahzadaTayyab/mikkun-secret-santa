# HANDOVER: Mikkun's Secret Santa (Dec 5, 2026)

Read this first. Where it disagrees with `design/HANDOFF.md`, `README.md` or the old Haiku handover, **this file wins**. Then read `design/HANDOFF.md` (the spec and the Nov 28 decisions) and `README.md`.

On your first commit, copy the "Rules" section at the bottom into a root `CLAUDE.md`, so every future session loads it automatically.

---

## 1. Who and what

- **Tayyab** (GitHub: ShahzadaTayyab) is the organizer, the only super user, and also a player. About 11 to 15 coworkers play, first names only.
- An earlier Claude account built steps 1 to 3, then ran out of usage. **All code is on `main`.** The last commit is `af540a7` (Dec 1). Nothing is unpushed.
- Talk to Tayyab bluntly and briefly. Skip the filler. No em dashes or en dashes in anything you write: chat, docs, commit messages, UI copy. Use commas, periods or parentheses.
- Tayyab is busy (classes plus night shifts). Batch your questions. For small calls, pick the safer option, note it in the build progress, and keep going.

## 2. Verified state (Dec 5, from reading the repo)

**Done on `main`:**
- Vite + React + TS + Tailwind, hash routing, lint. Hosted on Vercel since Dec 5 (see section 6); GitHub Pages is off.
- Supabase migrations (`supabase/migrations/2026112800000{1..5}`): every table has RLS with no policies, and all access goes through security-definer RPCs. SQL tests are in `supabase/tests` (RLS, lockout, 1,000 draws).
- **RPCs for every later step already exist**, with typed wrappers in `src/lib/api.ts`: finish_deal, the weighted single-loop draw, open box, my person, bought, hints, board, guesses, forgive votes, TV reveal, wipe.
- Mikkun component, moods, `useEvilFlip()`, and the dev lab at `#/dev/mikkun`
- Screens: InviteCode, Teaser, Join (name + 4-digit PIN), Wishlist (autosave, Amazon search link), Santa HQ admin, FAQ + menu
- Workflows: deploy, database (tests SQL, then `supabase db push`), keep-alive (pings every 2 days)
- **A2 (Dec 5):** staging build at `/staging/` (banner, `mk-staging-` storage keys, since it shares the origin with production), `npm run seed:staging` (12 fruit-named fake people, refuses anything but the staging ref or localhost), database workflow (push migrates staging only, production only by hand with `PRODUCTION` after a check that staging has every migration), keep-alive pings both and skips a project with no secrets. Every secret is checked against `supabase/projects.json`. One `SUPABASE_ACCESS_TOKEN` serves both projects, so the `STAGING_` set is 4 secrets. Build SHA and time are injected (`src/lib/build.ts`).
- **A3 (Dec 5):** migration `20261205000001_snapshots.sql`: `app_private.snapshots`, `take_snapshot`, `snapshot_data` (every public table, found automatically), `restore_snapshot`, `restore_from_backup` (both snapshot first), `ping()` now takes the daily snapshot, `admin_download_backup` and `admin_backups`, snapshots before the draw and before removing a person, and **the draw keeps nudges**. Santa HQ has a Backups section. Keep-alive is daily. `run.sh` fails any later migration that doesn't start with `take_snapshot`. Calls made: only daily snapshots are pruned to 30 (event snapshots stay until the wipe), and the download leaves out PIN hashes and sessions (4-digit bcrypt can be cracked), so a file restore means everyone sets a new PIN. Also fixed a pre-existing bug: after a PIN reset the Join screen asked for the old PIN (roster said "joined"); the roster now has `has_pin`. Staging round trip passed on Dec 5: backup through the real `admin_download_backup`, rows deleted by hand, `restore_from_backup` made every table match the file (PINs empty, as designed), then `restore_snapshot` brought everything back with PINs.
- **A4 (Dec 5):** migration `20261205000002_events.sql`: `public.app_events` (time, person, first_name, kind, detail, device id, device, OS, browser, raw user agent, build). Device info comes from one header, `x-mikkun-client`, parsed on the phone (`src/lib/device.ts`, names LINE, Instagram, Facebook, WeChat, TikTok, web views as in-app); SQL reads only `user-agent` and that header, never an IP. Data changes log themselves through triggers (wishlist add/edit/delete with old and new values, join, new PIN, PIN reset, login ok/failed/locked, wishlist done, box opened, bought, hints asked/answered, guess, vote, board add); `logout` and `finish_deal` log too (deal outcome and target, every run). `log_view` (throttled 10 min per screen) and `report_error` (20 per device per 10 min, same message once a minute, 300 per hour total) never raise. `log_event` swallows every error, and restores switch logging off (`mikkun.no_log`). Client: failed RPCs, `window.onerror`, unhandled rejections, a router `errorElement` and an outer error boundary all report in the background, with an offline queue. Calls made: `not_logged_in` and `bad_invite` aren't reported (routine), and the crash screen is new copy (see the step summary). `deal_runs` waits for step 8.
- **A5 (Dec 5):** wishlist changes go into a queue kept on the phone per person (`src/lib/wishQueue.ts`): the list updates at once, a loop sends changes in order, retries with backoff (2 s up to 60 s, plus on reconnect), the header shows "Not saved, tap to retry", and the half-typed "Add something" form survives a reload. Changes the server can never accept (over budget, list full, locked) are dropped with a message and an add goes back into the form. Also fixed: an edit followed by Done within 700 ms used to be lost. Migration `20261205000003_wipe_lock.sql`: the wipe is refused until `exchange_at + 14 days` (and with no exchange day), deletes every public table except the event row (future tables included) plus every snapshot, with logging off. `exchange_at` can't be set in the past (re-saving the same value is fine, so the settings form still saves after exchange day), and every change is in the admin log as "from X to Y (Japan time)". Santa HQ shows the wipe locked until its date. Queued error reports now also go out after any successful request, not only on the browser's "online" event.
- **A6 (Dec 5):** migration `20261205000004_show_pairs.sql`: `admin_view_matches` needs no reason (the parameter stays, default null, ignored) and logs every show. Santa HQ's Matches box is now "Pairs" with a "Show pairs (spoils your fun)" tap. Section 7 copy applied: `faq.json` (synced to the README), the deal fine print and confession items 2 to 4 in `design/screens` (the Deal port in step 8 must use that line), README "How the data is protected", and the HANDOFF rules. Tests: nudges kept after the draw, overview has no pairs, pairs RPC logged, wipe refused early. **Phase A code is done; A7 (check on production, then post the invite code) is Tayyab's.**

- **Self-signup and Santa HQ dashboard (Dec 5, pulled forward from step 9):** migrations `20261205000010_self_signup.sql` (see 3b.11) and `20261205000011_hq_dashboard.sql`: `admin_person` (person drawer: wishlist with change history, nudge and deal runs, logins with browser, errors, hints asked and answered without the other person's name, exchange-day status, activity), `admin_health` (system checks incl. last keep-alive ping via `app_private.heartbeat`, snapshot and backup age, DB size; activity with last seen, browser and "stuck" flags; errors filterable by person; draw blockers; after the draw a 4-part integrity check, pass/fail only), `admin_dry_run` ("valid loops in 20,000 samples: N", saves nothing), and drawer fix tools `admin_unlock`, `admin_skip_deal`, `admin_save_wishlist_item`, `admin_delete_wishlist_item` (all in the admin log). Santa HQ now has a Production/Staging switch (opens the other site's HQ; separate logins), tabs (Overview, People, Health, Pairs & log, Settings), a "Needs a nudge" list, the stage picker as a sideways chip row on phones, and the person drawer (tap any name). Still to do from section 5: the Realtime Broadcast live-sync test (with step 10) and undo draw / loop repair (step 11). The staging seed writes no `deal_finished` or login events, so fake people show empty deal runs and logins in the drawer.

**Steps 8 and 10 (Dec 5, original session):** `DealSoon`, `WaitingSoon` and `BoxSoon` are gone; `ComingSoon.tsx` is deleted. See the step 8 and 10 notes below.

- **Dec 6, from production data:** people stopped at the wishlist (I'm done sat below the fold on small iPhones) and nobody finished a deal round. Fixes: I'm done pinned to the bottom and pulsing at 3 wishes; the deal has no Skip for players (organizer skip stays in the drawer) and needs 2 rounds, round 2 starting by itself on the other branch (`finish_deal_run` marks done at 2 runs, migration 17); Mikkun's nudge popup (`src/components/NudgePopup.tsx`) shows each player their next step once per app open with one button there (3+ wishes goes straight to the deal); the Add to Home Screen popup now waits until the deal is done; Santa HQ has a LINE reminder card and home-screen stats (`admin_install_stats`). Tayyab can't post reminders in LINE himself, so the in-app nudge is the main reminder.
- **Open problem (Tayyab, Dec 6): wishlists are too exact.** People search Amazon and paste the exact title and price, so the Santa just buys it and there's no surprise. Options discussed: A) ask for hints not products, drop the Amazon button for players, Mikkun pushes back on pasted-looking wishes; B) with the hint mission, Mikkun (Gemini) rewrites wishes into vague hints for the Santa; C) the Santa sees only some wishes. Not decided yet.

**Placeholders (historical, before Dec 5) in `src/screens/ComingSoon.tsx`:** `DealSoon` (step 4), `WaitingSoon` and `BoxSoon` (step 5). Until the deal ships, nobody can finish it, so the draw stays blocked.

**Not set up yet:**
- **Supabase (done Dec 5):** `mikkun` (`ebneuanqebjabvqxwndf`) and `mikkun-staging` (`fvansimtxhvkrreixblc`), both Tokyo, refs in `supabase/projects.json`, all 9 GitHub secrets set and checked (each build's publishable key works only on its own project). Staging migrates on push. Production got its first schema load through the manual `PRODUCTION` dispatch. Staging has its own invite code, Tayyab as admin and the 12 seeded fake people. The current Supabase CLI needs `db push --remote --yes` in CI, and both projects use the `aws-1-ap-northeast-1` pooler (in `.env.example`).
- **Production:** migrated through `20261205000015` (manual `PRODUCTION` run 47516569784 on Dec 5) and **its Vercel site runs the same build as `main` (48ac72f)**: deal, draw night and the repair tools. No staging mark, so Start over and Redraw refuse there. Tayyab ran `setup_event` and joined as admin. Stage is still Teaser with `registration_at` Dec 6 00:00 JST; nothing opens it automatically, so Tayyab switches to Registration by hand at midnight, then posts the invite code.
- **Deploy order for production:** run the `PRODUCTION` migration first, then deploy the build that needs it. Vercel deploys are still by hand until the Vercel GitHub app gets repo access.
- **pg-safeupdate:** Supabase refuses UPDATE/DELETE without WHERE on API calls, even inside security definer functions; local Postgres doesn't. Always write a WHERE (`where id` on `event`, `where true` for whole-table deletes). Test 13a enforces it.
- Invite code: not posted
- Draw night date/time and exchange day: not decided (ask Tayyab)

**The old handover was wrong about one thing:** it listed the admin "Matches" lookup as unbuilt. It already exists (`admin_view_matches` + the Matches box in `src/screens/Admin.tsx`). Section 3 changes how it works.

- **Step 8 (Dec 5):** `src/screens/Deal.tsx` ports `Deal.dc.html` (every branch, the evil flip through `useEvilFlip`, the approved fine print). Migration `20261205000014_deal_runs.sql`: `deal_runs` (outcome pick/hate/skip, target, the full path of screens and answers, start and finish time; `on delete set null`, names kept) and `finish_deal_run`, which saves the run, sets the nudge from the latest run (0.5 pick, 2 hate, none for skip or fully random) and logs `deal_finished` (with `run_id`), so the HQ drawer keeps working. A run that can't be sent waits on the phone and is retried. The roster now has `ready`.
- **Step 10 (Dec 5):** `Waiting.tsx` (mikan pile of ready people, chips, countdown), `Draw.tsx` (server-synced countdown, spinning chips, "N online" from Presence, box unlocks on the "drawn" Broadcast that Santa HQ sends after Run the draw, with polling every 4 s near draw time as the fallback), `Box.tsx` (3 taps, lid, confetti, tag; `open_my_box` on the third tap), `Person.tsx` (the person's wishlist with Amazon links and "I bought it"; hints come in step 13). Live sync is in `src/lib/live.ts`. Realtime Broadcast and Presence are untested against real Supabase so far (local has none): check them on staging with two phones.
- **Fixing screen (Dec 5):** `MikkunFixing` in `ui.tsx` ("Mikkun is fixing something", Try again) for the offline home screen, failed loads on Box and Person, and the crash screen.
- **Rules added to CLAUDE.md:** every UPDATE/DELETE has a WHERE (pg-safeupdate), and migrations are append-only by number. The build refuses a Supabase URL that doesn't match `supabase/projects.json` for the site (`vite.config.ts`).

- **Repair tools (Dec 5):** migration `20261205000015_repair.sql`. `admin_undo_draw` (typed UNDO, refused once any box is opened, snapshot first, nudges kept, wishlists unlock). `admin_loop_repair` (S -> X -> R becomes S -> R; X is removed; S's box closes again with a "Plot twist" note via `get_me.new_person` and `assignments.repaired_at`; S's hints, "bought it" and board entry for X are cleared; refused if S and R are a don't-match pair unless forced; needs 4+ people; the log never names a pair). Staging only, refused unless `app_private.settings` has `staging = true` (set by `npm run seed:staging`, which refuses production): `admin_staging_reset` (typed START OVER: removes everyone but the admin and the draw, adds the 12 fruit people, opens registration) and `admin_staging_redraw`. All in a Repair box under The draw in Santa HQ. The draw copy now says undo works until someone opens their box. **Staging needs the mark once:** run `npm run seed:staging` (or in the staging SQL editor: `insert into app_private.settings values ('staging','true');`).

- **Journey view (Dec 5, side session):** migration `20261205000016_journey.sql`: `app_private.journey(id)` (milestone times: joined, wishlist 3+, deal, waiting room, box opened, bought, last seen, problems in 24 h; times come from `app_events` with fallbacks such as `joined_at` or the 3rd wishlist add, since the staging seed writes few events), `admin_person` adds `journey`, `trouble` (client errors, wrong PINs, lockouts with screen and phone) and `deal_runs` now read from `deal_runs` with the full path (organizer skips come from the log), and `admin_progress` (everyone's milestones, no names). Santa HQ: the person drawer opens with a step tracker (time per step, time between steps, current step orange, amber when stuck over 24 h, red trouble markers under the step they happened in, repeats folded into one "N times"), the secret deal as a chat replay per run (latest marked "counts", with the nudge), and the People table shows a dot strip per person. The old Errors block in the drawer is folded into the tracker.

## 3. New decisions (Dec 5, override everything older)

1. **One super user: Tayyab's own admin account (Santa HQ).** It sees everything. There is no second admin account and no separate HQ login. Management agreed that pairs come out on exchange day anyway, so it's fine for him to have access. He has promised not to look.
   - Pairs stay hidden by default behind a **"Show pairs (spoils your fun)"** tap. Every reveal is logged in the audit log. **Drop the typed-reason requirement.**
   - `admin_overview` still never includes pairs. Pairs only come from the dedicated logged RPC.
2. **Save everything,** so that if something breaks, a person or Claude can finish any step by hand from the data (even run the draw manually).
   - **Deal:** save every finished run (outcome `pick` / `hate` / `skip`, the target, the full branch path of choices, and timestamps) in a new table such as `deal_runs`. The latest run still sets the nudge. **Nudges are no longer deleted in the draw transaction.** They're kept until the wipe.
   - **Wishlist:** log every add, edit and delete with the old and new values, so a deleted item can be recovered.
   - The super user sees each person's deal runs and nudge, before and after the draw.
3. **Never store PINs readable** (they stay bcrypt). **Never store IP addresses.**
4. **Per-person logging.** Store an `app_events` record (time, person, kind, detail jsonb, device, OS, browser, raw user agent) for: login ok/failed/locked, join, logout, every wishlist change, wishlist done, deal finished, box opened, bought, hint asked/answered, guess, vote, board add, and throttled screen views (for "last seen"). The browser field must detect in-app browsers (LINE, Instagram, etc.). Parse the user agent on the client and send it with the RPCs.
5. **Client error reporting:** `window.onerror`, `unhandledrejection`, a React error boundary, and every failed RPC go to a `report_error` RPC (screen, error code, message, device/browser, person if known). Rate-limit it per device. **Logging is fire-and-forget: it must never block or break a user action,** including when offline.
6. **Health page inside Santa HQ** (details in section 5).
7. **Staging:** use a second free Supabase project for testing and rehearsal. Details in section 6.
8. **The draw still runs once,** with two super-user safety valves. Both take a snapshot first and both are logged:
   - **Undo draw:** allowed only while zero boxes have been opened, with a typed confirm.
   - **Loop repair:** if someone drops out after the draw, their Santa inherits their person. Remove the dropout, and only the affected Santa sees a new person, with a short Mikkun note.
9. **Hints (step 6):** build them after draw night. Ship canned Mikkun lines first. Add the Gemini Edge Function only if Tayyab provides a key. Gemini never receives names.
10. **Copy has to stay honest** now that answers are saved and visible to the organizer. The exact wording is in section 7. These are the only approved design changes.

### 3b. Answers to the code check (Dec 5, override everything older)

After reading the code, Tayyab settled these:

1. **Production never auto-migrates, not even once.** A2 (the new database workflow) is built and pushed before any GitHub secret exists. After that, staging migrates on push, and production gets its first schema load through the manual `PRODUCTION` dispatch.
2. **Nudges:** `admin_run_draw` stops deleting them. `tests.sql` checks they're kept after the draw.
3. **Pairs:** the typed reason goes away everywhere (`admin_view_matches`, `tests.sql`, the Admin UI). The "Show pairs (spoils your fun)" tap replaces it, still logged.
4. **Wipe and exchange day:** the wipe is refused until `now() >= exchange_at + 14 days`. Every `exchange_at` change is logged with the old and new value. Moving exchange day earlier after the draw is allowed (the party date can really change), but `exchange_at` can never be set to a time in the past, before or after the draw. That stops backdating. The wipe test sets a past `exchange_at` with a direct UPDATE first.
5. **`ping()`:** replaced in an additive migration as a writing (volatile) function. It snapshots only when the newest snapshot is over 20 hours old and keeps the last 30, so anonymous calls can't bloat it. It still returns `wipe_due` for the keep-alive.
6. **Dry run:** shows "Valid loops in 20,000 samples: N". If N is 0, it's red with "The draw will fail, loosen the don't-match pairs". It saves nothing and returns no loop.
7. **Confession item 4 keeps the joke:** "The 'do you hate them' question? Also saved. Gomen ne. It all gets wiped 14 days after today." (Section 7 is updated to match.)
8. **Admin wipe copy** (`Admin.tsx`, the wipe section) points to the "Download full backup" button instead of `npm run backup`.
9. **Stale docs** (HANDOFF rules, README, FAQ including "Who can see the matches?") are rewritten in A6.
10. **Removing a person:** `deal_runs` and `app_events` never cascade. Their `participant_id` and `target_id` use `on delete set null`, and each row stores `first_name` (and the target's first name) so the logs stay readable. The wipe deletes these tables explicitly. Nudges keep cascading, so a removed person never affects the draw.

11. **Self-signup (Dec 5):** Tayyab doesn't know everyone's name, so people type their own first name on Join ("+ New here?") while the stage is Registration (`join_new`, migration `20261205000010`). Names are cleaned (trimmed, single spaces, first letter capitalized, 1 to 20 characters, at least one letter), unique ignoring case, capped at 40 people. A name the organizer added without a PIN is claimed, not duplicated. After joining, the name is on the roster and people log in by tapping it. Santa HQ can rename anyone (tap the name, logged) and remove people before the draw. Risk accepted: someone could sign up under a coworker's name first; the fix is rename or remove in Santa HQ.

**Still true from before (don't reopen):** the invite code is required for `get_public_state`, join and login, and only its hash is stored. First names only, noindex. 4-digit PIN, and 5 wrong tries locks the name for 10 minutes. A PIN reset keeps everything. Wishlists hold 3 to 5 items, ¥3,000 max each, and lock at the draw. The draw is refused until everyone has joined, has 3+ items and has finished or skipped the deal; it's one random loop, nobody gets themselves, "don't match" pairs are respected, and it runs on the server. The reveal board is opt-in and give-to-get. Max 3 hints per Santa, and the receiver only sees Mikkun's wording. Data is wiped 14 days after exchange day. The designs are the spec.

## 4. Data safety (top priority)

Once registration opens, coworkers' data can't be replaced. Asking people to re-enter it is the failure Tayyab cares about most. Supabase free has **no automatic backups** (only Pro and up), so all of this is on us.

- **Production is never touched destructively.** No `db reset`, no drop, truncate or recreate of a table with data, and no reseeding against production. Migrations are **additive only** (new tables, columns and functions, `create or replace function`). If data needs reshaping, use an additive migration with a backfill, tested on staging first.
- **Every production migration starts with** `select app_private.take_snapshot('migration <name>');`
- **In-database snapshots:** an `app_private.snapshots` table (id, taken_at, reason, data jsonb holding every public table). Snapshots are taken automatically before: the draw, undo draw, loop repair, removing a person, and every production migration. Also take a **daily** one: change keep-alive to daily, and replace `ping()` (additive migration, now a writing function) so it takes a snapshot when the newest is over 20 hours old. Keep the last 30, so anonymous pings can't bloat the table. `ping()` still returns `wipe_due`.
- **Restore** is done by `app_private.restore_snapshot(id)` and `app_private.restore_from_backup(jsonb)`, run from the SQL editor only and never exposed to the browser. **Do a full round trip on staging** (download, wipe, restore, check) before registration opens, and document it in the README.
- **Off-site backup:** a "Download full backup" button in Santa HQ. It saves one JSON file with every table (pairs, nudges, deal runs, logs included) plus a short `about` field that explains the shape, so Claude can process it by hand later. Log every download. The health page shows how old the backup is and turns red past 24 hours between registration and exchange day. `npm run backup` (pg_dump) stays as an optional extra.
- **Wishlist on a bad connection:** keep unsaved input in localStorage, retry automatically, and show "Not saved, tap to retry". Never drop what someone typed.
- **Wipe:** the server refuses it until `now() >= exchange_at + 14 days` (and refuses it while `exchange_at` is empty). The wipe also deletes snapshots, logs, `deal_runs` and `app_events` explicitly (it has to really delete everything).
- **Exchange day can't be backdated:** `exchange_at` can never be set to a time in the past, before or after the draw. Moving it earlier to a future time is fine. Every change is logged with the old and new value.
- **Removing a person:** before the draw only (as now), with a snapshot first. After the draw, use loop repair instead. Their `deal_runs` and `app_events` rows stay (`on delete set null`, with `first_name` stored on each row). Their nudges cascade away.
- **Production never auto-migrates,** not even the first schema load. The GitHub secrets are added only after the A2 workflow is pushed.

## 5. Santa HQ, the super-user console

Keep the existing layout and look: stage switcher, tiles, people, the draw, don't-match pairs, settings, audit log, wipe. Add the following. Mobile first, because Tayyab will mostly use it on his phone.

- **Person drawer** (tap a name) shows everything about that person: step, wishlist (with change history), deal runs and current nudge, login history (time, result, device, browser), activity timeline, their errors, hints asked and answered (raw text plus Mikkun's text), guess, forgive vote, board, box opened, bought. It also has fix tools, all logged: reset PIN, unlock, edit or add a wishlist item for them, and mark their deal as skipped for them (so one stuck person can't block the draw).
- **Pairs:** hidden until he taps "Show pairs (spoils your fun)", and logged. Each pair shows box opened and bought.
- **Health:**
  - *System:* database reachable plus round-trip time, latest applied migration, server clock vs phone clock, last keep-alive ping, newest snapshot age, last backup download age, a live-sync test (send and receive one Realtime Broadcast), and the build SHA plus build time (inject `GITHUB_SHA` at build).
  - *Draw checks:* before the draw, the blockers list (it exists already) and a **dry run** that runs the sampler and reports "valid loop exists: yes/no" and how many valid loops it found, without saving anything. After the draw, an **integrity check**: everyone has exactly 1 Santa and 1 person, it's a single loop covering everyone, nobody has themselves, and no don't-match pair. Each check shows pass/fail.
  - *Errors:* all client errors, newest first, filterable by person
  - *Activity:* last seen and browser per person, plus "stuck" flags (for example, joined over 24 hours ago with a wishlist under 3)
- **Backups:** the download button and a list of snapshots (time, reason, size). Restore stays SQL-only, not a button.
- **Repair:** undo draw (only while no box is opened) and loop repair (section 3, item 8)

## 6. Staging and deploys

**Dec 5 update (overrides the Pages details below):** the sites moved to Vercel so the address is short and doesn't show Tayyab's GitHub name: **https://mikkun-santa.vercel.app** (production) and **https://mikkun-santa-staging.vercel.app** (staging). Two Vercel projects built from `main` with `vercel.json`, env vars set in each Vercel project (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_STAGING=true` on staging). Separate origins now, so staging no longer shares localStorage with production (the `mk-staging-` prefix stays anyway). `.vercelignore` is an allowlist so CLI deploys never upload `.env`. The `deploy.yml` Pages workflow is replaced by `check.yml` (lint + build). The Santa HQ switch links to both URLs (`src/lib/build.ts`).


- Tayyab owns both Supabase projects, both in region **Northeast Asia (Tokyo)**: `mikkun` (production) and `mikkun-staging`. Walk him through creating them and the GitHub secrets one step at a time: the existing 5 for production plus a `STAGING_` set.
- **Staging site:** build it a second time into a `/staging/` subfolder of the same Pages deployment, pointing at the staging project. It gets a visible "STAGING" banner, noindex, and its own invite code. That way it can be tested on real phones.
- **Seed script:** `npm run seed:staging` creates about 12 fake people with wishlists and deal runs. It **refuses to run unless the URL matches the staging project ref.**
- **Database workflow:** push to `main` runs the tests, then migrates **staging** automatically. **Production migrates only on a manual `workflow_dispatch`** whose input must be the word `PRODUCTION`, and only after staging is checked. This includes production's first schema load.
- **Draw night live sync:** RLS has no policies, so Realtime `postgres_changes` won't deliver anything (and it would be the wrong channel anyway). Use **Broadcast** for the countdown and the "draw done" signal, with polling `get_public_state` every few seconds as a fallback. Verify this on staging with several phones.

## 7. Copy changes (approved, keep Mikkun's tone)

Show Tayyab the final strings in your step summary.

- **Deal fine print** (`Deal.dc.html` line 223, in the React port): "Fine print: your final answer can nudge the odds a tiny bit. Mikkun saves your answers, and the organizer can see them. Wiped 14 days after exchange day."
- **FAQ "Mikkun's secret deal"** (`src/content/faq.json`, then `npm run faq`): drop "The chat stays on your phone and is never sent or saved." Replace the fine-print paragraph with: "Fine print (yes, really): your final answer can nudge the odds a tiny bit. The app saves your answers so the organizer can fix things if something breaks. He can see them, but he promised not to look. Everything is wiped 14 days after exchange day." Keep the replay paragraph.
- **FAQ "Who can see the matches?":** "The draw is random and done by the app. The organizer can see everything in the app, only to fix problems, and he promised not to peek. Every time the pairs are shown on his page, it's logged. Everyone else only ever sees their own person."
- **FAQ "What happens to my data?":** "Only first names, your wishlist, and what the game needs. The app also logs what happens (logins, saves, errors, which phone and browser) so the organizer can fix problems. No IP addresses, and nobody can see your PIN. Sent over HTTPS and stored encrypted by our database provider (Supabase). Everything is wiped 14 days after exchange day. Mata ne!"
- **Confession** (`Confession.dc.html`, items 2 to 4): "2. I kept every one of them. For 'safety'." / "3. The organizer could see them. He swears he didn't look." / "4. The 'do you hate them' question? Also saved. Gomen ne. It all gets wiped 14 days after today."
- **README "How the data is protected"** and the HANDOFF rules: update them to match sections 3 and 4.

## 8. Build order

**Phase A, safety foundation (before the invite code goes out):**
1. Tayyab creates both Supabase projects and secrets, with you guiding him. Run `app_private.setup_event(...)` on both (he types the invite code himself, never in chat or code).
2. Staging site, seed script, and the manual production-migrate workflow
3. Snapshots, the daily snapshot via `ping()`, the restore functions, and the backup download, with the round trip tested on staging
4. `app_events` logging, device/browser parsing, `report_error`, and the error boundary
5. Wishlist local draft + retry, and the wipe locked until the wipe date
6. Copy changes from section 7. Update the tests: nudges are now kept after the draw, overview still has no pairs, pairs RPC is logged, wipe is refused early.
7. Check it on production with Tayyab's own phone. **Then he posts the invite code.**

**Phase B (ship within a day or two of the invite, since nobody can finish without it):**
8. Step 4: port `design/screens/Deal.dc.html` to replace `DealSoon`. It saves each run (section 3, item 2) and calls `finish_deal` with at most one nudge (0.5 pick, 2 hate, none for skip).
9. Santa HQ: person drawer, Show pairs, health page (system, activity, errors, blockers, dry run)

**Phase C (before draw night):**
10. Step 5: waiting room (`WaitingSoon`), live draw night (Broadcast plus polling), unwrap (`BoxSoon`)
11. Integrity check, undo draw, loop repair
12. **Full rehearsal on staging** with real phones: iPhone Safari, Android Chrome, the LINE in-app browser, draw night with several phones, unwrap, loop repair, undo, backup and restore. **Only after it passes** does Tayyab set the draw date in Santa HQ.

**Phase D (before exchange day):**
13. Step 6: hints (canned first, then Gemini if a key exists), the question screen, "bought it"
14. Step 7: exchange-day TV screens (loop reveal, detective board, confession plus forgive vote)
15. Step 8: the full test checklist from HANDOFF, plus: logging failures never break the app, the backup/restore round trip, and the migration safety rules

After each step: commit, push, update "Build progress" in `design/HANDOFF.md`, the README status table, and section 2 of this file.

## 9. Ask Tayyab (don't guess)

- Draw night date and time (JST), and exchange day: only after the Phase C rehearsal passes
- The roster (he adds names in Santa HQ) and the don't-match pairs
- A Gemini API key (Phase D, optional)
- Any visual change beyond section 7

## Rules (copy into CLAUDE.md)

- This file overrides `design/HANDOFF.md` and the README where they disagree. The designs in `design/screens` are the visual spec. The only approved changes are in section 7.
- Mobile first. Test at 360px wide. iPhone Safari, Android Chrome and the LINE in-app browser must all work.
- **Production data is sacred:** additive migrations only, snapshot first, staging first, manual production migrate. Never reset, drop, truncate or reseed production. Seed scripts refuse to run on production.
- Never put the service-role key, database password, access token, invite code or Gemini key in code, commits, logs or chat. The publishable key in the site is expected.
- Every new RPC is `security definer` with `set search_path = ''`. It works out the caller from the token, never from an ID the phone sends. Add a test for each one in `supabase/tests/tests.sql`.
- Logging and error reporting are fire-and-forget and must never block a user action.
- No readable PINs. No IP addresses.
- No Realtime `postgres_changes`. Use Broadcast plus polling.
- Writing style everywhere (chat, docs, commits, UI copy): short, plain English, no em dashes or en dashes. UI copy is English first, with only Japanese words everyone knows.
- Commit and push after each step. Update the build progress and status tables.
- Talk to Tayyab bluntly, without filler. Batch questions. For small calls, choose the safer option and note it.
