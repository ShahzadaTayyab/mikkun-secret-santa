select app_private.take_snapshot('migration 20261205000015_repair.sql');

-- Phase C repair tools (HANDOVER 3.8), plus two staging-only helpers.
--   admin_undo_draw     only while no box has been opened, typed confirm UNDO. Snapshot first.
--   admin_loop_repair   after the draw: someone drops out, their Santa inherits their person.
--                       Only that Santa sees a new person (box closed again, with a note).
--   admin_staging_reset / admin_staging_redraw   refused unless this database is marked as
--                       staging (app_private.settings 'staging' = 'true', set by the staging
--                       seed script, which refuses to run on production).
-- Every one takes a snapshot first and writes the admin log. The log never names a pair.

create table app_private.settings (
  key   text primary key,
  value text not null
);
revoke all on table app_private.settings from public, anon, authenticated;

create function app_private.is_staging() returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select value = 'true' from app_private.settings where key = 'staging'), false)
$$;

-- The Santa whose person changed in a loop repair sees a note on their box.
alter table public.assignments add column repaired_at timestamptz;

-- Clears the draw and everything that only exists after it. Wishlists unlock again
-- (they lock on drawn_at). Nudges stay. Used by undo draw and the staging tools.
create function app_private.clear_draw() returns void
language plpgsql volatile set search_path = '' as $$
begin
  delete from public.board_pairs where true;
  delete from public.gift_status where true;
  delete from public.box_opens where true;
  delete from public.hint_questions where true;
  delete from public.guesses where true;
  delete from public.forgive_votes where true;
  delete from public.assignments where true;
  update public.event set drawn_at = null, reveal_index = 0, updated_at = now(),
         stage = case when stage in ('shopping', 'exchange', 'done') then 'draw' else stage end
   where id;
end $$;

create function public.admin_undo_draw(p_token text, p_confirm text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); e public.event;
begin
  if p_confirm is distinct from 'UNDO' then raise exception 'type_undo_to_confirm'; end if;
  select * into e from public.event where id for update;
  if e.drawn_at is null then raise exception 'not_drawn_yet'; end if;
  if exists (select 1 from public.box_opens) then raise exception 'boxes_already_opened'; end if;
  perform app_private.take_snapshot('before undo draw');
  perform app_private.clear_draw();
  perform app_private.audit(a, 'undo_draw');
  return jsonb_build_object('ok', true);
end $$;

-- Someone drops out after the draw. In the loop S -> X -> R, X is removed and S now gives
-- to R. S's box closes again (they unwrap their new person), and S's hints, "bought it"
-- and board entry for X are cleared. Refused if S and R are a don't-match pair, unless
-- p_ignore_dont_match is true. Needs at least 3 people left.
create function public.admin_loop_repair(p_token text, p_participant_id uuid, p_ignore_dont_match boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a     public.participants := app_private.require_admin(p_token);
  xname text;
  s     uuid;
  r     uuid;
begin
  perform app_private.require_drawn();
  if p_participant_id = a.id then raise exception 'cannot_remove_yourself'; end if;
  select first_name into xname from public.participants where id = p_participant_id;
  if xname is null then raise exception 'not_found'; end if;
  if (select count(*) from public.participants) <= 3 then raise exception 'too_few_people'; end if;
  select giver_id into s from public.assignments where receiver_id = p_participant_id;
  select receiver_id into r from public.assignments where giver_id = p_participant_id;
  if s is null or r is null then raise exception 'not_in_the_loop'; end if;
  if not p_ignore_dont_match and exists (
       select 1 from public.exclusions where person_a = least(s, r) and person_b = greatest(s, r)) then
    raise exception 'repair_breaks_dont_match';
  end if;

  perform app_private.take_snapshot('before loop repair: removing ' || xname);
  -- S's things that were about X.
  delete from public.board_pairs where giver_id = s;
  delete from public.gift_status where giver_id = s;
  delete from public.hint_questions where giver_id = s;
  delete from public.box_opens where participant_id = s;
  -- Rewire the loop, then remove X (cascades to X's sessions, wishlist, nudges, hints, votes).
  delete from public.assignments where giver_id = p_participant_id;
  update public.assignments set receiver_id = r, repaired_at = now() where giver_id = s;
  delete from public.participants where id = p_participant_id;
  perform app_private.audit(a, 'loop_repair', xname || ' dropped out; their Santa got a new person');
  return jsonb_build_object('ok', true, 'removed', xname);
end $$;

-- Staging: start over. Removes every non-admin person and the draw, puts 12 fake people
-- back (the same fruit names as npm run seed:staging) and opens registration.
create function app_private.seed_fake_people() returns integer
language plpgsql volatile set search_path = '' as $$
declare
  fake jsonb := '[
    ["Ringo", [["Hand cream",1200],["Cat socks",800],["Matcha KitKat box",1500],["Desk plant",2400]]],
    ["Momo", [["Bath bombs",1800],["Notebook",900],["Fancy pens",2200]]],
    ["Yuzu", [["Coffee beans",2000],["Mug",1600],["Earbud case",1100],["Stickers",500],["Lip balm",700]]],
    ["Kaki", [["Puzzle",2500],["Hot water bottle",1900],["Snack box",1400]]],
    ["Nashi", [["Scarf",2900],["Tea sampler",1700],["Phone stand",1000]]],
    ["Ume", [["Candle",2100],["Mini speaker",2980],["Socks",600],["Chocolate",1200]]],
    ["Kuri", [["Book voucher",2000],["Bookmark",400],["Reading light",2600]]],
    ["Budo", [["Gym towel",1300],["Water bottle",2300],["Protein bars",1600]]],
    ["Suika", [["Plushie",2800],["Keychain",700],["Face masks",1000],["Slippers",2400]]],
    ["Ichigo", [["Hair clips",900],["Mirror",1500],["Perfume sample set",2900]]],
    ["Biwa", [["Board game",2990],["Dice set",1200],["Card sleeves",600]]],
    ["Kiwi", [["Gloves",2500],["Beanie",1800],["Hand warmers",500],["Thermos",2700]]]
  ]'::jsonb;
  f jsonb; it jsonb; pid uuid; n integer := 0; k integer;
begin
  for f in select * from jsonb_array_elements(fake) loop
    insert into public.participants (first_name, pin_hash, step, joined_at)
    values (f ->> 0, extensions.crypt('2580', extensions.gen_salt('bf', 8)), 'deal_done', now() - interval '1 hour')
    on conflict (lower(btrim(first_name))) do nothing
    returning id into pid;
    continue when pid is null;
    k := 0;
    for it in select * from jsonb_array_elements(f -> 1) loop
      insert into public.wishlist_items (participant_id, title, price_yen, sort) values (pid, it ->> 0, (it ->> 1)::integer, k);
      k := k + 1;
    end loop;
    n := n + 1;
  end loop;
  return n;
end $$;

create function public.admin_staging_reset(p_token text, p_confirm text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); n integer;
begin
  if not app_private.is_staging() then raise exception 'staging_only'; end if;
  if p_confirm is distinct from 'START OVER' then raise exception 'type_start_over_to_confirm'; end if;
  perform app_private.take_snapshot('before staging start over');
  perform app_private.clear_draw();
  delete from public.nudges where true;
  delete from public.exclusions where true;
  delete from public.participants where not is_admin;
  n := app_private.seed_fake_people();
  update public.event set stage = 'registration', updated_at = now() where id;
  perform app_private.audit(a, 'staging_start_over', n || ' fake people');
  return jsonb_build_object('ok', true, 'fake_people', n);
end $$;

-- Staging: run the draw again (clears the old one first, then the normal draw).
create function public.admin_staging_redraw(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token);
begin
  if not app_private.is_staging() then raise exception 'staging_only'; end if;
  perform app_private.take_snapshot('before staging redraw');
  perform app_private.clear_draw();
  perform app_private.audit(a, 'staging_redraw');
  return public.admin_run_draw(p_token);
end $$;

-- What the Repair box in Santa HQ needs to know.
create function public.admin_repair_info(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token);
begin
  return jsonb_build_object(
    'staging', app_private.is_staging(),
    'drawn', (select drawn_at is not null from public.event where id),
    'boxes_opened', (select count(*) from public.box_opens));
end $$;

-- get_me: also new_person (a loop repair gave you someone new and you haven't unwrapped them).
create or replace function public.get_me(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.participants; e public.event;
begin
  select * into p from public.participants where id = app_private.session_participant(p_token);
  select * into e from public.event where id;
  return jsonb_build_object(
    'id', p.id,
    'first_name', p.first_name,
    'is_admin', p.is_admin,
    'can_tour', p.can_tour or p.is_admin,
    'step', p.step,
    'wishlist_count', (select count(*) from public.wishlist_items w where w.participant_id = p.id),
    'stage', e.stage,
    'budget_yen', e.budget_yen,
    'registration_at', e.registration_at,
    'draw_at', e.draw_at,
    'exchange_at', e.exchange_at,
    'drawn', e.drawn_at is not null,
    'box_opened', exists (select 1 from public.box_opens b where b.participant_id = p.id),
    'new_person', exists (select 1 from public.assignments x where x.giver_id = p.id and x.repaired_at is not null),
    'bought', exists (select 1 from public.gift_status g where g.giver_id = p.id),
    'on_board', exists (select 1 from public.board_pairs b where b.giver_id = p.id),
    'server_now', now()
  );
end $$;

revoke execute on function public.admin_undo_draw(text, text), public.admin_loop_repair(text, uuid, boolean),
  public.admin_staging_reset(text, text), public.admin_staging_redraw(text), public.admin_repair_info(text)
  from public, anon, authenticated;
revoke execute on all functions in schema app_private from public, anon, authenticated;
grant execute on function public.admin_undo_draw(text, text), public.admin_loop_repair(text, uuid, boolean),
  public.admin_staging_reset(text, text), public.admin_staging_redraw(text), public.admin_repair_info(text)
  to anon, authenticated;
