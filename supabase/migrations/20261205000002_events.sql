select app_private.take_snapshot('migration 20261205000002_events.sql');

-- A4: per-person event log and client error reports.
--
-- Device info: the app sends one header on every request, x-mikkun-client, with the
-- device, OS and browser it parsed from the user agent (in-app browsers like LINE
-- included) and a random device id. PostgREST exposes request headers to SQL. Only
-- user-agent and x-mikkun-client are ever read: never an IP address.
--
-- Logging never blocks or breaks a user action: app_private.log_event swallows every
-- error, and restores and the wipe switch it off (mikkun.no_log).
-- Rows keep the person's first_name and survive removing them (on delete set null).

create table public.app_events (
  id             bigint generated always as identity primary key,
  at             timestamptz not null default now(),
  participant_id uuid references public.participants(id) on delete set null,
  first_name     text,
  kind           text not null,
  detail         jsonb,
  device_id      text,
  device         text,
  os             text,
  browser        text,
  user_agent     text,
  build          text
);
create index app_events_participant_idx on public.app_events (participant_id, at desc);
create index app_events_kind_idx on public.app_events (kind, at desc);
create index app_events_device_idx on public.app_events (device_id, at desc);
alter table public.app_events enable row level security;
revoke all on table public.app_events from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The logger
-- ---------------------------------------------------------------------------
create function app_private.client_info() returns jsonb
language plpgsql stable set search_path = '' as $$
declare h jsonb; c jsonb;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then h := null;
  end;
  if h is null then return '{}'::jsonb; end if;
  begin
    c := (h ->> 'x-mikkun-client')::jsonb;
  exception when others then c := null;
  end;
  if jsonb_typeof(c) is distinct from 'object' then c := '{}'::jsonb; end if;
  return jsonb_build_object(
    'device_id',  left(c ->> 'id', 64),
    'device',     left(c ->> 'device', 60),
    'os',         left(c ->> 'os', 60),
    'browser',    left(c ->> 'browser', 60),
    'build',      left(c ->> 'build', 40),
    'user_agent', left(h ->> 'user-agent', 400));
end $$;

create function app_private.log_event(p_participant uuid, p_kind text, p_detail jsonb default null) returns void
language plpgsql volatile set search_path = '' as $$
declare c jsonb; who uuid := p_participant; name text;
begin
  if current_setting('mikkun.no_log', true) = 'on' then return; end if;
  begin
    c := app_private.client_info();
    select first_name into name from public.participants where id = who;
    if name is null then who := null; end if;   -- already removed: keep the name from the detail
    insert into public.app_events (participant_id, first_name, kind, detail, device_id, device, os, browser, user_agent, build)
    values (who, coalesce(name, p_detail ->> 'first_name'), p_kind, p_detail,
            c ->> 'device_id', c ->> 'device', c ->> 'os', c ->> 'browser', c ->> 'user_agent', c ->> 'build');
  exception when others then
    null;   -- logging must never break the action that triggered it
  end;
end $$;

-- ---------------------------------------------------------------------------
-- Triggers: data changes log themselves, whichever function made them.
-- ---------------------------------------------------------------------------
create function app_private.trg_wishlist_log() returns trigger
language plpgsql set search_path = '' as $$
declare o jsonb; n jsonb;
begin
  if tg_op <> 'INSERT' then o := jsonb_build_object('title', old.title, 'price_yen', old.price_yen, 'sort', old.sort); end if;
  if tg_op <> 'DELETE' then n := jsonb_build_object('title', new.title, 'price_yen', new.price_yen, 'sort', new.sort); end if;
  if tg_op = 'UPDATE' and o = n then return null; end if;
  perform app_private.log_event(coalesce(new.participant_id, old.participant_id),
    case tg_op when 'INSERT' then 'wishlist_add' when 'UPDATE' then 'wishlist_edit' else 'wishlist_delete' end,
    jsonb_strip_nulls(jsonb_build_object('item_id', coalesce(new.id, old.id), 'old', o, 'new', n)));
  return null;
end $$;
create trigger wishlist_log after insert or update or delete on public.wishlist_items
  for each row execute function app_private.trg_wishlist_log();

create function app_private.trg_participant_log() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.pin_hash is null and new.pin_hash is not null then
    perform app_private.log_event(new.id, case when old.joined_at is null then 'join' else 'new_pin' end);
  elsif old.pin_hash is not null and new.pin_hash is null then
    perform app_private.log_event(new.id, 'pin_reset');
  end if;
  if new.failed_pins > old.failed_pins then
    perform app_private.log_event(new.id, 'login_failed', jsonb_build_object('tries_left', 5 - new.failed_pins));
  end if;
  if new.locked_until is not null and new.locked_until > now()
     and (old.locked_until is null or old.locked_until <= now()) then
    perform app_private.log_event(new.id, 'login_locked', jsonb_build_object('until', new.locked_until));
  end if;
  if new.step = 'wishlist' and old.step is distinct from 'wishlist' then
    perform app_private.log_event(new.id, 'wishlist_done');
  end if;
  return null;
end $$;
create trigger participant_log after update on public.participants
  for each row execute function app_private.trg_participant_log();

create function app_private.trg_session_log() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform app_private.log_event(new.participant_id, 'login_ok');
  return null;
end $$;
create trigger session_log after insert on public.sessions
  for each row execute function app_private.trg_session_log();

create function app_private.trg_after_draw_log() returns trigger
language plpgsql set search_path = '' as $$
declare j jsonb := to_jsonb(coalesce(new, old)); who uuid; d jsonb;
begin
  case tg_table_name
    when 'box_opens' then
      perform app_private.log_event(new.participant_id, 'box_opened');
    when 'gift_status' then
      perform app_private.log_event((j ->> 'giver_id')::uuid, case when tg_op = 'INSERT' then 'bought' else 'unbought' end);
    when 'hint_questions' then
      if tg_op = 'INSERT' then
        perform app_private.log_event(new.giver_id, 'hint_asked',
          jsonb_build_object('question_id', new.id, 'question', new.question, 'mikkun_text', new.mikkun_text));
      elsif old.answered_at is null and new.answered_at is not null then
        select receiver_id into who from public.assignments where giver_id = new.giver_id;
        perform app_private.log_event(who, 'hint_answered',
          jsonb_build_object('question_id', new.id, 'answer', new.answer, 'hint_text', new.hint_text));
      end if;
    when 'guesses' then
      perform app_private.log_event(new.participant_id, 'guess',
        jsonb_build_object('guessed', (select first_name from public.participants where id = new.guessed_santa_id)));
    when 'forgive_votes' then
      perform app_private.log_event(new.participant_id, 'vote', jsonb_build_object('forgive', new.vote));
    when 'board_pairs' then
      perform app_private.log_event(new.giver_id, 'board_add');
    else null;
  end case;
  return null;
end $$;
create trigger box_opens_log after insert on public.box_opens
  for each row execute function app_private.trg_after_draw_log();
create trigger gift_status_log after insert or delete on public.gift_status
  for each row execute function app_private.trg_after_draw_log();
create trigger hint_questions_log after insert or update on public.hint_questions
  for each row execute function app_private.trg_after_draw_log();
create trigger guesses_log after insert or update on public.guesses
  for each row execute function app_private.trg_after_draw_log();
create trigger forgive_votes_log after insert or update on public.forgive_votes
  for each row execute function app_private.trg_after_draw_log();
create trigger board_pairs_log after insert on public.board_pairs
  for each row execute function app_private.trg_after_draw_log();

-- ---------------------------------------------------------------------------
-- RPCs that log what a trigger can't see
-- ---------------------------------------------------------------------------
create or replace function public.logout(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare who uuid;
begin
  delete from public.sessions where token_hash = app_private.sha256_hex(coalesce(p_token, ''))
  returning participant_id into who;
  if who is not null then perform app_private.log_event(who, 'logout'); end if;
end $$;

-- Same as before, plus a deal_finished event (a replay counts too).
create or replace function public.finish_deal(p_token text, p_target_id uuid default null, p_weight numeric default null)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token);
begin
  perform app_private.require_not_drawn();
  delete from public.nudges where giver_id = me;
  if p_target_id is not null then
    if p_target_id = me then raise exception 'bad_target'; end if;
    if p_weight not in (0.5, 2) then raise exception 'bad_weight'; end if;
    if not exists (select 1 from public.participants where id = p_target_id) then raise exception 'bad_target'; end if;
    insert into public.nudges (giver_id, target_id, weight) values (me, p_target_id, p_weight);
  end if;
  update public.participants set step = 'deal_done' where id = me;
  perform app_private.log_event(me, 'deal_finished', jsonb_strip_nulls(jsonb_build_object(
    'outcome', case when p_target_id is null then 'skip' when p_weight = 0.5 then 'pick' else 'hate' end,
    'target', (select first_name from public.participants where id = p_target_id))));
end $$;

-- Screen views for "last seen": at most one per person per screen per 10 minutes.
-- Never raises.
create function public.log_view(p_token text, p_screen text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare who uuid; scr text := left(coalesce(p_screen, ''), 60);
begin
  select s.participant_id into who from public.sessions s
   where s.token_hash = app_private.sha256_hex(coalesce(p_token, '')) and s.expires_at > now();
  if who is null then return; end if;
  if exists (select 1 from public.app_events
              where participant_id = who and kind = 'view' and detail ->> 'screen' = scr
                and at > now() - interval '10 minutes') then
    return;
  end if;
  perform app_private.log_event(who, 'view', jsonb_build_object('screen', scr));
exception when others then
  null;
end $$;

-- Client error reports (window.onerror, unhandled rejections, the error boundary,
-- failed RPCs). The person is filled in if the token is valid. Rate limits, so
-- anonymous callers can't flood the table: 20 per device per 10 minutes, the same
-- message from one device once a minute, 300 per hour in total. Never raises.
create function public.report_error(p_token text, p_screen text, p_code text, p_message text, p_extra jsonb default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare who uuid; dev text := app_private.client_info() ->> 'device_id'; msg text := left(coalesce(p_message, ''), 500);
begin
  if (select count(*) from public.app_events where kind = 'client_error' and at > now() - interval '1 hour') >= 300 then return; end if;
  if dev is not null then
    if (select count(*) from public.app_events
         where kind = 'client_error' and device_id = dev and at > now() - interval '10 minutes') >= 20 then return; end if;
    if exists (select 1 from public.app_events
                where kind = 'client_error' and device_id = dev and detail ->> 'message' = msg
                  and at > now() - interval '1 minute') then return; end if;
  end if;
  select s.participant_id into who from public.sessions s
   where s.token_hash = app_private.sha256_hex(coalesce(p_token, '')) and s.expires_at > now();
  perform app_private.log_event(who, 'client_error', jsonb_strip_nulls(jsonb_build_object(
    'screen', left(p_screen, 60), 'code', left(p_code, 80), 'message', msg,
    'extra', case when octet_length(coalesce(p_extra, '{}')::text) <= 2000 then p_extra end)));
exception when others then
  null;
end $$;

-- ---------------------------------------------------------------------------
-- Restores must not log their own inserts and deletes.
-- ---------------------------------------------------------------------------
create or replace function app_private.restore_from_backup(p_data jsonb) returns text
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
  perform set_config('mikkun.no_log', 'on', true);
  present := array(select x from unnest(app_private.public_tables_ordered()) x where tabs ? x);
  ignored := array(select k from jsonb_object_keys(tabs) k where k <> all (present));

  for i in reverse cardinality(present) .. 1 loop
    execute format('delete from public.%I', present[i]);
  end loop;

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
    for r in select a.attname from pg_attribute a
              where a.attrelid = format('public.%I', t)::regclass and a.attidentity <> '' loop
      execute format('select setval(pg_get_serial_sequence(%L, %L), coalesce((select max(%I) from public.%I), 0) + 1, false)',
                     'public.' || t, r.attname, r.attname, t);
    end loop;
  end loop;

  perform set_config('mikkun.no_log', 'off', true);
  return format('restored %s tables%s. The state from before is snapshot %s.',
                cardinality(present),
                case when cardinality(ignored) > 0 then ' (ignored unknown: ' || array_to_string(ignored, ', ') || ')' else '' end,
                before_id);
end $$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke execute on function public.log_view(text, text), public.report_error(text, text, text, text, jsonb) from public, anon, authenticated;
revoke execute on all functions in schema app_private from public, anon, authenticated;
grant execute on function public.log_view(text, text), public.report_error(text, text, text, text, jsonb) to anon, authenticated;
