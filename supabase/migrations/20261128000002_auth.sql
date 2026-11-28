-- Helpers, setup, invite code, join / login / sessions.
-- Error convention: functions raise an exception whose message is a short code
-- ("bad_invite", "not_logged_in", …) that the app maps to friendly copy.
-- login() returns {ok:false,…} instead of raising, so the failed-PIN counter is kept.

-- ---------------------------------------------------------------------------
-- Internal helpers (schema app_private: not reachable from the API)
-- ---------------------------------------------------------------------------
create function app_private.sha256_hex(p text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(p, 'sha256'), 'hex')
$$;

create function app_private.normalize_invite(p text) returns text
language sql immutable set search_path = '' as $$
  select upper(regexp_replace(coalesce(p, ''), '[\s-]', '', 'g'))
$$;

create function app_private.check_invite(p_invite text) returns void
language plpgsql stable set search_path = '' as $$
declare h text;
begin
  select invite_hash into h from public.event;
  if h is null or app_private.sha256_hex(app_private.normalize_invite(p_invite)) <> h then
    raise exception 'bad_invite';
  end if;
end $$;

create function app_private.stage_rank(p text) returns integer
language sql immutable set search_path = '' as $$
  select array_position(array['teaser','registration','waiting','draw','shopping','exchange','done'], p)
$$;

-- Resolves a session token to the participant id, or raises not_logged_in.
create function app_private.session_participant(p_token text) returns uuid
language plpgsql stable set search_path = '' as $$
declare pid uuid;
begin
  select s.participant_id into pid
    from public.sessions s
   where s.token_hash = app_private.sha256_hex(coalesce(p_token, ''))
     and s.expires_at > now();
  if pid is null then raise exception 'not_logged_in'; end if;
  return pid;
end $$;

create function app_private.require_admin(p_token text) returns public.participants
language plpgsql stable set search_path = '' as $$
declare p public.participants;
begin
  select * into p from public.participants where id = app_private.session_participant(p_token);
  if not p.is_admin then raise exception 'not_admin'; end if;
  return p;
end $$;

create function app_private.new_session(p_participant uuid) returns text
language plpgsql set search_path = '' as $$
declare tok text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  insert into public.sessions (token_hash, participant_id, expires_at)
  values (app_private.sha256_hex(tok), p_participant, now() + interval '60 days');
  delete from public.sessions where expires_at < now();
  return tok;
end $$;

create function app_private.check_pin_format(p_pin text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then raise exception 'bad_pin_format'; end if;
end $$;

create function app_private.audit(p_admin public.participants, p_action text, p_reason text default null)
returns void language sql set search_path = '' as $$
  insert into public.admin_audit (admin_name, action, reason) values (p_admin.first_name, p_action, p_reason)
$$;

-- ---------------------------------------------------------------------------
-- One-time setup. NOT callable from the browser: run it in the Supabase SQL editor.
--   select app_private.setup_event('YOUR-INVITE-CODE', 'YourFirstName');
-- Sets the invite code and creates (or marks) the admin. Safe to re-run to change the code.
-- ---------------------------------------------------------------------------
create function app_private.setup_event(p_invite text, p_admin_first_name text) returns text
language plpgsql set search_path = '' as $$
begin
  if char_length(app_private.normalize_invite(p_invite)) < 8 then
    raise exception 'invite code must be at least 8 letters/digits';
  end if;
  update public.event set invite_hash = app_private.sha256_hex(app_private.normalize_invite(p_invite)),
                          updated_at = now();
  insert into public.participants (first_name, is_admin)
  values (btrim(p_admin_first_name), true)
  on conflict (lower(btrim(first_name))) do update set is_admin = true;
  return 'ok: invite code set, ' || btrim(p_admin_first_name) || ' is admin';
end $$;

-- ---------------------------------------------------------------------------
-- Public RPCs
-- ---------------------------------------------------------------------------

-- Keep-alive for the GitHub Actions cron. Needs no invite code and returns nothing personal.
create function public.ping() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ok', true,
    'wipe_due', e.exchange_at is not null
                and now() > e.exchange_at + interval '14 days'
                and exists (select 1 from public.participants))
  from public.event e
$$;

create function public.get_public_state(p_invite text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e public.event;
begin
  perform app_private.check_invite(p_invite);
  select * into e from public.event;
  return jsonb_build_object(
    'stage', e.stage,
    'budget_yen', e.budget_yen,
    'registration_at', e.registration_at,
    'draw_at', e.draw_at,
    'exchange_at', e.exchange_at,
    'drawn', e.drawn_at is not null,
    'server_now', now(),
    'roster', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'first_name', p.first_name,
                                          'joined', p.pin_hash is not null or p.joined_at is not null)
                       order by p.first_name)
        from public.participants p), '[]'::jsonb)
  );
end $$;

-- Claim your name and set your PIN. Also used after an admin PIN reset (nothing else is lost).
create function public.join(p_invite text, p_participant_id uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.participants;
begin
  perform app_private.check_invite(p_invite);
  perform app_private.check_pin_format(p_pin);
  -- During the teaser only the admin can join (to set things up).
  if (select stage from public.event) = 'teaser'
     and not coalesce((select is_admin from public.participants where id = p_participant_id), false) then
    raise exception 'registration_closed';
  end if;

  update public.participants
     set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 8)),
         step = case when step = 'invited' then 'joined' else step end,
         joined_at = coalesce(joined_at, now()),
         failed_pins = 0, locked_until = null
   where id = p_participant_id and pin_hash is null
  returning * into p;

  if p.id is null then
    if exists (select 1 from public.participants where id = p_participant_id) then
      raise exception 'already_joined';
    end if;
    raise exception 'unknown_person';
  end if;

  return jsonb_build_object('ok', true, 'token', app_private.new_session(p.id));
end $$;

-- 5 wrong PINs locks the name for 10 minutes. Returns a result object instead of
-- raising, so the failed-try counter survives.
create function public.login(p_invite text, p_participant_id uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.participants;
begin
  perform app_private.check_invite(p_invite);
  select * into p from public.participants where id = p_participant_id for update;
  if p.id is null then return jsonb_build_object('ok', false, 'error', 'unknown_person'); end if;
  if p.pin_hash is null then return jsonb_build_object('ok', false, 'error', 'not_joined'); end if;
  if p.locked_until is not null and p.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked', 'locked_until', p.locked_until);
  end if;

  if p_pin ~ '^[0-9]{4}$' and p.pin_hash = extensions.crypt(p_pin, p.pin_hash) then
    update public.participants set failed_pins = 0, locked_until = null where id = p.id;
    return jsonb_build_object('ok', true, 'token', app_private.new_session(p.id));
  end if;

  if p.failed_pins + 1 >= 5 then
    update public.participants set failed_pins = 0, locked_until = now() + interval '10 minutes' where id = p.id;
    return jsonb_build_object('ok', false, 'error', 'locked', 'locked_until', now() + interval '10 minutes');
  end if;
  update public.participants set failed_pins = failed_pins + 1 where id = p.id;
  return jsonb_build_object('ok', false, 'error', 'wrong_pin', 'tries_left', 5 - (p.failed_pins + 1));
end $$;

create function public.logout(p_token text) returns void
language sql security definer set search_path = '' as $$
  delete from public.sessions where token_hash = app_private.sha256_hex(coalesce(p_token, ''))
$$;

-- Everything the app needs to resume where you left off.
create function public.get_me(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.participants; e public.event;
begin
  select * into p from public.participants where id = app_private.session_participant(p_token);
  select * into e from public.event;
  return jsonb_build_object(
    'id', p.id,
    'first_name', p.first_name,
    'is_admin', p.is_admin,
    'step', p.step,
    'wishlist_count', (select count(*) from public.wishlist_items w where w.participant_id = p.id),
    'stage', e.stage,
    'budget_yen', e.budget_yen,
    'registration_at', e.registration_at,
    'draw_at', e.draw_at,
    'exchange_at', e.exchange_at,
    'drawn', e.drawn_at is not null,
    'box_opened', exists (select 1 from public.box_opens b where b.participant_id = p.id),
    'bought', exists (select 1 from public.gift_status g where g.giver_id = p.id),
    'on_board', exists (select 1 from public.board_pairs b where b.giver_id = p.id),
    'server_now', now()
  );
end $$;
