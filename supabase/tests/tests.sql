-- Test suite. Logic runs as the owner; privilege tests switch to role anon
-- (what the browser uses with the publishable key).
\set QUIET on
set client_min_messages = warning;
\o /dev/null

create schema t;
create function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL: %', msg; end if; end $$;
create function t.fails(q text, code text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'FAIL: expected error % from: %', code, q;
exception when others then
  if sqlerrm not like 'FAIL:%' and (code is null or sqlerrm = code) then return; end if;
  raise exception 'FAIL: expected error %, got "%" from: %', code, sqlerrm, q;
end $$;
create table t.tok (name text primary key, id uuid, token text);
create function t.tk(n text) returns text language sql as $$ select token from t.tok where name = n $$;
create function t.pid(n text) returns uuid language sql as $$ select id from public.participants where first_name = n $$;
-- Every table's rows, sorted, so two snapshots compare equal whatever the row order.
create function t.norm(tabs jsonb) returns jsonb language sql as $$
  select coalesce(jsonb_object_agg(k, (select coalesce(jsonb_agg(x order by x::text), '[]') from jsonb_array_elements(v) x)), '{}')
    from jsonb_each(tabs) e(k, v)
$$;

\echo '1. setup, invite code, admin join during teaser'
-- The real close and verdict times are fixed dates that pass; tests set their own.
delete from app_private.settings where key = 'wishlist_close_at';
update app_private.settings set value = (now() + interval '1 day')::text where key = 'apology_verdict_at';
select app_private.setup_event('mikan-test 2026', 'Tayyab');
select t.fails($$ select public.get_public_state('wrong') $$, 'bad_invite');
select t.ok((public.get_public_state('MIKAN-TEST-2026')->>'stage') = 'teaser', 'invite normalized (case, spaces, dashes)');
insert into t.tok select 'Tayyab', t.pid('Tayyab'), public.join('MIKANTEST2026', t.pid('Tayyab'), '1234')->>'token';
select t.ok(t.tk('Tayyab') ~ '^[0-9a-f]{64}$', 'admin got a token');
select t.ok((select count(*) from public.sessions where token_hash = t.tk('Tayyab')) = 0, 'raw token is not stored');
select t.fails($$ select public.join('MIKANTEST2026', t.pid('Tayyab'), '1234') $$, 'already_joined');

\echo '2. roster, registration'
select public.admin_add_person(t.tk('Tayyab'), n)
  from unnest(array['Haruka','Kenji','Aiko','Dan','Mei','Ryo','Sofia','Yuki','Omar','Nana','Takumi']) n;
select t.fails($$ select public.admin_add_person(t.tk('Tayyab'), ' haruka ') $$, 'name_taken');
select t.fails($$ select public.join('MIKANTEST2026', t.pid('Haruka'), '1111') $$, 'registration_closed');
select public.admin_set_stage(t.tk('Tayyab'), 'registration');
select t.fails($$ select public.admin_set_stage(t.tk('Tayyab'), 'shopping') $$, 'run_the_draw_first');
select t.fails($$ select public.join('MIKANTEST2026', t.pid('Haruka'), '12345') $$, 'bad_pin_format');
insert into t.tok select p.first_name, p.id, public.join('MIKANTEST2026', p.id, '2222')->>'token'
  from public.participants p where not p.is_admin;
select t.ok((select count(*) from t.tok where token is not null) = 12, 'all 12 joined');
select t.ok(jsonb_array_length(public.get_public_state('MIKANTEST2026')->'roster') = 12, 'roster has 12');
select t.ok((public.get_public_state('MIKANTEST2026')->'roster'->0) ?& array['id','first_name','joined','has_pin'], 'roster fields');

\echo '2b. self-signup: type your own name'
select t.fails($$ select public.join_new('wrong', 'Zed', '1234') $$, 'bad_invite');
select t.fails($$ select public.join_new('MIKANTEST2026', 'Zed', '12a4') $$, 'bad_pin_format');
select t.fails($$ select public.join_new('MIKANTEST2026', '   ', '1234') $$, 'bad_name');
select t.fails($$ select public.join_new('MIKANTEST2026', '1234', '1234') $$, 'bad_name');
select t.fails($$ select public.join_new('MIKANTEST2026', 'abcdefghijklmnopqrstu', '1234') $$, 'bad_name');
select t.fails($$ select public.join_new('MIKANTEST2026', '<b>x</b>', '1234') $$, 'bad_name');
select t.fails($$ select public.join_new('MIKANTEST2026', ' HARUKA ', '1234') $$, 'name_taken');
insert into t.tok select 'Zed', null, public.join_new('MIKANTEST2026', '  zed   the  great ', '5555')->>'token';
update t.tok set id = t.pid('Zed the great') where name = 'Zed';
select t.ok(t.tk('Zed') ~ '^[0-9a-f]{64}$', 'self-signup gets a session');
select t.ok((public.get_me(t.tk('Zed'))->>'step') = 'joined', 'self-signup lands on joined');
select t.ok(exists (select 1 from jsonb_array_elements(public.get_public_state('MIKANTEST2026')->'roster') r where r->>'first_name' = 'Zed the great' and (r->>'has_pin')::boolean), 'cleaned name is on the roster with a PIN');
select t.ok((public.login('MIKANTEST2026', t.pid('Zed the great'), '5555')->>'ok')::boolean, 'self-signup logs in by tapping the name next time');
select t.ok(exists (select 1 from public.app_events where participant_id = t.pid('Zed the great') and kind = 'join'), 'self-signup logs join');
-- A name the organizer added without a PIN is claimed, not duplicated.
select public.admin_add_person(t.tk('Tayyab'), 'Pending');
select t.ok((public.join_new('MIKANTEST2026', 'pending', '6666')->>'first_name') = 'Pending', 'claims the organizer-added name');
select t.ok((select count(*) from public.participants where lower(first_name) = 'pending') = 1, 'no duplicate row');
select t.ok(exists (select 1 from public.app_events where participant_id = t.pid('Pending') and kind = 'join'), 'claim logs join');
select t.fails($$ select public.join_new('MIKANTEST2026', 'Pending', '7777') $$, 'name_taken');
-- Rename: organizer only, name rules, unique, logged.
select t.fails($$ select public.admin_rename_person(t.tk('Haruka'), t.pid('Pending'), 'Penny') $$, 'not_admin');
select t.fails($$ select public.admin_rename_person(t.tk('Tayyab'), t.pid('Pending'), 'haruka') $$, 'name_taken');
select t.fails($$ select public.admin_rename_person(t.tk('Tayyab'), t.pid('Pending'), '') $$, 'bad_name');
select public.admin_rename_person(t.tk('Tayyab'), t.pid('Pending'), 'penny');
select t.ok(t.pid('Penny') is not null and t.pid('Pending') is null, 'renamed, first letter capitalized');
select t.ok(exists (select 1 from public.admin_audit where action = 'rename_person' and reason = 'Pending to Penny'), 'rename logged');
-- Clean up so the rest of the suite still has its 12 people.
select public.admin_remove_person(t.tk('Tayyab'), t.pid('Penny'));
select public.admin_remove_person(t.tk('Tayyab'), t.pid('Zed the great'));
delete from t.tok where name = 'Zed';
select t.ok((select count(*) from public.participants) = 12, 'back to 12 people');

\echo '3. login + lockout (5 wrong = 10 min)'
select t.ok((public.login('MIKANTEST2026', t.pid('Kenji'), '2222')->>'ok')::boolean, 'correct PIN logs in');
select t.ok((public.login('MIKANTEST2026', t.pid('Kenji'), '0000')->>'tries_left')::int = 4, '4 tries left');
select public.login('MIKANTEST2026', t.pid('Kenji'), '0000') from generate_series(1,3);
select t.ok((public.login('MIKANTEST2026', t.pid('Kenji'), '0000')->>'error') = 'locked', '5th wrong locks');
select t.ok((public.login('MIKANTEST2026', t.pid('Kenji'), '2222')->>'error') = 'locked', 'right PIN refused while locked');
update public.participants set locked_until = now() - interval '1 second' where first_name = 'Kenji';
select t.ok((public.login('MIKANTEST2026', t.pid('Kenji'), '2222')->>'ok')::boolean, 'works after lockout ends');
select t.fails($$ select public.get_me('nope') $$, 'not_logged_in');
select t.fails($$ select public.admin_overview(t.tk('Kenji')) $$, 'not_admin');

\echo '4. wishlist rules'
select t.fails($$ select public.save_wishlist_item(t.tk('Haruka'), null, 'Gold watch', 3001) $$, 'over_budget');
select public.save_wishlist_item(t.tk(p.first_name), null, 'Item ' || i, 500 + i * 100)
  from public.participants p, generate_series(1,3) i;
select public.save_wishlist_item(t.tk('Haruka'), null, 'Item ' || i, 1000) from generate_series(4,5) i;
select t.fails($$ select public.save_wishlist_item(t.tk('Haruka'), null, 'Sixth', 100) $$, 'wishlist_full');
select t.ok(jsonb_array_length(public.get_my_wishlist(t.tk('Haruka'))) = 5, 'Haruka has 5');
select t.fails(format($$ select public.save_wishlist_item(%L, %L, 'hijack', 100) $$,
                      t.tk('Kenji'), (select id from public.wishlist_items where participant_id = t.pid('Haruka') limit 1)),
               'not_found');
select public.mark_wishlist_done(t.tk(name)) from t.tok;

\echo '5. deal nudges + draw readiness'
select public.admin_add_person(t.tk('Tayyab'), 'Ghost');
select public.admin_remove_person(t.tk('Tayyab'), t.pid('Ghost'));
select t.ok(exists (select 1 from app_private.snapshots where reason = 'before removing Ghost'
                     and data->'tables'->'participants' @> '[{"first_name": "Ghost"}]'), 'snapshot before removing a person');
select public.admin_add_exclusion(t.tk('Tayyab'), t.pid('Aiko'), t.pid('Kenji'), 'couple');
select public.admin_add_exclusion(t.tk('Tayyab'), t.pid('Mei'), t.pid('Ryo'), 'same desk');
select t.fails($$ select public.finish_deal(t.tk('Mei'), t.pid('Mei'), 2) $$, 'bad_target');
select t.fails($$ select public.finish_deal(t.tk('Mei'), t.pid('Dan'), 3) $$, 'bad_weight');
-- Step 8: every run is saved in deal_runs; the latest run sets the nudge.
select t.fails($$ select public.finish_deal_run(t.tk('Mei'), 'love', t.pid('Dan')) $$, 'bad_outcome');
select t.fails($$ select public.finish_deal_run(t.tk('Mei'), 'pick', null) $$, 'bad_target');
select t.fails($$ select public.finish_deal_run(t.tk('Mei'), 'hate', t.pid('Mei')) $$, 'bad_target');
select public.finish_deal_run(t.tk('Mei'), 'hate', t.pid('Dan'), '["open","random","tempt:Dan","no","sure","no","hate","maybe","amends"]', now() - interval '2 minutes');
select t.ok((select weight from public.nudges where giver_id = t.pid('Mei')) = 2, 'hate run: nudge 2');
select t.ok((select step from public.participants where first_name = 'Mei') <> 'deal_done', 'one round is not enough: the deal needs 2');
select public.finish_deal_run(t.tk('Mei'), 'pick', t.pid('Yuki'), '["open","pickList","pick:Yuki"]', now() + interval '1 hour');   -- replay replaces
select t.ok((select count(*) from public.nudges where giver_id = t.pid('Mei')) = 1, 'one nudge per giver');
select t.ok((select weight = 0.5 and target_id = t.pid('Yuki') from public.nudges where giver_id = t.pid('Mei')), 'pick run: nudge 0.5 on the latest target');
select t.ok((select count(*) from public.deal_runs where first_name = 'Mei') = 2, 'every run saved');
select t.ok((select outcome = 'hate' and target_name = 'Dan' and jsonb_array_length(path) = 9 and started_at is not null
               from public.deal_runs where first_name = 'Mei' order by id limit 1), 'run keeps outcome, target, path, start time');
select t.ok((select started_at is null from public.deal_runs where first_name = 'Mei' order by id desc limit 1), 'a start time in the future is dropped');
select t.ok((select step from public.participants where first_name = 'Mei') = 'deal_done', 'the second round finishes the deal');
-- An old version's Skip button: saved, but doesn't count toward the 2 rounds.
select public.finish_deal_run(t.tk('Omar'), 'skip', null, '["open","pickList","skip","end"]');
select public.finish_deal_run(t.tk('Omar'), 'skip', null, '["open","random","tempt","skip","end"]');
select t.ok((select step from public.participants where first_name = 'Omar') <> 'deal_done', 'two Skip-button runs are not 2 rounds');
select t.ok((select count(*) from public.deal_runs where first_name = 'Omar') = 2, 'Skip-button runs are still saved');
select t.ok((public.finish_deal_run(t.tk('Omar'), 'skip', null, '["open","random","tempt:Dan","no","why","stop","end"]')->>'runs')::int = 1, 'a fully random ending counts as a round');

select public.finish_deal(t.tk(name)) from t.tok where name not in ('Mei', 'Omar');
select t.ok(jsonb_array_length(public.admin_overview(t.tk('Tayyab'))->'blockers') = 1, 'Omar blocks the draw');
select t.ok(public.admin_overview(t.tk('Tayyab'))->'blockers'->0->>'first_name' = 'Omar', 'blocker is named');
select t.fails($$ select public.admin_run_draw(t.tk('Tayyab')) $$, 'not_everyone_ready');
select t.fails($$ select public.admin_run_draw(t.tk('Haruka')) $$, 'not_admin');
-- PIN reset loses nothing
select public.admin_reset_pin(t.tk('Tayyab'), t.pid('Omar'));
select t.fails($$ select public.get_me(t.tk('Omar')) $$, 'not_logged_in');
select t.ok((select (x->>'joined')::boolean and not (x->>'has_pin')::boolean
               from jsonb_array_elements(public.get_public_state('MIKANTEST2026')->'roster') x
              where x->>'first_name' = 'Omar'), 'after a PIN reset the roster says joined but no PIN');
update t.tok set token = public.join('MIKANTEST2026', t.pid('Omar'), '3333')->>'token' where name = 'Omar';
select t.ok((public.get_me(t.tk('Omar'))->>'wishlist_count')::int = 3, 'wishlist survives PIN reset');
select public.finish_deal(t.tk('Omar'), t.pid('Haruka'), 2);
select t.ok(jsonb_array_length(public.admin_overview(t.tk('Tayyab'))->'blockers') = 0, 'nobody blocking');
select t.ok((select bool_and((x->>'ready')::boolean) from jsonb_array_elements(public.get_public_state('MIKANTEST2026')->'roster') x), 'roster: everyone ready');

\echo '6. no matches or nudges in the admin overview'
select t.ok(not exists (
  select 1 from jsonb_path_query(public.admin_overview(t.tk('Tayyab')), 'strict $.** ? (@.type() == "object").keyvalue().key') k
   where k #>> '{}' in ('receiver_id','receiver','target_id','weight','santa','person','giver_id')),
  'overview has no match/nudge fields');

\echo '6b. drawer fix tools: unlock, skip deal, wishlist for someone (organizer only, logged)'
select t.fails($$ select public.admin_unlock(t.tk('Haruka'), t.pid('Kenji')) $$, 'not_admin');
begin; select set_config('mikkun.no_log', 'on', true);  -- a fake lock, kept out of the event counts below
update public.participants set failed_pins = 5, locked_until = now() + interval '10 minutes' where id = t.pid('Kenji');
commit;
select public.admin_unlock(t.tk('Tayyab'), t.pid('Kenji'));
select t.ok((select locked_until is null and failed_pins = 0 from public.participants where id = t.pid('Kenji')), 'unlocked');
create temp table fixw as select (public.admin_save_wishlist_item(t.tk('Tayyab'), t.pid('Kenji'), null, 'Organizer adds this', 1000)->>'id')::uuid id;
select t.ok(exists (select 1 from public.wishlist_items where id = (select id from fixw) and participant_id = t.pid('Kenji')), 'organizer added an item for Kenji');
select t.fails(format($$ select public.admin_save_wishlist_item(t.tk('Tayyab'), t.pid('Kenji'), %L, 'x', 999999) $$, (select id from fixw)), 'over_budget');
select public.admin_save_wishlist_item(t.tk('Tayyab'), t.pid('Kenji'), (select id from fixw), 'Organizer fixed this', 900);
-- Wishlist close time: players are locked out, Santa HQ can still fix things.
select t.ok((public.get_public_state('MIKANTEST2026') ? 'wishlist_close_at'), 'public state has wishlist_close_at');
insert into app_private.settings values ('wishlist_close_at', (now() - interval '1 minute')::text);
select t.ok((public.get_public_state('MIKANTEST2026')->>'wishlist_close_at') is not null, 'public state shows the close time');
select t.fails($$ select public.save_wishlist_item(t.tk('Kenji'), null, 'Too late', 500) $$, 'wishlist_closed');
select t.fails(format($$ select public.delete_wishlist_item(t.tk('Kenji'), %L) $$, (select id from fixw)), 'wishlist_closed');
select public.admin_save_wishlist_item(t.tk('Tayyab'), t.pid('Kenji'), (select id from fixw), 'Organizer fixed this after close', 900);
select t.ok((select title from public.wishlist_items where id = (select id from fixw)) = 'Organizer fixed this after close', 'HQ can still edit after close');
update app_private.settings set value = (now() + interval '1 hour')::text where key = 'wishlist_close_at';
select public.save_wishlist_item(t.tk('Kenji'), (select id from fixw), 'Organizer fixed this', 900);
delete from app_private.settings where key = 'wishlist_close_at';
select t.ok((select title from public.wishlist_items where id = (select id from fixw)) = 'Organizer fixed this', 'organizer edited it');
select t.ok(exists (select 1 from public.app_events where participant_id = t.pid('Kenji') and kind = 'wishlist_edit'), 'edit is in Kenji''s history');
select public.admin_delete_wishlist_item(t.tk('Tayyab'), t.pid('Kenji'), (select id from fixw));
select t.ok(not exists (select 1 from public.wishlist_items where id = (select id from fixw)), 'organizer removed it');
select t.ok((select count(*) from public.admin_audit where action in ('unlock', 'edit_wishlist')) >= 4, 'fixes logged');
\echo '6c. tour access: organizer grants it, get_me says so, logged'
select t.fails($$ select public.admin_set_tour(t.tk('Haruka'), t.pid('Kenji'), true) $$, 'not_admin');
select t.ok(not (public.get_me(t.tk('Kenji'))->>'can_tour')::boolean, 'no tour by default');
select t.ok((public.get_me(t.tk('Tayyab'))->>'can_tour')::boolean, 'admin can always tour');
select public.admin_set_tour(t.tk('Tayyab'), t.pid('Kenji'), true);
select t.ok((public.get_me(t.tk('Kenji'))->>'can_tour')::boolean, 'Kenji can tour');
select t.ok((public.admin_person(t.tk('Tayyab'), t.pid('Kenji'))->'person'->>'can_tour')::boolean, 'drawer shows tour access');
select public.admin_set_tour(t.tk('Tayyab'), t.pid('Kenji'), false);
select t.ok(not (public.get_me(t.tk('Kenji'))->>'can_tour')::boolean, 'tour removed');
select t.ok((select count(*) from public.admin_audit where action in ('tour_on','tour_off')) = 2, 'tour changes logged');
\echo '6d. install stats: organizer only, from logged screen views'
select public.log_view(t.tk('Kenji'), 'app:home-screen');
select t.fails($$ select public.admin_install_stats(t.tk('Haruka')) $$, 'not_admin');
select t.ok(public.admin_install_stats(t.tk('Tayyab'))->'home_screen' ? 'Kenji', 'Kenji has the app on his home screen');
\echo '6e. saving settings never touches the invite code (Dec 11 bug)'
create temp table inv as select invite_hash h from public.event;
select public.admin_update_event(t.tk('Tayyab'), p_budget_yen => 3000);
select public.admin_update_event(t.tk('Tayyab'), p_invite_code => '');
select public.admin_update_event(t.tk('Tayyab'), p_invite_code => '   ');
select t.ok((select invite_hash from public.event) = (select h from inv), 'settings save keeps the invite code');
select t.ok(public.get_public_state('MIKANTEST2026') ? 'roster', 'the invite code still works after saving settings');
\echo '6f. apology log: organizer only, every step in order'
select public.log_view(t.tk('Kenji'), 'apology:r1:0:shown');
select public.log_view(t.tk('Kenji'), 'apology:r1:1:no');
select public.log_view(t.tk('Kenji'), 'apology:r1:2:grudge');
select t.fails($$ select public.admin_apology_log(t.tk('Haruka')) $$, 'not_admin');
select t.ok((select jsonb_array_length(x->'steps') from jsonb_array_elements(public.admin_apology_log(t.tk('Tayyab'))) x where x->>'first_name' = 'Kenji') = 3, 'all 3 apology steps kept, in order');
\echo '6g. forgive vs punish meter: totals only, players can see it'
select public.log_view(t.tk('Aiko'), 'apology:a1:0:shown');
select public.log_view(t.tk('Aiko'), 'apology:a1:1:sparkle');
select public.log_view(t.tk('Aiko'), 'apology:a1:2:thanks');
select public.log_view(t.tk('Dan'), 'apology:d1:0:shown');
select public.log_view(t.tk('Dan'), 'apology:d1:1:no');
select public.log_view(t.tk('Ryo'), 'apology:r1:0:shown');
select t.fails($$ select public.get_apology_meter('nope') $$, 'not_logged_in');
select t.ok((public.get_apology_meter(t.tk('Haruka'))->>'forgave')::int >= 1, 'a player sees the forgave count');
select t.ok((public.get_apology_meter(t.tk('Haruka'))->>'punish')::int >= 2, 'No and No-I-dont both count as punish (Dan, Kenji)');
select t.ok((public.get_apology_meter(t.tk('Haruka'))->>'deciding')::int >= 1, 'saw it but no answer counts as deciding (Ryo)');
select t.ok(not (public.get_apology_meter(t.tk('Haruka'))::text ~ '(Aiko|Dan|Ryo|Kenji)'), 'the meter never names anyone');
\echo '6h. meter and round 3'
select public.log_view(t.tk('Mei'), 'apology:m1:0:shown');
select public.log_view(t.tk('Mei'), 'apology:m1:1:sparkle');
select public.log_view(t.tk('Mei'), 'apology:m1:2:thanks');
create temp table m0 as select (public.get_apology_meter(t.tk('Haruka'))->>'forgave')::int f;
select public.log_view(t.tk('Mei'), 'apology:m2:0:round3');
select t.ok((public.get_apology_meter(t.tk('Haruka'))->>'forgave')::int = (select f from m0), 'just seeing round 3 keeps you on forgave');
select public.log_view(t.tk('Mei'), 'apology:m2:1:bossOk');
select t.ok((public.get_apology_meter(t.tk('Haruka'))->>'forgave')::int = (select f from m0), 'you are the boss still counts as forgave');
\echo '6i. punishment: poke Mikkun awake'
select t.fails($$ select public.poke_mikkun('nope', 1) $$, 'not_logged_in');
select t.ok((public.get_mikkun_pokes(t.tk('Haruka'))->>'sentence') = 'appeal', 'the appeal sentence is on');
select t.ok((public.poke_mikkun(t.tk('Haruka'), 5)->>'mine')::int = 5, 'pokes add up');
select t.ok((public.poke_mikkun(t.tk('Haruka'), 5)->>'mine')::int = 5, 'a second call within a second is ignored');
update public.mikkun_pokes set updated_at = now() - interval '5 seconds' where true;
select t.ok((public.poke_mikkun(t.tk('Haruka'), 500)->>'mine')::int = 35, 'at most 30 pokes per call');
update public.mikkun_pokes set updated_at = now() - interval '5 seconds' where true;
select t.ok((public.poke_mikkun(t.tk('Kenji'), -9)->>'mine')::int = 0, 'negative pokes do nothing');
select public.poke_mikkun(t.tk('Kenji'), 2);
select t.ok((public.get_mikkun_pokes(t.tk('Aiko'))->>'total')::int = 37 and (public.get_mikkun_pokes(t.tk('Aiko'))->>'pokers')::int = 2, 'everyone sees the team total');
select t.ok(not (public.get_mikkun_pokes(t.tk('Aiko'))::text ~ '(Haruka|Kenji)'), 'pokes never name anyone');
delete from app_private.settings where key = 'mikkun_sentence';
select t.fails($$ select public.poke_mikkun(t.tk('Haruka'), 1) $$, 'no_sentence');
insert into app_private.settings values ('mikkun_sentence', 'appeal');
\echo '6j. Mikkun petition: passes at the goal, he returns after the draw'
update app_private.settings set value = '2' where key = 'petition_goal';
select t.fails($$ select public.sign_mikkun_petition('nope') $$, 'not_logged_in');
select t.ok((public.sign_mikkun_petition(t.tk('Haruka'))->>'signatures')::int = 1, 'one signature');
select t.ok((public.sign_mikkun_petition(t.tk('Haruka'))->>'signatures')::int = 1, 'signing twice counts once');
select t.ok((public.get_mikkun_pokes(t.tk('Haruka'))->>'signed')::boolean and not (public.get_mikkun_pokes(t.tk('Kenji'))->>'signed')::boolean, 'each person sees their own signature');
select t.ok(not (public.get_mikkun_pokes(t.tk('Kenji'))->>'passed')::boolean, 'below the goal the petition has not passed');
select t.ok((public.sign_mikkun_petition(t.tk('Kenji'))->>'passed')::boolean, 'reaching the goal passes the petition');
select t.ok((public.get_mikkun_pokes(t.tk('Kenji'))->>'sentence') = 'appeal', 'Mikkun stays suspended until the draw');
select t.ok(exists (select 1 from public.app_events where kind = 'petition_passed'), 'passing is logged');
select t.ok((public.sign_mikkun_petition(t.tk('Aiko'))->>'signatures')::int = 3, 'people can still sign after it passed');
select t.ok((select count(*) from public.app_events where kind = 'petition_passed') = 1, 'it passes only once');
select t.ok(not (public.get_mikkun_pokes(t.tk('Aiko'))::text ~ '(Haruka|Kenji)'), 'the petition never names anyone');
update app_private.settings set value = 'over' where key = 'mikkun_sentence';
select t.fails($$ select public.sign_mikkun_petition(t.tk('Dan')) $$, 'no_petition');
delete from public.mikkun_petition where true;
delete from app_private.settings where key = 'petition_passed';
update app_private.settings set value = 'appeal' where key = 'mikkun_sentence';
update app_private.settings set value = '6' where key = 'petition_goal';
\echo '7. the draw'
create temp table nudges_before as select count(*) n from public.nudges;
select t.ok((public.admin_run_draw(t.tk('Tayyab'))->>'people')::int = 12, 'draw ran');
select t.fails($$ select public.admin_run_draw(t.tk('Tayyab')) $$, 'already_drawn');
select t.ok((select count(*) from public.nudges) = (select n from nudges_before) and (select n from nudges_before) = 2, 'nudges kept after the draw');
select t.ok((select jsonb_array_length(data->'tables'->'assignments') = 0 and jsonb_array_length(data->'tables'->'participants') = 12
               from app_private.snapshots where reason = 'before draw'), 'snapshot taken before the draw');
select t.ok((select count(*) from public.assignments) = 12, '12 assignments');
select t.ok(not exists (select 1 from public.assignments where giver_id = receiver_id), 'nobody gets themselves');
select t.ok(not exists (select 1 from public.assignments a join public.exclusions x
                         on (a.giver_id, a.receiver_id) in ((x.person_a, x.person_b), (x.person_b, x.person_a))),
            'exclusions respected');
with recursive walk(id, n) as (
  select giver_id, 1 from (select giver_id from public.assignments limit 1) s
  union all
  select a.receiver_id, w.n + 1 from walk w join public.assignments a on a.giver_id = w.id where w.n < 12)
select t.ok((select id from walk where n = 12) <> (select id from walk where n = 1)
        and (select receiver_id from public.assignments where giver_id = (select id from walk where n = 12))
            = (select id from walk where n = 1)
        and (select count(distinct id) from walk) = 12, 'one single loop through all 12');
select t.fails($$ select public.save_wishlist_item(t.tk('Haruka'), null, 'late', 100) $$, 'locked_after_draw');
select t.fails($$ select public.finish_deal(t.tk('Haruka')) $$, 'locked_after_draw');
select t.fails($$ select public.finish_deal_run(t.tk('Haruka'), 'skip') $$, 'locked_after_draw');
select t.fails($$ select public.admin_remove_person(t.tk('Tayyab'), t.pid('Dan')) $$, 'locked_after_draw');
select t.fails($$ select public.admin_set_stage(t.tk('Tayyab'), 'waiting') $$, 'already_drawn');

select t.fails($$ select public.join_new('MIKANTEST2026', 'Latecomer', '1234') $$, 'registration_closed');
\echo '7b. Santa HQ dashboard: person drawer, health, dry run, integrity (never pairs)'
select t.fails($$ select public.admin_person(t.tk('Haruka'), t.pid('Kenji')) $$, 'not_admin');
select t.fails($$ select public.admin_health(t.tk('Haruka')) $$, 'not_admin');
select t.fails($$ select public.admin_dry_run(t.tk('Haruka')) $$, 'not_admin');
select t.fails(format($$ select public.admin_person(t.tk('Tayyab'), %L) $$, gen_random_uuid()), 'not_found');
select t.ok(public.admin_person(t.tk('Tayyab'), t.pid('Mei')) ?& array['person','wishlist','wishlist_history','nudge','deal_runs','logins','timeline','errors','hints_asked','hints_answered'], 'drawer has every part');
select t.ok(jsonb_array_length(public.admin_person(t.tk('Tayyab'), t.pid('Mei'))->'deal_runs') >= 1, 'drawer shows deal runs');
select t.ok(jsonb_array_length(public.admin_person(t.tk('Tayyab'), t.pid('Mei'))->'wishlist_history') >= 3, 'drawer shows wishlist history');
select t.ok(jsonb_array_length(public.admin_person(t.tk('Tayyab'), t.pid('Mei'))->'logins') >= 1, 'drawer shows logins');
-- Journey view (migration 16): milestones, every deal run with its path, trouble markers.
select t.ok(public.admin_person(t.tk('Tayyab'), t.pid('Mei')) ?& array['journey','trouble'], 'drawer has journey and trouble');
select t.ok((select (j->>'ready')::boolean and j->>'joined_at' is not null and j->>'wishlist_at' is not null
                    and j->>'deal_at' is not null and j->>'waiting_at' is not null and (j->>'wishlist_count')::int >= 3
               from (select public.admin_person(t.tk('Tayyab'), t.pid('Mei'))->'journey' j) x), 'journey has every step time so far');
select t.ok((select jsonb_array_length(r) = 2 and r->0->>'outcome' = 'pick' and r->0->>'target' = 'Yuki'
                    and r->0->'path' ? 'pick:Yuki' and r->1->'path' ? 'amends' and r->1->>'started_at' is not null
               from (select public.admin_person(t.tk('Tayyab'), t.pid('Mei'))->'deal_runs' r) x), 'deal runs come from deal_runs with the full path, latest first');
select t.ok((select count(*) filter (where e->>'kind' = 'login_failed') >= 4 and count(*) filter (where e->>'kind' = 'login_locked') >= 1
               from jsonb_array_elements(public.admin_person(t.tk('Tayyab'), t.pid('Kenji'))->'trouble') e), 'trouble shows wrong PINs and the lockout');
begin;
select app_private.log_event(t.pid('Haruka'), 'deal_finished', '{"outcome": "skip", "by_organizer": true}');
select t.ok(exists (select 1 from jsonb_array_elements(public.admin_person(t.tk('Tayyab'), t.pid('Haruka'))->'deal_runs') r
                     where (r->>'by_organizer')::boolean and r->>'outcome' = 'skip'), 'a skip by the organizer shows as a run');
rollback;
select t.fails($$ select public.admin_progress(t.tk('Haruka')) $$, 'not_admin');
select t.ok(jsonb_array_length(public.admin_progress(t.tk('Tayyab'))->'people') = 12, 'progress has everyone');
select t.ok((select bool_and((x->>'ready')::boolean and x ? 'id' and x ? 'box_opened_at' and x ? 'bought_at')
               from jsonb_array_elements(public.admin_progress(t.tk('Tayyab'))->'people') x), 'progress: everyone ready, every step there');
select t.ok(public.admin_progress(t.tk('Tayyab'))->>'drawn_at' is not null, 'progress knows the draw ran');
select t.ok(not exists (select 1 from public.participants p
                         where public.admin_progress(t.tk('Tayyab'))::text like '%"' || p.first_name || '"%'), 'progress has no names at all');
-- No pair anywhere: nobody's drawer or the health page contains the name of the person they give to.
select t.ok(not exists (
  select 1 from public.assignments x join public.participants r on r.id = x.receiver_id
   where (public.admin_person(t.tk('Tayyab'), x.giver_id) - 'nudge' - 'timeline' - 'deal_runs')::text like '%"' || r.first_name || '"%'
), 'drawer never names the person someone gives to');
select t.ok(not (public.admin_health(t.tk('Tayyab'))::text ~ '(receiver|giver_id|santa)'), 'health has no pair fields');
select t.ok((public.admin_health(t.tk('Tayyab'))->'system') ?& array['server_now','latest_migration','last_ping_at','newest_snapshot_at','last_backup_at'], 'health system fields');
select t.ok(jsonb_array_length(public.admin_health(t.tk('Tayyab'))->'activity') = 12, 'activity has everyone');
select t.ok((select bool_and((c->>'ok')::boolean) from jsonb_array_elements(public.admin_health(t.tk('Tayyab'))->'draw'->'integrity') c), 'integrity checks pass after the draw');
select t.ok(jsonb_array_length(public.admin_health(t.tk('Tayyab'))->'draw'->'integrity') = 4, '4 integrity checks');
select t.ok((public.admin_dry_run(t.tk('Tayyab'))->>'valid')::int > 0, 'dry run finds valid loops');
select public.ping();
select t.ok((select last_ping_at from app_private.heartbeat) > now() - interval '1 minute', 'ping records the heartbeat');
-- A broken draw fails the integrity check (in a rolled-back transaction).
begin;
delete from public.board_pairs where giver_id = t.pid('Haruka');
delete from public.assignments where giver_id = t.pid('Haruka');
select t.ok(not (select bool_and((c->>'ok')::boolean) from jsonb_array_elements(app_private.draw_integrity()) c), 'integrity catches a broken draw');
rollback;
\echo '8. each player sees only their own match'
select t.fails($$ select public.get_my_person(t.tk('Haruka')) $$, 'box_not_opened');
select t.ok(public.open_my_box(t.tk(name))->>'receiver_id'
            = (select receiver_id::text from public.assignments where giver_id = t.pid(name)), 'own match: ' || name)
  from t.tok;
select t.ok(public.get_my_person(t.tk('Haruka'))->>'first_name'
            = (select p.first_name from public.assignments a join public.participants p on p.id = a.receiver_id
                where a.giver_id = t.pid('Haruka')), 'get_my_person = own receiver');
-- Wishlist hints: the Santa sees the hint, the wish itself never changes.
create temp table hw as
  select w.id, w.title from public.wishlist_items w
   where w.participant_id = (select receiver_id from public.assignments where giver_id = t.pid('Haruka')) order by w.sort limit 1;
select t.ok((public.get_my_person(t.tk('Haruka'))->'wishlist'->0->>'title') = (select title from hw), 'no hint yet: the Santa sees the wish');
select t.fails(format($$ select public.admin_set_wishlist_hint(t.tk('Haruka'), %L, 'x') $$, (select id from hw)), 'not_admin');
select t.fails($$ select public.admin_set_wishlist_hint(t.tk('Tayyab'), gen_random_uuid(), 'x') $$, 'not_found');
select public.admin_set_wishlist_hint(t.tk('Tayyab'), (select id from hw), '  Something cozy for cold days  ', 'warm socks');
select t.ok((public.get_my_person(t.tk('Haruka'))->'wishlist'->0->>'title') = 'Something cozy for cold days', 'the Santa sees the hint');
select t.ok((public.get_my_person(t.tk('Haruka'))->'wishlist'->0->>'search') = 'warm socks'
            and (public.get_my_person(t.tk('Haruka'))->'wishlist'->0->>'hinted')::boolean, 'hint search words and flag');
select t.ok((select title from public.wishlist_items where id = (select id from hw)) = (select title from hw), 'the original wish is untouched');
select public.admin_set_wishlist_hint(t.tk('Tayyab'), (select id from hw), '');
select t.ok((public.get_my_person(t.tk('Haruka'))->'wishlist'->0->>'title') = (select title from hw), 'an empty hint clears it');

\echo '9. hints: the person never learns who asked'
select public.ask_question(t.tk('Haruka'), 'Cozy or cute?', 'Psst! Someone wants to know… cozy or cute?')
  from generate_series(1,3);
select t.fails($$ select public.ask_question(t.tk('Haruka'), 'q4', 'm4') $$, 'out_of_questions');
select t.ok((public.get_my_hints(t.tk('Haruka'))->>'questions_left')::int = 0, '0 questions left');
create temp table recv as select p.first_name from public.assignments a join public.participants p on p.id = a.receiver_id
  where a.giver_id = t.pid('Haruka');
select t.ok(jsonb_array_length(public.get_questions_for_me(t.tk((select first_name from recv)))) = 3, 'receiver sees 3');
select t.ok(not exists (
  select 1 from jsonb_path_query(public.get_questions_for_me(t.tk((select first_name from recv))), 'strict $.** ? (@.type() == "object").keyvalue().key') k
   where k #>> '{}' in ('giver_id','question','santa','first_name')), 'no giver or raw question for the receiver');
-- Someone who is neither the asker nor the receiver (was Kenji, which failed when Haruka drew Kenji).
select t.fails(format($$ select public.answer_question(t.tk(%L), %L, 'x', 'y') $$,
                      (select name from t.tok where token is not null and name not in ('Haruka', (select first_name from recv)) order by name limit 1),
                      (select id from public.hint_questions limit 1)), 'not_found');
select public.answer_question(t.tk((select first_name from recv)), (select id from public.hint_questions order by created_at limit 1),
                              'cozy', 'Mikkun says: think warm and fluffy~');
select t.ok((public.get_my_hints(t.tk('Haruka'))->'items'->0->>'hint_text') like 'Mikkun says%', 'Santa gets the hint');
select t.ok(not (public.get_my_hints(t.tk('Haruka'))->'items'->0 ? 'answer'), 'Santa never gets the raw answer');

\echo '10. reveal board is give-to-get'
select t.fails($$ select public.get_board(t.tk('Kenji')) $$, 'add_your_pair_first');
select public.board_add_my_pair(t.tk('Kenji'));
select t.ok(jsonb_array_length(public.get_board(t.tk('Kenji'))->'pairs') = 1, 'Kenji sees the board');

\echo '11. Show pairs: one tap, admin only, every show logged, never in the overview'
select t.fails($$ select public.admin_view_matches(t.tk('Haruka')) $$, 'not_admin');
create temp table audit_before as select count(*) n from public.admin_audit where action = 'view_matches';
select t.ok(jsonb_array_length(public.admin_view_matches(t.tk('Tayyab'))) = 12, 'pairs shown without a reason');
select t.ok((public.admin_view_matches(t.tk('Tayyab'), 'old clients still send one')->0) ?& array['santa','person','box_opened','bought'], 'pair fields');
select t.ok((select count(*) from public.admin_audit where action = 'view_matches') = (select n from audit_before) + 2, 'every show logged');
select t.ok(public.admin_overview(t.tk('Tayyab'))->'audit'->0->>'action' = 'view_matches', 'show is in the admin log');
select t.ok(not exists (
  select 1 from jsonb_path_query(public.admin_overview(t.tk('Tayyab')), 'strict $.** ? (@.type() == "object").keyvalue().key') k
   where k #>> '{}' in ('receiver_id','receiver','target_id','weight','santa','person','giver_id')),
  'overview still has no pairs or nudges after the draw');

\echo '12. exchange day'
select public.submit_guess(t.tk(name), (select id from t.tok o where o.name <> t.tok.name order by o.name limit 1)) from t.tok;
select public.admin_set_stage(t.tk('Tayyab'), 'exchange');
select t.ok((public.admin_tv_reveal(t.tk('Tayyab'), 1)->>'revealed')::int = 1, 'reveal 1');
select t.ok(jsonb_array_length(public.admin_tv_reveal(t.tk('Tayyab'), 50)->'pairs') = 12, 'reveal clamps to 12');
select t.fails($$ select public.submit_guess(t.tk('Haruka'), t.pid('Kenji')) $$, 'reveal_started');
select public.submit_forgive_vote(t.tk(name), name <> 'Dan') from t.tok;
select t.ok((public.admin_forgive_results(t.tk('Tayyab'))->>'never')::int = 1, 'votes counted');

\echo '12b. event log: every person action is logged, logging never breaks anything'
create function t.ev(k text) returns bigint language sql as $$ select count(*) from public.app_events where kind = k $$;
-- 12 people, plus the 2 self-signups from 2b that were removed again: their log rows stay.
select t.ok(t.ev('join') = 14, 'joins logged');
select t.ok((select count(*) from public.app_events where kind = 'join' and participant_id is null and first_name in ('Zed the great', 'Penny', 'Pending')) = 2, 'removed people keep their join rows');
select t.ok(t.ev('login_ok') >= 13, 'logins logged');
select t.ok(t.ev('login_failed') >= 4 and t.ev('login_locked') = 1, 'failed logins and the lock logged');
select t.ok(t.ev('pin_reset') = 1 and t.ev('new_pin') = 1, 'PIN reset and new PIN logged');
select t.ok(t.ev('wishlist_add') >= 38 and t.ev('wishlist_done') = 12, 'wishlist adds and done logged');
select t.ok((select detail->>'outcome' = 'pick' and detail->>'target' = 'Yuki' from public.app_events
              where kind = 'deal_finished' and first_name = 'Mei' order by id desc limit 1), 'deal outcome and target logged (latest run)');
-- 13, plus Omar's 3 runs from the Skip-button test (all logged, even the ones that don't count).
select t.ok(t.ev('deal_finished') = 16, 'every deal run logged, replays too');
select t.ok(t.ev('box_opened') >= 1 and t.ev('hint_asked') >= 1 and t.ev('hint_answered') >= 1, 'box and hints logged');
select t.ok(t.ev('guess') = 12 and t.ev('vote') = 12 and t.ev('board_add') >= 1, 'guesses, votes and board logged');
-- Device info comes from the x-mikkun-client header. Other headers (like the IP) are never read.
select set_config('request.headers', json_build_object(
  'user-agent', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Line/14.2.0',
  'x-mikkun-client', '{"id":"dev-1","device":"iPhone","os":"iOS 18.1","browser":"LINE 14.2","build":"abc1234"}',
  'x-forwarded-for', '203.0.113.9', 'cf-connecting-ip', '203.0.113.9')::text, false);
select public.mark_bought(t.tk('Dan'), true); select public.mark_bought(t.tk('Dan'), false);
select t.ok((select device_id = 'dev-1' and device = 'iPhone' and browser = 'LINE 14.2' and os = 'iOS 18.1' and build = 'abc1234'
                    and user_agent like '%Line/14.2.0' and first_name = 'Dan'
               from public.app_events where kind = 'unbought' order by id desc limit 1), 'device, OS, browser and user agent stored');
select t.ok(not exists (select 1 from public.app_events e where to_jsonb(e)::text like '%203.0.113.9%'), 'no IP address stored');
-- Wishlist history keeps the old and new values (locked after the draw, so edit one directly).
update public.wishlist_items set price_yen = 999 where id = (select id from public.wishlist_items where participant_id = t.pid('Haruka') order by sort limit 1);
select t.ok((select (detail->'old'->>'price_yen')::int <> 999 and (detail->'new'->>'price_yen')::int = 999
               from public.app_events where kind = 'wishlist_edit' order by id desc limit 1), 'wishlist edit has old and new');
-- A broken log table must not break the action.
alter table public.app_events rename to app_events_gone;
select public.mark_bought(t.tk('Dan'), true);
alter table public.app_events_gone rename to app_events;
select t.ok(exists (select 1 from public.gift_status where giver_id = t.pid('Dan')), 'action works even when logging fails');
-- Bad header: still logs, just without device info.
select set_config('request.headers', '{not json', false);
select public.logout(t.tk('Yuki'));
select t.ok((select device_id is null from public.app_events where kind = 'logout' order by id desc limit 1), 'bad header: logged without device');
update t.tok set token = (public.login('MIKANTEST2026', t.pid('Yuki'), '2222')->>'token') where name = 'Yuki';
-- Events survive removing a person, with the name kept.
insert into public.participants (first_name) values ('Temp');
select app_private.log_event(t.pid('Temp'), 'view', '{"screen": "/"}');
delete from public.participants where first_name = 'Temp';
select t.ok((select participant_id is null and first_name = 'Temp' from public.app_events where first_name = 'Temp'), 'events survive removing the person');
-- Screen views: throttled per person and screen. Bad token: silently ignored.
select set_config('request.headers', '{"x-mikkun-client": "{\"id\":\"dev-2\"}"}', false);
select public.log_view(t.tk('Aiko'), '/wishlist');
select public.log_view(t.tk('Aiko'), '/wishlist');
select public.log_view(t.tk('Aiko'), '/box');
select public.log_view('bad-token', '/wishlist');
select t.ok((select count(*) from public.app_events where kind = 'view' and first_name = 'Aiko' and detail->>'screen' not like 'apology:%') = 2, 'views throttled per screen');
-- Error reports: anonymous allowed, person filled in when known, deduped, rate limited.
select t.tk('Aiko') as aiko_tok \gset
set role anon;
select public.report_error(null, '/join', 'network_error', 'Failed to fetch', '{"fn": "login"}');
select public.report_error(null, '/join', 'network_error', 'Failed to fetch', '{"fn": "login"}');
select public.report_error(:'aiko_tok', '/wishlist', 'TypeError', 'x is undefined');
select public.report_error(null, '/x', 'spam', 'spam ' || i) from generate_series(1, 30) i;
reset role;
select t.ok((select count(*) from public.app_events where kind = 'client_error' and detail->>'message' = 'Failed to fetch') = 1, 'same error deduped');
select t.ok((select first_name = 'Aiko' from public.app_events where kind = 'client_error' and detail->>'code' = 'TypeError'), 'error tied to the person');
select t.ok((select count(*) from public.app_events where kind = 'client_error' and device_id = 'dev-2') = 20, 'errors rate limited per device');
select set_config('request.headers', '', false);

\echo '13. browser role (anon) can only call the RPCs'
grant usage on schema t to anon;
set role anon;
select t.fails($$ select * from public.participants $$, 'permission denied for table participants');
select t.fails($$ select * from public.assignments $$, 'permission denied for table assignments');
select t.fails($$ select * from public.nudges $$, 'permission denied for table nudges');
select t.fails($$ select * from public.sessions $$, 'permission denied for table sessions');
select t.fails($$ select * from public.app_events $$, 'permission denied for table app_events');
select t.fails($$ select app_private.log_event(null, 'fake') $$, 'permission denied for schema app_private');
select t.fails($$ select app_private.setup_event('xxxxxxxxxx', 'Evil') $$, 'permission denied for schema app_private');
select t.fails($$ select app_private.pick_loop(array[]::uuid[]) $$, 'permission denied for schema app_private');
select t.fails($$ insert into public.assignments values (gen_random_uuid(), gen_random_uuid()) $$, 'permission denied for table assignments');
select t.ok((public.ping()->>'ok')::boolean, 'anon can ping');
select t.ok(public.get_public_state('MIKANTEST2026') ? 'roster', 'anon can call get_public_state');
select t.fails($$ select public.join_new('MIKANTEST2026', 'Latecomer', '1234') $$, 'registration_closed');
select t.fails($$ select app_private.clean_name('x') $$, 'permission denied for schema app_private');
reset role;
select t.ok(not exists (
  select 1 from information_schema.role_table_grants
   where grantee in ('anon','authenticated') and table_schema = 'public'), 'no table grants to API roles');
select t.ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') and not p.prosecdef),
  'every anon-callable function is security definer');
select t.ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')),
  'every security definer function pins search_path');

\echo '13a. every write has a WHERE (Supabase refuses UPDATE/DELETE without one: pg-safeupdate)'
select t.ok(not exists (
  select 1
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
         regexp_split_to_table(p.prosrc, ';') stmt
   where n.nspname in ('public', 'app_private')
     and stmt ~* '(^|[^a-z_])(update\s+[a-z_.]+\s+set|delete\s+from\s+[a-z_.%]+)'
     and stmt !~* '\swhere\s'
     and stmt !~* 'on\s+conflict'
), 'no UPDATE or DELETE without WHERE in any function: ' || coalesce((
  select string_agg(distinct p.proname, ', ')
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
         regexp_split_to_table(p.prosrc, ';') stmt
   where n.nspname in ('public', 'app_private')
     and stmt ~* '(^|[^a-z_])(update\s+[a-z_.]+\s+set|delete\s+from\s+[a-z_.%]+)'
     and stmt !~* '\swhere\s' and stmt !~* 'on\s+conflict'), ''));
\echo '13b. snapshots, backup download, restore'
select t.fails($$ select public.admin_download_backup(t.tk('Haruka')) $$, 'not_admin');
select t.fails($$ select public.admin_backups(t.tk('Haruka')) $$, 'not_admin');
create temp table bk as select public.admin_download_backup(t.tk('Tayyab')) b;
select t.ok((select b ? 'about' and b->>'app' = 'mikkun-secret-santa' from bk), 'backup has about');
select t.ok((select not (b->'tables' ? 'sessions') from bk), 'backup has no sessions');
select t.ok((select bool_and(x->'pin_hash' = 'null') from bk, jsonb_array_elements(b->'tables'->'participants') x), 'backup has no PIN hashes');
select t.ok((select jsonb_array_length(b->'tables'->'assignments') = 12 and jsonb_array_length(b->'tables'->'nudges') = 2 from bk), 'backup has pairs and nudges');
select t.ok((select b->'tables'->'admin_audit' @> '[{"action": "download_backup"}]' from bk), 'download is logged (and in the file)');
select t.ok(public.admin_backups(t.tk('Tayyab'))->>'last_download_at' is not null, 'last download time shown');
select t.ok(jsonb_array_length(public.admin_backups(t.tk('Tayyab'))->'snapshots') >= 2, 'snapshots listed');
-- Snapshot round trip: change things, restore, everything is back exactly.
create temp table snap as select app_private.take_snapshot('test') id, t.norm(app_private.snapshot_data()->'tables') d;
delete from public.wishlist_items where participant_id = t.pid('Haruka');
update public.participants set first_name = 'Broken' where first_name = 'Kenji';
select t.ok(app_private.restore_snapshot((select id from snap)) like 'restored % tables. The state from before is snapshot %', 'restore_snapshot runs');
select t.ok(t.norm(app_private.snapshot_data()->'tables') = (select d from snap), 'snapshot restore is exact');
select t.ok(exists (select 1 from app_private.snapshots where reason = 'before restore'), 'restore snapshots the state first');
-- File round trip: wipe, restore the downloaded file, everything but PINs and sessions is back.
update public.event set exchange_at = now() - interval '15 days';
select public.admin_wipe_all(t.tk('Tayyab'), 'WIPE');
select t.ok((select count(*) from public.participants) = 0 and (select count(*) from app_private.snapshots) = 0, 'wiped before the file restore (snapshots too)');
select app_private.restore_from_backup((select b from bk));
select t.ok(t.norm((app_private.snapshot_data()->'tables') - 'sessions') = (select t.norm(b->'tables') from bk), 'file restore is exact');
select t.ok((select count(*) from public.assignments) = 12, 'pairs are back');
select t.fails($$ select public.get_me(t.tk('Tayyab')) $$, 'not_logged_in');
update t.tok set token = public.join('MIKANTEST2026', t.pid('Tayyab'), '1234')->>'token' where name = 'Tayyab';
select t.ok((public.get_me(t.tk('Tayyab'))->>'is_admin')::boolean, 'after a file restore you just set a new PIN');
select t.fails($$ select app_private.restore_from_backup('{"tables": {}}') $$, 'not a Mikkun backup: it needs tables.event with exactly one row');
-- Daily snapshot through ping(): at most one per 20 hours, newest 30 kept.
update app_private.snapshots set taken_at = now() - interval '21 hours';
select public.ping();
select public.ping();
select t.ok((select count(*) from app_private.snapshots where reason = 'daily') = 1, 'ping takes one daily snapshot');
select app_private.take_snapshot('before something risky');
insert into app_private.snapshots (taken_at, reason, size_bytes, data)
  select now() - make_interval(days => i), 'daily', 2, '{}' from generate_series(1, 35) i;
select app_private.take_snapshot('daily');
select t.ok((select count(*) from app_private.snapshots where reason = 'daily') = 30, 'only the newest 30 daily snapshots kept');
select t.ok(exists (select 1 from app_private.snapshots where reason = 'before something risky'), 'event snapshots are not pruned');
set role anon;
select t.fails($$ select app_private.restore_snapshot(1) $$, 'permission denied for schema app_private');
select t.fails($$ select * from app_private.snapshots $$, 'permission denied for schema app_private');
select t.ok((public.ping()->>'ok')::boolean, 'anon can still ping');
reset role;

\echo '14. exchange day rules, wipe locked until 14 days after'
update public.event set exchange_at = null;
select t.fails($$ select public.admin_wipe_all(t.tk('Tayyab'), 'WIPE') $$, 'no_exchange_day');
select t.fails($$ select public.admin_update_event(t.tk('Tayyab'), p_exchange_at => now() - interval '1 day') $$, 'exchange_in_past');
select public.admin_update_event(t.tk('Tayyab'), p_exchange_at => now() + interval '10 days');
select public.admin_update_event(t.tk('Tayyab'), p_exchange_at => now() + interval '3 days');   -- earlier, still future: fine
select t.ok((select count(*) from public.admin_audit where action = 'change_exchange_day') = 2, 'exchange day changes logged');
select t.ok((select reason from public.admin_audit where action = 'change_exchange_day' order by id desc limit 1)
              ~ '^from \w{3} \w{3} \d{2} \d{2}:\d{2} to \w{3} \w{3} \d{2} \d{2}:\d{2} \(Japan time\)$', 'log has old and new value');
select t.fails($$ select public.admin_wipe_all(t.tk('Tayyab'), 'please') $$, 'type_wipe_to_confirm');
select t.fails($$ select public.admin_wipe_all(t.tk('Tayyab'), 'WIPE') $$, 'wipe_not_due');
update public.event set exchange_at = now() - interval '13 days 23 hours';
select t.fails($$ select public.admin_wipe_all(t.tk('Tayyab'), 'WIPE') $$, 'wipe_not_due');
-- After exchange day, re-saving the settings (same exchange day) still works.
select public.admin_update_event(t.tk('Tayyab'), p_budget_yen => null, p_exchange_at => (select exchange_at from public.event));
update public.event set exchange_at = now() - interval '14 days 1 minute';
select app_private.take_snapshot('before wipe test');
select public.admin_wipe_all(t.tk('Tayyab'), 'WIPE');
select t.ok((select count(*) from public.participants) + (select count(*) from public.assignments)
          + (select count(*) from public.wishlist_items) + (select count(*) from public.sessions)
          + (select count(*) from public.hint_questions) + (select count(*) from public.nudges)
          + (select count(*) from public.admin_audit) + (select count(*) from public.app_events)
          + (select count(*) from app_private.snapshots) = 0, 'everything wiped, logs and snapshots too');
select t.ok((select exchange_at is null and invite_hash is null and stage = 'teaser' from public.event), 'event reset');
select t.fails($$ select public.get_public_state('MIKANTEST2026') $$, 'bad_invite');

\echo '15. 1,000 draws: always one loop, never yourself, exclusions respected'
create temp table ppl as select gen_random_uuid() id, i from generate_series(1, 15) i;
insert into public.participants (id, first_name) select id, 'P' || i from ppl;
insert into public.exclusions select least(a.id, b.id), greatest(a.id, b.id)
  from ppl a join ppl b on (a.i, b.i) in ((1,2),(3,4),(5,6),(7,8),(1,9));
insert into public.nudges select a.id, b.id, 2 from ppl a join ppl b on (a.i, b.i) in ((10,11),(12,13));
insert into public.nudges select a.id, b.id, 0.5 from ppl a join ppl b on (a.i, b.i) in ((14,15));
do $$
declare ids uuid[] := (select array_agg(id) from ppl); l uuid[]; k int; i int; n int := 15;
begin
  for k in 1..1000 loop
    l := app_private.pick_loop(ids, 300);
    if array_length(l, 1) <> n or (select count(distinct x) from unnest(l) x) <> n then
      raise exception 'FAIL: not a permutation of everyone';
    end if;
    for i in 1..n loop
      if exists (select 1 from public.exclusions x
                  where (x.person_a, x.person_b) in ((l[i], l[i % n + 1]), (l[i % n + 1], l[i]))) then
        raise exception 'FAIL: exclusion broken';
      end if;
    end loop;
  end loop;
end $$;

\echo '16. weights shift the odds the right way (4 people: 6 loops)'
-- A->B is in 2 of the 6 loops: baseline 1/3. Weight 2 -> 2*2/(2*2+4) = 1/2. Weight 0.5 -> 1/(1+4) = 1/5.
delete from public.nudges; delete from public.exclusions; delete from public.participants;
create temp table four as select gen_random_uuid() id, i from generate_series(1, 4) i;
insert into public.participants (id, first_name) select id, 'F' || i from four;
create function t.rate(w numeric) returns float8 language plpgsql as $$
declare a uuid := (select id from four where i = 1); b uuid := (select id from four where i = 2);
        ids uuid[] := (select array_agg(id order by i) from four); hits int := 0; l uuid[]; k int; p int;
begin
  delete from public.nudges;
  if w <> 1 then insert into public.nudges values (a, b, w); end if;
  for k in 1..3000 loop
    l := app_private.pick_loop(ids, 200);
    p := array_position(l, a);
    if l[p % 4 + 1] = b then hits := hits + 1; end if;
  end loop;
  return hits / 3000.0;
end $$;
select t.ok(abs(t.rate(1) - 1/3.0) < 0.04, 'no nudge ~ 1/3');
select t.ok(abs(t.rate(2) - 0.5) < 0.04, 'weight 2 ~ 1/2');
select t.ok(abs(t.rate(0.5) - 0.2) < 0.04, 'weight 0.5 ~ 1/5');
\o
select format('   rates: none %s, x2 %s, x0.5 %s', round(t.rate(1)::numeric, 3), round(t.rate(2)::numeric, 3), round(t.rate(0.5)::numeric, 3));

\echo '17. speed: 15 people, 20,000 samples (Supabase gives anon calls ~3 s)'
\timing on
select array_length(app_private.pick_loop((select array_agg(id) from ppl), 20000), 1) as people;
\timing off
\o /dev/null

\echo '18. repair tools: undo draw, loop repair, staging start over and redraw'
create function t.one_loop() returns boolean language plpgsql as $$
declare n int := (select count(*) from public.assignments); start uuid; cur uuid; seen uuid[] := '{}'; i int;
begin
  if n = 0 or n <> (select count(*) from public.participants) then return false; end if;
  select giver_id into start from public.assignments limit 1;
  cur := start;
  for i in 1..n loop
    if cur = any(seen) then return false; end if;
    seen := seen || cur;
    select receiver_id into cur from public.assignments where giver_id = cur;
  end loop;
  return cur = start and not exists (select 1 from public.assignments where giver_id = receiver_id);
end $$;
delete from public.nudges where true; delete from public.exclusions where true; delete from public.participants where true;
select app_private.setup_event('repair-test-2026', 'Boss');
update public.participants set pin_hash = 'x', joined_at = now(), step = 'deal_done' where first_name = 'Boss';
insert into public.participants (first_name, pin_hash, joined_at, step) select 'R' || i, 'x', now(), 'deal_done' from generate_series(1, 6) i;
insert into public.wishlist_items (participant_id, title, price_yen) select p.id, 'w' || g, 100 from public.participants p, generate_series(1, 3) g;
insert into t.tok select p.first_name, p.id, app_private.new_session(p.id) from public.participants p;
insert into public.nudges values (t.pid('R1'), t.pid('R2'), 2);
select public.admin_run_draw(t.tk('Boss'));
select t.ok(t.one_loop(), 'draw: one loop');
-- Undo draw: typed confirm, only while no box is opened, snapshot first, nudges kept.
select t.fails($$ select public.admin_undo_draw(t.tk('R1'), 'UNDO') $$, 'not_admin');
select t.fails($$ select public.admin_undo_draw(t.tk('Boss'), 'undo please') $$, 'type_undo_to_confirm');
insert into public.box_opens (participant_id) values (t.pid('R3'));
select t.fails($$ select public.admin_undo_draw(t.tk('Boss'), 'UNDO') $$, 'boxes_already_opened');
delete from public.box_opens where true;
select public.admin_undo_draw(t.tk('Boss'), 'UNDO');
select t.ok((select drawn_at is null from public.event where id) and not exists (select 1 from public.assignments), 'undo clears the draw');
select t.ok(exists (select 1 from app_private.snapshots where reason = 'before undo draw' and jsonb_array_length(data->'tables'->'assignments') = 7), 'undo snapshots the draw first');
select t.ok((select count(*) from public.nudges) = 1, 'undo keeps nudges');
select t.ok(exists (select 1 from public.admin_audit where action = 'undo_draw'), 'undo is logged');
select t.fails($$ select public.admin_undo_draw(t.tk('Boss'), 'UNDO') $$, 'not_drawn_yet');
select public.save_wishlist_item(t.tk('R1'), null, 'after undo', 300);   -- wishlists unlock again
-- Loop repair: S -> X -> R becomes S -> R; only S gets a new person.
select t.fails($$ select public.admin_loop_repair(t.tk('Boss'), t.pid('R1')) $$, 'not_drawn_yet');
select public.admin_run_draw(t.tk('Boss'));
create temp table rep as
  select x.receiver_id x, (select giver_id from public.assignments where receiver_id = x.receiver_id) s,
         (select receiver_id from public.assignments where giver_id = x.receiver_id) r
    from public.assignments x where x.giver_id = t.pid('Boss');
insert into public.box_opens (participant_id) select s from rep;
insert into public.gift_status (giver_id) select s from rep;
insert into public.box_opens (participant_id) select r from rep;
select t.fails($$ select public.admin_loop_repair(t.tk('Boss'), t.pid('Boss')) $$, 'cannot_remove_yourself');
select public.admin_loop_repair(t.tk('Boss'), (select x from rep));
select t.ok(not exists (select 1 from public.participants p join rep on p.id = rep.x), 'dropout removed');
select t.ok((select receiver_id from public.assignments where giver_id = (select s from rep)) = (select r from rep), 'their Santa inherits their person');
select t.ok(t.one_loop(), 'still one loop after the repair');
select t.ok(not exists (select 1 from public.box_opens b join rep on b.participant_id = rep.s), 'the Santa unwraps again');
select t.ok(not exists (select 1 from public.gift_status g join rep on g.giver_id = rep.s), 'the Santa''s bought it is cleared');
select t.ok(exists (select 1 from public.box_opens b join rep on b.participant_id = rep.r), 'nobody else is touched');
select t.ok((public.get_me((select token from t.tok where id = (select s from rep)))->>'new_person')::boolean, 'get_me says new person');
select t.ok(not (public.get_me((select token from t.tok where id = (select r from rep)))->>'new_person')::boolean, 'others: no new person');
select t.ok((select reason from public.admin_audit where action = 'loop_repair' order by id desc limit 1) like '% dropped out; their Santa got a new person', 'repair logged without naming a pair');
select t.ok(exists (select 1 from app_private.snapshots where reason like 'before loop repair: removing %'), 'repair snapshots first');
-- A repair that would match a don't-match pair is refused unless ignored.
create temp table rep2 as
  select x.receiver_id x, (select giver_id from public.assignments where receiver_id = x.receiver_id) s,
         (select receiver_id from public.assignments where giver_id = x.receiver_id) r
    from public.assignments x where x.giver_id = t.pid('Boss');
insert into public.exclusions (person_a, person_b) select least(s, r), greatest(s, r) from rep2;
select t.fails($$ select public.admin_loop_repair(t.tk('Boss'), (select x from rep2)) $$, 'repair_breaks_dont_match');
select public.admin_loop_repair(t.tk('Boss'), (select x from rep2), true);
select t.ok(t.one_loop(), 'forced repair: still one loop');
select public.admin_loop_repair(t.tk('Boss'), (select receiver_id from public.assignments where giver_id = t.pid('Boss')));
select public.admin_loop_repair(t.tk('Boss'), (select receiver_id from public.assignments where giver_id = t.pid('Boss')));
select t.ok((select count(*) from public.participants) = 3 and t.one_loop(), 'down to 3, still one loop');
select t.fails($$ select public.admin_loop_repair(t.tk('Boss'), (select receiver_id from public.assignments where giver_id = t.pid('Boss'))) $$, 'too_few_people');
-- Staging tools: refused on a database not marked as staging.
select t.fails($$ select public.admin_staging_reset(t.tk('Boss'), 'START OVER') $$, 'staging_only');
select t.fails($$ select public.admin_staging_redraw(t.tk('Boss')) $$, 'staging_only');
select t.ok(not (public.admin_repair_info(t.tk('Boss'))->>'staging')::boolean, 'repair info: not staging');
insert into app_private.settings values ('staging', 'true');
select t.fails($$ select public.admin_staging_reset(t.tk('Boss'), 'yes') $$, 'type_start_over_to_confirm');
select t.ok((public.admin_staging_reset(t.tk('Boss'), 'START OVER')->>'fake_people')::int = 12, 'start over: 12 fake people');
select t.ok((select count(*) from public.participants) = 13 and not exists (select 1 from public.assignments)
            and (select stage from public.event where id) = 'registration', 'start over: fresh, registration open');
select t.ok(jsonb_array_length(app_private.draw_blockers()) = 0, 'start over: nobody blocking');
select t.ok((public.admin_staging_redraw(t.tk('Boss'))->>'people')::int = 13 and t.one_loop(), 'staging redraw works');
select t.ok((public.admin_staging_redraw(t.tk('Boss'))->>'people')::int = 13 and t.one_loop(), 'and again');
select t.ok((public.admin_repair_info(t.tk('Boss'))->>'staging')::boolean, 'repair info: staging');
delete from app_private.settings where true;

\echo 'ALL TESTS PASSED'
