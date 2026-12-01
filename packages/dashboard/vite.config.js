import { defineConfig } from "vite";
import mdx from "@mdx-js/rollup";
import react from "@vitejs/plugin-react";

const pages = mdx();
// The local demo can open the public Diana Pay flow on this same origin.
const proxy = { "/api/fhish/": { target: "https://fhish-qorechain.vercel.app", changeOrigin: true } };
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
  }, react(), {
    name: "docs-dev-routes",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (/^\/docs(?:\/[a-z0-9-]+)?\/?(?:\?|$)/.test(req.url)) req.url = "/docs/index.html";
        next();
      });
    },
  }],
  server: { port: 5190, strictPort: true, headers, proxy },
  preview: { port: 5190, strictPort: true, headers, proxy },
  optimizeDeps: { exclude: ["tfhe"] },
  build: { rollupOptions: { input: { app: "index.html", docs: "docs/index.html" } }, target: "es2022", chunkSizeWarningLimit: 8000 },
  worker: { format: "es" },
});
