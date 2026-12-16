// Mikkun decodes secret-question answers into hints for the Santa (Dec 16, Tayyab).
// Typed answers are saved with an empty hint; this lists them and saves the hint text.
//   node --env-file=.env scripts/decode-hints.mjs list [staging]      -> pending answers as JSON
//   node --env-file=.env scripts/decode-hints.mjs set <id> "<hint>" [staging]
// Never prints names, tokens or the database address.
import pg from "pg";

const [cmd, a1, a2] = process.argv.slice(2);
const staging = process.argv.includes("staging");
const url = staging ? process.env.STAGING_DB_URL : process.env.SUPABASE_DB_URL;
if (!url) throw new Error("database URL missing from .env");
const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
try {
  if (cmd === "list") {
    const r = await c.query(
      "select id, question, answer, to_char(answered_at at time zone 'Asia/Tokyo','MM-DD HH24:MI') answered " +
        "from public.hint_questions where answered_at is not null and coalesce(hint_text, '') = '' order by answered_at",
    );
    console.log(JSON.stringify(r.rows, null, 1));
  } else if (cmd === "set" && a1 && a2) {
    const hint = a2.trim();
    if (hint.length < 1 || hint.length > 300) throw new Error("hint must be 1 to 300 characters");
    const r = await c.query(
      "update public.hint_questions set hint_text = $2 where id = $1 and answered_at is not null and coalesce(hint_text, '') = ''",
      [a1, hint],
    );
    console.log(r.rowCount === 1 ? "saved" : "nothing saved (not pending)");
  } else {
    console.log('usage: list [staging] | set <id> "<hint>" [staging]');
  }
} finally {
  await c.end();
}
