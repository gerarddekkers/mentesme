import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { thuis } from "@/lib/api";
import { kanLuisteren, luister, kanVoorlezen, leesVoor, stopVoorlezen } from "@/lib/speech";
import { IcoonTerug, IcoonMicrofoon, IcoonVerstuur, IcoonLuidspreker, IcoonHulp } from "@/lib/icons";

interface Regel {
  rol: "ik" | "hulp";
  tekst: string;
}

const voorbeelden = [
  "Hoe maak ik de letters groter?",
  "Ik kreeg een rare e-mail over een pakketje. Wat moet ik doen?",
  "Hoe zet ik een foto in een e-mail?",
];

/**
 * De assistent voor thuis. Grote tekst, één vraag tegelijk, en je mag gewoon
 * praten in plaats van typen. Het antwoord loopt meteen mee zodat het scherm
 * niet stil blijft staan.
 */
export default function Assistent() {
  const [regels, setRegels] = useState<Regel[]>([]);
  const [vraag, setVraag] = useState("");
  const [bezig, setBezig] = useState(false);
  const [luistert, setLuistert] = useState(false);
  const [schaal, setSchaal] = useState(2);
  const [persona, setPersona] = useState("computerhulp");
  const [meelezen, setMeelezen] = useState(true);
  const [helperNaam, setHelperNaam] = useState("de familie");
  const gesprekId = useRef<string | null>(null);
  const stopLuisteren = useRef<() => void>(() => {});
  const onderkant = useRef<HTMLDivElement | null>(null);
  const navigeer = useNavigate();

  useEffect(() => {
    document.documentElement.setAttribute("data-thuis", "");
    thuis
      .get("/start")
      .then((r) => {
        setSchaal(r.senior.text_scale ?? 2);
        setPersona(r.ai.persona || "computerhulp");
        setMeelezen(Boolean(r.ai.meelezen));
        setHelperNaam(r.helpers[0]?.split(" ")[0] ?? "de familie");
        if (!r.ai.aan) navigeer("/thuis", { replace: true });
      })
      .catch(() => {});
    return () => {
      document.documentElement.removeAttribute("data-thuis");
      stopVoorlezen();
      stopLuisteren.current();
    };
  }, [navigeer]);

  useEffect(() => {
    onderkant.current?.scrollIntoView({ behavior: "smooth" });
  }, [regels]);

  async function stel(tekst: string) {
    const schoon = tekst.trim();
    if (!schoon || bezig) return;
    setVraag("");
    setRegels((r) => [...r, { rol: "ik", tekst: schoon }, { rol: "hulp", tekst: "" }]);
    setBezig(true);
    stopVoorlezen();

    try {
      const res = await thuis.stream("/assistent/vraag", {
        vraag: schoon,
        gesprekId: gesprekId.current,
      });
      if (!res.ok || !res.body) {
        const melding =
          res.status === 429
            ? "Ik heb vandaag al heel veel vragen gehad. Morgen weer!"
            : "Sorry, ik kan er nu even niet bij.";
        setRegels((r) => [...r.slice(0, -1), { rol: "hulp", tekst: melding }]);
        return;
      }

      const lezer = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let antwoord = "";

      while (true) {
        const { value, done } = await lezer.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blokken = buffer.split("\n\n");
        buffer = blokken.pop() ?? "";
        for (const blok of blokken) {
          const naam = blok.match(/^event:\s*(.+)$/m)?.[1]?.trim();
          const rauw = blok.match(/^data:\s*(.*)$/m)?.[1];
          if (!rauw) continue;
          const payload = JSON.parse(rauw);
          if (naam === "gesprek") gesprekId.current = payload.gesprekId;
          else if (naam === "fout") antwoord += payload.tekst;
          else if (payload.tekst) antwoord += payload.tekst;
          setRegels((r) => [...r.slice(0, -1), { rol: "hulp", tekst: antwoord }]);
        }
      }
      if (!antwoord.trim()) {
        setRegels((r) => [...r.slice(0, -1), { rol: "hulp", tekst: "Sorry, daar kwam niets uit. Probeer het nog eens." }]);
      } else if (kanVoorlezen()) {
        leesVoor(antwoord);
      }
    } catch {
      setRegels((r) => [
        ...r.slice(0, -1),
        { rol: "hulp", tekst: "Geen verbinding. Staat het internet aan?" },
      ]);
    } finally {
      setBezig(false);
    }
  }

  function praten() {
    if (luistert) {
      stopLuisteren.current();
      setLuistert(false);
      return;
    }
    setLuistert(true);
    stopLuisteren.current = luister({
      onTekst: (tekst, definitief) => {
        setVraag(tekst);
        if (definitief) {
          setLuistert(false);
          stel(tekst);
        }
      },
      onEinde: () => setLuistert(false),
    });
  }

  return (
    <div className="thuis" style={{ "--t": schaal } as React.CSSProperties}>
      <div className="thuis-top">
        <button className="thuis-klein" onClick={() => navigeer("/thuis")}>
          <IcoonTerug size={18} /> Terug
        </button>
        <h1 className="thuis-hallo" style={{ fontSize: "calc(1.2rem * var(--t))" }}>
          {persona}
        </h1>
      </div>

      {regels.length === 0 && (
        <div className="thuis-kaart">
          <h2>Vraag maar raak</h2>
          <p style={{ marginTop: 0 }}>
            Stel je vraag over de computer. Je mag typen, of op de microfoon drukken en gewoon praten.
          </p>
          <div className="thuis-rij">
            {voorbeelden.map((v) => (
              <button key={v} className="thuis-klein" onClick={() => stel(v)}>
                {v}
              </button>
            ))}
          </div>
          <p style={{ fontSize: "calc(.72 * var(--groot))", color: "#46505e", marginBottom: 0 }}>
            {meelezen
              ? `${helperNaam} kan deze gesprekken teruglezen.`
              : "Deze gesprekken blijven tussen jou en de computerhulp."}{" "}
            Vraagt iemand om je wachtwoord of om geld? Doe niets en bel {helperNaam}.
          </p>
        </div>
      )}

      <div className="praat">
        {regels.map((r, i) => (
          <div className={`bel ${r.rol}`} key={i}>
            {r.tekst || <span className="aan-het-typen" />}
            {r.rol === "hulp" && r.tekst && kanVoorlezen() && (
              <div style={{ marginTop: 10 }}>
                <button className="thuis-klein" onClick={() => leesVoor(r.tekst)}>
                  <IcoonLuidspreker size={18} /> Lees voor
                </button>
              </div>
            )}
          </div>
        ))}
        <div ref={onderkant} />
      </div>

      {regels.length > 0 && (
        <button
          className="thuis-klein"
          style={{ marginBottom: "calc(16px * var(--t))" }}
          onClick={async () => {
            await thuis.post("/hulp", { note: "Kwam er met de computerhulp niet uit" }).catch(() => {});
            navigeer("/thuis");
          }}
        >
          <IcoonHulp size={18} /> Ik snap het niet — vraag {helperNaam}
        </button>
      )}

      <div className="vraagbalk">
        <textarea
          value={vraag}
          onChange={(e) => setVraag(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              stel(vraag);
            }
          }}
          placeholder={luistert ? "Ik luister…" : "Typ hier je vraag"}
          rows={2}
        />
        {kanLuisteren() && (
          <button
            className={`rondeknop${luistert ? " luistert" : ""}`}
            onClick={praten}
            aria-label={luistert ? "Stop met luisteren" : "Praat je vraag in"}
            title="Praten in plaats van typen"
          >
            <IcoonMicrofoon size={24} />
          </button>
        )}
        <button
          className="rondeknop vol"
          onClick={() => stel(vraag)}
          disabled={bezig || !vraag.trim()}
          aria-label="Vraag versturen"
        >
          <IcoonVerstuur size={24} />
        </button>
      </div>
    </div>
  );
}
