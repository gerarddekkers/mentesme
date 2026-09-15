import "dotenv/config"; // laadt apps/hulp-api/.env in dev; in prod komen vars uit de omgeving
import http from "node:http";
import https from "node:https";
import fs from "node:fs";
import path from "node:path";
import { networkInterfaces } from "node:os";
import express from "express";
import cors from "cors";
import { helperApi } from "./routes/helper.js";
import { seniorApi } from "./routes/senior.js";
import { attachRealtime } from "./realtime.js";
import { isConfigured } from "./lib/db.js";
import { aiConfigured } from "./lib/ai.js";

const app = express();
const PORT = Number(process.env.PORT || 4100);
const productie = process.env.NODE_ENV === "production";

/**
 * CORS: in productie precies de origins uit WEB_ORIGIN. Tijdens het testen op
 * je eigen netwerk staat de app op https://192.168.1.20:5174 — een adres dat
 * per computer en per router verschilt en dus niet in een lijst te zetten is.
 * Daarom zijn buiten productie ook thuisnetwerk-adressen toegestaan.
 */
const origins = (process.env.WEB_ORIGIN || "http://localhost:5174")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const thuisnetwerk =
  /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/;

app.use(
  cors({
    origin(origin, cb) {
      if (!origin) return cb(null, true); // curl, healthchecks
      if (origins.includes(origin)) return cb(null, true);
      if (!productie && thuisnetwerk.test(origin)) return cb(null, true);
      cb(null, false);
    },
  })
);
app.use(express.json({ limit: "2mb" }));

app.get("/health", (_req, res) => {
  res.json({ ok: true, db: isConfigured(), ai: aiConfigured() });
});

app.use("/api/helper", helperApi); // het kleinkind / de mantelzorger
app.use("/api/thuis", seniorApi); // de computer van oma en opa

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "serverfout" });
});

/**
 * Certificaat uit .dev-cert/ (`npm run dev:cert`). Staat het er, dan draait de
 * server op https — nodig omdat een https-pagina geen http-server mag
 * aanroepen, en omdat schermdelen en de microfoon alleen op https werken.
 * In productie staat er een load balancer voor die de https afhandelt.
 */
function devCertificaat(): { key: Buffer; cert: Buffer } | null {
  if (productie) return null;
  // Werkt zowel als je vanuit de hoofdmap start als vanuit apps/hulp-api.
  for (const map of [
    path.resolve(process.cwd(), ".dev-cert"),
    path.resolve(process.cwd(), "../../.dev-cert"),
  ]) {
    const key = path.join(map, "key.pem");
    const cert = path.join(map, "cert.pem");
    if (fs.existsSync(key) && fs.existsSync(cert)) {
      return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
    }
  }
  return null;
}

const cert = devCertificaat();
const server = cert ? https.createServer(cert, app) : http.createServer(app);
attachRealtime(server); // websocket op /ws

// Op 0.0.0.0 luisteren zodat de tweede computer (of de computer van oma) erbij
// kan; anders is de server alleen op deze machine bereikbaar.
server.listen(PORT, "0.0.0.0", () => {
  const schema = cert ? "https" : "http";
  console.log(`Hulp-API luistert op ${schema}://localhost:${PORT}`);
  if (!productie) {
    for (const kaarten of Object.values(networkInterfaces())) {
      for (const kaart of kaarten ?? []) {
        if (kaart.family === "IPv4" && !kaart.internal) {
          console.log(`                    ${schema}://${kaart.address}:${PORT}`);
        }
      }
    }
    if (!cert) {
      console.log(
        "\nTip: test je vanaf een tweede computer? Draai eerst `npm run dev:cert`,\n" +
          "anders staat de browser schermdelen en de microfoon niet toe (zie TESTEN.md)."
      );
    }
    if (!isConfigured()) console.log("Let op: DATABASE_URL ontbreekt — zie TESTEN.md.");
    if (!aiConfigured()) console.log("Let op: ANTHROPIC_API_KEY ontbreekt — de assistent doet het dan niet.");
  }
});
