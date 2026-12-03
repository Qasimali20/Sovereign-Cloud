import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The console calls only relative /v1 paths, so one build serves behind any same-origin edge.
// In development, Vite forwards /v1 to the control plane.
export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 5172,
    strictPort: true,
    proxy: { "/v1": { target: process.env.TAP_API ?? "http://localhost:5171", changeOrigin: false } },
  },
  build: { chunkSizeWarningLimit: 1500 },
});
