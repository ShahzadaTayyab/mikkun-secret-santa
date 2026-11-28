import { createClient } from "@supabase/supabase-js";

// Both values come from .env locally and from GitHub Actions secrets at build time.
// The publishable key is meant to be public: it can only call the RPC functions,
// every table is locked by row-level security.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const supabaseConfigured = Boolean(url && key);

export const supabase = supabaseConfigured
  ? createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;
