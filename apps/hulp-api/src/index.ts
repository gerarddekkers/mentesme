import "dotenv/config"; // laadt apps/hulp-api/.env in dev; in prod komen vars uit de omgeving
import http from "node:http";
import express from "express";
import cors from "cors";
import { helperApi } from "./routes/helper.js";
import { seniorApi } from "./routes/senior.js";
import { attachRealtime } from "./realtime.js";
import { isConfigured } from "./lib/db.js";
import { aiConfigured } from "./lib/ai.js";

const app = express();
const PORT = Number(process.env.PORT || 4100);

// CORS: sta de frontend-origin toe (token in een header, geen cookies).
const origins = (process.env.WEB_ORIGIN || "http://localhost:5174")
  .split(",")
  .map((s) => s.trim());
app.use(cors({ origin: origins }));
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

const server = http.createServer(app);
attachRealtime(server); // websocket op /ws

server.listen(PORT, () => {
  console.log(`Hulp-API luistert op poort ${PORT}`);
});
