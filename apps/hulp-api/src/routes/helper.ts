import type { Response } from "express";
import { asyncRouter } from "../lib/router.js";
import { randomUUID } from "node:crypto";
import { query, exec, tx } from "../lib/db.js";
import {
  requireHelper,
  ensureHelper,
  requestMagicCode,
  verifyMagicCode,
  type AuthedRequest,
} from "../lib/auth.js";
import { isHelperOf } from "../lib/access.js";
import { newPairCode } from "../lib/codes.js";
import { hub } from "../realtime.js";

export const helperApi = asyncRouter();

/* ---- Inloggen: magic-link / e-mailcode (publiek — vóór requireHelper) ---- */
// Proxy naar metro zodat de metro-URL server-side blijft (geen browser-CORS).
helperApi.post("/login/request", async (req, res) => {
  const { email } = req.body ?? {};
  if (!email?.trim()) return res.status(400).json({ error: "e-mailadres verplicht" });
  const ok = await requestMagicCode(email);
  if (!ok) return res.status(400).json({ error: "kon geen code versturen" });
  res.json({ ok: true });
});

helperApi.post("/login/verify", async (req, res) => {
  const { email, code } = req.body ?? {};
  if (!email?.trim() || !code?.trim())
    return res.status(400).json({ error: "e-mail en code verplicht" });
  const result = await verifyMagicCode(email, code);
  if (!result) return res.status(401).json({ error: "ongeldige of verlopen code" });
  res.json(result);
});

// Alles hieronder vereist een ingelogde helper met een bestaande helpers-rij.
helperApi.use(requireHelper);
helperApi.use(async (req: AuthedRequest, _res, next) => {
  try {
    await ensureHelper(req);
    next();
  } catch (e) {
    next(e);
  }
});

/** Hoort deze helper bij deze senior? Zo niet: 403 en false. */
async function guard(req: AuthedRequest, res: Response, seniorId: string): Promise<boolean> {
  if (await isHelperOf(seniorId, req.userId!)) return true;
  res.status(403).json({ error: "geen toegang" });
  return false;
}

helperApi.get("/me", async (req: AuthedRequest, res) => {
  const { name } = await ensureHelper(req);
  res.json({ id: req.userId, name, email: req.userEmail });
});

/* ------------------------------- mijn mensen ------------------------------ */

helperApi.get("/mensen", async (req: AuthedRequest, res) => {
  const rows = await query<any>(
    `select s.id, s.name, s.about, s.photo, s.text_scale,
            (select count(*) from help_requests h
              where h.senior_id = s.id and h.status = 'open')            as open_hulp,
            (select max(d.last_seen) from devices d where d.senior_id = s.id) as laatst_gezien,
            (select count(*) from devices d where d.senior_id = s.id)    as apparaten
     from seniors s join senior_helpers sh on sh.senior_id = s.id
     where sh.helper_id = ? order by s.name`,
    [req.userId]
  );
  res.json(
    rows.map((r) => ({
      ...r,
      open_hulp: Number(r.open_hulp),
      apparaten: Number(r.apparaten),
      computer_aan: hub.seniorOnline(String(r.id)),
    }))
  );
});

helperApi.post("/mensen", async (req: AuthedRequest, res) => {
  const { name, about } = req.body ?? {};
  if (!name?.trim()) return res.status(400).json({ error: "naam verplicht" });
  const id = randomUUID();
  await tx(async (conn) => {
    await conn.execute(`insert into seniors (id, name, about, created_by) values (?, ?, ?, ?)`, [
      id,
      name.trim(),
      about?.trim() || null,
      req.userId!,
    ]);
    await conn.execute(`insert into senior_helpers (senior_id, helper_id, role) values (?, ?, 'owner')`, [
      id,
      req.userId!,
    ]);
    // Standaard staat de assistent aan: dat is de reden dat je dit opzet.
    await conn.execute(`insert into ai_settings (senior_id, updated_by) values (?, ?)`, [id, req.userId!]);
  });
  res.json({ id });
});

helperApi.get("/mensen/:id", async (req: AuthedRequest, res) => {
  const seniorId = req.params.id;
  if (!(await guard(req, res, seniorId))) return;

  const [senior] = await query<any>(
    `select id, name, about, photo, text_scale from seniors where id = ?`,
    [seniorId]
  );
  if (!senior) return res.status(404).json({ error: "niet gevonden" });

  const devices = await query<any>(
    `select id, label, remote_tool, remote_id, last_seen, created_at
     from devices where senior_id = ? order by created_at`,
    [seniorId]
  );
  const codes = await query<any>(
    `select code, label, expires_at from pair_codes
     where senior_id = ? and used_at is null and expires_at > current_timestamp
     order by expires_at desc`,
    [seniorId]
  );
  const helpers = await query<any>(
    `select h.id, h.full_name, h.email, sh.role
     from senior_helpers sh join helpers h on h.id = sh.helper_id
     where sh.senior_id = ? order by sh.role, h.full_name`,
    [seniorId]
  );
  const hulpvragen = await query<any>(
    `select id, note, status, claimed_by, created_at, closed_at
     from help_requests where senior_id = ? order by created_at desc limit 20`,
    [seniorId]
  );
  const berichten = await query<any>(
    `select id, from_role, body, seen_at, created_at
     from messages where senior_id = ? order by created_at desc limit 30`,
    [seniorId]
  );
  const [ai] = await query<any>(
    `select enabled, persona, instructions, share_with_helper, daily_limit
     from ai_settings where senior_id = ?`,
    [seniorId]
  );

  res.json({
    senior,
    devices,
    codes,
    helpers,
    hulpvragen,
    berichten: berichten.reverse(),
    ai: ai ?? {
      enabled: 1,
      persona: "Rustige computerhulp",
      instructions: null,
      share_with_helper: 1,
      daily_limit: 40,
    },
    computer_aan: hub.seniorOnline(seniorId),
  });
});

helperApi.patch("/mensen/:id", async (req: AuthedRequest, res) => {
  const seniorId = req.params.id;
  if (!(await guard(req, res, seniorId))) return;
  const { name, about, text_scale } = req.body ?? {};
  await exec(
    `update seniors set name = coalesce(?, name), about = coalesce(?, about),
            text_scale = coalesce(?, text_scale) where id = ?`,
    [name?.trim() || null, about ?? null, text_scale ?? null, seniorId]
  );
  if (text_scale) hub.to(seniorId, { t: "instelling", text_scale: Number(text_scale) }, "senior");
  res.json({ ok: true });
});

/* ------------------------- koppelen van de computer ----------------------- */

/**
 * Een koppelcode is hoe je "inlogt op hun computer": jij maakt de code aan, zij
 * typen hem één keer over op hun eigen computer. Daarna hoeft daar nooit meer
 * iemand in te loggen.
 */
helperApi.post("/mensen/:id/koppelcode", async (req: AuthedRequest, res) => {
  const seniorId = req.params.id;
  if (!(await guard(req, res, seniorId))) return;
  const label = (req.body?.label || "Computer").toString().trim().slice(0, 120) || "Computer";
  const code = newPairCode();
  const minuten = 60;
  await exec(
    `insert into pair_codes (code, senior_id, label, created_by, expires_at)
     values (?, ?, ?, ?, date_add(current_timestamp, interval ? minute))`,
    [code, seniorId, label, req.userId!, minuten]
  );
  res.json({ code, label, geldig_minuten: minuten });
});

helperApi.patch("/mensen/:id/apparaten/:deviceId", async (req: AuthedRequest, res) => {
  const seniorId = req.params.id;
  if (!(await guard(req, res, seniorId))) return;
  const { label, remote_tool, remote_id } = req.body ?? {};
  const tools = ["geen", "rustdesk", "anydesk", "teamviewer"];
  if (remote_tool && !tools.includes(remote_tool))
    return res.status(400).json({ error: "onbekend hulpprogramma" });
  await exec(
    `update devices set label = coalesce(?, label), remote_tool = coalesce(?, remote_tool),
            remote_id = ? where id = ? and senior_id = ?`,
    [label?.trim() || null, remote_tool ?? null, remote_id?.trim() || null, req.params.deviceId, seniorId]
  );
  res.json({ ok: true });
});

helperApi.delete("/mensen/:id/apparaten/:deviceId", async (req: AuthedRequest, res) => {
  const seniorId = req.params.id;
  if (!(await guard(req, res, seniorId))) return;
  await exec(`delete from devices where id = ? and senior_id = ?`, [req.params.deviceId, seniorId]);
  res.json({ ok: true });
});

/* ------------------------------- hulpvragen ------------------------------- */

helperApi.post("/mensen/:id/hulpvragen/:hulpId/oppakken", async (req: AuthedRequest, res) => {
  const seniorId = req.params.id;
  if (!(await guard(req, res, seniorId))) return;
  const { name } = await ensureHelper(req);
  await exec(
    `update help_requests set status = 'opgepakt', claimed_by = ?
     where id = ? and senior_id = ? and status = 'open'`,
    [req.userId!, req.params.hulpId, seniorId]
  );
  // Oma ziet meteen: "Lisa heeft het gezien en komt eraan."
  hub.to(seniorId, { t: "opgepakt", door: name }, "senior");
  hub.to(seniorId, { t: "hulpvraag-bij", seniorId }, "helper");
  res.json({ ok: true });
});

helperApi.post("/mensen/:id/hulpvragen/:hulpId/klaar", async (req: AuthedRequest, res) => {
  const seniorId = req.params.id;
  if (!(await guard(req, res, seniorId))) return;
  await exec(
    `update help_requests set status = 'klaar', closed_at = current_timestamp
     where id = ? and senior_id = ?`,
    [req.params.hulpId, seniorId]
  );
  hub.to(seniorId, { t: "hulpvraag-bij", seniorId });
  res.json({ ok: true });
});

/* -------------------------------- berichten ------------------------------- */

helperApi.post("/mensen/:id/bericht", async (req: AuthedRequest, res) => {
  const seniorId = req.params.id;
  if (!(await guard(req, res, seniorId))) return;
  const body = (req.body?.body || "").toString().trim();
  if (!body) return res.status(400).json({ error: "bericht is leeg" });
  const { name } = await ensureHelper(req);
  const id = randomUUID();
  await exec(
    `insert into messages (id, senior_id, from_role, helper_id, body) values (?, ?, 'helper', ?, ?)`,
    [id, seniorId, req.userId!, body]
  );
  // Verschijnt groot op het scherm thuis.
  hub.to(seniorId, { t: "bericht", id, van: name, body, rol: "helper" });
  res.json({ id });
});

/* ------------------------------- meekijken -------------------------------- */

/** Start van een meekijk-sessie. We leggen vast wie wanneer meekeek (AVG). */
helperApi.post("/mensen/:id/meekijken/start", async (req: AuthedRequest, res) => {
  const seniorId = req.params.id;
  if (!(await guard(req, res, seniorId))) return;
  const id = randomUUID();
  await exec(`insert into watch_sessions (id, senior_id, helper_id) values (?, ?, ?)`, [
    id,
    seniorId,
    req.userId!,
  ]);
  res.json({ id });
});

helperApi.post("/mensen/:id/meekijken/:sessieId/stop", async (req: AuthedRequest, res) => {
  const seniorId = req.params.id;
  if (!(await guard(req, res, seniorId))) return;
  await exec(
    `update watch_sessions set ended_at = current_timestamp
     where id = ? and senior_id = ? and helper_id = ?`,
    [req.params.sessieId, seniorId, req.userId!]
  );
  res.json({ ok: true });
});

/* ---------------------------- AI-diensten beheren -------------------------- */

helperApi.put("/mensen/:id/ai", async (req: AuthedRequest, res) => {
  const seniorId = req.params.id;
  if (!(await guard(req, res, seniorId))) return;
  const { enabled, persona, instructions, share_with_helper, daily_limit } = req.body ?? {};
  await exec(
    `insert into ai_settings (senior_id, enabled, persona, instructions, share_with_helper, daily_limit, updated_by)
     values (?, ?, ?, ?, ?, ?, ?)
     on duplicate key update enabled = values(enabled), persona = values(persona),
       instructions = values(instructions), share_with_helper = values(share_with_helper),
       daily_limit = values(daily_limit), updated_by = values(updated_by)`,
    [
      seniorId,
      enabled ? 1 : 0,
      (persona || "Rustige computerhulp").toString().slice(0, 120),
      instructions?.toString().slice(0, 4000) || null,
      share_with_helper ? 1 : 0,
      Math.max(1, Math.min(500, Number(daily_limit) || 40)),
      req.userId!,
    ]
  );
  hub.to(seniorId, { t: "ai-instelling", enabled: enabled ? 1 : 0 }, "senior");
  res.json({ ok: true });
});

/** Gesprekken met de assistent — alleen als meelezen aan staat. */
helperApi.get("/mensen/:id/ai/gesprekken", async (req: AuthedRequest, res) => {
  const seniorId = req.params.id;
  if (!(await guard(req, res, seniorId))) return;
  const [ai] = await query<any>(`select share_with_helper from ai_settings where senior_id = ?`, [seniorId]);
  if (ai && !ai.share_with_helper) return res.json({ meelezen: false, gesprekken: [] });
  const gesprekken = await query<any>(
    `select t.id, t.title, t.updated_at,
            (select count(*) from ai_messages m where m.thread_id = t.id) as regels
     from ai_threads t where t.senior_id = ? order by t.updated_at desc limit 25`,
    [seniorId]
  );
  res.json({ meelezen: true, gesprekken });
});

helperApi.get("/mensen/:id/ai/gesprekken/:threadId", async (req: AuthedRequest, res) => {
  const seniorId = req.params.id;
  if (!(await guard(req, res, seniorId))) return;
  const [ai] = await query<any>(`select share_with_helper from ai_settings where senior_id = ?`, [seniorId]);
  if (ai && !ai.share_with_helper) return res.status(403).json({ error: "meelezen staat uit" });
  const [thread] = await query<any>(`select id, title from ai_threads where id = ? and senior_id = ?`, [
    req.params.threadId,
    seniorId,
  ]);
  if (!thread) return res.status(404).json({ error: "niet gevonden" });
  const regels = await query<any>(
    `select role, body, created_at from ai_messages where thread_id = ? order by created_at`,
    [thread.id]
  );
  res.json({ thread, regels });
});
