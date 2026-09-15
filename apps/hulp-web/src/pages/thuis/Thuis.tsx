import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { thuis } from "@/lib/api";
import { getApparaatToken, ontkoppel } from "@/lib/device";
import { verbind, type Verbinding } from "@/lib/socket";
import { startDelen, DelenNietMogelijk, type Deling, type Signaal } from "@/lib/rtc";
import { IcoonHulp, IcoonScherm, IcoonPraat, IcoonVink, IcoonKruis } from "@/lib/icons";

interface Start {
  senior: { id: string; name: string; text_scale: number };
  helpers: string[];
  hulpvraag: { id: string; status: string } | null;
  berichten: Array<{ id: string; from_role: "helper" | "senior"; body: string; seen_at: string | null }>;
  ai: { aan: boolean; persona: string; meelezen: boolean };
  helper_online: boolean;
}

/**
 * Het scherm van oma en opa. Eén doel per knop, grote letters, geen menu's en
 * geen instellingen die je per ongeluk verkeerd zet.
 */
export default function Thuis() {
  const [data, setData] = useState<Start | null>(null);
  const [schaal, setSchaal] = useState(2);
  const [deling, setDeling] = useState<Deling | null>(null);
  const [gevraagd, setGevraagd] = useState<string | null>(null); // helper klopt aan
  const [opgepakt, setOpgepakt] = useState<string | null>(null);
  const [nieuwBericht, setNieuwBericht] = useState<{ van: string; body: string } | null>(null);
  const [fout, setFout] = useState("");
  const verbinding = useRef<Verbinding | null>(null);
  const delingRef = useRef<Deling | null>(null);
  const navigeer = useNavigate();

  const haalOp = useCallback(async () => {
    try {
      const res: Start = await thuis.get("/start");
      setData(res);
      setSchaal(res.senior.text_scale ?? 2);
      const laatste = [...res.berichten].reverse().find((b) => b.from_role === "helper" && !b.seen_at);
      if (laatste) setNieuwBericht({ van: res.helpers[0] ?? "Je helper", body: laatste.body });
    } catch (e) {
      const status = (e as { status?: number }).status;
      // Token weg of ingetrokken: dan hoort deze computer hier niet meer bij.
      if (status === 401) ontkoppel();
      else setFout("verbinding");
    }
  }, []);

  /* Scherm delen — alleen na een duidelijke "ja" van oma zelf. */
  const stopDelen = useCallback(() => {
    delingRef.current?.stop();
    delingRef.current = null;
    setDeling(null);
    verbinding.current?.stuur({ t: "scherm", aan: false });
  }, []);

  const startMetDelen = useCallback(async () => {
    setGevraagd(null);
    try {
      const d = await startDelen(
        (signaal) => verbinding.current?.stuur({ t: "signaal", data: signaal }),
        () => {
          delingRef.current = null;
          setDeling(null);
          verbinding.current?.stuur({ t: "scherm", aan: false });
        }
      );
      delingRef.current = d;
      setDeling(d);
      verbinding.current?.stuur({ t: "scherm", aan: true });
    } catch (e) {
      // Kan de browser het helemaal niet, dan is "er wordt niets gedeeld" een
      // raadsel: dan hoort er te staan wat er aan de hand is. Anders is het
      // gewoon "nee" in het venster van de browser.
      if (e instanceof DelenNietMogelijk) {
        setFout(
          e.reden === "onveilig"
            ? "Meekijken kan op dit adres niet. Bel even met je hulp."
            : "Deze browser kan het scherm niet delen. Probeer Chrome of Edge."
        );
        setTimeout(() => setFout(""), 8000);
      } else {
        setFout("Er wordt niets gedeeld.");
        setTimeout(() => setFout(""), 4000);
      }
    }
  }, []);

  // Zolang er niets geladen is: elke 15 seconden stil opnieuw proberen, zodat
  // het scherm vanzelf goed komt als de router weer opstart.
  useEffect(() => {
    if (data) return;
    const timer = setTimeout(haalOp, 15_000);
    return () => clearTimeout(timer);
  }, [data, fout, haalOp]);

  useEffect(() => {
    document.documentElement.setAttribute("data-thuis", "");
    haalOp();

    verbinding.current = verbind({ apparaat: getApparaatToken() ?? undefined }, async (b) => {
      switch (b.t) {
        case "vraag-meekijken":
          setGevraagd(b.door || "Je helper");
          break;
        case "signaal":
          if (b.van === "helper") await delingRef.current?.verwerk(b.data as Signaal);
          break;
        case "bericht":
          if (b.rol === "helper") {
            setNieuwBericht({ van: b.van, body: b.body });
            haalOp();
          }
          break;
        case "opgepakt":
          setOpgepakt(b.door);
          haalOp();
          break;
        case "instelling":
          if (b.text_scale) setSchaal(Number(b.text_scale));
          break;
        case "hulpvraag-bij":
        case "ai-instelling":
          haalOp();
          break;
      }
    });

    return () => {
      document.documentElement.removeAttribute("data-thuis");
      delingRef.current?.stop();
      verbinding.current?.sluit();
    };
  }, [haalOp]);

  async function vraagHulp() {
    try {
      await thuis.post("/hulp", {});
      haalOp();
    } catch {
      setFout("Het lukte niet om hulp te vragen. Bel even zelf.");
    }
  }

  async function hulpKlaar(id: string) {
    await thuis.post(`/hulp/${id}/klaar`, {});
    setOpgepakt(null);
    haalOp();
  }

  async function zetSchaal(nieuw: number) {
    const s = Math.max(1, Math.min(4, nieuw));
    setSchaal(s);
    await thuis.post("/tekstgrootte", { text_scale: s }).catch(() => {});
  }

  // Nog niets binnen: of we laden, of het internet is even weg. In dat laatste
  // geval nooit een kaal scherm laten staan — altijd één duidelijke knop.
  if (!data) {
    return (
      <div className="thuis" style={{ "--t": schaal } as React.CSSProperties}>
        {fout ? (
          <div className="thuis-kaart wacht">
            <h2>Ik kan er even niet bij</h2>
            <p style={{ margin: "0 0 16px" }}>
              Meestal is het internet even weg. Probeer het zo nog eens — er is niets stuk.
            </p>
            <button className="thuis-klein vol" onClick={haalOp}>
              Opnieuw proberen
            </button>
          </div>
        ) : (
          <p style={{ fontSize: "calc(1.1rem * var(--t))" }}>Een ogenblikje…</p>
        )}
      </div>
    );
  }

  const voornaam = data.senior.name.split(" ")[0];
  const helperNaam = data.helpers[0]?.split(" ")[0] ?? "de familie";
  const wachtOpHulp = data.hulpvraag && data.hulpvraag.status !== "klaar";

  return (
    <div className="thuis" style={{ "--t": schaal } as React.CSSProperties}>
      {deling && (
        <div className="deelbalk">
          <span>Je scherm wordt nu gedeeld met {helperNaam}.</span>
          <button onClick={stopDelen}>Stoppen</button>
        </div>
      )}

      <div className="thuis-top">
        <h1 className="thuis-hallo">Dag {voornaam}</h1>
        <span className={`thuis-status${data.helper_online ? "" : " uit"}`}>
          <i />
          {data.helper_online ? `${helperNaam} is bereikbaar` : `${helperNaam} is er nu niet`}
        </span>
      </div>

      {fout && fout !== "verbinding" && <div className="thuis-kaart wacht">{fout}</div>}

      {gevraagd && (
        <div className="thuis-kaart bericht">
          <div className="van">Vraag van {gevraagd}</div>
          <h2>Mag {gevraagd} even op je scherm meekijken?</h2>
          <p style={{ margin: "0 0 16px" }}>
            Ze zien dan wat jij ziet. Je kunt het op elk moment zelf weer stoppen.
          </p>
          <div className="thuis-rij">
            <button className="thuis-klein vol" onClick={startMetDelen}>
              <IcoonVink size={18} /> Ja, laat maar zien
            </button>
            <button className="thuis-klein" onClick={() => setGevraagd(null)}>
              <IcoonKruis size={18} /> Nu even niet
            </button>
          </div>
        </div>
      )}

      {nieuwBericht && (
        <div className="thuis-kaart bericht">
          <div className="van">Bericht van {nieuwBericht.van}</div>
          <p style={{ margin: "0 0 16px" }}>{nieuwBericht.body}</p>
          <button
            className="thuis-klein"
            onClick={async () => {
              setNieuwBericht(null);
              await thuis.post("/gezien", {}).catch(() => {});
            }}
          >
            Gelezen
          </button>
        </div>
      )}

      {opgepakt && (
        <div className="thuis-kaart bericht">
          <h2>{opgepakt} heeft je vraag gezien en komt eraan.</h2>
        </div>
      )}

      {wachtOpHulp ? (
        <div className="thuis-kaart wacht">
          <h2>{helperNaam} weet dat je hulp nodig hebt.</h2>
          <p style={{ margin: "0 0 16px" }}>Je hoeft verder niets te doen. Blijf gewoon zitten.</p>
          <button className="thuis-klein" onClick={() => hulpKlaar(data.hulpvraag!.id)}>
            Het is al gelukt
          </button>
        </div>
      ) : (
        <button className="grote-knop hulp" onClick={vraagHulp}>
          <span className="plaatje">
            <IcoonHulp size={26} />
          </span>
          <span>
            Ik heb hulp nodig
            <small>{helperNaam} krijgt meteen een seintje</small>
          </span>
        </button>
      )}

      <button className="grote-knop blauw" onClick={startMetDelen} disabled={Boolean(deling)}>
        <span className="plaatje">
          <IcoonScherm size={26} />
        </span>
        <span>
          Laat mijn scherm zien
          <small>{deling ? "je scherm wordt al gedeeld" : `dan kan ${helperNaam} meekijken`}</small>
        </span>
      </button>

      {data.ai.aan && (
        <button className="grote-knop groen" onClick={() => navigeer("/thuis/assistent")}>
          <span className="plaatje">
            <IcoonPraat size={26} />
          </span>
          <span>
            Vraag het aan de computerhulp
            <small>leg je vraag uit — je kunt ook gewoon praten</small>
          </span>
        </button>
      )}

      <div className="thuis-rij" style={{ marginTop: "calc(24px * var(--t))", alignItems: "center" }}>
        <div className="tekstgrootte">
          <b>Letters:</b>
          <button className="thuis-klein" onClick={() => zetSchaal(schaal - 1)} aria-label="Kleinere letters">
            A−
          </button>
          <button className="thuis-klein" onClick={() => zetSchaal(schaal + 1)} aria-label="Grotere letters">
            A+
          </button>
        </div>
      </div>
    </div>
  );
}
