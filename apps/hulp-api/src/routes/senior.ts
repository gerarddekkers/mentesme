import { asyncRouter } from "../lib/router.js";
import { randomUUID } from "node:crypto";
import { query, exec, tx } from "../lib/db.js";
import { requireDevice, newDeviceToken, hashToken, type AuthedRequest } from "../lib/auth.js";
import { normalizeCode } from "../lib/codes.js";
import { aiConfigured, buildSystem, streamAnswer, titleFor, type AiTurn } from "../lib/ai.js";
import { hub } from "../realtime.js";

/**
 * De kant van oma en opa. Geen inloggen, geen wachtwoorden: de computer is één
 * keer gekoppeld en onthoudt een apparaat-token.
 */
export const seniorApi = asyncRouter();

/* --------------------------- koppelen (publiek) --------------------------- */

/**
 * Een koppelcode is kort en een uur geldig — prima om door de telefoon te geven,
 * maar dan mag niemand er duizenden per minuut kunnen proberen. Tien pogingen
 * per tien minuten per IP is ruim voor iemand die zich vertypt.
 */
const pogingen = new Map<string, { aantal: number; tot: number }>();

function magProberen(ip: string): boolean {
  const nu = Date.now();
  if (pogingen.size > 5000) {
    for (const [sleutel, rij] of pogingen) if (nu > rij.tot) pogingen.delete(sleutel);
  }
  const rij = pogingen.get(ip);
  if (!rij || nu > rij.tot) {
    pogingen.set(ip, { aantal: 1, tot: nu + 10 * 60_000 });
    return true;
  }
  rij.aantal += 1;
  return rij.aantal <= 10;
}

seniorApi.post("/koppelen", async (req, res) => {
  if (!magProberen(req.ip || "onbekend"))
    return res.status(429).json({ error: "te vaak geprobeerd — wacht even en vraag een nieuwe code" });

  const code = normalizeCode(req.body?.code || "");
  if (code.length !== 7) return res.status(400).json({ error: "vul de hele code in" });

  const [row] = await query<any>(
    `select code, senior_id, label from pair_codes
     where code = ? and used_at is null and expires_at > current_timestamp limit 1`,
    [code]
  );
  if (!row) return res.status(404).json({ error: "deze code klopt niet (meer)" });

  const token = newDeviceToken();
  const deviceId = randomUUID();
  const userAgent = (req.header("user-agent") || "").slice(0, 255);

  await tx(async (conn) => {
    await conn.execute(
      `insert into devices (id, senior_id, label, token_hash, user_agent, last_seen)
       values (?, ?, ?, ?, ?, current_timestamp)`,
      [deviceId, row.senior_id, row.label, hashToken(token), userAgent || null]
    );
    await conn.execute(
      `update pair_codes set used_at = current_timestamp, device_id = ? where code = ?`,
      [deviceId, code]
    );
  });

  const [senior] = await query<any>(`select name, text_scale from seniors where id = ?`, [row.senior_id]);
  hub.to(String(row.senior_id), { t: "apparaat-gekoppeld", label: row.label }, "helper");
  res.json({ token, senior: senior?.name ?? "", text_scale: senior?.text_scale ?? 2 });
});

/* --------------------- alles hierna: gekoppeld apparaat -------------------- */
seniorApi.use(requireDevice);

/** Alles wat het startscherm thuis nodig heeft, in één keer. */
seniorApi.get("/start", async (req: AuthedRequest, res) => {
  const seniorId = req.seniorId!;
  const [senior] = await query<any>(`select id, name, text_scale from seniors where id = ?`, [seniorId]);
  const helpers = await query<any>(
    `select h.full_name from senior_helpers sh join helpers h on h.id = sh.helper_id
     where sh.senior_id = ? order by sh.role`,
    [seniorId]
  );
  const [open] = await query<any>(
    `select id, status, created_at from help_requests
     where senior_id = ? and status in ('open','opgepakt') order by created_at desc limit 1`,
    [seniorId]
  );
  const berichten = await query<any>(
    `select id, from_role, body, seen_at, created_at from messages
     where senior_id = ? order by created_at desc limit 10`,
    [seniorId]
  );
  const [ai] = await query<any>(
    `select enabled, persona, share_with_helper from ai_settings where senior_id = ?`,
    [seniorId]
  );

  res.json({
    senior,
    helpers: helpers.map((h) => h.full_name).filter(Boolean),
    hulpvraag: open ?? null,
    berichten: berichten.reverse(),
    ai: {
      aan: Boolean(ai?.enabled ?? 1) && aiConfigured(),
      persona: ai?.persona ?? "Rustige computerhulp",
      meelezen: Boolean(ai?.share_with_helper ?? 1),
    },
    helper_online: hub.helpersOnline(seniorId) > 0,
  });
});

/** De grote knop: hulp vragen. */
seniorApi.post("/hulp", async (req: AuthedRequest, res) => {
  const seniorId = req.seniorId!;
  const note = (req.body?.note || "").toString().trim().slice(0, 500) || null;
  const [bestaand] = await query<any>(
    `select id from help_requests where senior_id = ? and status = 'open' limit 1`,
    [seniorId]
  );
  // Twee keer drukken maakt niet nog een tweede hulpvraag aan.
  if (bestaand) return res.json({ id: bestaand.id, herhaald: true });

  const id = randomUUID();
  await exec(
    `insert into help_requests (id, senior_id, device_id, note) values (?, ?, ?, ?)`,
    [id, seniorId, req.deviceId!, note]
  );
  const [senior] = await query<any>(`select name from seniors where id = ?`, [seniorId]);
  hub.to(seniorId, { t: "hulpvraag", id, seniorId, naam: senior?.name ?? "", note }, "helper");
  res.json({ id });
});

/** "Het is al gelukt" — de hulpvraag weer intrekken. */
seniorApi.post("/hulp/:id/klaar", async (req: AuthedRequest, res) => {
  await exec(
    `update help_requests set status = 'klaar', closed_at = current_timestamp
     where id = ? and senior_id = ?`,
    [req.params.id, req.seniorId!]
  );
  hub.to(req.seniorId!, { t: "hulpvraag-bij", seniorId: req.seniorId }, "helper");
  res.json({ ok: true });
});

/** Oma stuurt zelf een berichtje terug. */
seniorApi.post("/bericht", async (req: AuthedRequest, res) => {
  const body = (req.body?.body || "").toString().trim();
  if (!body) return res.status(400).json({ error: "bericht is leeg" });
  const id = randomUUID();
  await exec(`insert into messages (id, senior_id, from_role, body) values (?, ?, 'senior', ?)`, [
    id,
    req.seniorId!,
    body,
  ]);
  const [senior] = await query<any>(`select name from seniors where id = ?`, [req.seniorId!]);
  hub.to(req.seniorId!, { t: "bericht", id, van: senior?.name ?? "", body, rol: "senior" });
  res.json({ id });
});

seniorApi.post("/gezien", async (req: AuthedRequest, res) => {
  await exec(
    `update messages set seen_at = current_timestamp
     where senior_id = ? and from_role = 'helper' and seen_at is null`,
    [req.seniorId!]
  );
  res.json({ ok: true });
});

/** Tekstgrootte: oma mag dit zelf groter zetten en dat onthouden we. */
seniorApi.post("/tekstgrootte", async (req: AuthedRequest, res) => {
  const scale = Math.max(1, Math.min(4, Number(req.body?.text_scale) || 2));
  await exec(`update seniors set text_scale = ? where id = ?`, [scale, req.seniorId!]);
  res.json({ text_scale: scale });
});

/* ------------------------------- de assistent ------------------------------ */

/**
 * Vraag stellen aan de assistent. Het antwoord komt in stukjes terug (SSE), zodat
 * de tekst meteen begint te lopen in plaats van na tien seconden in één keer.
 */
seniorApi.post("/assistent/vraag", async (req: AuthedRequest, res) => {
  const seniorId = req.seniorId!;
  const vraag = (req.body?.vraag || "").toString().trim();
  if (!vraag) return res.status(400).json({ error: "geen vraag" });
  if (!aiConfigured()) return res.status(503).json({ error: "de assistent is nog niet ingesteld" });

  const [ai] = await query<any>(
    `select enabled, persona, instructions, daily_limit from ai_settings where senior_id = ?`,
    [seniorId]
  );
  if (ai && !ai.enabled) return res.status(403).json({ error: "de assistent staat uit" });

  // Dagelijkse limiet: beschermt tegen een vastgelopen knop of een hoge rekening.
  const limiet = Number(ai?.daily_limit ?? 40);
  const [vandaag] = await query<any>(
    `select count(*) as n from ai_messages m join ai_threads t on t.id = m.thread_id
     where t.senior_id = ? and m.role = 'user' and m.created_at >= current_date`,
    [seniorId]
  );
  if (Number(vandaag?.n ?? 0) >= limiet)
    return res.status(429).json({ error: "de assistent heeft vandaag genoeg vragen gehad" });

  const [senior] = await query<any>(`select name, about from seniors where id = ?`, [seniorId]);
  const helpers = await query<any>(
    `select h.full_name from senior_helpers sh join helpers h on h.id = sh.helper_id
     where sh.senior_id = ? order by sh.role`,
    [seniorId]
  );

  // Gesprek ophalen of beginnen.
  let threadId = (req.body?.gesprekId || "").toString();
  if (threadId) {
    const [t] = await query<any>(`select id from ai_threads where id = ? and senior_id = ?`, [
      threadId,
      seniorId,
    ]);
    if (!t) threadId = "";
  }
  if (!threadId) {
    threadId = randomUUID();
    await exec(`insert into ai_threads (id, senior_id, title) values (?, ?, ?)`, [
      threadId,
      seniorId,
      titleFor(vraag),
    ]);
  }

  const eerder = await query<any>(
    `select role, body from ai_messages where thread_id = ? order by created_at limit 30`,
    [threadId]
  );
  const history: AiTurn[] = [
    ...eerder.map((r) => ({ role: r.role as "user" | "assistant", content: String(r.body) })),
    { role: "user", content: vraag },
  ];

  await exec(`insert into ai_messages (id, thread_id, role, body) values (?, ?, 'user', ?)`, [
    randomUUID(),
    threadId,
    vraag,
  ]);

  const system = buildSystem({
    seniorName: senior?.name ?? "deze gebruiker",
    helperNames: helpers.map((h: any) => String(h.full_name || "").split(" ")[0]).filter(Boolean),
    persona: ai?.persona ?? "Rustige computerhulp",
    about: senior?.about,
    instructions: ai?.instructions,
  });

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  res.write(`event: gesprek\ndata: ${JSON.stringify({ gesprekId: threadId })}\n\n`);

  let antwoord = "";
  try {
    for await (const stukje of streamAnswer(system, history)) {
      antwoord += stukje;
      res.write(`data: ${JSON.stringify({ tekst: stukje })}\n\n`);
    }
  } catch (err) {
    console.error("assistent-fout", err instanceof Error ? err.message : err);
    res.write(
      `event: fout\ndata: ${JSON.stringify({
        tekst: "Sorry, ik kan er even niet bij. Probeer het zo nog eens, of vraag het aan de familie.",
      })}\n\n`
    );
  }

  if (antwoord.trim()) {
    await exec(`insert into ai_messages (id, thread_id, role, body) values (?, ?, 'assistant', ?)`, [
      randomUUID(),
      threadId,
      antwoord,
    ]);
    await exec(`update ai_threads set updated_at = current_timestamp where id = ?`, [threadId]);
  }
  res.write("event: klaar\ndata: {}\n\n");
  res.end();
});

/** Het gesprek van vandaag teruglezen (bijvoorbeeld na het herladen van de pagina). */
seniorApi.get("/assistent/gesprek/:id", async (req: AuthedRequest, res) => {
  const [thread] = await query<any>(`select id, title from ai_threads where id = ? and senior_id = ?`, [
    req.params.id,
    req.seniorId!,
  ]);
  if (!thread) return res.status(404).json({ error: "niet gevonden" });
  const regels = await query<any>(
    `select role, body, created_at from ai_messages where thread_id = ? order by created_at`,
    [thread.id]
  );
  res.json({ thread, regels });
});
