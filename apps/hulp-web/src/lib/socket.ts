import { config } from "./config";

/**
 * De open lijn tussen de computer thuis en de helper: aanwezigheid, hulpvragen,
 * berichtjes en het opzetten van het scherm delen. Valt de verbinding weg, dan
 * probeert hij het vanzelf opnieuw — niemand hoeft iets te herstarten.
 */

export interface Verbinding {
  stuur(payload: Record<string, unknown>): void;
  sluit(): void;
}

type Handler = (bericht: any) => void;

export function verbind(
  params: { token?: string; group?: string; apparaat?: string },
  onBericht: Handler
): Verbinding {
  let ws: WebSocket | null = null;
  let dicht = false;
  let poging = 0;
  let hartslag: ReturnType<typeof setInterval> | null = null;

  const url = new URL(config.wsUrl);
  if (params.apparaat) url.searchParams.set("apparaat", params.apparaat);
  if (params.token) url.searchParams.set("token", params.token);
  if (params.group) url.searchParams.set("group", params.group);

  function open() {
    if (dicht) return;
    ws = new WebSocket(url.toString());

    ws.onopen = () => {
      poging = 0;
      onBericht({ t: "verbonden" });
      hartslag = setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send('{"t":"ping"}'), 25_000);
    };
    ws.onmessage = (e) => {
      try {
        onBericht(JSON.parse(e.data));
      } catch {
        /* onleesbaar bericht negeren */
      }
    };
    ws.onclose = () => {
      if (hartslag) clearInterval(hartslag);
      if (dicht) return;
      onBericht({ t: "verbinding-weg" });
      // Oplopend wachten, maar nooit langer dan 15 seconden.
      const wacht = Math.min(15_000, 1000 * 2 ** poging++);
      setTimeout(open, wacht);
    };
    ws.onerror = () => ws?.close();
  }

  open();

  return {
    stuur(payload) {
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
    },
    sluit() {
      dicht = true;
      if (hartslag) clearInterval(hartslag);
      ws?.close();
    },
  };
}
