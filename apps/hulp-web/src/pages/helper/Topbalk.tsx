import { Link } from "react-router-dom";
import { IcoonHart, IcoonUit } from "@/lib/icons";
import { isHelperIngelogd, uitloggen } from "@/lib/helper-auth";

/** De balk bovenaan bij de helper. Thuis heeft geen balk: daar is niets te kiezen. */
export function Topbalk({ toonUitloggen = true }: { toonUitloggen?: boolean }) {
  return (
    <header className="topbalk">
      <Link to="/mensen" className="merk" style={{ color: "inherit", textDecoration: "none" }}>
        <span className="teken">
          <IcoonHart size={17} />
        </span>
        <span>
          <b>Mentes Hulp</b>
          <small>voor oma en opa</small>
        </span>
      </Link>
      <div style={{ marginLeft: "auto" }} />
      {toonUitloggen && isHelperIngelogd() && (
        <button className="icoonknop" onClick={uitloggen} title="Uitloggen" aria-label="Uitloggen">
          <IcoonUit size={18} />
        </button>
      )}
    </header>
  );
}
