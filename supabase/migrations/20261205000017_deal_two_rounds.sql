select app_private.take_snapshot('migration 20261205000017_deal_two_rounds.sql');

-- Tayyab, Dec 6: players can't skip the deal any more (the organizer still can, from the
-- person drawer), and the deal counts as done only after 2 rounds. Round 2 is the other
-- branch, started by the phone right after round 1. Every round is still saved and the
-- latest one sets the nudge. Returns runs and done so the phone knows what to show.
create or replace function public.finish_deal_run(p_token text, p_outcome text, p_target_id uuid default null,
                                       p_path jsonb default '[]'::jsonb, p_started_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me     uuid := app_private.session_participant(p_token);
  myname text;
  tname  text;
  run_id bigint;
  w      numeric;
  runs   integer;
begin
  perform app_private.require_not_drawn();
  if p_outcome is null or p_outcome not in ('pick', 'hate', 'skip') then raise exception 'bad_outcome'; end if;
  if p_outcome = 'skip' then
    p_target_id := null;
  else
    if p_target_id is null or p_target_id = me then raise exception 'bad_target'; end if;
    select first_name into tname from public.participants where id = p_target_id;
    if tname is null then raise exception 'bad_target'; end if;
  end if;
  if jsonb_typeof(p_path) is distinct from 'array' or octet_length(p_path::text) > 8000 then
    p_path := '[]'::jsonb;
  end if;
  if p_started_at is not null and (p_started_at > now() or p_started_at < now() - interval '1 day') then
    p_started_at := null;   -- a phone with a wrong clock
  end if;
  select first_name into myname from public.participants where id = me;

  insert into public.deal_runs (participant_id, first_name, outcome, target_id, target_name, path, started_at)
  values (me, myname, p_outcome, p_target_id, tname, p_path, p_started_at)
  returning id into run_id;

  -- The latest run sets the nudge.
  delete from public.nudges where giver_id = me;
  w := case p_outcome when 'pick' then 0.5 when 'hate' then 2 end;
  if w is not null then
    insert into public.nudges (giver_id, target_id, weight) values (me, p_target_id, w);
  end if;
  -- The deal counts as done after 2 rounds (Tayyab, Dec 6): round 2 runs the other branch.
  select count(*) into runs from public.deal_runs where participant_id = me;
  if runs >= 2 then
    update public.participants set step = 'deal_done' where id = me;
  end if;

  perform app_private.log_event(me, 'deal_finished', jsonb_strip_nulls(jsonb_build_object(
    'outcome', p_outcome, 'target', tname, 'run_id', run_id, 'steps', jsonb_array_length(p_path))));
  return jsonb_build_object('ok', true, 'run_id', run_id, 'runs', runs, 'done', runs >= 2);
end $$;

-- Santa HQ: who opened the app from their home screen, and who saw the install popup.
-- Built from the screen views the phones log (log_view "app:home-screen" etc.).
create or replace function public.admin_install_stats(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token);
begin
  return jsonb_build_object(
    'home_screen', coalesce((select jsonb_agg(distinct v.first_name) from public.app_events v
                              where v.kind = 'view' and v.detail ->> 'screen' in ('app:home-screen', 'app:installed')
                                and v.participant_id is not null), '[]'::jsonb),
    'saw_popup', coalesce((select jsonb_agg(distinct v.first_name) from public.app_events v
                            where v.kind = 'view' and v.detail ->> 'screen' like 'app:install-popup-%'
                              and v.participant_id is not null), '[]'::jsonb));
end $$;
revoke execute on function public.admin_install_stats(text) from public;
grant execute on function public.admin_install_stats(text) to anon, authenticated;
