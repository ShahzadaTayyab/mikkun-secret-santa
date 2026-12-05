import { createClient } from "@supabase/supabase-js";
import { buildSha } from "./build";
import { clientInfo, deviceId } from "./device";

// Both values come from .env locally and from GitHub Actions secrets at build time.
// The publishable key is meant to be public: it can only call the RPC functions,
// every table is locked by row-level security.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const supabaseConfigured = Boolean(url && key);

/** Device, OS, browser, device id and build, for the server's event log. ASCII only (it's a header). */
function clientHeader(): string {
  try {
    const c = clientInfo();
    const json = JSON.stringify({ id: deviceId(), device: c.device, os: c.os, browser: c.browser, build: buildSha.slice(0, 12) });
    return json.replace(/[^\x20-\x7e]/g, "?");
  } catch {
    return "{}";
  }
}

export const supabase = supabaseConfigured
  ? createClient(url!, key!, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { "x-mikkun-client": clientHeader() } },
    })
  : null;
