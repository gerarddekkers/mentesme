/** Configuratie uit Vite-omgevingsvariabelen (VITE_*). */

/**
 * Waar staat de backend?
 *
 *  1. `VITE_API_URL` als die is ingevuld (productie: api.hulp.mentes.me).
 *  2. Anders: dezelfde computer als waar deze pagina vandaan komt, poort 4100.
 *
 * Punt 2 is er voor het testen op je eigen netwerk. Open je de app vanaf een
 * tweede computer op https://192.168.1.20:5174, dan is "localhost" die tweede
 * computer zélf — daar draait niets. Door het adres van de pagina te volgen
 * komt hij automatisch bij de juiste server uit, met hetzelfde protocol (een
 * https-pagina mag geen http-server aanroepen).
 */
function standaardApi(): string {
  if (typeof window === "undefined") return "http://localhost:4100";
  const { protocol, hostname } = window.location;
  return `${protocol}//${hostname}:4100`;
}

const apiUrl = import.meta.env.VITE_API_URL || standaardApi();

function afgeleideWs(url: string): string {
  return url.replace(/^http/, "ws").replace(/\/+$/, "") + "/ws";
}

export const config = {
  apiUrl,
  wsUrl: import.meta.env.VITE_WS_URL || afgeleideWs(apiUrl),
  /**
   * Voor het delen van het scherm. STUN is genoeg zolang een van beide kanten
   * bereikbaar is; achter een streng netwerk (zorginstelling, mobiel 4G) is een
   * TURN-server nodig — vul die dan in het .env-bestand in.
   */
  ijs: (): RTCIceServer[] => {
    const servers: RTCIceServer[] = [
      { urls: import.meta.env.VITE_STUN_URL || "stun:stun.l.google.com:19302" },
    ];
    const turn = import.meta.env.VITE_TURN_URL;
    if (turn) {
      servers.push({
        urls: turn,
        username: import.meta.env.VITE_TURN_USER || undefined,
        credential: import.meta.env.VITE_TURN_PASS || undefined,
      });
    }
    return servers;
  },
};
