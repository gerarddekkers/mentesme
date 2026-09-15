import { config } from "./config";

/**
 * Scherm delen tussen de computer van oma/opa en de helper (WebRTC).
 *
 * Het beeld gaat rechtstreeks van de ene computer naar de andere: onze server
 * ziet het niet en bewaart het niet. Over de websocket gaan alleen de korte
 * "hoe vinden we elkaar"-berichtjes.
 */

export type Signaal =
  | { soort: "aanbod"; sdp: RTCSessionDescriptionInit }
  | { soort: "antwoord"; sdp: RTCSessionDescriptionInit }
  | { soort: "ijs"; kandidaat: RTCIceCandidateInit };

type Stuur = (signaal: Signaal) => void;

/* ------------------------------ kant van oma ------------------------------ */

export interface Deling {
  verwerk(signaal: Signaal): Promise<void>;
  stop(): void;
  stream: MediaStream;
}

/** De browser laat schermdelen niet toe (geen https). Zie `kanDelen`. */
export class DelenNietMogelijk extends Error {
  constructor(public reden: "onveilig" | "browser") {
    super(reden);
    this.name = "DelenNietMogelijk";
  }
}

/**
 * Kan deze browser het scherm delen?
 *
 * Twee dingen kunnen het tegenhouden. De browser staat schermdelen alleen toe
 * op een beveiligde pagina (https, of localhost op deze computer zelf) — open
 * je de app tijdens het testen via http op een netwerkadres, dan bestaat
 * `navigator.mediaDevices` simpelweg niet. En heel oude browsers kennen het
 * niet. In beide gevallen willen we een begrijpelijke zin op het scherm van
 * oma en opa, geen foutmelding.
 */
export function kanDelen(): true | "onveilig" | "browser" {
  if (typeof window === "undefined") return "browser";
  if (!window.isSecureContext) return "onveilig";
  if (!navigator.mediaDevices?.getDisplayMedia) return "browser";
  return true;
}

/**
 * Vraagt het scherm op (de browser toont zélf de keuze én een duidelijke
 * "je deelt je scherm"-balk) en zet de verbinding op.
 */
export async function startDelen(stuur: Stuur, onGestopt: () => void): Promise<Deling> {
  const check = kanDelen();
  if (check !== true) throw new DelenNietMogelijk(check);

  const stream = await navigator.mediaDevices.getDisplayMedia({
    // Een lage beeldsnelheid is ruim genoeg om mee te kijken en kost weinig
    // bandbreedte op een langzame thuislijn.
    video: { frameRate: 8 },
    audio: false,
  });

  const pc = new RTCPeerConnection({ iceServers: config.ijs() });
  for (const track of stream.getTracks()) pc.addTrack(track, stream);

  pc.onicecandidate = (e) => {
    if (e.candidate) stuur({ soort: "ijs", kandidaat: e.candidate.toJSON() });
  };

  const aanbod = await pc.createOffer();
  await pc.setLocalDescription(aanbod);
  stuur({ soort: "aanbod", sdp: pc.localDescription! });

  let gestopt = false;
  const stop = () => {
    if (gestopt) return;
    gestopt = true;
    for (const t of stream.getTracks()) t.stop();
    pc.close();
    onGestopt();
  };
  // De "stop met delen"-knop van de browser zelf.
  stream.getVideoTracks()[0].addEventListener("ended", stop);

  return {
    stream,
    stop,
    async verwerk(signaal) {
      if (signaal.soort === "antwoord") {
        await pc.setRemoteDescription(new RTCSessionDescription(signaal.sdp));
      } else if (signaal.soort === "ijs" && pc.remoteDescription) {
        await pc.addIceCandidate(new RTCIceCandidate(signaal.kandidaat)).catch(() => {});
      }
    },
  };
}

/* ----------------------------- kant van de helper -------------------------- */

export interface Kijker {
  verwerk(signaal: Signaal): Promise<void>;
  stop(): void;
}

/** Wacht op het beeld van oma's computer en zet de verbinding op. */
export function kijkMee(
  stuur: Stuur,
  onStream: (stream: MediaStream | null) => void
): Kijker {
  let pc: RTCPeerConnection | null = null;
  let wachtrij: RTCIceCandidateInit[] = [];

  function nieuw(): RTCPeerConnection {
    pc?.close();
    wachtrij = [];
    const verbinding = new RTCPeerConnection({ iceServers: config.ijs() });
    verbinding.ontrack = (e) => onStream(e.streams[0]);
    verbinding.onicecandidate = (e) => {
      if (e.candidate) stuur({ soort: "ijs", kandidaat: e.candidate.toJSON() });
    };
    verbinding.onconnectionstatechange = () => {
      if (["failed", "closed", "disconnected"].includes(verbinding.connectionState)) onStream(null);
    };
    pc = verbinding;
    return verbinding;
  }

  return {
    async verwerk(signaal) {
      if (signaal.soort === "aanbod") {
        // Elk nieuw aanbod is een nieuwe deling: begin met een schone verbinding.
        const verbinding = nieuw();
        await verbinding.setRemoteDescription(new RTCSessionDescription(signaal.sdp));
        for (const k of wachtrij) await verbinding.addIceCandidate(new RTCIceCandidate(k)).catch(() => {});
        wachtrij = [];
        const antwoord = await verbinding.createAnswer();
        await verbinding.setLocalDescription(antwoord);
        stuur({ soort: "antwoord", sdp: verbinding.localDescription! });
      } else if (signaal.soort === "ijs") {
        // Kandidaten kunnen vóór het aanbod binnenkomen: even bewaren.
        if (pc?.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(signaal.kandidaat)).catch(() => {});
        } else {
          wachtrij.push(signaal.kandidaat);
        }
      }
    },
    stop() {
      pc?.close();
      pc = null;
      onStream(null);
    },
  };
}
