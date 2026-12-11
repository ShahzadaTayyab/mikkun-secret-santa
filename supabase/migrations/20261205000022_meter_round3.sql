select app_private.take_snapshot('migration 20261205000022_meter_round3.sql');

-- Round 3 (Boss Mikkun, Dec 11): "you're the boss" (bossOk) counts as forgave; just seeing
-- round 3 (round3) doesn't move anyone; "punish him" (panic) is deciding until they say No.
create or replace function public.get_apology_meter(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := app_private.session_participant(p_token);
  vat timestamptz := (select value::timestamptz from app_private.settings where key = 'apology_verdict_at');
  cutoff timestamptz;
  f integer; p integer; d integer;
begin
  cutoff := case when vat is not null and now() >= vat then vat else now() end;
  with last_step as (
    select distinct on (e.participant_id) e.participant_id,
           split_part(e.detail ->> 'screen', ':', array_length(string_to_array(e.detail ->> 'screen', ':'), 1)) step
      from public.app_events e
     where e.kind = 'view' and e.participant_id is not null and e.at <= cutoff
       and e.detail ->> 'screen' like 'apology:%'
       and split_part(e.detail ->> 'screen', ':', array_length(string_to_array(e.detail ->> 'screen', ':'), 1))
           not in ('shown', 'closed', 'round2', 'round3', 'ask')
     order by e.participant_id, e.at desc, e.id desc),
  saw as (
    select distinct e.participant_id from public.app_events e
     where e.kind = 'view' and e.participant_id is not null and e.at <= cutoff and e.detail ->> 'screen' like 'apology:%')
  select count(*) filter (where l.step in ('thanks', 'yes', 'sparkle', 'smugYes', 'bossOk')),
         count(*) filter (where l.step in ('no', 'grudge')),
         (select count(*) from saw) - count(*) filter (where l.step in ('thanks', 'yes', 'sparkle', 'smugYes', 'bossOk', 'no', 'grudge'))
    into f, p, d
    from last_step l;
  return jsonb_build_object(
    'forgave', f, 'punish', p, 'deciding', greatest(d, 0),
    'verdict_at', vat, 'server_now', now(),
    'verdict', case when vat is not null and now() >= vat then case when p > 3 then 'guilty' else 'forgiven' end end);
end $$;
