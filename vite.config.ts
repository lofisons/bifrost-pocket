import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { fileURLToPath } from "node:url";

// Relative paths, so the built app runs from any folder (a static host, a
// phone's home screen, a desktop shell).
export default defineConfig({
  root: "ui",
  base: "./",
  plugins: [svelte()],
  // audio/ui's copied parts import each other through `$lib`
  resolve: { alias: { $lib: fileURLToPath(new URL("./ui/src", import.meta.url)) } },
  build: { outDir: "../dist", emptyOutDir: true, target: "es2022" },
  server: { port: 5173, strictPort: true, host: true },
});
