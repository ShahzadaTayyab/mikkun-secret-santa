select app_private.take_snapshot('migration 20261205000024_mikkun_punishment.sql');

-- Dec 12 (Tayyab): the organizer overrules the trial on appeal. Mikkun is guilty and does
-- black-company overtime until the draw. Everyone can poke him to keep him awake.
-- 'mikkun_sentence' = 'appeal' turns the punishment story on in the app; delete it to turn it off.
insert into app_private.settings (key, value) values ('mikkun_sentence', 'appeal')
on conflict (key) do update set value = excluded.value;

-- One row per person: their poke total. Never names in what players see.
create table public.mikkun_pokes (
  participant_id uuid primary key references public.participants (id) on delete cascade,
  pokes          integer not null default 0 check (pokes >= 0),
  updated_at     timestamptz not null default now()
);
alter table public.mikkun_pokes enable row level security;
revoke all on table public.mikkun_pokes from public, anon, authenticated;

create or replace function app_private.poke_state(me uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'sentence', (select value from app_private.settings where key = 'mikkun_sentence'),
    'until', (select draw_at from public.event where id),
    'drawn', (select drawn_at is not null from public.event where id),
    'total', coalesce((select sum(pokes) from public.mikkun_pokes), 0),
    'mine', coalesce((select pokes from public.mikkun_pokes where participant_id = me), 0),
    'pokers', (select count(*) from public.mikkun_pokes where pokes > 0),
    'server_now', now())
$$;

create or replace function public.get_mikkun_pokes(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token);
begin
  return app_private.poke_state(me);
end $$;

-- The phone batches taps: p_count taps since its last send, at most 30 per call,
-- and calls less than a second apart only count once.
create or replace function public.poke_mikkun(p_token text, p_count integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token); n integer := least(greatest(coalesce(p_count, 0), 0), 30);
begin
  if (select value from app_private.settings where key = 'mikkun_sentence') is null then raise exception 'no_sentence'; end if;
  if n > 0 then
    insert into public.mikkun_pokes (participant_id, pokes) values (me, n)
    on conflict (participant_id) do update
      set pokes = public.mikkun_pokes.pokes + n, updated_at = now()
      where public.mikkun_pokes.updated_at < now() - interval '1 second';
  end if;
  return app_private.poke_state(me);
end $$;

revoke execute on function public.get_mikkun_pokes(text), public.poke_mikkun(text, integer) from public;
grant execute on function public.get_mikkun_pokes(text), public.poke_mikkun(text, integer) to anon, authenticated;
revoke execute on all functions in schema app_private from public, anon, authenticated;
