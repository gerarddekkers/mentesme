import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Topbalk } from "./Topbalk";
import { vraagCode, verstuurCode } from "@/lib/helper-auth";

/**
 * Inloggen van de helper met een code per e-mail (mentesme-standaard,
 * passwordless). Oma en opa loggen nooit in — die kant werkt met een koppelcode.
 */
export default function Login() {
  const [stap, setStap] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState("");
  const navigeer = useNavigate();

  async function stuurCode(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setBezig(true);
    setFout("");
    try {
      if (await vraagCode(email)) setStap("code");
      else setFout("Kon geen code versturen. Klopt het e-mailadres?");
    } catch {
      setFout("Inloggen lukt even niet. Probeer het zo nog eens.");
    } finally {
      setBezig(false);
    }
  }

  async function controleer(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    setBezig(true);
    setFout("");
    try {
      if (await verstuurCode(email, code)) navigeer("/mensen", { replace: true });
      else setFout("Deze code klopt niet of is verlopen. Vraag een nieuwe aan.");
    } catch {
      setFout("Inloggen lukt even niet. Probeer het zo nog eens.");
    } finally {
      setBezig(false);
    }
  }

  return (
    <div className="app">
      <Topbalk toonUitloggen={false} />
      <div className="scherm" style={{ maxWidth: 440, margin: "0 auto" }}>
        <h1>Inloggen</h1>
        <p className="sub">
          Voor jou als helper. Je krijgt een code per e-mail — een wachtwoord heb je niet nodig.
        </p>

        {fout && (
          <div className="melding fout" role="alert">
            {fout}
          </div>
        )}

        {stap === "email" ? (
          <form onSubmit={stuurCode}>
            <div className="veld">
              <label htmlFor="email">E-mailadres</label>
              <input
                id="email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jij@voorbeeld.nl"
                autoFocus
              />
            </div>
            <button className="knop vol breed" type="submit" disabled={bezig}>
              {bezig ? "Bezig…" : "Stuur mij een code"}
            </button>
          </form>
        ) : (
          <form onSubmit={controleer}>
            <p className="sub">
              We hebben een code gestuurd naar <strong>{email}</strong>.
            </p>
            <div className="veld">
              <label htmlFor="code">Code uit de e-mail</label>
              <input
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="6 cijfers"
                autoFocus
              />
            </div>
            <button className="knop vol breed" type="submit" disabled={bezig}>
              {bezig ? "Bezig met inloggen…" : "Inloggen"}
            </button>
            <button
              className="knop breed"
              type="button"
              style={{ marginTop: 10 }}
              onClick={() => {
                setStap("email");
                setCode("");
                setFout("");
              }}
            >
              Ander e-mailadres
            </button>
          </form>
        )}

        <p className="sub" style={{ marginTop: 26 }}>
          Zit je achter de computer van oma of opa? Ga dan naar{" "}
          <a href="/koppelen" style={{ color: "var(--accent-inkt)" }}>
            koppelen
          </a>
          .
        </p>
      </div>
    </div>
  );
}
