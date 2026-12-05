select app_private.take_snapshot('migration 20261205000016_journey.sql');

-- Journey view in Santa HQ (Dec 5): at a glance, where each person is, when they did
-- each step, every deal run with its full path, and where they hit trouble.
--   app_private.journey(id)  milestone times for one person (no names, no pairs)
--   admin_person             same as before, plus 'journey', 'trouble' and deal runs
--                            from deal_runs with the full path
--   admin_progress           the same milestones for everyone, for the People tab strip
-- Nothing here returns who gives to whom.

create or replace function app_private.journey(p_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  with p as (select * from public.participants where id = p_id),
  n as (select count(*) as items from public.wishlist_items where participant_id = p_id),
  ev as (
    select
      (select min(at) from public.app_events where participant_id = p_id and kind = 'join') as join_at,
      (select min(at) from public.app_events where participant_id = p_id and kind = 'wishlist_done') as wish_done_at,
      (select at from public.app_events where participant_id = p_id and kind = 'wishlist_add' order by at offset 2 limit 1) as third_add_at,
      (select min(at) from public.app_events where participant_id = p_id and kind = 'deal_finished') as deal_ev_at,
      (select min(finished_at) from public.deal_runs where participant_id = p_id) as deal_run_at,
      (select min(at) from public.app_events where participant_id = p_id and kind = 'view'
                                                and detail ->> 'screen' in ('/waiting', '/draw')) as waiting_view_at,
      (select max(at) from public.app_events where participant_id = p_id) as last_seen
  ),
  t as (
    select p.*, n.items, ev.*,
           coalesce(p.joined_at, ev.join_at) as j_at,
           case when n.items >= 3 then coalesce(ev.wish_done_at, ev.third_add_at,
                  (select max(created_at) from public.wishlist_items where participant_id = p_id)) end as w_at,
           case when p.step = 'deal_done' then coalesce(least(ev.deal_ev_at, ev.deal_run_at), ev.deal_ev_at, ev.deal_run_at) end as d_at
      from p, n, ev
  )
  select jsonb_build_object(
    'created_at', t.created_at,
    'joined', t.joined_at is not null,
    'joined_at', t.j_at,
    'wishlist_count', t.items,
    'wishlist_done', t.items >= 3,
    'wishlist_at', t.w_at,
    'deal_done', t.step = 'deal_done',
    'deal_at', t.d_at,
    'ready', t.joined_at is not null and t.items >= 3 and t.step = 'deal_done',
    'waiting_at', case when t.joined_at is not null and t.items >= 3 and t.step = 'deal_done'
                       then coalesce(t.waiting_view_at, greatest(t.w_at, t.d_at)) end,
    'box_opened_at', (select opened_at from public.box_opens where participant_id = p_id),
    'bought_at', (select bought_at from public.gift_status where giver_id = p_id),
    'last_seen', t.last_seen,
    'trouble_24h', (select count(*) from public.app_events
                     where participant_id = p_id and kind in ('client_error', 'login_failed', 'login_locked')
                       and at > now() - interval '24 hours'))
  from t
$$;
revoke all on function app_private.journey(uuid) from public;

-- Person drawer: same as 20261205000013, plus 'journey', 'trouble', and 'deal_runs' now
-- read from deal_runs with the full path (organizer skips come from the event log).
create or replace function public.admin_person(p_token text, p_participant_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.participants := app_private.require_admin(p_token); p public.participants;
begin
  select * into p from public.participants where id = p_participant_id;
  if p.id is null then raise exception 'not_found'; end if;
  return jsonb_build_object(
    'person', jsonb_build_object(
      'id', p.id, 'first_name', p.first_name, 'is_admin', p.is_admin, 'step', p.step,
      'created_at', p.created_at, 'joined_at', p.joined_at, 'has_pin', p.pin_hash is not null,
      'locked_until', case when p.locked_until > now() then p.locked_until end, 'failed_pins', p.failed_pins, 'can_tour', p.can_tour),
    'journey', app_private.journey(p.id),
    'wishlist', app_private.wishlist_json(p.id),
    'wishlist_history', coalesce((
      select jsonb_agg(jsonb_build_object('at', v.at, 'kind', v.kind, 'old', v.detail -> 'old', 'new', v.detail -> 'new') order by v.at desc)
        from public.app_events v where v.participant_id = p.id and v.kind in ('wishlist_add', 'wishlist_edit', 'wishlist_delete')), '[]'::jsonb),
    'nudge', (select jsonb_build_object('target', t.first_name, 'weight', n.weight)
                from public.nudges n join public.participants t on t.id = n.target_id where n.giver_id = p.id),
    'deal_runs', coalesce((
      select jsonb_agg(r.j order by r.at desc)
        from (
          select d.finished_at as at,
                 jsonb_build_object('id', d.id, 'at', d.finished_at, 'started_at', d.started_at, 'outcome', d.outcome,
                                    'target', d.target_name, 'path', d.path, 'by_organizer', false) as j
            from public.deal_runs d where d.participant_id = p.id
          union all
          select v.at, jsonb_build_object('id', null, 'at', v.at, 'started_at', null, 'outcome', 'skip',
                                          'target', null, 'path', '[]'::jsonb, 'by_organizer', true)
            from public.app_events v
           where v.participant_id = p.id and v.kind = 'deal_finished' and (v.detail ->> 'by_organizer')::boolean
        ) r), '[]'::jsonb),
    'trouble', coalesce((
      select jsonb_agg(jsonb_build_object('at', v.at, 'kind', v.kind, 'screen', v.detail ->> 'screen', 'code', v.detail ->> 'code',
                                          'message', v.detail ->> 'message', 'fn', v.detail -> 'extra' ->> 'fn',
                                          'online', v.detail -> 'extra' -> 'online', 'device', v.device, 'os', v.os,
                                          'browser', v.browser) order by v.at desc)
        from (select * from public.app_events
               where participant_id = p.id and kind in ('client_error', 'login_failed', 'login_locked')
               order by at desc limit 100) v), '[]'::jsonb),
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
end $function$;

-- People tab strip: everyone's milestones (no names of anyone else, no pairs).
create function public.admin_progress(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); e public.event;
begin
  select * into e from public.event where id;
  return jsonb_build_object(
    'drawn_at', e.drawn_at,
    'server_now', now(),
    'people', coalesce((
      select jsonb_agg(app_private.journey(p.id) || jsonb_build_object('id', p.id) order by p.first_name)
        from public.participants p), '[]'::jsonb));
end $$;

revoke execute on function public.admin_progress(text) from public;
grant execute on function public.admin_progress(text) to anon, authenticated;
