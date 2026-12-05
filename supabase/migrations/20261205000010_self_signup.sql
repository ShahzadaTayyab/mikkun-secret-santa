select app_private.take_snapshot('migration 20261205000010_self_signup.sql');

-- Self-signup (Tayyab, Dec 5): the organizer doesn't know everyone's name, so people
-- type their own first name on the Join screen. After that the name is on the roster
-- and they log in by tapping it, like before. The organizer can still add names, and
-- can now rename anyone (typos, two Kens) and remove people before the draw.

-- Cleans a typed name: trims, collapses spaces, capitalizes the first letter.
-- Raises bad_name if it's empty, too long, has control characters, or has no letter.
create function app_private.clean_name(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare n text := regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g');
begin
  if char_length(n) < 1 or char_length(n) > 20
     or n ~ '[[:cntrl:]<>{}]'
     or n !~ '[^[:space:][:digit:][:punct:]]' then
    raise exception 'bad_name';
  end if;
  return upper(left(n, 1)) || substr(n, 2);
end $$;

-- Sign up with your own name and a PIN. Only while registration is open.
-- A name the organizer added (no PIN yet) is claimed instead of duplicated.
-- A name that already has a PIN is taken: log in by tapping it instead.
create function public.join_new(p_invite text, p_first_name text, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n text; p public.participants;
begin
  perform app_private.check_invite(p_invite);
  perform app_private.check_pin_format(p_pin);
  n := app_private.clean_name(p_first_name);
  if (select stage from public.event) <> 'registration' or (select drawn_at from public.event) is not null then
    raise exception 'registration_closed';
  end if;
  perform pg_advisory_xact_lock(hashtext('join_new'));

  select * into p from public.participants where lower(btrim(first_name)) = lower(n);
  if p.id is not null then
    if p.pin_hash is not null then raise exception 'name_taken'; end if;
    update public.participants
       set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 8)),
           step = case when step = 'invited' then 'joined' else step end,
           joined_at = coalesce(joined_at, now()), failed_pins = 0, locked_until = null
     where id = p.id
    returning * into p;                        -- the update trigger logs 'join'
  else
    if (select count(*) from public.participants) >= 40 then raise exception 'too_many_people'; end if;
    insert into public.participants (first_name, pin_hash, step, joined_at)
    values (n, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)), 'joined', now())
    returning * into p;
    perform app_private.log_event(p.id, 'join', jsonb_build_object('self_signup', true, 'first_name', n));
  end if;

  return jsonb_build_object('ok', true, 'token', app_private.new_session(p.id), 'first_name', p.first_name);
end $$;

-- Organizer: fix a name (typo, or two people with the same first name). Any time.
create function public.admin_rename_person(p_token text, p_participant_id uuid, p_first_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); n text; old text;
begin
  n := app_private.clean_name(p_first_name);
  select first_name into old from public.participants where id = p_participant_id;
  if old is null then raise exception 'not_found'; end if;
  if old = n then return; end if;
  update public.participants set first_name = n where id = p_participant_id;
  perform app_private.audit(a, 'rename_person', old || ' to ' || n);
exception when unique_violation then raise exception 'name_taken';
end $$;

-- admin_add_person uses the same name rules now.
create or replace function public.admin_add_person(p_token text, p_first_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); new_id uuid;
begin
  perform app_private.require_not_drawn();
  insert into public.participants (first_name) values (app_private.clean_name(p_first_name)) returning id into new_id;
  return new_id;
exception when unique_violation then raise exception 'name_taken';
end $$;

revoke execute on function public.join_new(text, text, text), public.admin_rename_person(text, uuid, text) from public;
revoke execute on function app_private.clean_name(text) from public, anon, authenticated;
grant execute on function public.join_new(text, text, text), public.admin_rename_person(text, uuid, text) to anon, authenticated;
