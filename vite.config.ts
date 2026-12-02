import { defineConfig } from "vite";

// Relative base so the built folder works when served from any path
// (for example a Cloudflare Pages project or a sub-path linked from edu).
export default defineConfig({
  base: "./",
});
