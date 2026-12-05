import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// GitHub Pages serves the site at https://<user>.github.io/<repo>/ and the staging
// build at https://<user>.github.io/<repo>/staging/. The deploy workflow sets
// BASE_PATH for each. Local dev uses "/".
export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  define: {
    __BUILD_SHA__: JSON.stringify(process.env.GITHUB_SHA ?? "dev"),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [react(), tailwindcss()],
});
