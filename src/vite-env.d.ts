/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /** "true" in the /staging/ build. Shows the banner and keeps its own phone storage. */
  readonly VITE_STAGING?: string;
}

/** Set at build time in vite.config.ts (GITHUB_SHA in CI, "dev" locally). */
declare const __BUILD_SHA__: string;
declare const __BUILD_TIME__: string;
