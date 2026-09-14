import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Topbalk } from "./Topbalk";
import { helper } from "@/lib/api";
import { getToken, getGroup } from "@/lib/helper-auth";
import { verbind, type Verbinding } from "@/lib/socket";
import { IcoonTerug, IcoonScherm, IcoonBericht, IcoonComputer } from "@/lib/icons";

interface Dossier {
  senior: { id: string; name: string; about: string | null; text_scale: number };
  devices: Array<{
    id: string;
    label: string;
    remote_tool: "geen" | "rustdesk" | "anydesk" | "teamviewer";
    remote_id: string | null;
    last_seen: string | null;
  }>;
  codes: Array<{ code: string; label: string; expires_at: string }>;
  helpers: Array<{ id: string; full_name: string; email: string; role: string }>;
  hulpvragen: Array<{ id: string; note: string | null; status: string; created_at: string }>;
  berichten: Array<{ id: string; from_role: "helper" | "senior"; body: string; created_at: string }>;
  ai: {
    enabled: number;
    persona: string;
    instructions: string | null;
    share_with_helper: number;
    daily_limit: number;
  };
  computer_aan: boolean;
}

const tijd = (d: string) =>
  new Date(d).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Alles over één persoon: hulpvragen, hun computer, en de assistent. */
export default function Persoon() {
  const { id = "" } = useParams();
  const navigeer = useNavigate();
  const [data, setData] = useState<Dossier | null>(null);
  const [tab, setTab] = useState<"nu" | "computer" | "assistent" | "gegevens">("nu");
  const [fout, setFout] = useState("");
  const [melding, setMelding] = useState("");
  const verbinding = useRef<Verbinding | null>(null);

  async function haalOp() {
    try {
      setData(await helper.get(`/mensen/${id}`));
    } catch (e) {
      setFout(e instanceof Error ? e.message : "Kan deze persoon niet laden");
    }
  }

  useEffect(() => {
    haalOp();
    verbinding.current = verbind(
      { token: getToken() ?? undefined, group: getGroup() ?? undefined },
      (bericht) => {
        if (["hulpvraag", "hulpvraag-bij", "aanwezig", "bericht", "apparaat-gekoppeld"].includes(bericht.t))
          haalOp();
      }
    );
    return () => verbinding.current?.sluit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (fout) {
    return (
      <div className="app">
        <Topbalk />
        <div className="scherm">
          <div className="melding fout">{fout}</div>
        </div>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="app">
        <Topbalk />
        <div className="scherm">
          <p className="sub">Bezig met laden…</p>
        </div>
      </div>
    );
  }

  const open = data.hulpvragen.filter((h) => h.status !== "klaar");

  return (
    <div className="app">
      <Topbalk />
      <div className="scherm">
        <button className="terug" onClick={() => navigeer("/mensen")}>
          <IcoonTerug size={18} /> Mijn mensen
        </button>
        <h1 style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          {data.senior.name}
          <span className={`stip ${data.computer_aan ? "aan" : "uit"}`}>
            <i /> {data.computer_aan ? "computer aan" : "computer uit"}
          </span>
        </h1>
        <p className="sub">{data.senior.about || "Nog niets ingevuld over deze persoon."}</p>

        {melding && <div className="melding goed">{melding}</div>}

        <div className="tabs" role="tablist">
          {(
            [
              ["nu", "Nu"],
              ["computer", "Computer"],
              ["assistent", "Assistent"],
              ["gegevens", "Gegevens"],
            ] as const
          ).map(([sleutel, label]) => (
            <button
              key={sleutel}
              role="tab"
              aria-selected={tab === sleutel}
              onClick={() => setTab(sleutel)}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "nu" && (
          <TabNu
            id={id}
            data={data}
            open={open}
            herlaad={haalOp}
            naarMeekijken={() => navigeer(`/mensen/${id}/meekijken`)}
          />
        )}
        {tab === "computer" && <TabComputer id={id} data={data} herlaad={haalOp} melden={setMelding} />}
        {tab === "assistent" && <TabAssistent id={id} data={data} melden={setMelding} />}
        {tab === "gegevens" && <TabGegevens id={id} data={data} herlaad={haalOp} melden={setMelding} />}
      </div>
    </div>
  );
}

/* --------------------------------- Nu ------------------------------------ */

function TabNu({
  id,
  data,
  open,
  herlaad,
  naarMeekijken,
}: {
  id: string;
  data: Dossier;
  open: Dossier["hulpvragen"];
  herlaad: () => void;
  naarMeekijken: () => void;
}) {
  const [bericht, setBericht] = useState("");
  const [bezig, setBezig] = useState(false);

  async function stuur(e: React.FormEvent) {
    e.preventDefault();
    if (!bericht.trim()) return;
    setBezig(true);
    try {
      await helper.post(`/mensen/${id}/bericht`, { body: bericht });
      setBericht("");
      herlaad();
    } finally {
      setBezig(false);
    }
  }

  return (
    <>
      {open.length > 0 && (
        <div className="blok" style={{ borderColor: "var(--alarm)" }}>
          <h2>Vraagt om hulp</h2>
          <ul className="lijst">
            {open.map((h) => (
              <li key={h.id}>
                <span className="groei">
                  {h.note || "Geen toelichting"}
                  <small>
                    {tijd(h.created_at)} — {h.status === "open" ? "nog niemand" : "opgepakt"}
                  </small>
                </span>
                {h.status === "open" && (
                  <button
                    className="knop vol"
                    onClick={async () => {
                      await helper.post(`/mensen/${id}/hulpvragen/${h.id}/oppakken`);
                      herlaad();
                    }}
                  >
                    Ik pak het op
                  </button>
                )}
                <button
                  className="knop"
                  onClick={async () => {
                    await helper.post(`/mensen/${id}/hulpvragen/${h.id}/klaar`);
                    herlaad();
                  }}
                >
                  Klaar
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="blok">
        <h2>Meekijken op hun scherm</h2>
        <p className="uitleg">
          Jij klopt aan, {data.senior.name.split(" ")[0]} klikt op “ja” — pas dan zie je het scherm. Het beeld
          gaat rechtstreeks van computer naar computer.
        </p>
        <button className="knop vol breed" onClick={naarMeekijken} disabled={!data.computer_aan}>
          <IcoonScherm size={18} /> {data.computer_aan ? "Vraag of je mag meekijken" : "Computer staat uit"}
        </button>
      </div>

      <div className="blok">
        <h2>Berichtje sturen</h2>
        <p className="uitleg">Komt groot op hun scherm te staan. Handig als je onderweg bent.</p>
        <form onSubmit={stuur}>
          <div className="veld">
            <textarea
              value={bericht}
              onChange={(e) => setBericht(e.target.value)}
              placeholder="Ik bel je zo even, rond een uur of vier!"
            />
          </div>
          <button className="knop vol" type="submit" disabled={bezig || !bericht.trim()}>
            <IcoonBericht size={18} /> Versturen
          </button>
        </form>

        {data.berichten.length > 0 && (
          <ul className="lijst" style={{ marginTop: 14 }}>
            {[...data.berichten].reverse().slice(0, 8).map((b) => (
              <li key={b.id}>
                <span className="groei">
                  {b.body}
                  <small>
                    {b.from_role === "helper" ? "van jullie" : `van ${data.senior.name}`} — {tijd(b.created_at)}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

/* ------------------------------- Computer -------------------------------- */

function TabComputer({
  id,
  data,
  herlaad,
  melden,
}: {
  id: string;
  data: Dossier;
  herlaad: () => void;
  melden: (m: string) => void;
}) {
  const [label, setLabel] = useState("Computer");
  const [code, setCode] = useState<string | null>(null);

  async function maakCode(e: React.FormEvent) {
    e.preventDefault();
    const res = await helper.post(`/mensen/${id}/koppelcode`, { label });
    setCode(res.code);
    herlaad();
  }

  return (
    <>
      <div className="blok">
        <h2>Computer koppelen</h2>
        <p className="uitleg">
          Zo “log je in” op hun computer: jij maakt een code, zij typen die één keer over op{" "}
          <strong>hulp.mentes.me/koppelen</strong>. Daarna hoeft daar nooit meer iemand in te loggen.
        </p>
        {(code || data.codes[0]) && (
          <>
            <div className="code">{code ?? data.codes[0].code}</div>
            <p className="uitleg" style={{ textAlign: "center" }}>
              Geldig tot {tijd((data.codes[0]?.expires_at ?? new Date(Date.now() + 3.6e6).toISOString()))}.
              Geef hem door aan de telefoon.
            </p>
          </>
        )}
        <form onSubmit={maakCode}>
          <div className="veld">
            <label htmlFor="label">Welke computer is het?</label>
            <input id="label" value={label} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <button className="knop vol" type="submit">
            Nieuwe koppelcode maken
          </button>
        </form>
      </div>

      <div className="blok">
        <h2>Gekoppelde computers</h2>
        {data.devices.length === 0 ? (
          <p className="uitleg">Nog geen enkele computer gekoppeld.</p>
        ) : (
          <ul className="lijst">
            {data.devices.map((d) => (
              <li key={d.id} style={{ flexWrap: "wrap" }}>
                <IcoonComputer size={20} />
                <span className="groei">
                  <b>{d.label}</b>
                  <small>{d.last_seen ? `laatst aan: ${tijd(d.last_seen)}` : "nog niet gezien"}</small>
                </span>
                <button
                  className="knop"
                  onClick={async () => {
                    if (!confirm(`"${d.label}" ontkoppelen? Ze moeten dan opnieuw een code overtypen.`)) return;
                    await helper.del(`/mensen/${id}/apparaten/${d.id}`);
                    herlaad();
                  }}
                >
                  Ontkoppelen
                </button>
                <Afstandsbediening seniorId={id} apparaat={d} herlaad={herlaad} melden={melden} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

/**
 * Meekijken kan in de browser; de muis overnemen niet — daar is een programma
 * op hun computer voor nodig. Hier bewaar je welk programma dat is en welk
 * nummer erbij hoort, zodat je het niet elke keer hoeft te zoeken. Wachtwoorden
 * bewaren we bewust niet.
 */
function Afstandsbediening({
  seniorId,
  apparaat,
  herlaad,
  melden,
}: {
  seniorId: string;
  apparaat: Dossier["devices"][number];
  herlaad: () => void;
  melden: (m: string) => void;
}) {
  const [tool, setTool] = useState(apparaat.remote_tool);
  const [nummer, setNummer] = useState(apparaat.remote_id ?? "");

  async function bewaar() {
    await helper.patch(`/mensen/${seniorId}/apparaten/${apparaat.id}`, {
      remote_tool: tool,
      remote_id: nummer,
    });
    melden("Opgeslagen.");
    herlaad();
  }

  return (
    <div style={{ width: "100%", marginTop: 10 }}>
      <div className="veld" style={{ marginBottom: 8 }}>
        <label>Overnemen met (optioneel)</label>
        <select value={tool} onChange={(e) => setTool(e.target.value as typeof tool)}>
          <option value="geen">Niets — ik kijk alleen mee</option>
          <option value="rustdesk">RustDesk</option>
          <option value="anydesk">AnyDesk</option>
          <option value="teamviewer">TeamViewer</option>
        </select>
        <span className="tip">
          Meekijken werkt zonder installatie. Wil je de muis overnemen, dan heb je zo’n programma nodig; hier
          bewaar je alleen het nummer, nooit het wachtwoord.
        </span>
      </div>
      {tool !== "geen" && (
        <div className="veld" style={{ marginBottom: 8 }}>
          <label>Nummer / ID</label>
          <input value={nummer} onChange={(e) => setNummer(e.target.value)} placeholder="123 456 789" />
        </div>
      )}
      <button className="knop" onClick={bewaar}>
        Opslaan
      </button>
    </div>
  );
}

/* ------------------------------- Assistent -------------------------------- */

function TabAssistent({
  id,
  data,
  melden,
}: {
  id: string;
  data: Dossier;
  melden: (m: string) => void;
}) {
  const [ai, setAi] = useState(data.ai);
  const [gesprekken, setGesprekken] = useState<Array<{ id: string; title: string; updated_at: string }>>([]);
  const [meelezen, setMeelezen] = useState(true);
  const [geopend, setGeopend] = useState<{ title: string; regels: Array<{ role: string; body: string }> } | null>(
    null
  );

  useEffect(() => {
    helper
      .get(`/mensen/${id}/ai/gesprekken`)
      .then((r) => {
        setMeelezen(r.meelezen);
        setGesprekken(r.gesprekken);
      })
      .catch(() => {});
  }, [id]);

  async function bewaar(e: React.FormEvent) {
    e.preventDefault();
    await helper.put(`/mensen/${id}/ai`, {
      enabled: Boolean(ai.enabled),
      persona: ai.persona,
      instructions: ai.instructions,
      share_with_helper: Boolean(ai.share_with_helper),
      daily_limit: ai.daily_limit,
    });
    melden("De assistent is bijgewerkt.");
  }

  return (
    <>
      <form className="blok" onSubmit={bewaar}>
        <h2>De assistent van {data.senior.name.split(" ")[0]}</h2>
        <p className="uitleg">
          Een hulp die uitlegt hoe de computer werkt — in gewone taal, stap voor stap. Bij alles wat met geld,
          wachtwoorden of vreemde e-mails te maken heeft, stuurt hij ze naar jou door.
        </p>

        <label className="aanuit">
          <input
            type="checkbox"
            checked={Boolean(ai.enabled)}
            onChange={(e) => setAi({ ...ai, enabled: e.target.checked ? 1 : 0 })}
          />
          De assistent staat aan
        </label>

        <div className="veld">
          <label htmlFor="persona">Hoe heet hij op hun scherm?</label>
          <input
            id="persona"
            value={ai.persona}
            onChange={(e) => setAi({ ...ai, persona: e.target.value })}
            placeholder="Rustige computerhulp"
          />
        </div>

        <div className="veld">
          <label htmlFor="instructies">Afspraken (niet verplicht)</label>
          <textarea
            id="instructies"
            value={ai.instructions ?? ""}
            onChange={(e) => setAi({ ...ai, instructions: e.target.value })}
            placeholder="Nooit iets laten installeren. Bij internetbankieren altijd doorverwijzen naar Lisa."
          />
          <span className="tip">Deze afspraken staan boven elk gesprek.</span>
        </div>

        <label className="aanuit">
          <input
            type="checkbox"
            checked={Boolean(ai.share_with_helper)}
            onChange={(e) => setAi({ ...ai, share_with_helper: e.target.checked ? 1 : 0 })}
          />
          Ik mag de gesprekken teruglezen
        </label>
        <p className="uitleg" style={{ marginTop: -8 }}>
          Staat dit uit, dan zie jij de gesprekken niet. Op hun scherm staat altijd of jij kunt meelezen.
        </p>

        <div className="veld">
          <label htmlFor="limiet">Maximaal aantal vragen per dag</label>
          <input
            id="limiet"
            type="number"
            min={1}
            max={500}
            value={ai.daily_limit}
            onChange={(e) => setAi({ ...ai, daily_limit: Number(e.target.value) })}
          />
        </div>

        <button className="knop vol" type="submit">
          Opslaan
        </button>
      </form>

      <div className="blok">
        <h2>Wat is er gevraagd?</h2>
        {!meelezen ? (
          <p className="uitleg">Meelezen staat uit — de gesprekken blijven privé.</p>
        ) : gesprekken.length === 0 ? (
          <p className="uitleg">Nog geen gesprekken.</p>
        ) : (
          <ul className="lijst">
            {gesprekken.map((g) => (
              <li key={g.id}>
                <span className="groei">
                  {g.title}
                  <small>{tijd(g.updated_at)}</small>
                </span>
                <button
                  className="knop"
                  onClick={async () => setGeopend(await helper.get(`/mensen/${id}/ai/gesprekken/${g.id}`).then((r) => ({ title: r.thread.title, regels: r.regels })))}
                >
                  Lezen
                </button>
              </li>
            ))}
          </ul>
        )}

        {geopend && (
          <div style={{ marginTop: 16 }}>
            <h2>{geopend.title}</h2>
            {geopend.regels.map((r, i) => (
              <div className="gesprek" key={i}>
                <b>{r.role === "user" ? data.senior.name : "Assistent"}</b>
                {r.body}
              </div>
            ))}
            <button className="knop" onClick={() => setGeopend(null)}>
              Sluiten
            </button>
          </div>
        )}
      </div>
    </>
  );
}

/* ------------------------------- Gegevens --------------------------------- */

function TabGegevens({
  id,
  data,
  herlaad,
  melden,
}: {
  id: string;
  data: Dossier;
  herlaad: () => void;
  melden: (m: string) => void;
}) {
  const [naam, setNaam] = useState(data.senior.name);
  const [over, setOver] = useState(data.senior.about ?? "");
  const [schaal, setSchaal] = useState(data.senior.text_scale);

  async function bewaar(e: React.FormEvent) {
    e.preventDefault();
    await helper.patch(`/mensen/${id}`, { name: naam, about: over, text_scale: schaal });
    melden("Opgeslagen. De tekstgrootte verandert meteen op hun scherm.");
    herlaad();
  }

  return (
    <>
      <form className="blok" onSubmit={bewaar}>
        <h2>Gegevens</h2>
        <div className="veld">
          <label htmlFor="n">Naam</label>
          <input id="n" value={naam} onChange={(e) => setNaam(e.target.value)} />
        </div>
        <div className="veld">
          <label htmlFor="o">Wat is handig om te weten?</label>
          <textarea id="o" value={over} onChange={(e) => setOver(e.target.value)} />
          <span className="tip">De assistent houdt hier rekening mee.</span>
        </div>
        <div className="veld">
          <label htmlFor="s">Tekstgrootte op hun scherm</label>
          <select id="s" value={schaal} onChange={(e) => setSchaal(Number(e.target.value))}>
            <option value={1}>Gewoon</option>
            <option value={2}>Groot</option>
            <option value={3}>Extra groot</option>
            <option value={4}>Zo groot mogelijk</option>
          </select>
          <span className="tip">Ze kunnen dit thuis zelf ook veranderen.</span>
        </div>
        <button className="knop vol" type="submit">
          Opslaan
        </button>
      </form>

      <div className="blok">
        <h2>Wie helpen er mee?</h2>
        <ul className="lijst">
          {data.helpers.map((h) => (
            <li key={h.id}>
              <span className="groei">
                {h.full_name || h.email}
                <small>{h.role === "owner" ? "heeft deze persoon toegevoegd" : "helpt mee"}</small>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
