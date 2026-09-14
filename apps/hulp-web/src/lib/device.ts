/**
 * De computer van oma en opa logt niet in. Hij is één keer gekoppeld met een
 * koppelcode en bewaart sindsdien een apparaat-token. Dat token gaat mee als
 * `hulp-device`-header.
 */
const KEY = "hulp_apparaat";
const NAAM = "hulp_naam";

export function getApparaatToken(): string | null {
  return localStorage.getItem(KEY);
}
export function isGekoppeld(): boolean {
  return Boolean(getApparaatToken());
}
export function bewaarApparaat(token: string, naam?: string) {
  localStorage.setItem(KEY, token);
  if (naam) localStorage.setItem(NAAM, naam);
}
export function getNaam(): string {
  return localStorage.getItem(NAAM) || "";
}
export function ontkoppel() {
  localStorage.removeItem(KEY);
  localStorage.removeItem(NAAM);
  window.location.href = "/koppelen";
}
