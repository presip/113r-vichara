import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev server proxies /api and /ws to the local host server so the web
// app can be run standalone against `uvicorn app.main:app` on :8000.
export default defineConfig({
  plugins: [react()],
  server: {
    host: true, // listen on LAN, not just localhost
    port: 5173,
    proxy: {
      "/api": "http://localhost:8000",
      "/ws": {
        target: "ws://localhost:8000",
        ws: true,
      },
    },
  },
});
