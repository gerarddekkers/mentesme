import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";

/**
 * Certificaat uit .dev-cert/ (gemaakt met `npm run dev:cert`). Is het er, dan
 * draait de testserver op https. Dat is nodig zodra je vanaf een tweede
 * computer test: schermdelen en de microfoon werken alleen op https of
 * localhost. Zonder certificaat blijft alles gewoon http op localhost.
 */
const certMap = path.resolve(__dirname, "../../.dev-cert");
const key = path.join(certMap, "key.pem");
const cert = path.join(certMap, "cert.pem");
const https =
  fs.existsSync(key) && fs.existsSync(cert)
    ? { key: fs.readFileSync(key), cert: fs.readFileSync(cert) }
    : undefined;

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  server: {
    // 5174 zodat het zorgdossier (5173) er tegelijk naast kan draaien.
    port: 5174,
    // Ook bereikbaar op het lokale netwerk, zodat de computer van oma/opa
    // (of de MacBook waarmee je test) erbij kan.
    host: true,
    https,
  },
});
