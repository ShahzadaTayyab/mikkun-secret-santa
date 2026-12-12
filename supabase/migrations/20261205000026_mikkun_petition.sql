select app_private.take_snapshot('migration 20261205000026_mikkun_petition.sql');

-- Dec 13 (Tayyab): the Big Boss dozed off too, so Mikkun protests and asks for a second chance.
-- Everyone can sign his petition once. When signatures reach 'petition_goal' (6 of 11, a
-- majority), Mikkun is reinstated: 'mikkun_sentence' becomes 'reinstated', which turns
-- Yuzu-kun mode off in the app. Totals only, never names.
insert into app_private.settings (key, value) values ('petition_goal', '6')
on conflict (key) do update set value = excluded.value;

create table public.mikkun_petition (
  participant_id uuid primary key references public.participants (id) on delete cascade,
  signed_at      timestamptz not null default now()
);
alter table public.mikkun_petition enable row level security;
revoke all on table public.mikkun_petition from public, anon, authenticated;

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
  if n >= goal then
    update app_private.settings set value = 'reinstated' where key = 'mikkun_sentence';
    perform app_private.log_event(me, 'mikkun_reinstated', jsonb_build_object('signatures', n));
  end if;
  return app_private.poke_state(me);
end $$;

revoke execute on function public.sign_mikkun_petition(text) from public;
grant execute on function public.sign_mikkun_petition(text) to anon, authenticated;
revoke execute on all functions in schema app_private from public, anon, authenticated;
