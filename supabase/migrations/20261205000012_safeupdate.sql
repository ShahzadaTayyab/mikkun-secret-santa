select app_private.take_snapshot('migration 20261205000012_safeupdate.sql');

-- Supabase runs every API request with pg-safeupdate: an UPDATE or DELETE without a
-- WHERE clause is refused ("UPDATE requires a WHERE clause"), even inside a security
-- definer function. The local test database doesn't have it, so these slipped through:
-- changing the stage, saving settings, the draw, the TV reveal, the wipe and ping()
-- all failed on Supabase. Same functions as before, each write now has a WHERE
-- ("where id" on the single event row, "where true" for whole-table deletes).
-- tests.sql now fails any function that writes without a WHERE.

create or replace function public.admin_run_draw(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.participants := app_private.require_admin(p_token);
        e public.event; ids uuid[]; loop_ids uuid[]; n integer; blockers jsonb;
begin
  select * into e from public.event for update;      -- serializes concurrent presses
  if e.drawn_at is not null or exists (select 1 from public.assignments) then
    raise exception 'already_drawn';
  end if;
  blockers := app_private.draw_blockers();
  if jsonb_array_length(blockers) > 0 then raise exception 'not_everyone_ready'; end if;

  perform app_private.take_snapshot('before draw');

  select array_agg(id order by id) into ids from public.participants;
  loop_ids := app_private.pick_loop(ids);
  n := array_length(loop_ids, 1);

  insert into public.assignments (giver_id, receiver_id)
  select loop_ids[i], loop_ids[(i % n) + 1] from generate_series(1, n) as i;

  update public.event set drawn_at = now(), stage = 'shopping', updated_at = now() where id;
  perform app_private.audit(a, 'run_draw');
  return jsonb_build_object('ok', true, 'people', n);
end $function$
;
create or replace function public.admin_set_stage(p_token text, p_stage text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.participants := app_private.require_admin(p_token);
begin
  if app_private.stage_rank(p_stage) is null then raise exception 'bad_stage'; end if;
  if (select drawn_at from public.event) is null and app_private.stage_rank(p_stage) > app_private.stage_rank('draw') then
    raise exception 'run_the_draw_first';
  end if;
  if (select drawn_at from public.event) is not null and app_private.stage_rank(p_stage) < app_private.stage_rank('shopping') then
    raise exception 'already_drawn';
  end if;
  update public.event set stage = p_stage, updated_at = now() where id;
  perform app_private.audit(a, 'set_stage', p_stage);
end $function$
;
create or replace function public.admin_tv_reveal(p_token text, p_step integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.participants := app_private.require_admin(p_token);
        e public.event; n integer; start uuid; cur uuid; i integer; pairs jsonb := '[]'::jsonb;
        g public.participants; r public.participants; guessed uuid;
begin
  select * into e from public.event for update;
  if e.stage not in ('exchange','done') then raise exception 'not_exchange_day'; end if;
  n := (select count(*) from public.assignments);
  if p_step <> 0 then
    update public.event set reveal_index = greatest(0, least(n, reveal_index + p_step)) where id returning * into e;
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
end $function$
;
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
    updated_at      = now()
  where id;
  if p_invite_code is not null then perform app_private.audit(a, 'change_invite_code'); end if;
  if p_exchange_at is not null and p_exchange_at is distinct from e.exchange_at then
    perform app_private.audit(a, 'change_exchange_day', format('from %s to %s (Japan time)',
      coalesce(to_char(e.exchange_at at time zone 'Asia/Tokyo', 'Dy Mon DD HH24:MI'), 'not set'),
      to_char(p_exchange_at at time zone 'Asia/Tokyo', 'Dy Mon DD HH24:MI')));
  end if;
end $function$
;
create or replace function public.admin_wipe_all(p_token text, p_confirm text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    execute format('delete from public.%I where true', tabs[i]);
  end loop;
  delete from app_private.snapshots where true;
  update public.event set stage = 'teaser', invite_hash = null, drawn_at = null, reveal_index = 0,
                          registration_at = null, draw_at = null, exchange_at = null, updated_at = now()
   where id;
end $function$
;
create or replace function public.ping()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.event;
begin
  perform pg_advisory_xact_lock(hashtext('mikkun:daily_snapshot'));
  update app_private.heartbeat set last_ping_at = now() where id;
  if exists (select 1 from public.participants)
     and not exists (select 1 from app_private.snapshots where taken_at > now() - interval '20 hours') then
    perform app_private.take_snapshot('daily');
  end if;
  select * into e from public.event;
  return jsonb_build_object(
    'ok', true,
    'wipe_due', e.exchange_at is not null
                and now() > e.exchange_at + interval '14 days'
                and exists (select 1 from public.participants));
end $function$
;


-- SQL-editor-only functions (no safeupdate there), fixed too so the test can be strict.
create or replace function app_private.restore_from_backup(p_data jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  tabs      jsonb := coalesce(p_data -> 'tables', p_data);
  present   text[];
  t         text;
  cols      text;
  before_id bigint;
  i         integer;
  r         record;
  ignored   text[];
begin
  if jsonb_typeof(tabs) is distinct from 'object'
     or jsonb_typeof(tabs -> 'event') is distinct from 'array'
     or jsonb_array_length(tabs -> 'event') <> 1 then
    raise exception 'not a Mikkun backup: it needs tables.event with exactly one row';
  end if;

  before_id := app_private.take_snapshot('before restore');
  perform set_config('mikkun.no_log', 'on', true);
  present := array(select x from unnest(app_private.public_tables_ordered()) x where tabs ? x);
  ignored := array(select k from jsonb_object_keys(tabs) k where k <> all (present));

  for i in reverse cardinality(present) .. 1 loop
    execute format('delete from public.%I where true', present[i]);
  end loop;

  foreach t in array present loop
    continue when jsonb_array_length(tabs -> t) = 0;
    select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into cols
      from pg_attribute a
     where a.attrelid = format('public.%I', t)::regclass
       and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
       and (tabs -> t -> 0) ? a.attname::text;
    execute format('insert into public.%I (%s) overriding system value select %s from jsonb_populate_recordset(null::public.%I, $1)',
                   t, cols, cols, t)
      using tabs -> t;
    for r in select a.attname from pg_attribute a
              where a.attrelid = format('public.%I', t)::regclass and a.attidentity <> '' loop
      execute format('select setval(pg_get_serial_sequence(%L, %L), coalesce((select max(%I) from public.%I), 0) + 1, false)',
                     'public.' || t, r.attname, r.attname, t);
    end loop;
  end loop;

  perform set_config('mikkun.no_log', 'off', true);
  return format('restored %s tables%s. The state from before is snapshot %s.',
                cardinality(present),
                case when cardinality(ignored) > 0 then ' (ignored unknown: ' || array_to_string(ignored, ', ') || ')' else '' end,
                before_id);
end $function$
;
create or replace function app_private.setup_event(p_invite text, p_admin_first_name text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if char_length(app_private.normalize_invite(p_invite)) < 8 then
    raise exception 'invite code must be at least 8 letters/digits';
  end if;
  update public.event set invite_hash = app_private.sha256_hex(app_private.normalize_invite(p_invite)),
                          updated_at = now()
   where id;
  insert into public.participants (first_name, is_admin)
  values (btrim(p_admin_first_name), true)
  on conflict (lower(btrim(first_name))) do update set is_admin = true;
  return 'ok: invite code set, ' || btrim(p_admin_first_name) || ' is admin';
end $function$
;

