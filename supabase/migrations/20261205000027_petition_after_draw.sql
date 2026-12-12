select app_private.take_snapshot('migration 20261205000027_petition_after_draw.sql');

-- Dec 13 (Tayyab): Yuzu-kun runs the draw no matter what. When the petition reaches its goal it
-- "passes" ('petition_passed'), and Mikkun comes back right after the draw, on probation. The app
-- works this out from passed + drawn; 'mikkun_sentence' stays 'appeal'.
create or replace function app_private.poke_state(me uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'sentence', (select value from app_private.settings where key = 'mikkun_sentence'),
    'until', (select draw_at from public.event where id),
    'drawn', (select drawn_at is not null from public.event where id),
    'total', coalesce((select sum(pokes) from public.mikkun_pokes), 0),
    'mine', coalesce((select pokes from public.mikkun_pokes where participant_id = me), 0),
    'pokers', (select count(*) from public.mikkun_pokes where pokes > 0),
    'signatures', (select count(*) from public.mikkun_petition),
    'goal', coalesce((select value::integer from app_private.settings where key = 'petition_goal'), 6),
    'signed', exists (select 1 from public.mikkun_petition where participant_id = me),
    'passed', exists (select 1 from app_private.settings where key = 'petition_passed'),
    'server_now', now())
$$;

create or replace function public.sign_mikkun_petition(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token); n integer; goal integer;
begin
  if (select value from app_private.settings where key = 'mikkun_sentence') is distinct from 'appeal' then
    raise exception 'no_petition';
  end if;
  perform pg_advisory_xact_lock(hashtext('mikkun_petition'));
  insert into public.mikkun_petition (participant_id) values (me) on conflict do nothing;
  n := (select count(*) from public.mikkun_petition);
  goal := coalesce((select value::integer from app_private.settings where key = 'petition_goal'), 6);
  if n >= goal and not exists (select 1 from app_private.settings where key = 'petition_passed') then
    insert into app_private.settings (key, value) values ('petition_passed', now()::text);
    perform app_private.log_event(me, 'petition_passed', jsonb_build_object('signatures', n));
  end if;
  return app_private.poke_state(me);
end $$;

revoke execute on all functions in schema app_private from public, anon, authenticated;
