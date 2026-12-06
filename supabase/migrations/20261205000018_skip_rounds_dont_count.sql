select app_private.take_snapshot('migration 20261205000018_skip_rounds_dont_count.sql');

-- Dec 6: a phone still running an old version (Safari restored the tab without reloading)
-- showed the old Skip button, and 2 Skip runs counted as the 2 rounds. Runs whose path has
-- the Skip button ("skip" step) are still saved, but don't count toward the 2 rounds.
-- (A fully random ending is outcome skip too, but its path has no "skip" step, so it counts.)
create or replace function app_private.real_deal_rounds(p_participant uuid) returns integer
language sql stable set search_path = '' as $$
  select count(*)::integer from public.deal_runs
   where participant_id = p_participant and not (path ? 'skip')
$$;
revoke execute on function app_private.real_deal_rounds(uuid) from public, anon, authenticated;

-- Same as migration 17, counting only real rounds.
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
  runs := app_private.real_deal_rounds(me);   -- Skip-button runs from old versions don't count
  if runs >= 2 then
    update public.participants set step = 'deal_done' where id = me;
  end if;

  perform app_private.log_event(me, 'deal_finished', jsonb_strip_nulls(jsonb_build_object(
    'outcome', p_outcome, 'target', tname, 'run_id', run_id, 'steps', jsonb_array_length(p_path))));
  return jsonb_build_object('ok', true, 'run_id', run_id, 'runs', runs, 'done', runs >= 2);
end $$;
