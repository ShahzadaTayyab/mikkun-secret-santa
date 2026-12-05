-- A3: in-database snapshots, restore (SQL editor only), the backup download, and a
-- daily snapshot through ping(). Additive: new table and functions, plus
-- create-or-replace of ping, admin_run_draw and admin_remove_person.
--
-- Every LATER migration must start with:
--   select app_private.take_snapshot('migration <file name>');
-- (supabase/tests/run.sh checks this.) This one can't, because it creates take_snapshot.

-- ---------------------------------------------------------------------------
-- Snapshots: a full copy of every public table, inside the database.
-- ---------------------------------------------------------------------------
create table app_private.snapshots (
  id         bigint generated always as identity primary key,
  taken_at   timestamptz not null default now(),
  reason     text not null,
  size_bytes integer not null,
  data       jsonb not null
);
create index snapshots_taken_at_idx on app_private.snapshots (taken_at desc);
alter table app_private.snapshots enable row level security;
revoke all on table app_private.snapshots from public, anon, authenticated;

-- Every public table, parents before children (follows the foreign keys), so a
-- restore can insert in this order and delete in reverse. New tables are picked up
-- automatically.
create function app_private.public_tables_ordered() returns text[]
language plpgsql stable set search_path = '' as $$
declare
  remaining text[];
  ordered   text[] := '{}';
  pick      text[];
begin
  select coalesce(array_agg(c.relname::text order by c.relname), '{}') into remaining
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p');
  while cardinality(remaining) > 0 loop
    select array_agg(t order by t) into pick
      from unnest(remaining) t
     where not exists (
       select 1
         from pg_constraint k
         join pg_class parent on parent.oid = k.confrelid
         join pg_namespace pn on pn.oid = parent.relnamespace
        where k.contype = 'f'
          and k.conrelid = format('public.%I', t)::regclass
          and pn.nspname = 'public'
          and parent.relname::text <> t
          and parent.relname::text = any (remaining));
    if pick is null then raise exception 'foreign key cycle among: %', remaining; end if;
    ordered := ordered || pick;
    remaining := array(select t from unnest(remaining) t where t <> all (pick));
  end loop;
  return ordered;
end $$;

-- Newest applied migration version on Supabase (null on a plain local Postgres).
create function app_private.latest_migration() returns text
language plpgsql stable set search_path = '' as $$
declare v text;
begin
  if to_regclass('supabase_migrations.schema_migrations') is null then return null; end if;
  execute 'select max(version) from supabase_migrations.schema_migrations' into v;
  return v;
end $$;

-- {"tables": {"<table>": [rows as JSON objects]}, "migration": "<version>"}
create function app_private.snapshot_data() returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  t    text;
  rows jsonb;
  out  jsonb := '{}';
begin
  foreach t in array app_private.public_tables_ordered() loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t) into rows;
    out := out || jsonb_build_object(t, rows);
  end loop;
  return jsonb_build_object('tables', out, 'migration', app_private.latest_migration());
end $$;

-- Takes a snapshot and returns its id. Daily snapshots keep only the newest 30.
-- Snapshots taken before a risky action or a migration are kept until the wipe.
create function app_private.take_snapshot(p_reason text) returns bigint
language plpgsql volatile set search_path = '' as $$
declare
  d      jsonb := app_private.snapshot_data();
  new_id bigint;
begin
  insert into app_private.snapshots (reason, size_bytes, data)
  values (coalesce(nullif(btrim(p_reason), ''), 'manual'), octet_length(d::text), d)
  returning id into new_id;
  delete from app_private.snapshots
   where reason = 'daily'
     and id not in (select id from app_private.snapshots where reason = 'daily' order by id desc limit 30);
  return new_id;
end $$;

-- ---------------------------------------------------------------------------
-- Restore. SQL editor only (app_private is unreachable from the browser).
--   select app_private.restore_snapshot(<id>);
--   select app_private.restore_from_backup($backup$ <the whole downloaded file> $backup$::jsonb);
-- Both take a 'before restore' snapshot first, so a restore can itself be undone.
-- Tables in the backup are emptied and refilled; tables not in it are left alone.
-- ---------------------------------------------------------------------------
create function app_private.restore_from_backup(p_data jsonb) returns text
language plpgsql volatile set search_path = '' as $$
declare
  tabs      jsonb := coalesce(p_data -> 'tables', p_data);
  present   text[];
  t         text;
  cols      text;
  before_id bigint;
  i         integer;
  r         record;
  ignored   text[];
begin
  if jsonb_typeof(tabs) is distinct from 'object'
     or jsonb_typeof(tabs -> 'event') is distinct from 'array'
     or jsonb_array_length(tabs -> 'event') <> 1 then
    raise exception 'not a Mikkun backup: it needs tables.event with exactly one row';
  end if;

  before_id := app_private.take_snapshot('before restore');
  present := array(select x from unnest(app_private.public_tables_ordered()) x where tabs ? x);
  ignored := array(select k from jsonb_object_keys(tabs) k where k <> all (present));

  -- Children first, so foreign keys never block the delete.
  for i in reverse cardinality(present) .. 1 loop
    execute format('delete from public.%I', present[i]);
  end loop;

  -- Parents first. Only the columns the backup has, so newer columns get their defaults.
  foreach t in array present loop
    continue when jsonb_array_length(tabs -> t) = 0;
    select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into cols
      from pg_attribute a
     where a.attrelid = format('public.%I', t)::regclass
       and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
       and (tabs -> t -> 0) ? a.attname::text;
    execute format('insert into public.%I (%s) overriding system value select %s from jsonb_populate_recordset(null::public.%I, $1)',
                   t, cols, cols, t)
      using tabs -> t;
    -- Move identity counters past the restored ids.
    for r in select a.attname from pg_attribute a
              where a.attrelid = format('public.%I', t)::regclass and a.attidentity <> '' loop
      execute format('select setval(pg_get_serial_sequence(%L, %L), coalesce((select max(%I) from public.%I), 0) + 1, false)',
                     'public.' || t, r.attname, r.attname, t);
    end loop;
  end loop;

  return format('restored %s tables%s. The state from before is snapshot %s.',
                cardinality(present),
                case when cardinality(ignored) > 0 then ' (ignored unknown: ' || array_to_string(ignored, ', ') || ')' else '' end,
                before_id);
end $$;

create function app_private.restore_snapshot(p_id bigint) returns text
language plpgsql volatile set search_path = '' as $$
declare d jsonb;
begin
  select data into d from app_private.snapshots where id = p_id;
  if d is null then raise exception 'no snapshot with id %', p_id; end if;
  return app_private.restore_from_backup(d);
end $$;

-- ---------------------------------------------------------------------------
-- Keep-alive, now with a daily snapshot. Anonymous callers can't bloat the table:
-- at most one snapshot per 20 hours, and only the newest 30 daily ones are kept.
-- Nothing happens before anyone is on the roster.
-- ---------------------------------------------------------------------------
create or replace function public.ping() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare e public.event;
begin
  perform pg_advisory_xact_lock(hashtext('mikkun:daily_snapshot'));
  if exists (select 1 from public.participants)
     and not exists (select 1 from app_private.snapshots where taken_at > now() - interval '20 hours') then
    perform app_private.take_snapshot('daily');
  end if;
  select * into e from public.event;
  return jsonb_build_object(
    'ok', true,
    'wipe_due', e.exchange_at is not null
                and now() > e.exchange_at + interval '14 days'
                and exists (select 1 from public.participants));
end $$;

-- ---------------------------------------------------------------------------
-- Santa HQ: download a full backup (one JSON file) and list the snapshots.
-- The file leaves out PIN hashes (4-digit PINs can be brute-forced from a hash) and
-- sessions. After restoring from a file, everyone sets a new PIN on the Join screen,
-- like a PIN reset: nothing else is lost.
-- ---------------------------------------------------------------------------
create function public.admin_download_backup(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  a    public.participants := app_private.require_admin(p_token);
  d    jsonb;
  tabs jsonb;
begin
  perform app_private.audit(a, 'download_backup');   -- first, so the file includes it
  d := app_private.snapshot_data();
  tabs := (d -> 'tables') - 'sessions';
  tabs := jsonb_set(tabs, '{participants}', coalesce((
    select jsonb_agg(x || '{"pin_hash": null}'::jsonb) from jsonb_array_elements(tabs -> 'participants') x), '[]'::jsonb));
  return jsonb_build_object(
    'about', 'Mikkun''s Secret Santa, full backup. "tables" has every row of every table in the database, '
             'as JSON objects (column: value). Key tables: participants (people), wishlist_items, '
             'nudges (deal weights: 0.5 = pick them, 2 = hate them), deal_runs and app_events (if present), '
             'assignments (the draw: giver_id gives to receiver_id), exclusions (don''t-match pairs), '
             'admin_audit (the organizer log). PIN hashes and sessions are left out on purpose: after a '
             'restore everyone sets a new PIN on the Join screen and nothing else is lost. To restore, in the '
             'Supabase SQL editor run: select app_private.restore_from_backup($backup$ <this whole file> $backup$::jsonb); '
             'It takes a snapshot of the current state first.',
    'app', 'mikkun-secret-santa',
    'format', 1,
    'exported_at', now(),
    'migration', d -> 'migration',
    'tables', tabs);
end $$;

create function public.admin_backups(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token);
begin
  return jsonb_build_object(
    'last_download_at', (select max(created_at) from public.admin_audit where action = 'download_backup'),
    'snapshots', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'taken_at', s.taken_at, 'reason', s.reason, 'size_bytes', s.size_bytes)
                       order by s.id desc)
        from app_private.snapshots s), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------------
-- Snapshot before the draw and before removing a person. The draw no longer
-- deletes nudges (HANDOVER 3b.2): they stay until the wipe.
-- ---------------------------------------------------------------------------
create or replace function public.admin_run_draw(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token);
        e public.event; ids uuid[]; loop_ids uuid[]; n integer; blockers jsonb;
begin
  select * into e from public.event for update;      -- serializes concurrent presses
  if e.drawn_at is not null or exists (select 1 from public.assignments) then
    raise exception 'already_drawn';
  end if;
  blockers := app_private.draw_blockers();
  if jsonb_array_length(blockers) > 0 then raise exception 'not_everyone_ready'; end if;

  perform app_private.take_snapshot('before draw');

  select array_agg(id order by id) into ids from public.participants;
  loop_ids := app_private.pick_loop(ids);
  n := array_length(loop_ids, 1);

  insert into public.assignments (giver_id, receiver_id)
  select loop_ids[i], loop_ids[(i % n) + 1] from generate_series(1, n) as i;

  update public.event set drawn_at = now(), stage = 'shopping', updated_at = now();
  perform app_private.audit(a, 'run_draw');
  return jsonb_build_object('ok', true, 'people', n);
end $$;

create or replace function public.admin_remove_person(p_token text, p_participant_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); name text;
begin
  perform app_private.require_not_drawn();
  if p_participant_id = a.id then raise exception 'cannot_remove_yourself'; end if;
  select first_name into name from public.participants where id = p_participant_id;
  if name is null then raise exception 'not_found'; end if;
  perform app_private.take_snapshot('before removing ' || name);
  delete from public.participants where id = p_participant_id;
  perform app_private.audit(a, 'remove_person', name);
end $$;

-- ---------------------------------------------------------------------------
-- Fix: after a PIN reset (or a restore from a backup file) a person has joined_at but
-- no PIN. The roster said "joined", so the Join screen asked for the old PIN and
-- login answered not_joined. The roster now also says has_pin, and Join uses it.
-- ---------------------------------------------------------------------------
create or replace function public.get_public_state(p_invite text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e public.event;
begin
  perform app_private.check_invite(p_invite);
  select * into e from public.event;
  return jsonb_build_object(
    'stage', e.stage,
    'budget_yen', e.budget_yen,
    'registration_at', e.registration_at,
    'draw_at', e.draw_at,
    'exchange_at', e.exchange_at,
    'drawn', e.drawn_at is not null,
    'server_now', now(),
    'roster', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'first_name', p.first_name,
                                          'joined', p.pin_hash is not null or p.joined_at is not null,
                                          'has_pin', p.pin_hash is not null)
                       order by p.first_name)
        from public.participants p), '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------------
-- Grants: only the two new admin RPCs are callable from the browser.
-- ---------------------------------------------------------------------------
revoke execute on function public.admin_download_backup(text), public.admin_backups(text) from public, anon, authenticated;
revoke execute on all functions in schema app_private from public, anon, authenticated;
grant execute on function public.admin_download_backup(text), public.admin_backups(text) to anon, authenticated;
