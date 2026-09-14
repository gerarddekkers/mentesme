import type { Request, Response, NextFunction } from "express";
import { createHash, randomBytes } from "node:crypto";
import { query, exec } from "./db.js";

/**
 * Twee soorten toegang:
 *
 *  1. HELPER — het kleinkind/de mantelzorger. Auth volgens de mentesme-standaard:
 *     een opaque metro-token in de `metro-auth`-header (+ `metro-group`), dat we
 *     tegen de metro-backend valideren. Zelfde SEAM als het zorgdossier.
 *
 *  2. APPARAAT — de computer van oma/opa. Die logt niet in: het apparaat is één
 *     keer gekoppeld met een koppelcode en bewaart sindsdien een apparaat-token
 *     in de `hulp-device`-header. Zo hoeft er thuis nooit iemand in te loggen.
 */

export interface AuthedRequest extends Request {
  userId?: string;
  userGroup?: string;
  userEmail?: string;
  userName?: string;
  /** Gevuld bij apparaat-auth: om welke computer en welke senior het gaat. */
  deviceId?: string;
  seniorId?: string;
}

const METRO_BASE = (process.env.METRO_BASE_URL || "https://mijn.metro.mentes.me/rest").replace(/\/+$/, "");

interface MetroUser {
  id: string;
  email?: string;
  name?: string;
}

/**
 * Korte in-memory cache (token → gebruiker) zodat we de metro-backend niet bij
 * élke API-call bevragen. TTL bewust kort: bij uitloggen/verlopen valt het
 * token binnen een minuut alsnog terug op 401.
 */
const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { user: MetroUser; at: number }>();

function fullName(u: { firstName?: string; lastName?: string; email?: string }): string | undefined {
  const name = [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
  return name || u.email || undefined;
}

/** Valideer een metro-token (`GET {METRO_BASE}/user` met de `metro-auth`-header). */
export async function resolveUser(token: string, group?: string): Promise<MetroUser | null> {
  if (!token) return null;
  const hit = cache.get(token);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.user;
  try {
    const r = await fetch(`${METRO_BASE}/user`, {
      headers: {
        "metro-auth": token,
        ...(group ? { "metro-group": group } : {}),
      },
    });
    if (!r.ok) {
      cache.delete(token);
      return null;
    }
    const u = (await r.json()) as { id: number | string; email?: string; firstName?: string; lastName?: string };
    const user: MetroUser = { id: String(u.id), email: u.email ?? undefined, name: fullName(u) };
    cache.set(token, { user, at: Date.now() });
    return user;
  } catch {
    return null;
  }
}

/**
 * Magic-link (e-mailcode) inloggen — mentesme-standaard, passwordless. Metro
 * verstuurt een 6-cijferige code per e-mail en wisselt die om voor een token.
 */

/** Stap 1: vraag een inlogcode aan (`POST {METRO_BASE}/auth/magic-link`). */
export async function requestMagicCode(email: string): Promise<boolean> {
  try {
    const r = await fetch(`${METRO_BASE}/auth/magic-link`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim().toLowerCase(), language: "nl" }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

/** Stap 2: wissel de code om voor een token (`POST {METRO_BASE}/auth/magic-verify`). */
export async function verifyMagicCode(
  email: string,
  code: string
): Promise<{ token: string; group?: string; name?: string; email?: string } | null> {
  try {
    const r = await fetch(`${METRO_BASE}/auth/magic-verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim().toLowerCase(), code: code.trim() }),
    });
    if (!r.ok) return null;
    const u = (await r.json()) as {
      token?: string;
      email?: string;
      firstName?: string;
      lastName?: string;
      defaultGroupId?: number | string | null;
      groups?: Array<{ id: number | string }>;
    };
    if (!u?.token) return null;
    const group =
      u.defaultGroupId != null
        ? String(u.defaultGroupId)
        : Array.isArray(u.groups) && u.groups[0]?.id != null
          ? String(u.groups[0].id)
          : undefined;
    return { token: String(u.token), group, name: fullName(u), email: u.email ?? undefined };
  } catch {
    return null;
  }
}

/** Express-middleware: vereist een ingelogde helper. Zet req.userId. */
export async function requireHelper(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = (req.header("metro-auth") || "").trim();
  const group = req.header("metro-group") || undefined;
  const user = await resolveUser(token, group);
  if (!user) return res.status(401).json({ error: "niet ingelogd" });
  req.userId = user.id;
  req.userEmail = user.email;
  req.userName = user.name;
  req.userGroup = group;
  next();
}

/** Zorg dat er een helper-rij bestaat voor deze gebruiker (idempotent). */
export async function ensureHelper(req: AuthedRequest): Promise<{ name: string }> {
  const name = req.userName || req.userEmail || "Helper";
  await exec(
    `insert into helpers (id, full_name, email)
     values (?, ?, ?)
     on duplicate key update full_name = values(full_name), email = values(email)`,
    [req.userId, name, req.userEmail ?? null]
  );
  return { name };
}

/* ------------------------------ apparaat-auth ------------------------------ */

/** Een apparaat-token is een lang random geheim; we bewaren alleen de hash. */
export function newDeviceToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export interface DeviceIdentity {
  deviceId: string;
  seniorId: string;
  label: string;
  seniorName: string;
}

/** Zoek het apparaat bij een token (of null als het token onbekend is). */
export async function resolveDevice(token: string): Promise<DeviceIdentity | null> {
  if (!token) return null;
  const rows = await query<any>(
    `select d.id as deviceId, d.senior_id as seniorId, d.label, s.name as seniorName
     from devices d join seniors s on s.id = d.senior_id
     where d.token_hash = ? limit 1`,
    [hashToken(token)]
  );
  return rows[0] ?? null;
}

/**
 * Express-middleware: vereist een gekoppeld apparaat (`hulp-device`-header).
 * Werkt de "laatst gezien"-stempel bij zodat de helper ziet of de computer aan
 * staat.
 */
export async function requireDevice(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = (req.header("hulp-device") || "").trim();
  const device = await resolveDevice(token);
  if (!device) return res.status(401).json({ error: "apparaat niet gekoppeld" });
  req.deviceId = device.deviceId;
  req.seniorId = device.seniorId;
  await exec(`update devices set last_seen = current_timestamp where id = ?`, [device.deviceId]);
  next();
}
