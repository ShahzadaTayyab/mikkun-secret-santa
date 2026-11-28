-- Player RPCs. Every function works out "who you are" from the session token.
-- A player can only ever see their own match.

create function app_private.require_not_drawn() returns void
language plpgsql stable set search_path = '' as $$
begin
  if (select drawn_at from public.event) is not null then raise exception 'locked_after_draw'; end if;
end $$;

create function app_private.require_drawn() returns void
language plpgsql stable set search_path = '' as $$
begin
  if (select drawn_at from public.event) is null then raise exception 'not_drawn_yet'; end if;
end $$;

create function app_private.wishlist_json(p_participant uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'title', w.title, 'price_yen', w.price_yen, 'sort', w.sort)
                            order by w.sort, w.created_at), '[]'::jsonb)
    from public.wishlist_items w where w.participant_id = p_participant
$$;

-- ---------------------------------------------------------------------------
-- Wishlist (editable until the draw; autosaved by the app on every edit)
-- ---------------------------------------------------------------------------
create function public.get_my_wishlist(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select app_private.wishlist_json(app_private.session_participant(p_token))
$$;

-- Insert when p_id is null, otherwise update. Returns the saved item.
create function public.save_wishlist_item(p_token text, p_id uuid, p_title text, p_price_yen integer, p_sort integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token); budget integer; item public.wishlist_items;
begin
  perform app_private.require_not_drawn();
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

create function public.delete_wishlist_item(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token);
begin
  perform app_private.require_not_drawn();
  delete from public.wishlist_items where id = p_id and participant_id = me;
end $$;

-- Progress marker for resuming. Only 'wishlist' can be set here (needs 3+ items);
-- 'deal_done' is set by finish_deal. Never moves backwards.
create function public.mark_wishlist_done(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token);
begin
  if (select count(*) from public.wishlist_items where participant_id = me) < 3 then
    raise exception 'wishlist_too_short';
  end if;
  update public.participants set step = 'wishlist' where id = me and step in ('invited','joined');
end $$;

-- ---------------------------------------------------------------------------
-- Mikkun's secret deal. The chat runs only on the phone. When a run finishes, the
-- phone sends at most one nudge: 0.5 ("pick them", lowers the odds) or
-- 2 ("hate them", raises them). Null target = no nudge / skipped. The latest finished
-- run replaces any earlier one. Nudges are never returned by any RPC.
-- ---------------------------------------------------------------------------
create function public.finish_deal(p_token text, p_target_id uuid default null, p_weight numeric default null)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token);
begin
  perform app_private.require_not_drawn();
  delete from public.nudges where giver_id = me;
  if p_target_id is not null then
    if p_target_id = me then raise exception 'bad_target'; end if;
    if p_weight not in (0.5, 2) then raise exception 'bad_weight'; end if;
    if not exists (select 1 from public.participants where id = p_target_id) then raise exception 'bad_target'; end if;
    insert into public.nudges (giver_id, target_id, weight) values (me, p_target_id, p_weight);
  end if;
  update public.participants set step = 'deal_done' where id = me;
end $$;

-- ---------------------------------------------------------------------------
-- Your person (after the draw). Only your own match, ever.
-- ---------------------------------------------------------------------------
create function public.open_my_box(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token); r public.participants;
begin
  perform app_private.require_drawn();
  select p.* into r from public.assignments a join public.participants p on p.id = a.receiver_id where a.giver_id = me;
  if r.id is null then raise exception 'no_match'; end if;
  insert into public.box_opens (participant_id) values (me) on conflict do nothing;
  return jsonb_build_object('receiver_id', r.id, 'first_name', r.first_name);
end $$;

create function public.get_my_person(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token); r public.participants;
begin
  perform app_private.require_drawn();
  if not exists (select 1 from public.box_opens where participant_id = me) then raise exception 'box_not_opened'; end if;
  select p.* into r from public.assignments a join public.participants p on p.id = a.receiver_id where a.giver_id = me;
  return jsonb_build_object(
    'receiver_id', r.id,
    'first_name', r.first_name,
    'wishlist', app_private.wishlist_json(r.id),
    'bought', exists (select 1 from public.gift_status where giver_id = me),
    'questions_left', 3 - (select count(*) from public.hint_questions where giver_id = me));
end $$;

create function public.mark_bought(p_token text, p_bought boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token);
begin
  perform app_private.require_drawn();
  if p_bought then
    insert into public.gift_status (giver_id) values (me) on conflict do nothing;
  else
    delete from public.gift_status where giver_id = me;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Hint mission. Max 3 questions per Santa (also enforced by a trigger).
-- The person only ever sees Mikkun's wording, never who asked.
-- (Step 6 moves the Mikkun rewriting into an Edge Function; until then the app
-- sends canned Mikkun lines.)
-- ---------------------------------------------------------------------------
create function public.ask_question(p_token text, p_question text, p_mikkun_text text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token); q public.hint_questions;
begin
  perform app_private.require_drawn();
  insert into public.hint_questions (giver_id, question, mikkun_text)
  values (me, btrim(p_question), btrim(p_mikkun_text)) returning * into q;
  return jsonb_build_object('id', q.id,
    'questions_left', 3 - (select count(*) from public.hint_questions where giver_id = me));
end $$;

-- Santa's view: their own questions and Mikkun's hints (never the raw answer).
create function public.get_my_hints(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'questions_left', 3 - count(q.id),
    'items', coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'mikkun_text', q.mikkun_text,
                                                   'hint_text', q.hint_text, 'answered', q.answered_at is not null,
                                                   'created_at', q.created_at) order by q.created_at)
                      filter (where q.id is not null), '[]'::jsonb))
  from (select app_private.session_participant(p_token) as me) s
  left join public.hint_questions q on q.giver_id = s.me
$$;

-- The person's view: Mikkun's wording only. No giver, no Santa's original text.
create function public.get_questions_for_me(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'mikkun_text', q.mikkun_text,
                                               'answered', q.answered_at is not null, 'created_at', q.created_at)
                            order by q.created_at), '[]'::jsonb)
    from public.hint_questions q
    join public.assignments a on a.giver_id = q.giver_id
   where a.receiver_id = app_private.session_participant(p_token)
$$;

create function public.answer_question(p_token text, p_question_id uuid, p_answer text, p_hint_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token);
begin
  update public.hint_questions q
     set answer = btrim(p_answer), hint_text = btrim(p_hint_text), answered_at = now()
    from public.assignments a
   where q.id = p_question_id and a.giver_id = q.giver_id and a.receiver_id = me and q.answered_at is null;
  if not found then raise exception 'not_found'; end if;
end $$;

-- ---------------------------------------------------------------------------
-- Reveal board (opt-in, give-to-get). Can't be undone.
-- ---------------------------------------------------------------------------
create function public.board_add_my_pair(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token);
begin
  perform app_private.require_drawn();
  insert into public.board_pairs (giver_id) values (me) on conflict do nothing;
end $$;

create function public.get_board(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token);
begin
  if not exists (select 1 from public.board_pairs where giver_id = me) then raise exception 'add_your_pair_first'; end if;
  return jsonb_build_object(
    'total_people', (select count(*) from public.assignments),
    'pairs', (select jsonb_agg(jsonb_build_object('santa', g.first_name, 'person', r.first_name, 'added_at', b.added_at)
                               order by b.added_at)
                from public.board_pairs b
                join public.assignments a on a.giver_id = b.giver_id
                join public.participants g on g.id = a.giver_id
                join public.participants r on r.id = a.receiver_id));
end $$;

-- ---------------------------------------------------------------------------
-- Exchange day
-- ---------------------------------------------------------------------------
create function public.submit_guess(p_token text, p_santa_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token);
begin
  perform app_private.require_drawn();
  if (select reveal_index from public.event) > 0 then raise exception 'reveal_started'; end if;
  if p_santa_id = me then raise exception 'bad_guess'; end if;
  insert into public.guesses (participant_id, guessed_santa_id) values (me, p_santa_id)
  on conflict (participant_id) do update set guessed_santa_id = excluded.guessed_santa_id, created_at = now();
end $$;

create function public.submit_forgive_vote(p_token text, p_vote boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app_private.session_participant(p_token);
begin
  if (select stage from public.event) not in ('exchange','done') then raise exception 'not_exchange_day'; end if;
  insert into public.forgive_votes (participant_id, vote) values (me, p_vote)
  on conflict (participant_id) do update set vote = excluded.vote, created_at = now();
end $$;
