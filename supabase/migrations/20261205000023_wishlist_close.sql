select app_private.take_snapshot('migration 20261205000023_wishlist_close.sql');

-- Dec 12 (Tayyab): wishlists close at 12:00 noon JST, draw night moves to midnight (Sun Dec 13 00:00 JST).
-- After the close time players can't add, change or delete wishlist items. Santa HQ still can, to fix things.
insert into app_private.settings (key, value) values ('wishlist_close_at', '2026-12-12T12:00:00+09:00')
on conflict (key) do update set value = excluded.value;

update public.event set draw_at = '2026-12-13T00:00:00+09:00', updated_at = now()
 where id and drawn_at is null and draw_at = '2026-12-12T12:00:00+09:00';

create or replace function app_private.wishlist_close_at() returns timestamptz
language sql stable set search_path = '' as $$
  select value::timestamptz from app_private.settings where key = 'wishlist_close_at'
$$;

create or replace function app_private.require_wishlist_open() returns void
language plpgsql stable set search_path = '' as $$
begin
  if now() >= app_private.wishlist_close_at() then raise exception 'wishlist_closed'; end if;
end $$;

create or replace function public.save_wishlist_item(p_token text, p_id uuid, p_title text, p_price_yen integer, p_sort integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token); budget integer; item public.wishlist_items;
begin
  perform app_private.require_not_drawn();
  perform app_private.require_wishlist_open();
  select budget_yen into budget from public.event;
  if p_price_yen is null or p_price_yen < 1 then raise exception 'bad_price'; end if;
  if p_price_yen > budget then raise exception 'over_budget'; end if;
  if p_title is null or char_length(btrim(p_title)) = 0 then raise exception 'empty_title'; end if;

  if p_id is null then
    perform pg_advisory_xact_lock(hashtext('wishlist:' || me::text));
    if (select count(*) from public.wishlist_items where participant_id = me) >= 5 then
      raise exception 'wishlist_full';
    end if;
    insert into public.wishlist_items (participant_id, title, price_yen, sort)
    values (me, btrim(p_title), p_price_yen,
            coalesce(p_sort, (select coalesce(max(sort), 0) + 1 from public.wishlist_items where participant_id = me)))
    returning * into item;
  else
    update public.wishlist_items
       set title = btrim(p_title), price_yen = p_price_yen, sort = coalesce(p_sort, sort), updated_at = now()
     where id = p_id and participant_id = me
    returning * into item;
    if item.id is null then raise exception 'not_found'; end if;
  end if;
  return jsonb_build_object('id', item.id, 'title', item.title, 'price_yen', item.price_yen, 'sort', item.sort);
end $$;

create or replace function public.delete_wishlist_item(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token);
begin
  perform app_private.require_not_drawn();
  perform app_private.require_wishlist_open();
  delete from public.wishlist_items where id = p_id and participant_id = me;
end $$;

-- Public state: also wishlist_close_at, for the "Wishlists close in" timer.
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
    'wishlist_close_at', app_private.wishlist_close_at(),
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

revoke execute on all functions in schema app_private from public, anon, authenticated;
