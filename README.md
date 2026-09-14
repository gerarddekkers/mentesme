# mentes.me — monorepo

Twee apps in één repo:

| App | Wat | Docs |
| --- | --- | --- |
| **Zorgdossier** (`apps/web` + `apps/api`) | digitaal cliëntdossier voor thuiszorg | dit bestand |
| **Hulp** (`apps/hulp-web` + `apps/hulp-api`) | oma en opa helpen met hun computer: meekijken, berichtjes en een AI-assistent | [`HULP.md`](HULP.md) |

---

# Teamwork — Digitaal Cliëntdossier

Een eenvoudige cloud-app waarmee zorgprofessionals het cliëntdossier en de
zorgovereenkomst digitaal bijhouden — zonder papier. Gebouwd om **niet eng** te
zijn: grote knoppen, auto-opslaan, en printen per onderwerp.

## Wat kan het

- **Alle onderwerpen** uit het papieren dossier + de SVB-zorgovereenkomst, als
  overzichtelijke tegels.
- **Auto-opslaan** — geen opslaan-knop; alles gaat direct naar de cloud.
- **Aftekenen met één tik** (medicatie, defecatielijst) op naam van de medewerker.
- **Tekenen met vinger of Apple Pencil** op de wilsverklaringen en opdrachten.
- **Printen per onderwerp** en een **eindverslag als PDF** van het hele dossier.
- **Meerdere medewerkers per dossier** met toegangsrechten.
- Werkt op **telefoon, tablet/iPad en pc** (installeerbaar als PWA).

## Architectuur (mentesme-standaard)

Monorepo met npm workspaces — React-frontend + losse backend:

```
apps/web        Vite + React + TypeScript (SPA)
apps/api        Node + Express + TypeScript (REST API)
apps/hulp-web   idem, voor de hulp-app (zie HULP.md)
apps/hulp-api   idem, met websocket + AI-dienst
db/             MySQL-migraties
```

- **Database:** MySQL op AWS (RDS/Aurora), eu-west-1 (Ierland)
- **Inloggen:** mentesme-standaard — token via `metro-auth`-header, gevalideerd
  tegen de metro-backend (mijn.metro.mentes.me). De koppeling zit als "seam" in
  `apps/api/src/lib/auth.ts` en `apps/web/src/lib/auth.ts`.
- **Productie:** `apps/web` → S3 + CloudFront · `apps/api` → App Runner/ECS ·
  op **https://zorgdossier.mentes.me**. Zie [`DEPLOY.md`](DEPLOY.md).

## Lokaal draaien

1. **Installeren**

   ```bash
   npm install
   ```

2. **Env invullen** — kopieer de voorbeelden en vul ze in:

   ```bash
   cp apps/api/.env.example apps/api/.env
   cp apps/web/.env.example apps/web/.env
   ```

   - `apps/api/.env`: `DATABASE_URL` (MySQL), `METRO_BASE_URL`, `WEB_ORIGIN`.
   - `apps/web/.env`: `VITE_API_URL`, `VITE_METRO_BASE_URL`.

3. **Database** — draai de migratie tegen je MySQL:

   ```bash
   mysql --host=... --user=... -p zorgdossier < db/migrations/0001_init.sql
   ```

4. **Starten**

   ```bash
   npm run dev        # frontend op :5173, backend op :4000
   npm run dev:hulp   # de hulp-app: frontend op :5174, backend op :4100
   ```

   Zonder ingevulde env toont de app een setup-scherm.

## Structuur

```
apps/web/src/lib/sections.ts   Alle onderwerpen (velden, tekenaars, kolommen)
apps/web/src/components/         Editors: formulieren, rasters, log, handtekening
apps/web/src/pages/              Pagina's: login, clienten, dossier, sectie, verslag
apps/web/src/lib/{auth,api}.ts   metro-auth token + API-client
apps/api/src/routes/api.ts       REST-endpoints (met lidmaatschapscheck)
apps/api/src/lib/                db (mysql2), auth (metro-auth seam), access
db/migrations/                   MySQL-schema
```

## Volgende stappen (roadmap)

- **OCR**: bestaande papieren formulieren inscannen en velden voorinvullen.
- "Toegang beheren": een collega uitnodigen voor een dossier vanuit de app.
- Herinneringen (bijv. katheter vervangen).
