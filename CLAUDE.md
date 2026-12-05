# CLAUDE.md

Read `HANDOVER.md` first. It is the source of truth and overrides `design/HANDOFF.md` and `README.md`.

## Rules
- `HANDOVER.md` overrides `design/HANDOFF.md` and the README where they disagree. The designs in `design/screens` are the visual spec. The only approved changes are in section 7.
- Mobile first. Test at 360px wide. iPhone Safari, Android Chrome and the LINE in-app browser must all work.
- **Production data is sacred:** additive migrations only, snapshot first, staging first, manual production migrate. Never reset, drop, truncate or reseed production. Seed scripts refuse to run on production.
- Never put the service-role key, database password, access token, invite code or Gemini key in code, commits, logs or chat. The publishable key in the site is expected.
- Every new RPC is `security definer` with `set search_path = ''`. It works out the caller from the token, never from an ID the phone sends. Add a test for each one in `supabase/tests/tests.sql`.
- **Every UPDATE and DELETE needs a WHERE clause,** even on the single-row `event` table (`where id`) and for whole-table deletes (`where true`, also in dynamic `execute format(...)`). Supabase runs API requests with pg-safeupdate, which refuses them otherwise; local Postgres doesn't, so only test 13a catches it.
- **Migrations are append-only by number.** Use the number after `ls supabase/migrations | tail -1`. `supabase db push` refuses a migration numbered below the newest one already applied.
- Logging and error reporting are fire-and-forget and must never block a user action.
- No readable PINs. No IP addresses.
- No Realtime `postgres_changes`. Use Broadcast plus polling.
- Writing style everywhere (chat, docs, commits, UI copy): short, plain English, no em dashes or en dashes. UI copy is English first, with only Japanese words everyone knows.
- Commit and push after each step. Update the build progress and status tables.
- Talk to Tayyab bluntly, without filler. Batch questions. For small calls, choose the safer option and note it.
