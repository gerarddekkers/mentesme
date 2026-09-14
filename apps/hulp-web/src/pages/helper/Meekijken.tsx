import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Topbalk } from "./Topbalk";
import { helper } from "@/lib/api";
import { getToken, getGroup } from "@/lib/helper-auth";
import { verbind, type Verbinding } from "@/lib/socket";
import { kijkMee, type Kijker, type Signaal } from "@/lib/rtc";
import { IcoonTerug, IcoonBericht } from "@/lib/icons";

/**
 * Meekijken op het scherm thuis. Je klopt aan, zij zeggen ja — het beeld komt
 * rechtstreeks binnen, zonder tussenstop op onze server.
 */
export default function Meekijken() {
  const { id = "" } = useParams();
  const navigeer = useNavigate();
  const [status, setStatus] = useState<"aankloppen" | "wachten" | "kijken" | "gestopt">("aankloppen");
  const [bericht, setBericht] = useState("");
  const video = useRef<HTMLVideoElement | null>(null);
  const verbinding = useRef<Verbinding | null>(null);
  const kijker = useRef<Kijker | null>(null);
  const sessie = useRef<string | null>(null);

  useEffect(() => {
    let gestopt = false;

    // Vastleggen dat er meegekeken wordt (AVG: wie, wanneer, hoe lang).
    helper
      .post(`/mensen/${id}/meekijken/start`)
      .then((r) => (sessie.current = r.id))
      .catch(() => {});

    const c = verbind({ token: getToken() ?? undefined, group: getGroup() ?? undefined }, async (b) => {
      if (b.t === "welkom" || b.t === "verbonden") {
        c.stuur({ t: "vraag-meekijken", seniorId: id });
        if (!gestopt) setStatus((s) => (s === "kijken" ? s : "wachten"));
      }
      if (b.t === "signaal" && b.van === "senior") {
        await kijker.current?.verwerk(b.data as Signaal);
      }
      if (b.t === "scherm" && !b.aan) {
        kijker.current?.stop();
        setStatus("gestopt");
      }
    });
    verbinding.current = c;

    kijker.current = kijkMee(
      (signaal) => c.stuur({ t: "signaal", seniorId: id, data: signaal }),
      (stream) => {
        if (video.current) video.current.srcObject = stream;
        setStatus(stream ? "kijken" : "gestopt");
      }
    );

    return () => {
      gestopt = true;
      kijker.current?.stop();
      c.sluit();
      if (sessie.current) helper.post(`/mensen/${id}/meekijken/${sessie.current}/stop`).catch(() => {});
    };
  }, [id]);

  async function stuurBericht(e: React.FormEvent) {
    e.preventDefault();
    if (!bericht.trim()) return;
    await helper.post(`/mensen/${id}/bericht`, { body: bericht });
    setBericht("");
  }

  const uitleg = {
    aankloppen: "Even aankloppen…",
    wachten: "We hebben gevraagd of je mag meekijken. Op hun scherm staat nu een grote vraag.",
    kijken: "Je kijkt mee. Zij kunnen op elk moment stoppen.",
    gestopt: "Het delen is gestopt.",
  }[status];

  return (
    <div className="app">
      <Topbalk />
      <div className="scherm">
        <button className="terug" onClick={() => navigeer(`/mensen/${id}`)}>
          <IcoonTerug size={18} /> Terug
        </button>
        <h1>Meekijken</h1>
        <p className="sub">{uitleg}</p>

        {status === "kijken" ? (
          <video ref={video} className="beeld" autoPlay playsInline muted />
        ) : (
          <div className="beeld leegbeeld">
            {status === "gestopt"
              ? "Geen beeld meer. Vraag het gerust nog eens."
              : "Wachten tot er op “ja” geklikt is…"}
          </div>
        )}

        <div className="knoprij" style={{ marginTop: 14 }}>
          <button
            className="knop"
            onClick={() => verbinding.current?.stuur({ t: "vraag-meekijken", seniorId: id })}
          >
            Nog een keer vragen
          </button>
          <button className="knop rood" onClick={() => navigeer(`/mensen/${id}`)}>
            Stoppen met meekijken
          </button>
        </div>

        <div className="blok" style={{ marginTop: 18 }}>
          <h2>Even iets doorgeven</h2>
          <p className="uitleg">Verschijnt groot op hun scherm — handig terwijl je meekijkt.</p>
          <form onSubmit={stuurBericht}>
            <div className="veld">
              <input
                value={bericht}
                onChange={(e) => setBericht(e.target.value)}
                placeholder="Klik eens op het blauwe knopje linksboven"
              />
            </div>
            <button className="knop vol" type="submit" disabled={!bericht.trim()}>
              <IcoonBericht size={18} /> Sturen
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
