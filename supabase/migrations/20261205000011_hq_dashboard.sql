select app_private.take_snapshot('migration 20261205000011_hq_dashboard.sql');

-- Santa HQ dashboard (HANDOVER section 5, pulled forward on Dec 5):
--   admin_person(id)  everything about one person, for the person drawer
--   admin_health()    system, activity and "stuck" flags, errors, draw checks
--   admin_dry_run()   "valid loops in 20,000 samples: N", saves nothing
-- None of these return pairs. Pairs only come from admin_view_matches (logged).
-- A hint shows in the asker's drawer as asked, and in the receiver's as answered,
-- never with the other person's name.

-- Last keep-alive ping, for the health page. app_private, so it's not in backups.
create table app_private.heartbeat (
  id           boolean primary key default true check (id),
  last_ping_at timestamptz
);
insert into app_private.heartbeat (id) values (true);
alter table app_private.heartbeat enable row level security;
revoke all on table app_private.heartbeat from public, anon, authenticated;

create or replace function public.ping() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare e public.event;
begin
  perform pg_advisory_xact_lock(hashtext('mikkun:daily_snapshot'));
  update app_private.heartbeat set last_ping_at = now();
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
-- Dry run: the same sampler as the draw (pick_loop), but it only counts how many
-- of the random loops are allowed. Nudges never make a loop invalid, so only the
-- don't-match pairs matter.
-- ---------------------------------------------------------------------------
create function app_private.count_valid_loops(p_ids uuid[], p_samples integer default 20000) returns integer
language plpgsql volatile set search_path = '' as $$
declare
  n     integer := coalesce(array_length(p_ids, 1), 0);
  w     boolean[];
  perm  integer[];
  i integer; j integer; k integer; tmp integer;
  ok    boolean;
  valid integer := 0;
  r     record;
begin
  if n < 3 then return 0; end if;
  w := array_fill(true, array[n * n]);
  for r in select array_position(p_ids, e.person_a) a, array_position(p_ids, e.person_b) b
             from public.exclusions e
            where e.person_a = any(p_ids) and e.person_b = any(p_ids) loop
    w[(r.a - 1) * n + r.b] := false;
    w[(r.b - 1) * n + r.a] := false;
  end loop;
  perm := array(select generate_series(1, n));
  for k in 1 .. p_samples loop
    for i in reverse n .. 3 loop
      j := 2 + floor(random() * (i - 1))::integer;
      tmp := perm[i]; perm[i] := perm[j]; perm[j] := tmp;
    end loop;
    ok := w[(perm[n] - 1) * n + perm[1]];
    i := 1;
    while ok and i < n loop
      ok := w[(perm[i] - 1) * n + perm[i + 1]];
      i := i + 1;
    end loop;
    if ok then valid := valid + 1; end if;
  end loop;
  return valid;
end $$;

create function public.admin_dry_run(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); ids uuid[]; v integer;
begin
  select coalesce(array_agg(id order by id), '{}') into ids from public.participants;
  v := app_private.count_valid_loops(ids, 20000);
  return jsonb_build_object('people', cardinality(ids), 'samples', 20000, 'valid', v, 'ok', v > 0);
end $$;

-- ---------------------------------------------------------------------------
-- After the draw: is the result sound? Pass/fail only, never who has whom.
-- ---------------------------------------------------------------------------
create function app_private.draw_integrity() returns jsonb
language plpgsql stable set search_path = '' as $$
declare n integer; a integer; start uuid; cur uuid; steps integer := 0; seen uuid[] := '{}';
begin
  n := (select count(*) from public.participants);
  a := (select count(*) from public.assignments);
  select giver_id into start from public.assignments order by giver_id limit 1;
  cur := start;
  if start is not null then
    loop
      seen := seen || cur;
      select receiver_id into cur from public.assignments where giver_id = cur;
      steps := steps + 1;
      exit when cur is null or cur = start or steps > n + 1;
    end loop;
  end if;
  return jsonb_build_array(
    jsonb_build_object('check', 'Everyone gives exactly once and gets exactly once',
      'ok', a = n and n = (select count(*) from public.participants p
                            where (select count(*) from public.assignments x where x.giver_id = p.id) = 1
                              and (select count(*) from public.assignments x where x.receiver_id = p.id) = 1)),
    jsonb_build_object('check', 'One single loop through everyone',
      'ok', start is not null and cur = start and steps = n and cardinality(seen) = n),
    jsonb_build_object('check', 'Nobody has themselves',
      'ok', not exists (select 1 from public.assignments where giver_id = receiver_id)),
    jsonb_build_object('check', 'No don''t-match pair got each other',
      'ok', not exists (select 1 from public.assignments x join public.exclusions e
                          on (e.person_a = least(x.giver_id, x.receiver_id) and e.person_b = greatest(x.giver_id, x.receiver_id)))));
end $$;

-- ---------------------------------------------------------------------------
-- Health page
-- ---------------------------------------------------------------------------
create function public.admin_health(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); e public.event;
begin
  select * into e from public.event;
  return jsonb_build_object(
    'system', jsonb_build_object(
      'server_now', now(),
      'latest_migration', app_private.latest_migration(),
      'last_ping_at', (select last_ping_at from app_private.heartbeat),
      'newest_snapshot_at', (select max(taken_at) from app_private.snapshots),
      'snapshots', (select count(*) from app_private.snapshots),
      'last_backup_at', (select max(created_at) from public.admin_audit where action = 'download_backup'),
      'db_bytes', pg_database_size(current_database()),
      'events_24h', (select count(*) from public.app_events where at > now() - interval '24 hours'),
      'errors_24h', (select count(*) from public.app_events where kind = 'client_error' and at > now() - interval '24 hours')),
    'activity', coalesce((
      select jsonb_agg(x order by x ->> 'first_name') from (
        select jsonb_build_object(
          'id', p.id, 'first_name', p.first_name, 'is_admin', p.is_admin, 'step', p.step,
          'joined_at', p.joined_at, 'created_at', p.created_at,
          'wishlist_count', (select count(*) from public.wishlist_items w where w.participant_id = p.id),
          'last_seen', l.at, 'device', l.device, 'os', l.os, 'browser', l.browser,
          'errors', (select count(*) from public.app_events v where v.participant_id = p.id and v.kind = 'client_error'),
          'stuck', to_jsonb(array_remove(array[
            case when p.locked_until > now() then 'Locked out (wrong PINs)' end,
            case when p.pin_hash is null and p.joined_at is null and p.created_at < now() - interval '24 hours' then 'Added over a day ago, never joined' end,
            case when p.pin_hash is null and p.joined_at is not null then 'PIN was reset, no new PIN yet' end,
            case when p.joined_at < now() - interval '24 hours'
                  and (select count(*) from public.wishlist_items w where w.participant_id = p.id) < 3 then 'Joined over a day ago, wishlist under 3' end,
            case when e.drawn_at is null and p.step = 'wishlist' and p.joined_at < now() - interval '24 hours' then 'Wishlist done, deal not finished' end,
            case when e.drawn_at is not null and not exists (select 1 from public.box_opens b where b.participant_id = p.id)
                  and e.drawn_at < now() - interval '24 hours' then 'Draw was over a day ago, box not opened' end
          ], null))) x
          from public.participants p
          left join lateral (
            select v.at, v.device, v.os, v.browser from public.app_events v
             where v.participant_id = p.id order by v.at desc limit 1) l on true) s), '[]'::jsonb),
    'errors', coalesce((
      select jsonb_agg(jsonb_build_object('at', v.at, 'participant_id', v.participant_id, 'first_name', v.first_name,
                                          'screen', v.detail ->> 'screen', 'code', v.detail ->> 'code',
                                          'message', v.detail ->> 'message', 'device', v.device, 'os', v.os,
                                          'browser', v.browser, 'build', v.build) order by v.at desc)
        from (select * from public.app_events where kind = 'client_error' order by at desc limit 100) v), '[]'::jsonb),
    'draw', jsonb_build_object(
      'drawn', e.drawn_at is not null,
      'drawn_at', e.drawn_at,
      'blockers', app_private.draw_blockers(),
      'integrity', case when e.drawn_at is not null then app_private.draw_integrity() end));
end $$;

-- ---------------------------------------------------------------------------
-- Person drawer: everything about one person.
-- ---------------------------------------------------------------------------
create function public.admin_person(p_token text, p_participant_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); p public.participants;
begin
  select * into p from public.participants where id = p_participant_id;
  if p.id is null then raise exception 'not_found'; end if;
  return jsonb_build_object(
    'person', jsonb_build_object(
      'id', p.id, 'first_name', p.first_name, 'is_admin', p.is_admin, 'step', p.step,
      'created_at', p.created_at, 'joined_at', p.joined_at, 'has_pin', p.pin_hash is not null,
      'locked_until', case when p.locked_until > now() then p.locked_until end, 'failed_pins', p.failed_pins),
    'wishlist', app_private.wishlist_json(p.id),
    'wishlist_history', coalesce((
      select jsonb_agg(jsonb_build_object('at', v.at, 'kind', v.kind, 'old', v.detail -> 'old', 'new', v.detail -> 'new') order by v.at desc)
        from public.app_events v where v.participant_id = p.id and v.kind in ('wishlist_add', 'wishlist_edit', 'wishlist_delete')), '[]'::jsonb),
    'nudge', (select jsonb_build_object('target', t.first_name, 'weight', n.weight)
                from public.nudges n join public.participants t on t.id = n.target_id where n.giver_id = p.id),
    'deal_runs', coalesce((
      select jsonb_agg(jsonb_build_object('at', v.at, 'outcome', v.detail ->> 'outcome', 'target', v.detail ->> 'target') order by v.at desc)
        from public.app_events v where v.participant_id = p.id and v.kind = 'deal_finished'), '[]'::jsonb),
    'logins', coalesce((
      select jsonb_agg(jsonb_build_object('at', v.at, 'kind', v.kind, 'device', v.device, 'os', v.os, 'browser', v.browser) order by v.at desc)
        from (select * from public.app_events
               where participant_id = p.id
                 and kind in ('join', 'new_pin', 'pin_reset', 'login_ok', 'login_failed', 'login_locked', 'logout')
               order by at desc limit 50) v), '[]'::jsonb),
    'timeline', coalesce((
      select jsonb_agg(jsonb_build_object('at', v.at, 'kind', v.kind, 'detail', v.detail, 'device', v.device, 'browser', v.browser) order by v.at desc)
        from (select * from public.app_events where participant_id = p.id order by at desc limit 150) v), '[]'::jsonb),
    'errors', coalesce((
      select jsonb_agg(jsonb_build_object('at', v.at, 'screen', v.detail ->> 'screen', 'code', v.detail ->> 'code',
                                          'message', v.detail ->> 'message', 'browser', v.browser) order by v.at desc)
        from (select * from public.app_events where participant_id = p.id and kind = 'client_error' order by at desc limit 50) v), '[]'::jsonb),
    'hints_asked', coalesce((
      select jsonb_agg(jsonb_build_object('at', h.created_at, 'question', h.question, 'mikkun_text', h.mikkun_text,
                                          'answered', h.answered_at is not null, 'hint_text', h.hint_text) order by h.created_at)
        from public.hint_questions h where h.giver_id = p.id), '[]'::jsonb),
    'hints_answered', coalesce((
      select jsonb_agg(jsonb_build_object('at', h.answered_at, 'mikkun_text', h.mikkun_text, 'answer', h.answer) order by h.answered_at)
        from public.hint_questions h join public.assignments x on x.giver_id = h.giver_id
       where x.receiver_id = p.id and h.answered_at is not null), '[]'::jsonb),
    'guess', (select g.first_name from public.guesses q join public.participants g on g.id = q.guessed_santa_id where q.participant_id = p.id),
    'forgive_vote', (select vote from public.forgive_votes where participant_id = p.id),
    'on_board', exists (select 1 from public.board_pairs where giver_id = p.id),
    'box_opened_at', (select opened_at from public.box_opens where participant_id = p.id),
    'bought_at', (select bought_at from public.gift_status where giver_id = p.id));
end $$;

-- ---------------------------------------------------------------------------
-- Fix tools in the person drawer. All in the admin log.
-- ---------------------------------------------------------------------------
create function public.admin_unlock(p_token text, p_participant_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); name text;
begin
  update public.participants set failed_pins = 0, locked_until = null where id = p_participant_id returning first_name into name;
  if name is null then raise exception 'not_found'; end if;
  perform app_private.audit(a, 'unlock', name);
end $$;

-- One stuck person shouldn't block the draw: mark their deal skipped (no nudge).
create function public.admin_skip_deal(p_token text, p_participant_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); name text;
begin
  perform app_private.require_not_drawn();
  delete from public.nudges where giver_id = p_participant_id;
  update public.participants set step = 'deal_done' where id = p_participant_id returning first_name into name;
  if name is null then raise exception 'not_found'; end if;
  perform app_private.log_event(p_participant_id, 'deal_finished', jsonb_build_object('outcome', 'skip', 'by_organizer', true));
  perform app_private.audit(a, 'skip_deal', name);
end $$;

-- Add or edit a wishlist item for someone (same rules as their own: budget, 5 max, before the draw).
create function public.admin_save_wishlist_item(p_token text, p_participant_id uuid, p_id uuid, p_title text, p_price_yen integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); budget integer; item public.wishlist_items; name text;
begin
  perform app_private.require_not_drawn();
  select first_name into name from public.participants where id = p_participant_id;
  if name is null then raise exception 'not_found'; end if;
  select budget_yen into budget from public.event;
  if p_price_yen is null or p_price_yen < 1 then raise exception 'bad_price'; end if;
  if p_price_yen > budget then raise exception 'over_budget'; end if;
  if p_title is null or char_length(btrim(p_title)) = 0 then raise exception 'empty_title'; end if;
  if p_id is null then
    perform pg_advisory_xact_lock(hashtext('wishlist:' || p_participant_id::text));
    if (select count(*) from public.wishlist_items where participant_id = p_participant_id) >= 5 then raise exception 'wishlist_full'; end if;
    insert into public.wishlist_items (participant_id, title, price_yen, sort)
    values (p_participant_id, btrim(p_title), p_price_yen,
            (select coalesce(max(sort), 0) + 1 from public.wishlist_items where participant_id = p_participant_id))
    returning * into item;
  else
    update public.wishlist_items set title = btrim(p_title), price_yen = p_price_yen, updated_at = now()
     where id = p_id and participant_id = p_participant_id returning * into item;
    if item.id is null then raise exception 'not_found'; end if;
  end if;
  perform app_private.audit(a, 'edit_wishlist', name || ': ' || item.title);
  return jsonb_build_object('id', item.id, 'title', item.title, 'price_yen', item.price_yen, 'sort', item.sort);
end $$;

create function public.admin_delete_wishlist_item(p_token text, p_participant_id uuid, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); name text; title text;
begin
  perform app_private.require_not_drawn();
  delete from public.wishlist_items w where w.id = p_id and w.participant_id = p_participant_id returning w.title into title;
  if title is null then raise exception 'not_found'; end if;
  select first_name into name from public.participants where id = p_participant_id;
  perform app_private.audit(a, 'edit_wishlist', name || ': removed ' || title);
end $$;

revoke execute on function public.admin_unlock(text, uuid), public.admin_skip_deal(text, uuid),
  public.admin_save_wishlist_item(text, uuid, uuid, text, integer), public.admin_delete_wishlist_item(text, uuid, uuid) from public;
grant execute on function public.admin_unlock(text, uuid), public.admin_skip_deal(text, uuid),
  public.admin_save_wishlist_item(text, uuid, uuid, text, integer), public.admin_delete_wishlist_item(text, uuid, uuid) to anon, authenticated;

revoke execute on function public.admin_dry_run(text), public.admin_health(text), public.admin_person(text, uuid) from public;
revoke execute on all functions in schema app_private from public, anon, authenticated;
grant execute on function public.admin_dry_run(text), public.admin_health(text), public.admin_person(text, uuid) to anon, authenticated;
