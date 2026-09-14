import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  // 5174 zodat het zorgdossier (5173) er tegelijk naast kan draaien.
  server: { port: 5174 },
});
