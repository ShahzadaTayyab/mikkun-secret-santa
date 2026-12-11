select app_private.take_snapshot('migration 20261205000020_apology_log.sql');

-- Santa HQ: who saw Mikkun's apology popup and what they tapped, in order (Dec 11).
-- The phone logs each step as a screen view "apology:<run>:<n>:<step>" (unique, so the
-- 10-minute view throttle never drops a step). Older entries were "apology:<step>".
create or replace function public.admin_apology_log(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('first_name', x.first_name, 'steps', x.steps) order by x.last_at desc)
      from (
        select e.first_name, max(e.at) last_at,
               jsonb_agg(jsonb_build_object('at', e.at, 'screen', e.detail ->> 'screen') order by e.at, e.id) steps
          from public.app_events e
         where e.kind = 'view' and e.detail ->> 'screen' like 'apology:%' and e.first_name is not null
         group by e.first_name) x), '[]'::jsonb);
end $$;
revoke execute on function public.admin_apology_log(text) from public;
grant execute on function public.admin_apology_log(text) to anon, authenticated;
