select app_private.take_snapshot('migration 20261205000004_show_pairs.sql');

-- A6: the pairs are behind a "Show pairs (spoils your fun)" tap now, no typed reason
-- (HANDOVER 3b.3). Every show is still logged. admin_overview still never has pairs.
-- p_reason stays in the signature (default null) so older clients keep working; it's ignored.
create or replace function public.admin_view_matches(p_token text, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token);
begin
  perform app_private.audit(a, 'view_matches');
  return coalesce((
    select jsonb_agg(jsonb_build_object('santa', g.first_name, 'person', r.first_name,
                                        'box_opened', exists (select 1 from public.box_opens b where b.participant_id = g.id),
                                        'bought', exists (select 1 from public.gift_status s where s.giver_id = g.id))
                     order by g.first_name)
      from public.assignments x
      join public.participants g on g.id = x.giver_id
      join public.participants r on r.id = x.receiver_id), '[]'::jsonb);
end $$;
