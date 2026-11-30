import { defineConfig } from "vite";
export default defineConfig({optimizeDeps:{exclude:["tfhe"]},build:{target:"esnext"}});
