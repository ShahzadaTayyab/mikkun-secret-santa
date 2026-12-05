select app_private.take_snapshot('migration 20261205000003_wipe_lock.sql');

-- A5: the wipe is locked until 14 days after exchange day, and exchange day can't be
-- backdated (HANDOVER 3b.4).

-- Exchange day can never be set to a time in the past, before or after the draw. Moving
-- it to another future time (earlier or later) is fine. Re-saving the current value is
-- fine too, so the settings form still saves after exchange day. Every change of
-- exchange day is logged with the old and new value (Japan time).
create or replace function public.admin_update_event(p_token text, p_budget_yen integer default null,
  p_registration_at timestamptz default null, p_draw_at timestamptz default null,
  p_exchange_at timestamptz default null, p_invite_code text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); e public.event;
begin
  select * into e from public.event for update;
  if p_budget_yen is not null and e.drawn_at is not null then
    raise exception 'locked_after_draw';
  end if;
  if p_invite_code is not null and char_length(app_private.normalize_invite(p_invite_code)) < 8 then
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
    invite_hash     = coalesce(app_private.sha256_hex(app_private.normalize_invite(nullif(p_invite_code, ''))), invite_hash),
    updated_at      = now();
  if p_invite_code is not null then perform app_private.audit(a, 'change_invite_code'); end if;
  if p_exchange_at is not null and p_exchange_at is distinct from e.exchange_at then
    perform app_private.audit(a, 'change_exchange_day', format('from %s to %s (Japan time)',
      coalesce(to_char(e.exchange_at at time zone 'Asia/Tokyo', 'Dy Mon DD HH24:MI'), 'not set'),
      to_char(p_exchange_at at time zone 'Asia/Tokyo', 'Dy Mon DD HH24:MI')));
  end if;
end $$;

-- The wipe: refused until now() >= exchange_at + 14 days. It really deletes everything:
-- every row of every public table (tables added later included: deal_runs and so on),
-- except the single event row, which is reset. Then every snapshot. Logging is off while
-- it runs, so it leaves nothing behind.
create or replace function public.admin_wipe_all(p_token text, p_confirm text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.participants := app_private.require_admin(p_token); e public.event;
        tabs text[] := app_private.public_tables_ordered(); i integer;
begin
  if p_confirm is distinct from 'WIPE' then raise exception 'type_wipe_to_confirm'; end if;
  select * into e from public.event for update;
  if e.exchange_at is null then raise exception 'no_exchange_day'; end if;
  if now() < e.exchange_at + interval '14 days' then raise exception 'wipe_not_due'; end if;
  perform set_config('mikkun.no_log', 'on', true);
  for i in reverse cardinality(tabs) .. 1 loop          -- children first
    continue when tabs[i] = 'event';
    execute format('delete from public.%I', tabs[i]);
  end loop;
  delete from app_private.snapshots;
  update public.event set stage = 'teaser', invite_hash = null, drawn_at = null, reveal_index = 0,
                          registration_at = null, draw_at = null, exchange_at = null, updated_at = now();
end $$;
