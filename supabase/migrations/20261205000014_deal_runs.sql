select app_private.take_snapshot('migration 20261205000014_deal_runs.sql');

-- Step 8: every finished run of Mikkun's deal is saved (HANDOVER 3.2), so the organizer
-- (or Claude) can see each person's answers and fix things by hand. The latest run
-- still sets the nudge. Rows survive removing a person (on delete set null, names kept).
-- Also: the roster says who is "ready" (joined, 3+ wishlist items, deal finished or
-- skipped) for the waiting room.

create table public.deal_runs (
  id             bigint generated always as identity primary key,
  participant_id uuid references public.participants(id) on delete set null,
  first_name     text not null,
  outcome        text not null check (outcome in ('pick', 'hate', 'skip')),
  target_id      uuid references public.participants(id) on delete set null,
  target_name    text,
  path           jsonb not null default '[]'::jsonb,   -- every screen and answer, in order
  started_at     timestamptz,
  finished_at    timestamptz not null default now()
);
create index deal_runs_participant_idx on public.deal_runs (participant_id, finished_at desc);
alter table public.deal_runs enable row level security;
revoke all on table public.deal_runs from public, anon, authenticated;

-- outcome 'pick' = "pick them" (nudge 0.5), 'hate' = "hate them" (nudge 2),
-- 'skip' = skipped or fully random (no nudge). p_path is the run's screens and answers.
create function public.finish_deal_run(p_token text, p_outcome text, p_target_id uuid default null,
                                       p_path jsonb default '[]'::jsonb, p_started_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me     uuid := app_private.session_participant(p_token);
  myname text;
  tname  text;
  run_id bigint;
  w      numeric;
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
  update public.participants set step = 'deal_done' where id = me;

  perform app_private.log_event(me, 'deal_finished', jsonb_strip_nulls(jsonb_build_object(
    'outcome', p_outcome, 'target', tname, 'run_id', run_id, 'steps', jsonb_array_length(p_path))));
  return jsonb_build_object('ok', true, 'run_id', run_id);
end $$;

-- Roster: also "ready", for the waiting room's mikan pile.
create or replace function public.get_public_state(p_invite text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e public.event;
begin
  perform app_private.check_invite(p_invite);
  select * into e from public.event where id;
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
                                          'has_pin', p.pin_hash is not null,
                                          'ready', p.joined_at is not null and p.step = 'deal_done'
                                                   and (select count(*) from public.wishlist_items w where w.participant_id = p.id) >= 3)
                       order by p.first_name)
        from public.participants p), '[]'::jsonb)
  );
end $$;

revoke execute on function public.finish_deal_run(text, text, uuid, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.finish_deal_run(text, text, uuid, jsonb, timestamptz) to anon, authenticated;
