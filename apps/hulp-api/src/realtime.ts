import type { Server } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { resolveDevice, resolveUser } from "./lib/auth.js";
import { query, exec } from "./lib/db.js";

/**
 * Realtime-verbinding tussen de computer van oma/opa en de helper.
 *
 * Drie dingen lopen hierover:
 *   1. aanwezigheid  — staat de computer aan, en kijkt er iemand mee?
 *   2. seintjes      — hulpvraag, briefje op het scherm, "ik ben er".
 *   3. signalering   — het opzetten van de scherm-verbinding (WebRTC). De
 *      beelden zelf lopen rechtstreeks tussen de twee computers; de server ziet
 *      ze niet en slaat ze niet op.
 */

type Role = "senior" | "helper";

interface Client {
  ws: WebSocket;
  role: Role;
  /** Senioren waar deze verbinding bij hoort (helper: al zijn mensen). */
  seniors: Set<string>;
  deviceId?: string;
  helperId?: string;
  name?: string;
  alive: boolean;
}

const clients = new Set<Client>();

function send(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
}

/** Iedereen die bij deze senior hoort (optioneel gefilterd op rol). */
function audience(seniorId: string, role?: Role): Client[] {
  return [...clients].filter((c) => c.seniors.has(seniorId) && (!role || c.role === role));
}

export const hub = {
  /** Stuur een bericht naar alle verbindingen van één senior. */
  to(seniorId: string, payload: unknown, role?: Role) {
    for (const c of audience(seniorId, role)) send(c.ws, payload);
  },
  /** Staat de computer van deze senior aan? */
  seniorOnline(seniorId: string): boolean {
    return audience(seniorId, "senior").length > 0;
  },
  /** Hoeveel helpers kijken er mee? */
  helpersOnline(seniorId: string): number {
    return audience(seniorId, "helper").length;
  },
};

function presence(seniorId: string) {
  const payload = {
    t: "aanwezig",
    seniorId,
    computerAan: hub.seniorOnline(seniorId),
    helpers: audience(seniorId, "helper").map((c) => c.name || "Helper"),
  };
  hub.to(seniorId, payload);
}

/** De senioren waar deze helper bij hoort. */
async function seniorsOfHelper(helperId: string): Promise<string[]> {
  const rows = await query<any>(`select senior_id from senior_helpers where helper_id = ?`, [helperId]);
  return rows.map((r) => String(r.senior_id));
}

export function attachRealtime(server: Server) {
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", async (ws, req) => {
    try {
      await welkom(ws, req);
    } catch (err) {
      // Bijvoorbeeld een database die even niet meewerkt: de verbinding valt
      // weg, maar de server blijft staan (en de browser probeert het opnieuw).
      console.error("websocket-verbinding mislukt", err);
      send(ws, { t: "fout", reden: "serverfout" });
      ws.close();
    }
  });

  async function welkom(ws: WebSocket, req: { url?: string }) {
    const url = new URL(req.url || "/ws", "http://localhost");
    const deviceToken = url.searchParams.get("apparaat");
    const metroToken = url.searchParams.get("token");
    const group = url.searchParams.get("group") || undefined;

    let client: Client | null = null;

    if (deviceToken) {
      const device = await resolveDevice(deviceToken);
      if (device) {
        client = {
          ws,
          role: "senior",
          seniors: new Set([device.seniorId]),
          deviceId: device.deviceId,
          name: device.seniorName,
          alive: true,
        };
        await exec(`update devices set last_seen = current_timestamp where id = ?`, [device.deviceId]);
      }
    } else if (metroToken) {
      const user = await resolveUser(metroToken, group);
      if (user) {
        client = {
          ws,
          role: "helper",
          seniors: new Set(await seniorsOfHelper(user.id)),
          helperId: user.id,
          name: user.name || "Helper",
          alive: true,
        };
      }
    }

    if (!client) {
      send(ws, { t: "fout", reden: "niet-herkend" });
      ws.close();
      return;
    }

    const me = client;
    clients.add(me);
    send(ws, { t: "welkom", rol: me.role, senioren: [...me.seniors] });
    for (const s of me.seniors) presence(s);

    ws.on("pong", () => {
      me.alive = true;
    });

    ws.on("message", async (raw) => {
      let msg: any;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      // Een helper mag alleen praten over senioren waar hij bij hoort; een
      // senior alleen over zichzelf.
      const seniorId = String(msg.seniorId || [...me.seniors][0] || "");
      if (!me.seniors.has(seniorId)) return;

      switch (msg.t) {
        // WebRTC-signalering: doorgeven aan de andere kant, ongewijzigd.
        case "signaal":
          hub.to(seniorId, { t: "signaal", van: me.role, data: msg.data }, me.role === "senior" ? "helper" : "senior");
          break;

        // De senior meldt dat het scherm gedeeld wordt (of gestopt is).
        case "scherm":
          hub.to(seniorId, { t: "scherm", seniorId, aan: Boolean(msg.aan) });
          break;

        // Helper klopt aan: "mag ik meekijken?" — oma ziet een grote vraag.
        case "vraag-meekijken":
          hub.to(seniorId, { t: "vraag-meekijken", door: me.name || "Je helper" }, "senior");
          break;

        case "ping":
          send(ws, { t: "pong" });
          break;
      }
    });

    ws.on("close", () => {
      clients.delete(me);
      // Stempel het moment van afsluiten, zodat "laatst gezien" klopt na een
      // lange sessie waarin verder niets naar de server ging.
      if (me.deviceId) {
        exec(`update devices set last_seen = current_timestamp where id = ?`, [me.deviceId]).catch(
          (err) => console.error("laatst-gezien bijwerken mislukt", err)
        );
      }
      for (const s of me.seniors) presence(s);
    });
  }

  // Dode verbindingen opruimen: een computer die uit gaat zonder afscheid te
  // nemen moet binnen ~1 minuut als "uit" zichtbaar zijn.
  const timer = setInterval(() => {
    for (const c of [...clients]) {
      if (!c.alive) {
        c.ws.terminate();
        clients.delete(c);
        for (const s of c.seniors) presence(s);
        continue;
      }
      c.alive = false;
      try {
        c.ws.ping();
      } catch {
        /* verbinding valt vanzelf om */
      }
    }
  }, 30_000);
  timer.unref();

  return wss;
}
