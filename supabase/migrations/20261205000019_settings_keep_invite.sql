select app_private.take_snapshot('migration 20261205000019_settings_keep_invite.sql');

-- Dec 11 bug: saving Santa HQ settings replaced the invite code with the hash of an empty
-- string (normalize_invite(null) is '', and sha256('') is not null, so coalesce never fell
-- back), locking everyone out. Same function, the invite only changes for a real 8+ code.
create or replace function public.admin_update_event(p_token text, p_budget_yen integer DEFAULT NULL::integer, p_registration_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_draw_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_exchange_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_invite_code text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.participants := app_private.require_admin(p_token); e public.event;
begin
  select * into e from public.event for update;
  if p_budget_yen is not null and e.drawn_at is not null then
    raise exception 'locked_after_draw';
  end if;
  if nullif(btrim(p_invite_code), '') is not null and char_length(app_private.normalize_invite(p_invite_code)) < 8 then
    raise exception 'invite_too_short';
  end if;
  if p_exchange_at is not null and p_exchange_at is distinct from e.exchange_at and p_exchange_at < now() then
    raise exception 'exchange_in_past';
  end if;
  update public.event set
    budget_yen      = coalesce(p_budget_yen, budget_yen),
    registration_at = coalesce(p_registration_at, registration_at),
    draw_at         = coalesce(p_draw_at, draw_at),
    exchange_at     = coalesce(p_exchange_at, exchange_at),
    -- Only a real new code changes it. (Before Dec 11 an empty code hashed to sha256('') and
    -- replaced the invite on every settings save, so nobody could get in.)
    invite_hash     = case when char_length(app_private.normalize_invite(p_invite_code)) >= 8
                           then app_private.sha256_hex(app_private.normalize_invite(p_invite_code))
                           else invite_hash end,
    updated_at      = now()
  where id;
  if char_length(app_private.normalize_invite(p_invite_code)) >= 8 then perform app_private.audit(a, 'change_invite_code'); end if;
  if p_exchange_at is not null and p_exchange_at is distinct from e.exchange_at then
    perform app_private.audit(a, 'change_exchange_day', format('from %s to %s (Japan time)',
      coalesce(to_char(e.exchange_at at time zone 'Asia/Tokyo', 'Dy Mon DD HH24:MI'), 'not set'),
      to_char(p_exchange_at at time zone 'Asia/Tokyo', 'Dy Mon DD HH24:MI')));
  end if;
end $function$;
