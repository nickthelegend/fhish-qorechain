import { defineConfig } from "vite";
import mdx from "@mdx-js/rollup";
import react from "@vitejs/plugin-react";

const pages = mdx();
const headers = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

export default defineConfig({
  plugins: [{
    ...pages,
    enforce: "pre",
    transform(source, id) {
      // Raw search text and downloadable examples go through Vite's asset loaders.
      if (id.endsWith(".mdx")) return pages.transform.call(this, source, id);
    },
  }, react()],
  server: { port: 5190, strictPort: true, headers },
  preview: { port: 5190, strictPort: true, headers },
  optimizeDeps: { exclude: ["tfhe"] },
  build: { rollupOptions: { input: { app: "index.html", docs: "docs/index.html" } }, target: "es2022", chunkSizeWarningLimit: 8000 },
  worker: { format: "es" },
});
