// Dev-only stand-in for Supabase's API, so the app can be tried without a Supabase project.
// Answers POST /rest/v1/rpc/<function> like PostgREST: runs the function as role "anon"
// (exactly what the publishable key can do) against a local Postgres.
//   PGHOST=... PGPORT=... PGUSER=postgres PGDATABASE=mikkun_dev node scripts/dev-api.mjs
// Then run the app with VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_PUBLISHABLE_KEY=dev
import http from "node:http";
import pg from "pg";

const pool = new pg.Pool();
const PORT = Number(process.env.DEV_API_PORT ?? 54321);
const NAME = /^[a-z_][a-z0-9_]*$/;

function send(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

http
  .createServer(async (req, res) => {
    if (req.method === "OPTIONS") return send(res, 204);
    const m = req.url?.match(/^\/rest\/v1\/rpc\/([^/?]+)/);
    if (req.method !== "POST" || !m || !NAME.test(m[1])) return send(res, 404, { message: "not found" });
    let raw = "";
    for await (const chunk of req) raw += chunk;
    let args;
    try {
      args = raw ? JSON.parse(raw) : {};
    } catch {
      return send(res, 400, { message: "bad json" });
    }
    const keys = Object.keys(args).filter((k) => NAME.test(k));
    const params = keys.map((k, i) => k + " => $" + (i + 1)).join(", ");
    const sql = "select public." + m[1] + "(" + params + ") as r";
    const values = keys.map((k) => (args[k] !== null && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k]));
    const client = await pool.connect();
    try {
      await client.query("begin");
      // Like PostgREST: request headers are visible to SQL. Only these two are passed on.
      const headers = { "user-agent": req.headers["user-agent"] ?? "", "x-mikkun-client": req.headers["x-mikkun-client"] ?? "" };
      await client.query("select set_config('request.headers', $1, true)", [JSON.stringify(headers)]);
      await client.query("set local role anon");
      const out = await client.query(sql, values);
      await client.query("commit");
      send(res, 200, out.rows[0]?.r ?? null);
    } catch (e) {
      await client.query("rollback").catch(() => {});
      send(res, 400, { message: e.message, code: e.code });
    } finally {
      client.release();
    }
  })
  .listen(PORT, () => console.log("dev API on http://localhost:" + PORT));
