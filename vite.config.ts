import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Vercel serves each site at its own root: mikkun-santa.vercel.app (production) and
// mikkun-santa-staging.vercel.app (staging, VITE_STAGING=true), so BASE_PATH is unset
// there. (It was "/<repo>/" on GitHub Pages.) Local dev uses "/".
export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  define: {
    __BUILD_SHA__: JSON.stringify(process.env.GITHUB_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "dev"),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [react(), tailwindcss()],
});
