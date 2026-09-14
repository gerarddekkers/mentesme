import { randomInt } from "node:crypto";

/**
 * Koppelcodes die iemand van 85 foutloos moet kunnen overtypen: hoofdletters
 * zonder 0/O en 1/I/L, in twee blokjes van drie (ABC-DEF).
 */
const ALFABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function newPairCode(): string {
  let out = "";
  for (let i = 0; i < 6; i++) out += ALFABET[randomInt(ALFABET.length)];
  return `${out.slice(0, 3)}-${out.slice(3)}`;
}

/** Tolerante vergelijking: kleine letters, spaties en streepjes maken niet uit. */
export function normalizeCode(input: string): string {
  const clean = (input || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return clean.length === 6 ? `${clean.slice(0, 3)}-${clean.slice(3)}` : clean;
}
