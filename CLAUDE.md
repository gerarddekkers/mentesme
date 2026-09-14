# CLAUDE.md — zorgdossier

Context voor Claude Code (lokaal in VSCode én op het web). Lees dit eerst.

## Wat is dit

Digitaal cliëntdossier voor thuiszorg (**Teamwork**). Vervangt de papieren
formulieren: cliëntdossier + de SVB PGB-zorgovereenkomst. Doel: **simpel genoeg
voor zorgprofessionals die software eng vinden** — grote knoppen, auto-opslaan,
printen per onderwerp, tekenen met vinger/pencil.

Productie-URL (subdomein): **https://zorgdossier.mentes.me**

## Architectuur — mentesme-standaard (React SPA + losse backend)

Monorepo met npm workspaces. **Twee producten**, zelfde standaard:

```
apps/web        Vite + React + TypeScript (SPA)      → S3 + CloudFront
apps/api        Node + Express + TypeScript (REST)   → App Runner / ECS Fargate
apps/hulp-web   idem — de hulp-app (:5174)
apps/hulp-api   idem + websocket + AI-dienst (:4100)
db/             MySQL-migraties (zorgdossier) en db/hulp/ (hulp-app)
infra/          (optioneel) IaC voor AWS
```

De **hulp-app** (`hulp.mentes.me`) is een familie-helpdesk: oma en opa hebben een
gekoppelde computer zonder inlog, kunnen met één knop hulp vragen, hun scherm
laten zien (WebRTC, alleen na hun eigen "ja") en vragen stellen aan een assistent
die de helper instelt. Zie [`HULP.md`](HULP.md). Aparte database (`mentes_hulp`),
aparte deploy; de metro-auth-seam is dezelfde.

- **Database:** MySQL op AWS (RDS/Aurora), eu-west-1 (Ierland).
- **Auth:** mentesme-standaard — een token in de `metro-auth`-header (+ `metro-group`),
  gevalideerd tegen de metro-backend (mijn.metro.mentes.me), net als metro/mira.
  De SEAM zit in `apps/api/src/lib/auth.ts` (backend) en `apps/web/src/lib/auth.ts`
  (frontend): daar plug je de echte metro-login/validatie in.
- **Toegangscontrole:** op applicatieniveau (de backend checkt lidmaatschap per
  dossier). Bewust niet zo streng als MentalAId — geen database-RLS.

## Onderwerp toevoegen of wijzigen

Alles is **data-gedreven**. Eén onderwerp bijwerken = alleen
`apps/web/src/lib/sections.ts` aanpassen (velden, `signers`, `columns`, `kind`).
De juiste editor (`form` / `grid-med` / `grid-defec` / `table` / `log`) wordt
automatisch gekozen in `apps/web/src/pages/Section.tsx`.

## Datamodel (MySQL, kort)

- `clients` + `client_members` (multi-user toegang, rol owner/editor/viewer)
- `section_data` (JSON per onderwerp — auto-opslaan)
- `grid_cells` (aftekenlijst / defecatielijst)
- `log_entries` (rapportage / dubbele controle — onwisbaar, alleen toevoegen)
- `signatures` (handtekeningen als PNG data-URL)
- `profiles` (id = Cognito `sub`)

## Commando's

```bash
npm install            # alle workspaces
npm run dev            # web (5173) + api (4000) samen
npm run dev:web        # alleen frontend
npm run dev:api        # alleen backend
npm run build          # beide bouwen
npm run typecheck      # beide typechecken
```

## Setup

Zie [`README.md`](README.md) en [`DEPLOY.md`](DEPLOY.md). Env staat in
`apps/web/.env.example` en `apps/api/.env.example`. Migratie:
`db/migrations/0001_init.sql`.

## Werken aan de hulp-app

- De kant van oma/opa (`apps/hulp-web/src/pages/thuis/`) is het hele punt van de
  app: **grote knoppen, hooguit drie keuzes, nooit een kaal foutscherm** en alles
  schaalt mee met `--t` (tekstgrootte 1–4). Voeg daar geen menu's of instellingen toe.
- Meekijken start **altijd** met een expliciete "ja" op hun eigen scherm, met een
  zichtbare stopknop. Nooit stiekem starten.
- De AI-huisregels staan in `apps/hulp-api/src/lib/ai.ts` (`buildSystem`): geld,
  wachtwoorden en vreemde e-mails gaan altijd naar de familie, nooit naar een
  antwoord van het model.
- Express 4 vangt async-fouten niet; gebruik daarom `asyncRouter()` uit
  `apps/hulp-api/src/lib/router.ts` voor nieuwe routers.

## Belangrijk

- **AVG / medische data + BSN**: alles in EU (AWS Ierland). Geen cliëntdata in
  logs of externe diensten.
- Auto-opslaan gebruikt een debounce van ~600ms; nooit een handmatige
  opslaan-knop introduceren.
- Handtekeningen en logregels zijn bewijsstukken: niet overschrijven, alleen
  toevoegen / opnieuw tekenen.
- De frontend praat met de backend via `apps/web/src/lib/api.ts` (Bearer-token);
  editors slaan op via de API-routes in `apps/api/src/routes/api.ts`.
