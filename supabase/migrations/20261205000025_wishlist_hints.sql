select app_private.take_snapshot('migration 20261205000025_wishlist_hints.sql');

-- Dec 13 (Tayyab): wishlists were too exact (pasted Amazon titles), so the Santa sees a hint
-- instead of the product and the gift stays a surprise. The original wish is never changed;
-- the hint lives next to it. Players only ever see their own originals; HQ sees both.
create table public.wishlist_hints (
  item_id    uuid primary key references public.wishlist_items (id) on delete cascade,
  hint       text not null check (char_length(btrim(hint)) between 1 and 200),
  search     text check (search is null or char_length(search) <= 100),
  updated_at timestamptz not null default now()
);
alter table public.wishlist_hints enable row level security;
revoke all on table public.wishlist_hints from public, anon, authenticated;

-- What the Santa sees: the hint as the title (the original if there's no hint yet),
-- and words for the Amazon search.
create or replace function app_private.santa_wishlist_json(p_participant uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', w.id, 'title', coalesce(h.hint, w.title), 'search', coalesce(h.search, h.hint, w.title),
           'hinted', h.item_id is not null, 'price_yen', w.price_yen, 'sort', w.sort)
           order by w.sort, w.created_at), '[]'::jsonb)
    from public.wishlist_items w left join public.wishlist_hints h on h.item_id = w.id
   where w.participant_id = p_participant
$$;

create or replace function public.get_my_person(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token); r public.participants;
begin
  perform app_private.require_drawn();
  if not exists (select 1 from public.box_opens where participant_id = me) then raise exception 'box_not_opened'; end if;
  select p.* into r from public.assignments a join public.participants p on p.id = a.receiver_id where a.giver_id = me;
  return jsonb_build_object(
    'receiver_id', r.id,
    'first_name', r.first_name,
    'wishlist', app_private.santa_wishlist_json(r.id),
    'bought', exists (select 1 from public.gift_status where giver_id = me),
    'questions_left', 3 - (select count(*) from public.hint_questions where giver_id = me));
end $$;

-- Santa HQ: set or clear (empty hint) the hint for one wish.
create or replace function public.admin_set_wishlist_hint(p_token text, p_item_id uuid, p_hint text, p_search text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token);
begin
  if not exists (select 1 from public.wishlist_items where id = p_item_id) then raise exception 'not_found'; end if;
  if p_hint is null or char_length(btrim(p_hint)) = 0 then
    delete from public.wishlist_hints where item_id = p_item_id;
  else
    insert into public.wishlist_hints (item_id, hint, search) values (p_item_id, btrim(p_hint), nullif(btrim(p_search), ''))
    on conflict (item_id) do update set hint = excluded.hint, search = excluded.search, updated_at = now();
  end if;
  perform app_private.audit(a, 'set_wishlist_hint');
end $$;

revoke execute on function public.admin_set_wishlist_hint(text, uuid, text, text) from public;
grant execute on function public.admin_set_wishlist_hint(text, uuid, text, text) to anon, authenticated;
revoke execute on all functions in schema app_private from public, anon, authenticated;
