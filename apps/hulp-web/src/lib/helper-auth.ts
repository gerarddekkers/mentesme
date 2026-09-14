/**
 * Inloggen van de helper: mentesme-standaard (metro-token in de `metro-auth`-
 * header). Precies hetzelfde als in het zorgdossier — passwordless met een
 * code per e-mail.
 */
import { config } from "./config";

const KEY = "hulp_token";
const GROUP = "hulp_group";

export function getToken(): string | null {
  return localStorage.getItem(KEY);
}
export function getGroup(): string | null {
  return localStorage.getItem(GROUP);
}
export function isHelperIngelogd(): boolean {
  return Boolean(getToken());
}

/** Stap 1: vraag een inlogcode aan per e-mail. */
export async function vraagCode(email: string): Promise<boolean> {
  const res = await fetch(`${config.apiUrl}/api/helper/login/request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  return res.ok;
}

/** Stap 2: wissel de e-mailcode om voor een sessie. */
export async function verstuurCode(email: string, code: string): Promise<boolean> {
  const res = await fetch(`${config.apiUrl}/api/helper/login/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, code }),
  });
  if (!res.ok) return false;
  const data = (await res.json()) as { token?: string; group?: string };
  if (!data?.token) return false;
  localStorage.setItem(KEY, data.token);
  if (data.group) localStorage.setItem(GROUP, data.group);
  return true;
}

export function uitloggen() {
  localStorage.removeItem(KEY);
  localStorage.removeItem(GROUP);
  window.location.href = "/login";
}
