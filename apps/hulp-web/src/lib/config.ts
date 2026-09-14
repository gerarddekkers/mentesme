/** Configuratie uit Vite-omgevingsvariabelen (VITE_*). */
const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:4100";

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
