import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Relative paths, so the built app runs from any folder (a static host, a
// phone's home screen, a desktop shell).
export default defineConfig({
  root: "ui",
  base: "./",
  plugins: [react()],
  // a face is never inlined: the page's policy takes fonts from its own files only
  build: { outDir: "../dist", emptyOutDir: true, target: "es2022", assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined) },
  server: { port: 5173, strictPort: true, host: true },
});
