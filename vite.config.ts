/// <reference types="vitest/config" />
import { resolve } from "node:path";
import { defineConfig } from "vite";
import { configDefaults } from "vitest/config";

// Rapier setup copied from DART (OPS-02): "@dimforge/rapier3d-compat" imports
// resolve to a shim over the non-compat build, so the WebAssembly ships as its
// own .wasm file instead of base64 inside a chunk.
const rapierShim = resolve(import.meta.dirname, "src/physics/rapier-shim.ts");
const rapier3d = resolve(import.meta.dirname, "node_modules/@dimforge/rapier3d/rapier.js");

// Relative base so the built folder works when served from any path
// (for example a Cloudflare Pages project or a sub-path linked from edu).
export default defineConfig({
  base: "./",
  resolve: {
    alias: [
      { find: "@dimforge/rapier3d-compat", replacement: rapierShim },
      { find: /^@dimforge\/rapier3d$/, replacement: rapier3d },
    ],
  },
  optimizeDeps: { exclude: ["@dimforge/rapier3d"] },
  // Swarm builders work in git worktrees under .swarm/worktrees/: their
  // tests and file changes are not this checkout's.
  test: { exclude: [...configDefaults.exclude, ".swarm/**"] },
  server: { watch: { ignored: ["**/.swarm/**"] } },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        spike: resolve(import.meta.dirname, "spike.html"),
        editor: resolve(import.meta.dirname, "editor.html"),
      },
      output: {
        manualChunks(id) {
          if (id.includes("@dimforge/rapier3d")) return "rapier";
        },
      },
    },
  },
});
