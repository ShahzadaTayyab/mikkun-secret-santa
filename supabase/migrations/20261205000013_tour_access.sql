select app_private.take_snapshot('migration 20261205000013_tour_access.sql');

-- Tour access (Tayyab, Dec 5): the organizer can let a chosen person (on staging: the
-- arranger who wants to see the whole flow) walk through every screen with a "Tour" bar,
-- without the admin page. Granted per person from the person drawer in Santa HQ.
alter table public.participants add column if not exists can_tour boolean not null default false;

create or replace function public.admin_set_tour(p_token text, p_participant_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); name text;
begin
  update public.participants set can_tour = coalesce(p_on, false) where id = p_participant_id returning first_name into name;
  if name is null then raise exception 'not_found'; end if;
  perform app_private.audit(a, case when p_on then 'tour_on' else 'tour_off' end, name);
end $$;

-- Same as before, plus can_tour.
create or replace function public.get_me(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.participants; e public.event;
begin
  select * into p from public.participants where id = app_private.session_participant(p_token);
  select * into e from public.event;
  return jsonb_build_object(
    'id', p.id,
    'first_name', p.first_name,
    'is_admin', p.is_admin,
    'can_tour', p.can_tour or p.is_admin,
    'step', p.step,
    'wishlist_count', (select count(*) from public.wishlist_items w where w.participant_id = p.id),
    'stage', e.stage,
    'budget_yen', e.budget_yen,
    'registration_at', e.registration_at,
    'draw_at', e.draw_at,
    'exchange_at', e.exchange_at,
    'drawn', e.drawn_at is not null,
    'box_opened', exists (select 1 from public.box_opens b where b.participant_id = p.id),
    'bought', exists (select 1 from public.gift_status g where g.giver_id = p.id),
    'on_board', exists (select 1 from public.board_pairs b where b.giver_id = p.id),
    'server_now', now()
  );
end $$;

-- Person drawer: same as before, plus can_tour.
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
end $function$;

revoke execute on function public.admin_set_tour(text, uuid, boolean) from public;
grant execute on function public.admin_set_tour(text, uuid, boolean) to anon, authenticated;
