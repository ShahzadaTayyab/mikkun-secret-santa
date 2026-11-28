// Local database backup for the organizer's laptop. Never commit the output
// (backups/ is git-ignored) and never upload it as a workflow artifact.
// Needs pg_dump 17+ (Postgres client tools) and SUPABASE_DB_URL in .env.
//   npm run backup
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";

const url = process.env.SUPABASE_DB_URL;
if (!url) {
  console.error("SUPABASE_DB_URL is missing. Add it to .env (see .env.example).");
  process.exit(1);
}
mkdirSync("backups", { recursive: true });
const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
const file = `backups/mikkun-${stamp}.sql`;
const r = spawnSync(
  "pg_dump",
  [url, "--schema=public", "--schema=app_private", "--no-owner", "--no-privileges", "--file", file],
  { stdio: "inherit" },
);
if (r.error?.code === "ENOENT") {
  console.error("pg_dump not found. Install the PostgreSQL 17 client tools (Mac: brew install libpq).");
  process.exit(1);
}
if (r.status !== 0) process.exit(r.status ?? 1);
console.log(`Saved ${file}. It contains names, wishlists and the matches: keep it private.`);
