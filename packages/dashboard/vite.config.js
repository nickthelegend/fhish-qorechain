import { defineConfig } from "vite";
import mdx from "@mdx-js/rollup";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [{ ...mdx(), enforce: "pre" }, react()],
  server: { port: 5190, strictPort: true },
  preview: { port: 5190, strictPort: true },
  optimizeDeps: { exclude: ["tfhe"] },
  build: { rollupOptions: { input: { app: "index.html", docs: "docs/index.html" } }, target: "es2022", chunkSizeWarningLimit: 8000 },
  worker: { format: "es" },
});
