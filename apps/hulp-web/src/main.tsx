import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import "./styles.css";

import { isHelperIngelogd } from "./lib/helper-auth";
import { isGekoppeld } from "./lib/device";

import Login from "./pages/helper/Login";
import Mensen from "./pages/helper/Mensen";
import Persoon from "./pages/helper/Persoon";
import Meekijken from "./pages/helper/Meekijken";
import Koppelen from "./pages/thuis/Koppelen";
import Thuis from "./pages/thuis/Thuis";
import Assistent from "./pages/thuis/Assistent";

function AlleenHelper({ children }: { children: React.ReactNode }) {
  if (!isHelperIngelogd()) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

/** Thuis: niet gekoppeld? Dan eerst de koppelcode overtypen. */
function AlleenThuis({ children }: { children: React.ReactNode }) {
  if (!isGekoppeld()) return <Navigate to="/koppelen" replace />;
  return <>{children}</>;
}

/**
 * De computer thuis staat op /thuis en blijft daar; de helper gebruikt de rest.
 * Wie op de startpagina komt met een gekoppeld apparaat, gaat meteen naar thuis.
 */
function Start() {
  if (isGekoppeld()) return <Navigate to="/thuis" replace />;
  return <Navigate to={isHelperIngelogd() ? "/mensen" : "/login"} replace />;
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Start />} />
        <Route path="/login" element={<Login />} />
        <Route path="/mensen" element={<AlleenHelper><Mensen /></AlleenHelper>} />
        <Route path="/mensen/:id" element={<AlleenHelper><Persoon /></AlleenHelper>} />
        <Route path="/mensen/:id/meekijken" element={<AlleenHelper><Meekijken /></AlleenHelper>} />
        <Route path="/koppelen" element={<Koppelen />} />
        <Route path="/thuis" element={<AlleenThuis><Thuis /></AlleenThuis>} />
        <Route path="/thuis/assistent" element={<AlleenThuis><Assistent /></AlleenThuis>} />
        <Route path="*" element={<Start />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>
);
