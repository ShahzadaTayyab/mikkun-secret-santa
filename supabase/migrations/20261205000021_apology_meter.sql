select app_private.take_snapshot('migration 20261205000021_apology_meter.sql');

-- Forgive vs Punish meter (Dec 11, Tayyab). Everyone logged in sees the totals, never names.
-- Each person's last answer in Mikkun's apology popup decides their side:
--   forgave:  thanks, yes, sparkle, smugYes        punish: no, grudge        else: deciding
-- Verdict at app_private.settings 'apology_verdict_at': more than 3 punish = guilty.
-- After the verdict time only steps from before it count, so the result never changes.
insert into app_private.settings (key, value) values ('apology_verdict_at', '2026-12-12T02:00:00+09:00')
on conflict (key) do update set value = excluded.value;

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
           not in ('shown', 'closed', 'round2', 'ask')
     order by e.participant_id, e.at desc, e.id desc),
  saw as (
    select distinct e.participant_id from public.app_events e
     where e.kind = 'view' and e.participant_id is not null and e.at <= cutoff and e.detail ->> 'screen' like 'apology:%')
  select count(*) filter (where l.step in ('thanks', 'yes', 'sparkle', 'smugYes')),
         count(*) filter (where l.step in ('no', 'grudge')),
         (select count(*) from saw) - count(*) filter (where l.step in ('thanks', 'yes', 'sparkle', 'smugYes', 'no', 'grudge'))
    into f, p, d
    from last_step l;
  return jsonb_build_object(
    'forgave', f, 'punish', p, 'deciding', greatest(d, 0),
    'verdict_at', vat, 'server_now', now(),
    'verdict', case when vat is not null and now() >= vat then case when p > 3 then 'guilty' else 'forgiven' end end);
end $$;
revoke execute on function public.get_apology_meter(text) from public;
grant execute on function public.get_apology_meter(text) to anon, authenticated;
