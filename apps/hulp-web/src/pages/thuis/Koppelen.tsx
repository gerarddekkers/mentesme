import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { config } from "@/lib/config";
import { bewaarApparaat, isGekoppeld } from "@/lib/device";

/**
 * Het enige scherm waar oma of opa ooit iets moet overtypen: de koppelcode die
 * jij ze door de telefoon geeft. Daarna onthoudt de computer het.
 */
export default function Koppelen() {
  const [code, setCode] = useState("");
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState("");
  const navigeer = useNavigate();

  useEffect(() => {
    document.documentElement.setAttribute("data-thuis", "");
    if (isGekoppeld()) navigeer("/thuis", { replace: true });
    return () => document.documentElement.removeAttribute("data-thuis");
  }, [navigeer]);

  async function koppel(e: React.FormEvent) {
    e.preventDefault();
    setBezig(true);
    setFout("");
    try {
      const res = await fetch(`${config.apiUrl}/api/thuis/koppelen`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.token) {
        setFout(data?.error || "Deze code werkt niet. Vraag om een nieuwe.");
        return;
      }
      bewaarApparaat(data.token, data.senior);
      navigeer("/thuis", { replace: true });
    } catch {
      setFout("Geen verbinding. Staat het internet aan?");
    } finally {
      setBezig(false);
    }
  }

  return (
    <div className="koppel">
      <h1>Even koppelen</h1>
      <p>
        Je krijgt een code van degene die je helpt. Typ hem hieronder over. Dit hoeft maar één keer.
      </p>
      <form onSubmit={koppel} style={{ marginTop: 28 }}>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="ABC-DEF"
          autoFocus
          aria-label="Koppelcode"
        />
        {fout && (
          <p style={{ color: "#c0392b", fontWeight: 700, fontSize: "1.1rem" }} role="alert">
            {fout}
          </p>
        )}
        <button
          className="thuis-klein vol"
          type="submit"
          disabled={bezig}
          style={{ marginTop: 22, fontSize: "1.3rem", padding: "18px 34px" }}
        >
          {bezig ? "Bezig…" : "Koppelen"}
        </button>
      </form>
    </div>
  );
}
