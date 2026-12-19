import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    strictPort: true,
    host: "127.0.0.1",
    port: 1420
  },
  envPrefix: ["VITE_", "TAURI_"],
  build: {
    target: ["es2021", "chrome105", "safari13"],
    // Vite 8 minifies with Oxc by default; the esbuild minifier now needs
    // esbuild installed separately and is deprecated.
    minify: process.env.TAURI_DEBUG ? false : true,
    sourcemap: Boolean(process.env.TAURI_DEBUG)
  }
});
