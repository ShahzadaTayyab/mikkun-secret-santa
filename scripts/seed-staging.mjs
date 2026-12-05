// Fills the STAGING database with 12 fake people (fruit names), each joined, with a
// wishlist and a finished deal, so the draw, unwrap and the rest can be rehearsed.
//
//   npm run seed:staging            add or refresh the 12 fake people
//   npm run seed:staging -- --fresh also delete every non-admin person, the draw,
//                                   hints, votes and board, and reset to registration
//
// Connection: STAGING_DB_URL in .env (Supabase, staging project: Connect, Session pooler).
// It REFUSES to run unless that URL is the staging ref in supabase/projects.json and not
// the production ref. A local database (localhost) is also allowed, for development.
//
// Fake people all use the test PIN below. They exist only on staging.
// TODO (step 8): also write deal_runs once that table exists.
import { readFileSync } from "node:fs";
import pg from "pg";

class Refused extends Error {}
let client = null;

const FAKE_PIN = "2580";
const FAKE = [
  ["Ringo", [["Hand cream", 1200], ["Cat socks", 800], ["Matcha KitKat box", 1500], ["Desk plant", 2400]]],
  ["Momo", [["Bath bombs", 1800], ["Notebook", 900], ["Fancy pens", 2200]]],
  ["Yuzu", [["Coffee beans", 2000], ["Mug", 1600], ["Earbud case", 1100], ["Stickers", 500], ["Lip balm", 700]]],
  ["Kaki", [["Puzzle", 2500], ["Hot water bottle", 1900], ["Snack box", 1400]]],
  ["Nashi", [["Scarf", 2900], ["Tea sampler", 1700], ["Phone stand", 1000]]],
  ["Ume", [["Candle", 2100], ["Mini speaker", 2980], ["Socks", 600], ["Chocolate", 1200]]],
  ["Kuri", [["Book voucher", 2000], ["Bookmark", 400], ["Reading light", 2600]]],
  ["Budo", [["Gym towel", 1300], ["Water bottle", 2300], ["Protein bars", 1600]]],
  ["Suika", [["Plushie", 2800], ["Keychain", 700], ["Face masks", 1000], ["Slippers", 2400]]],
  ["Ichigo", [["Hair clips", 900], ["Mirror", 1500], ["Perfume sample set", 2900]]],
  ["Biwa", [["Board game", 2990], ["Dice set", 1200], ["Card sleeves", 600]]],
  ["Kiwi", [["Gloves", 2500], ["Beanie", 1800], ["Hand warmers", 500], ["Thermos", 2700]]],
];
// [giver, target, weight]: 0.5 "pick them", 2 "hate them". Everyone else skipped or got no nudge.
const NUDGES = [["Ringo", "Momo", 0.5], ["Yuzu", "Kaki", 2], ["Ume", "Kuri", 0.5], ["Biwa", "Kiwi", 2]];
const DONT_MATCH = [["Nashi", "Suika"]];

const fresh = process.argv.includes("--fresh");
const url = process.env.STAGING_DB_URL;
if (!url) fail("Set STAGING_DB_URL in .env (staging project, Session pooler connection string).");

// ---- Safety: staging (or local) only -------------------------------------------------
const refs = JSON.parse(readFileSync(new URL("../supabase/projects.json", import.meta.url), "utf8"));
let parsed;
try {
  parsed = new URL(url);
} catch {
  fail("STAGING_DB_URL is not a valid URL.");
}
const host = parsed.hostname;
const local = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(host);
if (!local) {
  // Direct: db.<ref>.supabase.co, user postgres. Pooler: *.pooler.supabase.com, user postgres.<ref>.
  const ref = host.match(/^db\.([a-z0-9]+)\.supabase\.co$/)?.[1] ?? decodeURIComponent(parsed.username).match(/^postgres\.([a-z0-9]+)$/)?.[1];
  if (!ref) fail("Can't tell which Supabase project STAGING_DB_URL points at. Refusing.");
  if (!refs.staging) fail("supabase/projects.json has no staging ref yet. Refusing.");
  if (ref === refs.production) fail("STAGING_DB_URL points at PRODUCTION. Refusing. Nothing was changed.");
  if (ref !== refs.staging) fail(`STAGING_DB_URL is project ${ref}, not the staging project ${refs.staging}. Refusing.`);
}
console.log(local ? `Seeding a LOCAL database (${host}).` : `Seeding STAGING (${refs.staging}).`);

// ---- Seed ---------------------------------------------------------------------------
client = new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } });
await client.connect();
try {
  await client.query("begin");
  const { rows: [event] } = await client.query("select drawn_at, invite_hash is not null as invite_set from public.event");
  // Marks this database as staging, which unlocks Santa HQ's Start over and Redraw.
  // (This script refuses production, so production never gets the mark.)
  await client.query(`do $$ begin
      if to_regclass('app_private.settings') is not null then
        insert into app_private.settings (key, value) values ('staging', 'true') on conflict (key) do update set value = 'true';
      end if;
    end $$`);
  if (!event.invite_set) console.log("Note: no invite code yet. Run app_private.setup_event(...) in the SQL editor.");

  if (fresh) {
    await client.query(`
      delete from public.board_pairs; delete from public.guesses; delete from public.forgive_votes;
      delete from public.gift_status; delete from public.box_opens; delete from public.hint_questions;
      delete from public.assignments; delete from public.nudges; delete from public.exclusions;
      delete from public.participants where not is_admin;
      update public.event set drawn_at = null, reveal_index = 0, stage = 'registration', updated_at = now();`);
    console.log("Fresh start: removed every non-admin person and the draw.");
  } else if (event.drawn_at) {
    fail("The draw already ran on this database. Use --fresh to start over.");
  }

  const id = {};
  for (const [name, items] of FAKE) {
    const { rows: [p] } = await client.query(
      `insert into public.participants (first_name, pin_hash, step, joined_at)
       values ($1, extensions.crypt($2, extensions.gen_salt('bf', 8)), 'deal_done', now() - make_interval(hours => $3))
       on conflict (lower(btrim(first_name))) do update
         set pin_hash = excluded.pin_hash, step = 'deal_done', failed_pins = 0, locked_until = null,
             joined_at = coalesce(public.participants.joined_at, excluded.joined_at)
       returning id, is_admin`,
      [name, FAKE_PIN, 1 + Math.floor(Math.random() * 48)],
    );
    if (p.is_admin) fail(`"${name}" is the admin on this database. Refusing to overwrite it.`);
    id[name] = p.id;
    await client.query("delete from public.wishlist_items where participant_id = $1", [p.id]);
    for (const [i, [title, price]] of items.entries()) {
      await client.query("insert into public.wishlist_items (participant_id, title, price_yen, sort) values ($1, $2, $3, $4)", [p.id, title, price, i]);
    }
    await client.query("delete from public.nudges where giver_id = $1", [p.id]);
  }
  for (const [g, t, w] of NUDGES) {
    await client.query("insert into public.nudges (giver_id, target_id, weight) values ($1, $2, $3)", [id[g], id[t], w]);
  }
  for (const [a, b] of DONT_MATCH) {
    await client.query(
      `insert into public.exclusions (person_a, person_b, note) values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), 'seed')
       on conflict do nothing`, [id[a], id[b]]);
  }
  await client.query("update public.event set stage = 'registration', updated_at = now() where stage = 'teaser'");
  await client.query("commit");

  const { rows: [{ b }] } = await client.query("select app_private.draw_blockers() as b");
  console.log(`Done: ${FAKE.length} fake people, each with a wishlist and a finished deal (PIN in scripts/seed-staging.mjs).`);
  console.log(b.length ? "Still blocking the draw: " + b.map((x) => `${x.first_name} (${x.missing.join(", ")})`).join("; ") : "Nobody is blocking the draw.");
} catch (e) {
  await client.query("rollback").catch(() => {});
  if (e instanceof Refused) {
    console.error("seed:staging: " + e.message + " Nothing was changed.");
    process.exitCode = 1;
  } else throw e;
} finally {
  await client.end();
}

function fail(msg) {
  if (!client) {
    console.error("seed:staging: " + msg);
    process.exit(1);
  }
  throw new Refused(msg);
}
