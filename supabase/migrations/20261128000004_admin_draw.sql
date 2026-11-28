-- Admin RPCs and the draw.
-- admin_overview never returns matches or nudges. The only ways an admin sees
-- matches are admin_view_matches (needs a typed reason, always logged) and the
-- exchange-day TV reveal.

-- ---------------------------------------------------------------------------
-- Draw readiness: who is still blocking it
-- ---------------------------------------------------------------------------
create function app_private.draw_blockers() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'first_name', b.first_name, 'missing', b.missing)
                            order by b.first_name), '[]'::jsonb)
  from (
    select p.id, p.first_name,
           array_remove(array[
             case when p.joined_at is null then 'join' end,
             case when (select count(*) from public.wishlist_items w where w.participant_id = p.id) < 3
                  then 'wishlist' end,
             case when p.step <> 'deal_done' then 'deal' end
           ], null) as missing
      from public.participants p
  ) b
  where cardinality(b.missing) > 0
$$;

-- ---------------------------------------------------------------------------
-- The weighted single-loop sampler.
-- Samples p_samples uniformly random single loops (random cyclic orders), scores each
-- by multiplying edge weights (1 by default, 0 for a "don't match" pair, x nudge
-- weight), and picks one with probability proportional to its score (weighted
-- reservoir sampling). Returns the people in loop order: [i] gives to [i+1], last
-- gives to first. A single loop of 3+ people never gives to themselves.
-- ---------------------------------------------------------------------------
create function app_private.pick_loop(p_ids uuid[], p_samples integer default 20000) returns uuid[]
language plpgsql volatile set search_path = '' as $$
declare
  n     integer := coalesce(array_length(p_ids, 1), 0);
  w     float8[];
  perm  integer[];
  best  integer[];
  i integer; j integer; k integer; tmp integer;
  s     float8;
  total float8 := 0;
  r     record;
begin
  if n < 3 then raise exception 'too_few_people'; end if;
  w := array_fill(1::float8, array[n * n]);

  for r in select array_position(p_ids, e.person_a) a, array_position(p_ids, e.person_b) b
             from public.exclusions e
            where e.person_a = any(p_ids) and e.person_b = any(p_ids) loop
    w[(r.a - 1) * n + r.b] := 0;
    w[(r.b - 1) * n + r.a] := 0;
  end loop;

  for r in select array_position(p_ids, x.giver_id) g, array_position(p_ids, x.target_id) t, x.weight::float8 wt
             from public.nudges x
            where x.giver_id = any(p_ids) and x.target_id = any(p_ids) loop
    w[(r.g - 1) * n + r.t] := w[(r.g - 1) * n + r.t] * r.wt;
  end loop;

  perm := array(select generate_series(1, n));
  for k in 1 .. p_samples loop
    -- Fisher-Yates over positions 2..n; position 1 stays fixed, giving a uniform cyclic order.
    for i in reverse n .. 3 loop
      j := 2 + floor(random() * (i - 1))::integer;
      tmp := perm[i]; perm[i] := perm[j]; perm[j] := tmp;
    end loop;

    s := w[(perm[n] - 1) * n + perm[1]];
    i := 1;
    while s > 0 and i < n loop
      s := s * w[(perm[i] - 1) * n + perm[i + 1]];
      i := i + 1;
    end loop;

    if s > 0 then
      total := total + s;
      if random() * total < s then best := perm; end if;
    end if;
  end loop;

  if best is null then raise exception 'no_valid_loop'; end if;
  return array(select p_ids[best[x]] from generate_series(1, n) as x order by x);
end $$;

-- ---------------------------------------------------------------------------
-- Admin: overview
-- ---------------------------------------------------------------------------
create function public.admin_overview(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); e public.event;
begin
  select * into e from public.event;
  return jsonb_build_object(
    'event', jsonb_build_object(
      'stage', e.stage, 'budget_yen', e.budget_yen, 'registration_at', e.registration_at,
      'draw_at', e.draw_at, 'exchange_at', e.exchange_at, 'drawn_at', e.drawn_at,
      'reveal_index', e.reveal_index, 'invite_set', e.invite_hash is not null,
      'wipe_due_at', e.exchange_at + interval '14 days'),
    'tiles', jsonb_build_object(
      'total', (select count(*) from public.participants),
      'joined', (select count(*) from public.participants where joined_at is not null),
      'wishlists_done', (select count(*) from public.participants p
                          where (select count(*) from public.wishlist_items w where w.participant_id = p.id) >= 3),
      'deals_done', (select count(*) from public.participants where step = 'deal_done'),
      'boxes_opened', (select count(*) from public.box_opens),
      'gifts_bought', (select count(*) from public.gift_status)),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'first_name', p.first_name, 'is_admin', p.is_admin,
               'joined', p.joined_at is not null,
               'has_pin', p.pin_hash is not null,
               'wishlist_count', (select count(*) from public.wishlist_items w where w.participant_id = p.id),
               'deal_done', p.step = 'deal_done',
               'locked', p.locked_until is not null and p.locked_until > now())
             order by p.first_name)
        from public.participants p), '[]'::jsonb),
    'blockers', app_private.draw_blockers(),
    'exclusions', coalesce((
      select jsonb_agg(jsonb_build_object('person_a', x.person_a, 'person_b', x.person_b,
                                          'name_a', pa.first_name, 'name_b', pb.first_name, 'note', x.note)
                       order by pa.first_name)
        from public.exclusions x
        join public.participants pa on pa.id = x.person_a
        join public.participants pb on pb.id = x.person_b), '[]'::jsonb),
    'audit', coalesce((
      select jsonb_agg(jsonb_build_object('at', l.created_at, 'admin', l.admin_name, 'action', l.action, 'reason', l.reason)
                       order by l.created_at desc)
        from (select * from public.admin_audit order by created_at desc limit 100) l), '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------------
-- Admin: event settings and stage
-- ---------------------------------------------------------------------------
create function public.admin_set_stage(p_token text, p_stage text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token);
begin
  if app_private.stage_rank(p_stage) is null then raise exception 'bad_stage'; end if;
  if (select drawn_at from public.event) is null and app_private.stage_rank(p_stage) > app_private.stage_rank('draw') then
    raise exception 'run_the_draw_first';
  end if;
  if (select drawn_at from public.event) is not null and app_private.stage_rank(p_stage) < app_private.stage_rank('shopping') then
    raise exception 'already_drawn';
  end if;
  update public.event set stage = p_stage, updated_at = now();
  perform app_private.audit(a, 'set_stage', p_stage);
end $$;

-- Null arguments leave the value unchanged. p_invite_code replaces the invite code.
create function public.admin_update_event(p_token text, p_budget_yen integer default null,
  p_registration_at timestamptz default null, p_draw_at timestamptz default null,
  p_exchange_at timestamptz default null, p_invite_code text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token);
begin
  if p_budget_yen is not null and (select drawn_at from public.event) is not null then
    raise exception 'locked_after_draw';
  end if;
  if p_invite_code is not null and char_length(app_private.normalize_invite(p_invite_code)) < 8 then
    raise exception 'invite_too_short';
  end if;
  update public.event set
    budget_yen      = coalesce(p_budget_yen, budget_yen),
    registration_at = coalesce(p_registration_at, registration_at),
    draw_at         = coalesce(p_draw_at, draw_at),
    exchange_at     = coalesce(p_exchange_at, exchange_at),
    invite_hash     = coalesce(app_private.sha256_hex(app_private.normalize_invite(nullif(p_invite_code, ''))), invite_hash),
    updated_at      = now();
  if p_invite_code is not null then perform app_private.audit(a, 'change_invite_code'); end if;
end $$;

-- ---------------------------------------------------------------------------
-- Admin: people
-- ---------------------------------------------------------------------------
create function public.admin_add_person(p_token text, p_first_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); new_id uuid;
begin
  perform app_private.require_not_drawn();
  insert into public.participants (first_name) values (btrim(p_first_name)) returning id into new_id;
  return new_id;
exception when unique_violation then raise exception 'name_taken';
end $$;

-- Removes a no-show and everything of theirs. Only before the draw.
create function public.admin_remove_person(p_token text, p_participant_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); name text;
begin
  perform app_private.require_not_drawn();
  if p_participant_id = a.id then raise exception 'cannot_remove_yourself'; end if;
  delete from public.participants where id = p_participant_id returning first_name into name;
  if name is null then raise exception 'not_found'; end if;
  perform app_private.audit(a, 'remove_person', name);
end $$;

-- Clears the PIN and signs the person out everywhere. Wishlist, deal, match and
-- hints are untouched: the person just sets a new PIN on the Join screen.
create function public.admin_reset_pin(p_token text, p_participant_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); name text;
begin
  update public.participants set pin_hash = null, failed_pins = 0, locked_until = null
   where id = p_participant_id returning first_name into name;
  if name is null then raise exception 'not_found'; end if;
  delete from public.sessions where participant_id = p_participant_id;
  perform app_private.audit(a, 'reset_pin', name);
end $$;

-- ---------------------------------------------------------------------------
-- Admin: "don't match" pairs
-- ---------------------------------------------------------------------------
create function public.admin_add_exclusion(p_token text, p_a uuid, p_b uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token);
begin
  perform app_private.require_not_drawn();
  if p_a = p_b then raise exception 'same_person'; end if;
  insert into public.exclusions (person_a, person_b, note)
  values (least(p_a, p_b), greatest(p_a, p_b), nullif(btrim(p_note), ''))
  on conflict (person_a, person_b) do update set note = excluded.note;
end $$;

create function public.admin_remove_exclusion(p_token text, p_a uuid, p_b uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token);
begin
  perform app_private.require_not_drawn();
  delete from public.exclusions where person_a = least(p_a, p_b) and person_b = greatest(p_a, p_b);
end $$;

-- ---------------------------------------------------------------------------
-- Admin: the draw. Runs once, in one transaction. No redo.
-- ---------------------------------------------------------------------------
create function public.admin_run_draw(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token);
        e public.event; ids uuid[]; loop_ids uuid[]; n integer; blockers jsonb;
begin
  select * into e from public.event for update;      -- serializes concurrent presses
  if e.drawn_at is not null or exists (select 1 from public.assignments) then
    raise exception 'already_drawn';
  end if;
  blockers := app_private.draw_blockers();
  if jsonb_array_length(blockers) > 0 then raise exception 'not_everyone_ready'; end if;

  select array_agg(id order by id) into ids from public.participants;
  loop_ids := app_private.pick_loop(ids);
  n := array_length(loop_ids, 1);

  insert into public.assignments (giver_id, receiver_id)
  select loop_ids[i], loop_ids[(i % n) + 1] from generate_series(1, n) as i;

  delete from public.nudges;
  update public.event set drawn_at = now(), stage = 'shopping', updated_at = now();
  perform app_private.audit(a, 'run_draw');
  return jsonb_build_object('ok', true, 'people', n);
end $$;

-- ---------------------------------------------------------------------------
-- Admin: look up matches to fix a problem. Needs a reason; every view is logged.
-- ---------------------------------------------------------------------------
create function public.admin_view_matches(p_token text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token);
begin
  if p_reason is null or char_length(btrim(p_reason)) < 5 then raise exception 'reason_required'; end if;
  perform app_private.audit(a, 'view_matches', btrim(p_reason));
  return coalesce((
    select jsonb_agg(jsonb_build_object('santa', g.first_name, 'person', r.first_name,
                                        'box_opened', exists (select 1 from public.box_opens b where b.participant_id = g.id),
                                        'bought', exists (select 1 from public.gift_status s where s.giver_id = g.id))
                     order by g.first_name)
      from public.assignments x
      join public.participants g on g.id = x.giver_id
      join public.participants r on r.id = x.receiver_id), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------------
-- Exchange-day TV. Walks the loop one pair per press, only on exchange day.
-- ---------------------------------------------------------------------------
create function public.admin_tv_reveal(p_token text, p_step integer default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token);
        e public.event; n integer; start uuid; cur uuid; i integer; pairs jsonb := '[]'::jsonb;
        g public.participants; r public.participants; guessed uuid;
begin
  select * into e from public.event for update;
  if e.stage not in ('exchange','done') then raise exception 'not_exchange_day'; end if;
  n := (select count(*) from public.assignments);
  if p_step <> 0 then
    update public.event set reveal_index = greatest(0, least(n, reveal_index + p_step)) returning * into e;
  end if;

  -- Start the loop at the first name alphabetically, then follow it around.
  select p.id into start from public.participants p join public.assignments x on x.giver_id = p.id
   order by lower(p.first_name) limit 1;
  cur := start;
  for i in 1 .. e.reveal_index loop
    select * into g from public.participants where id = cur;
    select p.* into r from public.assignments x join public.participants p on p.id = x.receiver_id where x.giver_id = cur;
    select guessed_santa_id into guessed from public.guesses where participant_id = r.id;
    pairs := pairs || jsonb_build_object('santa', g.first_name, 'person', r.first_name,
                                         'person_guessed', guessed is not null,
                                         'guessed_right', guessed = g.id);
    cur := r.id;
  end loop;
  return jsonb_build_object('total', n, 'revealed', e.reveal_index, 'pairs', pairs);
end $$;

create function public.admin_forgive_results(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token);
begin
  return jsonb_build_object(
    'forgive', (select count(*) from public.forgive_votes where vote),
    'never',   (select count(*) from public.forgive_votes where not vote),
    'total',   (select count(*) from public.participants));
end $$;

-- ---------------------------------------------------------------------------
-- Admin: wipe everything (due 14 days after exchange day). Needs the word WIPE.
-- Afterwards the app is empty; run app_private.setup_event again for a new year.
-- ---------------------------------------------------------------------------
create function public.admin_wipe_all(p_token text, p_confirm text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token);
begin
  if p_confirm is distinct from 'WIPE' then raise exception 'type_wipe_to_confirm'; end if;
  delete from public.board_pairs;
  delete from public.assignments;
  delete from public.participants;     -- cascades to sessions, wishlists, nudges, hints, votes…
  delete from public.admin_audit;
  update public.event set stage = 'teaser', invite_hash = null, drawn_at = null, reveal_index = 0,
                          registration_at = null, draw_at = null, exchange_at = null, updated_at = now();
end $$;
