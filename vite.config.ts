import { readFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// Vercel serves each site at its own root: mikkun-santa.vercel.app (production) and
// mikkun-santa-staging.vercel.app (staging, VITE_STAGING=true), so BASE_PATH is unset
// there. (It was "/<repo>/" on GitHub Pages.) Local dev uses "/".

/**
 * Refuses to build a site that points at the wrong Supabase project: the production
 * site must use the production ref in supabase/projects.json, the staging site the
 * staging ref. (A swapped env var in Vercel would otherwise quietly connect the real
 * site to staging, or the reverse.) Local addresses are fine.
 */
function checkProject(env: Record<string, string>) {
  const url = env.VITE_SUPABASE_URL;
  if (!url) return;
  const host = new URL(url).hostname;
  if (host === "localhost" || host === "127.0.0.1") return;
  let refs: { production?: string; staging?: string };
  try {
    refs = JSON.parse(readFileSync(new URL("./supabase/projects.json", import.meta.url), "utf8"));
  } catch {
    throw new Error("Build refused: supabase/projects.json is missing, so the Supabase project can't be checked.");
  }
  const staging = env.VITE_STAGING === "true";
  const want = staging ? refs.staging : refs.production;
  if (!want || host !== `${want}.supabase.co`) {
    throw new Error(
      `Build refused: this is the ${staging ? "STAGING" : "PRODUCTION"} site, but VITE_SUPABASE_URL is ${host}, ` +
        `not the ${staging ? "staging" : "production"} project in supabase/projects.json (${want ?? "not set"}).`,
    );
  }
}

export default defineConfig(({ command, mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), "VITE_"), ...process.env } as Record<string, string>;
  if (command === "build") checkProject(env);
  return {
    base: process.env.BASE_PATH ?? "/",
    define: {
      __BUILD_SHA__: JSON.stringify(process.env.GITHUB_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "dev"),
      __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    },
    plugins: [react(), tailwindcss()],
  };
});
