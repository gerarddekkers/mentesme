import { config } from "./config";
import { getToken, getGroup, uitloggen } from "./helper-auth";
import { getApparaatToken } from "./device";

/**
 * Twee ingangen naar dezelfde backend:
 *   helper — met het metro-token (mentesme-standaard)
 *   thuis  — met het apparaat-token van de computer van oma/opa
 */

async function verstuur(path: string, init: RequestInit, headers: Record<string, string>) {
  const res = await fetch(`${config.apiUrl}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...headers, ...(init.headers || {}) },
  });
  if (!res.ok) {
    let melding = `Verzoek mislukt (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) melding = data.error;
    } catch {
      /* geen json — houd de standaardmelding */
    }
    const fout = new Error(melding) as Error & { status: number };
    fout.status = res.status;
    throw fout;
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

function helperHeaders(): Record<string, string> {
  const token = getToken();
  const group = getGroup();
  return {
    ...(token ? { "metro-auth": token } : {}),
    ...(group ? { "metro-group": group } : {}),
  };
}

async function helperCall(path: string, init: RequestInit = {}) {
  try {
    return await verstuur(path, init, helperHeaders());
  } catch (err) {
    // Sessie verlopen → terug naar het inlogscherm.
    if ((err as { status?: number }).status === 401) uitloggen();
    throw err;
  }
}

export const helper = {
  get: (p: string) => helperCall(`/api/helper${p}`),
  post: (p: string, body?: unknown) =>
    helperCall(`/api/helper${p}`, { method: "POST", body: JSON.stringify(body ?? {}) }),
  put: (p: string, body: unknown) =>
    helperCall(`/api/helper${p}`, { method: "PUT", body: JSON.stringify(body) }),
  patch: (p: string, body: unknown) =>
    helperCall(`/api/helper${p}`, { method: "PATCH", body: JSON.stringify(body) }),
  del: (p: string) => helperCall(`/api/helper${p}`, { method: "DELETE" }),
};

function apparaatHeaders(): Record<string, string> {
  const token = getApparaatToken();
  return token ? { "hulp-device": token } : {};
}

export const thuis = {
  get: (p: string) => verstuur(`/api/thuis${p}`, {}, apparaatHeaders()),
  post: (p: string, body?: unknown) =>
    verstuur(`/api/thuis${p}`, { method: "POST", body: JSON.stringify(body ?? {}) }, apparaatHeaders()),
  /** Rauwe fetch — nodig voor het stukje-voor-stukje antwoord van de assistent. */
  stream: (p: string, body: unknown) =>
    fetch(`${config.apiUrl}/api/thuis${p}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...apparaatHeaders() },
      body: JSON.stringify(body),
    }),
};
