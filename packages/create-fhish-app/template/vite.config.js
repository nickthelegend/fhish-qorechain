import { defineConfig } from "vite";

// TFHE 1.8's shared WebAssembly memory requires a cross-origin-isolated page.
const headers = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};
export default defineConfig({
  server: {headers},
  preview: {headers},
  optimizeDeps: {exclude: ["tfhe"]},
  worker: {format: "es"},
  build: {target: "esnext"},
});
