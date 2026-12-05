# Mikkun's Secret Santa: design handoff for Claude Code

These are the design files for the app. Each screen is one `.dc.html` file: plain HTML and inline CSS, plus a small template layer. Port them to the real app: Vite + React + TypeScript + Tailwind, deployed as a static site to GitHub Pages (use hash routing so refreshes never 404), with Supabase for the database and server logic. This file is the full spec: if anything conflicts with an older plan, this file wins. Match the look, copy and animations exactly.

## How to read a .dc.html file

- `{{ name }}` inserts a value returned by the `renderVals()` method in the `<script type="text/x-dc">` block at the bottom.
- `<sc-if value="{{ flag }}">…</sc-if>` renders only when the flag is true.
- `<sc-for list="{{ items }}" as="item">…</sc-for>` repeats for each item.
- `<dc-import name="Mikkun" mood="evil" size="210">` mounts the Mikkun component (`Mikkun.dc.html`) with those props.
- `class Component extends DCLogic` is a React class component without `render()`. `this.state`, `setState` and lifecycle methods work as in React.
- `<a href="Other.dc.html">` links between screens in the prototype. In the app these become routes.
- `support.js` and `canvas.json` belong to the design tool. Ignore them, except that `canvas.json` lists every screen and its size.

## Screens, in flow order

| File | Screen | Notes |
| --- | --- | --- |
| Main.dc.html | Cover / mood sheet | Not an app screen. Shows the look and all 8 moods |
| Mikkun.dc.html | Mikkun component | Build this first, as a React component with `mood` and `size` props |
| Transform.dc.html | The evil flip | Short flip used for every punchline. Turn it into a reusable `useEvilFlip()` hook |
| Outfits.dc.html | Mikkun Claus | Final outfit, the scarf option, and the evil form Mikrampus |
| Teaser.dc.html | 1 Teaser | Mikkun sleeps in a kotatsu. Tap him 5 times and he flips evil |
| Join.dc.html | 2 Join | Pick your name, set a 4-digit PIN |
| Wishlist.dc.html | 3 Wishlist | Autosaves every edit. Person types item + price. "Look it up on Amazon" opens amazon.co.jp search for that item. Over ¥3,000 = "Nani?!" |
| Deal.dc.html | 4 Mikkun's secret deal | The prank. Full branching script is in this file's `renderVals()` |
| Waiting.dc.html | 5 Waiting room | Joined people pile up as mikans on a kotatsu |
| Draw.dc.html | 6 Draw night | Live, synced countdown. Face-down names spin |
| Reveal.dc.html | 7 Unwrap | Tap the box 3 times. The lid flies off, confetti, the tag drops |
| Hints.dc.html | 8 Wishlist + hint mission | Santa spends up to 3 questions. Mikkun delivers them and returns a playful hint |
| Ask.dc.html | 8b What the person sees | Mikkun pops up with the question. The person never learns who asked |
| BigReveal.dc.html | 9 Exchange day, TV | 1280×720 big screen. The loop reveal and detective board |
| Confession.dc.html | 10 Exchange day, TV | Mikkun's confession, forgive vote, photo countdown |
| Admin.dc.html | 11 Organizer dashboard | Responsive page. Never shows matches |

## Mikkun

- One SVG, viewBox 200×200, drawn from layered parts. Moods: `cute`, `naughty` (wink + whistle, used while making the deal), `teary` (huge watery eyes), `sus`, `crack`, `evil`, `why`, `sorry`, `sleep`.
- Each mood shows or hides its face group and sets the body animation (SMIL `animateTransform`). Keep SMIL or move it to Framer Motion or GSAP, but match the timing.
- In evil mode the hat, leaf, arms and feet hide. Horns, claws, flames, glitch ghosts, glowing cracks, slit eyes and a chomping grin appear.
- The mascot sits behind this one component, so the artwork can be swapped later without touching any screen.

## The evil flip (short, the same for every punchline)

1. 0.0–0.9 s: mood `crack`. A quick head jerk (rotate wind-up and snap), the hat pops off and tumbles off-screen, the 3 hairs spring up (`hat="off" hair="spiky"`), cracks glow, and a red vignette fades in. Text "Ho… ho…".
2. 0.9 s: a white flash for 120 ms.
3. 0.9–3.7 s: Mikrampus. Mood `evil`, scale 1.22, screen shake, flames, scanlines, glitch shout ("HO HO HO" the first time, then the step's own shout), bass drop and laugh, phone vibrates on Android.
4. Then the punchline's follow-up, back to cute with the hat on.

Keep it under 4 seconds total. Respect `prefers-reduced-motion`: switch the shakes and glitches to simple fades.

## Mikkun Claus outfit

- Default `outfit="suit"`: red Santa suit wrapped on the lower body (fluffy white trim, dark belt, gold buckle), white gloves with red cuffs, little black boots, a mini white beard below the mouth. No glasses, no mustache.
- Evil form, Mikrampus: same suit gone dark (grey fur, glowing red buckle), beard gone, gloves replaced by claws, horns, 3 spiky hairs.

## Look

- Fonts (Google Fonts): Fredoka 500–700 for headings and buttons, M PLUS Rounded 1c for body text, Nosifer for evil shouts only, DotGothic16 for the hacker terminal, Gochi Hand for the gift tag name.
- Sweet theme: background #FFE6EF with #FFC9DA polka dots, ink #3A2117, muted #8A4B35, mikan #FF8A1F (shadow #E8590C), strawberry #FF4F7B, borders #FFC0D3, tears #8FD3FF, ribbon gold #FFD84D.
- Scary theme: #12060A to #5A0A16 radial background, blood #FF2D55, pale text #FFD7DE, glitch cyan #3EF0FF.
- Buttons: pill shapes, at least 56 px tall, with a solid 5 px drop shadow in a darker shade.
- Copy is English first, with only Japanese words everyone knows (kawaii, sugoi, nani?!, onegai, gomen ne, arigatou, kanpai, mata ne).

## Rules the code must keep

(Updated Dec 5 to match `HANDOVER.md` sections 3 and 4, which win where anything here disagrees.)

- The secret deal runs on the phone, but every finished run is saved (outcome, target, the path of choices, timestamps) so the organizer can fix things. The latest run sets the nudge. Nudges are kept until the wipe.
- The draw is one random loop, nobody gets themselves, "don't match" pairs are respected, and it runs on the server.
- The organizer's admin account is the one super user and sees everything, only to fix problems. The admin overview never returns assignments or nudges. Pairs come only from the "Show pairs (spoils your fun)" tap (every show logged) and the exchange-day TV reveal.
- Save everything (wishlist history, deal runs, logins, errors, device and browser) in `app_events` and friends. Never store PINs readable or IP addresses. Logging never blocks a user action.
- Production data is sacred: additive migrations, a snapshot first, staging first, production by hand. Daily snapshots and the backup download are the safety net (Supabase Free has no backups).
- Names in the designs are sample data.

## Backend (GitHub Pages + Supabase free)

- The site on GitHub Pages is static. All data and logic live in Supabase: Postgres with row-level security. Clients only call database functions (RPC), never tables directly.
- Login: name + 4-digit PIN, checked inside a database function (bcrypt via pgcrypto). It returns a session token that stays on the phone. Lock a name for 10 minutes after 5 wrong PINs.
- Progress: save every wishlist edit as it happens, plus a `step` per person (joined, wishlist, deal done). After login, resume at that step.
- Wishlists can be edited until the draw, then they lock. After the draw, "My wishlist" and "My person" are always visible.
- The draw runs once, in one transaction. No redo. It refuses to run if assignments exist, and unless EVERY roster person is done: joined, 3+ wishlist items, deal finished or skipped. The admin overview lists who is blocking it; the organizer can remove a no-show first. Unique constraints: one giver and one receiver per person.
- Keep-alive: a GitHub Actions cron pings both projects every day (free projects pause after a week of low activity); each ping takes the daily snapshot. Download a backup from Santa HQ at least daily between registration and exchange day.

## Deal nudges (the prank affects the odds a little)

- The nudge is `giver_id`, `target_id` and a `weight` (0.5 for "pick them", 2 for "hate them"). Every finished run is also saved in full (see Rules).
- The latest finished run of the deal counts, so people can replay to take back an answer.
- Draw: generate about 20,000 random single loops that respect the "don't match" pairs. Score each loop by multiplying the weights along it, then pick one with probability proportional to its score. Nudges are kept (not deleted) until the wipe.
- The deal's fine print and Mikkun's confession both tell people this, including that the answers are saved and the organizer can see them.

## AI and price check (Supabase Edge Functions hold every key)

- Price: no API. The person types the price. The "Look it up on Amazon" button links to `https://www.amazon.co.jp/s?k=<item, URL-encoded>`.
- Mikkun's voice: Gemini API free tier via an Edge Function. Use it to rewrite questions in Mikkun's voice (this hides the Santa's writing style) and to turn answers into playful hints. Fall back to canned lines if the call fails.
- Never send names or matches to the AI. Send only the question and the answer. Cap it at 3 questions per Santa.
- Note: Gemini's free tier can use what you send to improve Google's products. Keep prompts free of personal details.

## Wording rules

- Never ask whether someone "likes" or "loves" a coworker. Use "Are you sure you don't want to pick {name}?". The "hate" joke is fine.

## Phase 2 idea: Mikkun's gift quiz

- For people who can't think of a wishlist: about 6 playful "this or that" questions (cozy or adventurous, sweet or salty, useful or cute, at home or out…).
- AI Mikkun suggests 3–5 items under ¥3,000, each with an Amazon search link. The person picks which ones go on their list.
- Send the AI only the answers, never names.

## Tables

`participants` (id, display_name, pin_hash, step, is_admin, joined_at) · `sessions` (token, participant_id, expires_at) · `wishlist_items` (participant_id, title, price_yen ≤ budget, sort) · `likes` (participant_id, key, value) · `exclusions` (person_a, person_b) · `event` (stage, budget_yen, registration_at, draw_at, exchange_at) · `nudges` (giver_id, target_id, weight; kept until the wipe) · `app_events` (the per-person log) · `deal_runs` (step 8) · `assignments` (giver_id, receiver_id) · `hint_questions` (giver_id, question, mikkun_text, answer, hint_text, created_at; max 3 per giver) · `gift_status` (giver_id, bought_at) · `guesses` (participant_id, guessed_santa_id) · `forgive_votes` (participant_id, vote).

## Build order

1. Setup: the repo, Vite + React + TS + Tailwind, a GitHub Actions deploy to Pages, the Supabase schema with row-level security, the RPC functions, and the keep-alive cron.
2. The Mikkun component (port the SVG and moods from Mikkun.dc.html) and a `useEvilFlip()` hook.
3. Join (name + PIN), the autosaving wishlist with the Amazon button, the teaser, and the organizer admin page.
4. The secret deal: the client-only script, then write nudges when it finishes.
5. The waiting room, the weighted single-loop draw function, the live draw night (Supabase Realtime), and unwrapping.
6. The hint mission (Edge Function + Gemini, with canned fallback lines), the person's question screen, and "bought it".
7. The exchange-day TV screens (loop reveal, detective board, confession + forgive vote).
8. Run the test checklist: iPhone Safari, Android Chrome, the LINE in-app browser, 1,000 test draws, no assignments in admin responses, the PIN lockout.

Steps 1–5 must be live before draw night. Steps 6–7 can follow.

## Decisions (Nov 28, override anything above)

- Invite code: posted in the group chat. `get_public_state`, `join` and `login` all need it; only its sha256 hash is stored. The phone remembers it. First names only. Pages carry `<meta name="robots" content="noindex">`.
- Admin text for the draw: "Runs once. Can't be undone." (replaces "Locks once anyone opens their box" in Admin.dc.html).
- Admin can reset any PIN at any time. Nothing is lost: the person picks their name again and sets a new PIN.
- Reveal board (opt-in, give-to-get): after the draw, "Put my pair on the board" behind a confirm screen: "Everyone on the board will see that you're {person}'s Santa. Your person will see it too if they're on the board. This can't be undone." You can view the board only after adding your own pair (server-enforced). Note on the board: "It's one big loop, so if almost everyone reveals, the last pairs can be guessed."
- Hints: the receiver only ever sees Mikkun's wording, never who asked. Max 3 per Santa.
- In-app FAQ ("How it works"), linked from the menu on every screen; same text in the README (`src/content/faq.json`, synced with `npm run faq`).
- Data is wiped 14 days after exchange day: admin "Wipe all data" button; the keep-alive workflow fails (GitHub emails a reminder) once the wipe is due.
- Backups: `npm run backup` on the organizer's laptop only. Never committed, never a workflow artifact.
- Security: HTTPS, Supabase encryption at rest, RLS on every table with no policies, all access through security-definer RPCs. No extra crypto.

## Build progress (Dec 5)

- **Repair tools done (Dec 5):** undo draw (until a box is opened), loop repair, and staging-only Start over and Redraw, in Santa HQ.
- **Journey view done (Dec 5):** the Santa HQ person drawer shows each person's steps with times, where they got stuck, every deal run as a chat replay, and red problem markers. The People table has a progress strip.
- **Steps 8 and 10 done (Dec 5):** the deal (`Deal.tsx`, every run saved in `deal_runs`), waiting room, draw night (Broadcast plus polling), unwrap and the person's wishlist page. Next: undo draw and loop repair, then the full staging rehearsal on real phones.

`HANDOVER.md` in the repo root is now the source of truth and the plan (Phase A to D). The Dec 1 notes below are kept for history.

- **A2 done:** the staging copy builds into `/staging/` (banner, its own phone storage), `npm run seed:staging` (refuses anything but the staging ref), database workflow migrates staging on push and production only by hand with `PRODUCTION`, keep-alive pings both. Project refs go in `supabase/projects.json`.
- **A3 done:** snapshots (daily via `ping()`, before the draw, removing a person, restores and migrations), restore functions (SQL editor only), the "Download full backup" button. The draw keeps nudges now.
- **A4 done:** `app_events` log (triggers plus a few RPCs), device and browser parsed on the phone and sent in the `x-mikkun-client` header, `report_error` and `log_view`, error boundary. All fire-and-forget.
- **A5 done:** wishlist changes queue on the phone and retry ("Not saved, tap to retry"), the add form survives a reload, the wipe is locked until 14 days after exchange day, and exchange day can't be backdated.
- **A6 done:** the approved copy (deal fine print, FAQ, confession, README) and "Show pairs (spoils your fun)" in Santa HQ (no typed reason, still logged).
- **Next:** A7: Tayyab checks production on his phone, then posts the invite code. Then Phase B.

## Build progress (Dec 1)

- **Done and on `main`:** steps 1–3. Vite app, Supabase migrations + SQL tests (`supabase/tests`), deploy / database / keep-alive workflows, Mikkun component (`src/components/mikkun`, generated from `design/screens/Mikkun.dc.html` by `npm run port:mikkun`), `useEvilFlip()`, `#/dev/mikkun` lab, invite code, Teaser, Join, Wishlist, Santa HQ (admin), FAQ + menu.
- **Placeholders to replace:** `src/screens/ComingSoon.tsx` — `DealSoon` (step 4), `WaitingSoon` and `BoxSoon` (step 5). Until step 4 ships nobody can finish the deal, so the draw stays blocked.
- **Next:** step 4, the secret deal (port `design/screens/Deal.dc.html`; the chat stays on the phone; at the end call `api.finishDeal()` with at most one nudge, 0.5 for "pick them", 2 for "hate them", or nothing for skip). Registration opens about Dec 3.
- **Then:** step 5 (waiting room, live draw night with Supabase Realtime, unwrap), 6 (hints + Gemini Edge Function), 7 (exchange-day TV), 8 (test checklist).
- **All RPCs already exist** (`supabase/migrations`, typed wrappers in `src/lib/api.ts`), including the draw, board, hints, guesses, forgive votes and TV reveal. New screens mostly just call them.
- **Supabase project not created yet.** The organizer will do the README "One-time setup". Until then the live site shows a "still getting dressed" page, and the Database workflow skips the migration.
- **Testing without Supabase:** load the migrations into a local Postgres, run `node scripts/dev-api.mjs`, and start Vite with `VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_PUBLISHABLE_KEY=dev` (see README). Check every screen at 360px wide.
