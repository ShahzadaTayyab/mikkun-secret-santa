-- Mikkun's Secret Santa: tables, constraints, row-level security.
-- Clients never touch tables. Every table has RLS on and NO policies, and all
-- table privileges are revoked from the API roles. Access is only through the
-- security-definer RPC functions in later migrations.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- Internal helpers live here. PostgREST only exposes "public", so nothing in
-- this schema can be called from the browser.
create schema if not exists app_private;
revoke all on schema app_private from public;

-- ---------------------------------------------------------------------------
-- Event (single row)
-- ---------------------------------------------------------------------------
create table public.event (
  id               boolean primary key default true check (id),
  stage            text not null default 'teaser'
                   check (stage in ('teaser','registration','waiting','draw','shopping','exchange','done')),
  budget_yen       integer not null default 3000 check (budget_yen between 500 and 50000),
  invite_hash      text,                       -- sha256 of the normalized invite code
  registration_at  timestamptz,
  draw_at          timestamptz,
  exchange_at      timestamptz,
  drawn_at         timestamptz,                -- set once, by the draw
  reveal_index     integer not null default 0, -- exchange-day TV progress
  updated_at       timestamptz not null default now()
);
insert into public.event (id) values (true);

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------
create table public.participants (
  id           uuid primary key default gen_random_uuid(),
  first_name   text not null check (char_length(btrim(first_name)) between 1 and 30),
  pin_hash     text,                           -- bcrypt; null until joined (or after a PIN reset)
  step         text not null default 'invited'
               check (step in ('invited','joined','wishlist','deal_done')),
  is_admin     boolean not null default false,
  joined_at    timestamptz,
  failed_pins  integer not null default 0,
  locked_until timestamptz,
  created_at   timestamptz not null default now()
);
create unique index participants_first_name_key on public.participants (lower(btrim(first_name)));

create table public.sessions (
  token_hash     text primary key,             -- sha256 of the token; the raw token stays on the phone
  participant_id uuid not null references public.participants(id) on delete cascade,
  created_at     timestamptz not null default now(),
  expires_at     timestamptz not null
);
create index sessions_participant_idx on public.sessions (participant_id);

-- ---------------------------------------------------------------------------
-- Wishlists
-- ---------------------------------------------------------------------------
create table public.wishlist_items (
  id             uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  title          text not null check (char_length(btrim(title)) between 1 and 120),
  price_yen      integer not null check (price_yen > 0),   -- <= budget is checked in the RPC
  sort           integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index wishlist_items_participant_idx on public.wishlist_items (participant_id, sort);

-- Phase 2 (gift quiz). No RPC uses it yet.
create table public.likes (
  participant_id uuid not null references public.participants(id) on delete cascade,
  key            text not null,
  value          text not null,
  primary key (participant_id, key)
);

-- ---------------------------------------------------------------------------
-- Draw inputs and result
-- ---------------------------------------------------------------------------
create table public.exclusions (
  person_a uuid not null references public.participants(id) on delete cascade,
  person_b uuid not null references public.participants(id) on delete cascade,
  note     text check (char_length(note) <= 40),
  primary key (person_a, person_b),
  check (person_a < person_b)                  -- stored once, blocks both directions
);

-- Deal nudges. One row per giver; the latest finished deal replaces it.
-- Never returned by any RPC. Deleted in the draw transaction.
create table public.nudges (
  giver_id  uuid primary key references public.participants(id) on delete cascade,
  target_id uuid not null references public.participants(id) on delete cascade,
  weight    numeric(2,1) not null check (weight in (0.5, 2)),
  check (giver_id <> target_id)
);

create table public.assignments (
  giver_id    uuid primary key references public.participants(id) on delete restrict,
  receiver_id uuid not null unique references public.participants(id) on delete restrict,
  created_at  timestamptz not null default now(),
  check (giver_id <> receiver_id)
);

-- ---------------------------------------------------------------------------
-- After the draw
-- ---------------------------------------------------------------------------
create table public.box_opens (
  participant_id uuid primary key references public.participants(id) on delete cascade,
  opened_at      timestamptz not null default now()
);

create table public.hint_questions (
  id          uuid primary key default gen_random_uuid(),
  giver_id    uuid not null references public.participants(id) on delete cascade,
  question    text not null check (char_length(question) between 1 and 200),
  mikkun_text text not null check (char_length(mikkun_text) between 1 and 300),
  answer      text check (char_length(answer) <= 200),
  hint_text   text check (char_length(hint_text) <= 300),
  created_at  timestamptz not null default now(),
  answered_at timestamptz
);
create index hint_questions_giver_idx on public.hint_questions (giver_id);

create function app_private.hint_questions_cap() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('hint_cap:' || new.giver_id::text));
  if (select count(*) from public.hint_questions where giver_id = new.giver_id) >= 3 then
    raise exception 'out_of_questions';
  end if;
  return new;
end $$;
create trigger hint_questions_cap before insert on public.hint_questions
  for each row execute function app_private.hint_questions_cap();

create table public.gift_status (
  giver_id  uuid primary key references public.participants(id) on delete cascade,
  bought_at timestamptz not null default now()
);

-- Opt-in reveal board: a giver who adds their own pair.
create table public.board_pairs (
  giver_id uuid primary key references public.assignments(giver_id) on delete cascade,
  added_at timestamptz not null default now()
);

create table public.guesses (
  participant_id   uuid primary key references public.participants(id) on delete cascade,
  guessed_santa_id uuid not null references public.participants(id) on delete cascade,
  created_at       timestamptz not null default now(),
  check (participant_id <> guessed_santa_id)
);

create table public.forgive_votes (
  participant_id uuid primary key references public.participants(id) on delete cascade,
  vote           boolean not null,             -- true = forgive, false = NEVER
  created_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Admin audit log (match views, PIN resets, draw, wipe…)
-- ---------------------------------------------------------------------------
create table public.admin_audit (
  id         bigint generated always as identity primary key,
  admin_name text not null,
  action     text not null,
  reason     text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Lock everything down
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['event','participants','sessions','wishlist_items','likes','exclusions',
                           'nudges','assignments','box_opens','hint_questions','gift_status',
                           'board_pairs','guesses','forgive_votes','admin_audit'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
  end loop;
end $$;

revoke all on all sequences in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from public, anon, authenticated;
alter default privileges in schema public revoke all on sequences from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
