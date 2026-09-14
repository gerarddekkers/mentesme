import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Topbalk } from "./Topbalk";
import { helper } from "@/lib/api";
import { getToken, getGroup } from "@/lib/helper-auth";
import { verbind, type Verbinding } from "@/lib/socket";
import { IcoonPlus, IcoonHulp } from "@/lib/icons";

interface Persoon {
  id: string;
  name: string;
  about: string | null;
  photo: string | null;
  open_hulp: number;
  apparaten: number;
  laatst_gezien: string | null;
  computer_aan: boolean;
}

function initialen(naam: string): string {
  const delen = naam.trim().split(/\s+/);
  return ((delen[0]?.[0] ?? "") + (delen.length > 1 ? delen[delen.length - 1][0] : "")).toUpperCase();
}

function geleden(datum: string | null): string {
  if (!datum) return "nog nooit online geweest";
  const min = Math.floor((Date.now() - new Date(datum).getTime()) / 60000);
  if (min < 2) return "zojuist nog online";
  if (min < 60) return `${min} minuten geleden online`;
  const uur = Math.floor(min / 60);
  if (uur < 24) return `${uur} uur geleden online`;
  return `${Math.floor(uur / 24)} dagen geleden online`;
}

/** Het overzicht van de helper: iedereen die je helpt, en wie je nodig heeft. */
export default function Mensen() {
  const [mensen, setMensen] = useState<Persoon[]>([]);
  const [laden, setLaden] = useState(true);
  const [fout, setFout] = useState("");
  const [nieuw, setNieuw] = useState(false);
  const [naam, setNaam] = useState("");
  const [over, setOver] = useState("");
  const verbinding = useRef<Verbinding | null>(null);
  const navigeer = useNavigate();

  async function haalOp() {
    try {
      setMensen(await helper.get("/mensen"));
      setFout("");
    } catch (e) {
      setFout(e instanceof Error ? e.message : "Kan de lijst niet laden");
    } finally {
      setLaden(false);
    }
  }

  useEffect(() => {
    haalOp();
    // Vraag één keer of we mogen waarschuwen bij een hulpvraag.
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
    verbinding.current = verbind(
      { token: getToken() ?? undefined, group: getGroup() ?? undefined },
      (bericht) => {
        if (bericht.t === "hulpvraag") {
          haalOp();
          if ("Notification" in window && Notification.permission === "granted") {
            new Notification(`${bericht.naam} vraagt om hulp`, {
              body: bericht.note || "Druk op de melding om mee te kijken.",
            });
          }
        }
        if (["aanwezig", "hulpvraag-bij", "apparaat-gekoppeld"].includes(bericht.t)) haalOp();
      }
    );
    return () => verbinding.current?.sluit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function voegToe(e: React.FormEvent) {
    e.preventDefault();
    if (!naam.trim()) return;
    try {
      const { id } = await helper.post("/mensen", { name: naam, about: over });
      navigeer(`/mensen/${id}`);
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Toevoegen lukt niet");
    }
  }

  const roepende = mensen.filter((m) => m.open_hulp > 0);

  return (
    <div className="app">
      <Topbalk />
      <div className="scherm">
        <h1>Mijn mensen</h1>
        <p className="sub">Wie je helpt, of hun computer aan staat, en of ze je nodig hebben.</p>

        {fout && <div className="melding fout">{fout}</div>}

        {roepende.length > 0 && (
          <div className="melding fout" style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <IcoonHulp size={18} />
            {roepende.map((m) => m.name).join(" en ")}{" "}
            {roepende.length === 1 ? "vraagt" : "vragen"} om hulp.
          </div>
        )}

        {laden ? (
          <p className="sub">Bezig met laden…</p>
        ) : (
          mensen.map((m) => (
            <button
              key={m.id}
              className={`persoonkaart${m.open_hulp > 0 ? " roept" : ""}`}
              onClick={() => navigeer(`/mensen/${m.id}`)}
            >
              {m.photo ? (
                <img className="foto" src={m.photo} alt="" />
              ) : (
                <span className="foto">{initialen(m.name)}</span>
              )}
              <span className="wie">
                <b>{m.name}</b>
                <span>
                  {m.apparaten === 0
                    ? "nog geen computer gekoppeld"
                    : m.computer_aan
                      ? "computer staat aan"
                      : geleden(m.laatst_gezien)}
                </span>
              </span>
              {m.open_hulp > 0 ? (
                <span className="stip roept">
                  <i /> vraagt hulp
                </span>
              ) : (
                <span className={`stip ${m.computer_aan ? "aan" : "uit"}`}>
                  <i /> {m.computer_aan ? "online" : "uit"}
                </span>
              )}
            </button>
          ))
        )}

        {!nieuw ? (
          <button className="persoonkaart toevoegen" onClick={() => setNieuw(true)}>
            <IcoonPlus /> Iemand toevoegen
          </button>
        ) : (
          <form className="blok" onSubmit={voegToe}>
            <h2>Wie ga je helpen?</h2>
            <p className="uitleg">Daarna krijg je een koppelcode voor hun computer.</p>
            <div className="veld">
              <label htmlFor="naam">Naam</label>
              <input
                id="naam"
                value={naam}
                onChange={(e) => setNaam(e.target.value)}
                placeholder="Oma Riet"
                autoFocus
              />
            </div>
            <div className="veld">
              <label htmlFor="over">Wat is handig om te weten? (niet verplicht)</label>
              <textarea
                id="over"
                value={over}
                onChange={(e) => setOver(e.target.value)}
                placeholder="Windows 11, gebruikt vooral e-mail en foto's. Slechtziend, dus grote letters."
              />
              <span className="tip">De assistent houdt hier rekening mee als hij iets uitlegt.</span>
            </div>
            <div className="knoprij">
              <button className="knop vol" type="submit">
                Toevoegen
              </button>
              <button className="knop" type="button" onClick={() => setNieuw(false)}>
                Annuleren
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
