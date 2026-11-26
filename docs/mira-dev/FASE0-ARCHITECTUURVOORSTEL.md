# Mira Dev — Fase 0 (inventarisatie) + architectuurvoorstel

**Status:** VOORSTEL. Wacht op menselijke GO. Er is niets gebouwd en er is geen productieomgeving aangeraakt.
**Datum:** 2026-11-26
**Scope van de analyse:** alleen lezen. Ik heb geen externe endpoints aangeroepen.

> Dit document staat tijdelijk in de `mentesme`-repo (zorgdossier), omdat dat de enige repo met een
> werkbranch in deze sessie is. Na GO verhuist het naar een nieuwe repo `mira-dev` (zie §5).

---

## 1. Analyse van de huidige infrastructuur

### 1.1 Wat ik kon bekijken

| Bron | Toegang | Inhoud |
|---|---|---|
| `gerarddekkers/mentesme` | volledig | Zorgdossier (Teamwork): Vite/React SPA + Express API + MySQL, metro-auth |
| `gerarddekkers/leadhub` | alleen lezen (shallow) | Spring Boot (Java) + React 19/Vite, PostgreSQL, AWS Elastic Beanstalk eu-west-1 |
| `gerarddekkers/builder_backend`, `gerarddekkers/frontend` | alleen in de lijst | Niet geopend; namen en codezoektocht wijzen niet op Mira Dev |
| GitHub-codezoektocht (`ollama`, `qwen`, `orchestrator`, `mira`, `codex`, Continue `config.yaml`) | alle 4 repo's | **Geen treffers** voor Ollama, Qwen, Codex of Continue.dev |

### 1.2 Wat ik NIET heb gevonden (de gaten)

De gevraagde Mira Dev-componenten staan **niet** in een repo die deze sessie kan bereiken:

| Gevraagd onderdeel | Gevonden? | Waarschijnlijke plek |
|---|---|---|
| Mira Dev-orchestrator en agents | ❌ | lokale Mac of een Bitbucket-repo |
| Qwen/Ollama-integratie | ❌ | lokale Mac (Ollama draait daar standaard op `localhost:11434`) |
| Continue.dev-configuratie | ❌ | `~/.continue/config.yaml` op de Mac |
| Claude Code-integratie | ⚠️ alleen indirect | `~/.claude/projects/.../memory/` (genoemd in leadhub-docs) |
| Codex-integratie | ❌ | onbekend |
| `~/.mentesme/scripts/pre-deploy-checklist.sh` (Prove First-gate) | ⚠️ alleen als verwijzing | lokale Mac |
| `mira` (app) | ⚠️ alleen als naam | `CLAUDE.md` noemt "net als metro/mira": een metro-auth-app, vermoedelijk in Bitbucket |
| `metro`-backend | ⚠️ alleen als pad | `metro/source/backend/...` (Bitbucket; GitHub is een mirror, zie `leadhub/deploy.sh` → remotes `origin` + `github`) |

**Conclusie:** de Fase 0-inventarisatie is op deze punten **onvolledig**. Wil je dat ik dit afmaak, dan heb ik
een van deze twee dingen nodig:
1. De Mac koppelen (Remote Control), dan lees ik `~/.continue`, `~/.ollama`, `~/.mentesme` en `~/.claude` alleen-lezen; of
2. De Bitbucket-repo's (`metro`, `mira`, orchestrator) naar GitHub spiegelen, of de inhoud aanleveren.

Tot die tijd gaat het voorstel hieronder uit van "orchestrator onbekend" en maakt het de orchestrator **inplugbaar**
(§2.3). Zo bouwen we geen tweede orchestrator als blijkt dat er al een geschikte bestaat.

### 1.3 Wat er wel is, en herbruikbaar

**mentesme-standaard (bewezen patroon in zorgdossier en leadhub):**
- **Frontend:** Vite + React + TypeScript + Tailwind, met een PWA-manifest (`apps/web/public/manifest.webmanifest`).
- **Backend:** de zorgdossier-API gebruikt Node/Express/TS, leadhub gebruikt Spring Boot.
- **Auth:** metro-auth. Het token staat in de `metro-auth`-header (+ `metro-group`) en wordt gevalideerd tegen
  `GET {METRO_BASE}/user`, met een cache van 60 seconden. Er is passwordless magic-link-login
  (`/auth/magic-link`, `/auth/magic-verify`). Dit staat in `apps/api/src/lib/auth.ts` en is 1-op-1 herbruikbaar.
- **Hosting:** AWS eu-west-1. S3 + CloudFront voor statische bestanden, App Runner/ECS of Elastic Beanstalk voor backends,
  RDS voor de database.
- **CI:** Bitbucket Pipelines (`bitbucket-pipelines.yml`), met typecheck en build als groene gates.

**AI en kennis (leadhub):**
- Directe Anthropic-calls: `ai/service/Ai*Service.java`, hardcoded model, `ANTHROPIC_API_KEY` uit de env.
  Dit is een bewuste keuze (`feedback_leadhub_ai_direct`), maar **niet** provider-onafhankelijk.
- `AiCoachOrchestrator` in metro: een **coaching**-orchestrator (prompt-templates + kennis-DB), géén
  dev-orchestrator. Het patroon (YAML-promptsecties + kennis-DB) is bruikbaar als referentie.
- **`team_learnings`** (PostgreSQL, V16) met `POST/GET/DELETE /api/admin/learnings`: het bestaande
  "gedeelde team-geheugen" uit de Prove First-methode. `deploy.sh` schrijft er automatisch deploys naartoe.
- **`deploy_audit`** (V80): een append-only feed van gate-beslissingen en deploys.
- **Prove First-werkmethode** (`documents/prove-first-werkmethode.md`): 7 regels voor mens-AI-samenwerking.
  Die passen precies bij de goedkeuringsmomenten en de Learning Engine. Dit is **eigen IP** en de procesbasis.
- **HealthController:** health-checks, waaronder een Anthropic-ping en een check van de Learnings API.
- **Plaud:** REST-API voor productie, MCP alleen in Claude-sessies.

### 1.4 Security-bevindingen in de bestaande infrastructuur (belangrijk vóór hergebruik)

| # | Bevinding | Ernst | Bewijs |
|---|---|---|---|
| S1 | `/api/admin/learnings` heeft **geen authenticatie**: iedereen kan learnings lezen, toevoegen en **verwijderen** | **Hoog** | `TeamLearningController.java` (geen auth-check); `DeployAuditController.java:18` zegt letterlijk "geen auth" |
| S2 | Dit is een **prompt-injection- en geheugenvergiftigingsvector**: de Prove First-methode laat AI deze tabel "automatisch aan het begin van elke taak" lezen. Een aanvaller kan dus instructies in AI-sessies injecteren | **Hoog** | combinatie van S1 en `prove-first-werkmethode.md` regel 6 |
| S3 | Er is geen centrale auth-filter in leadhub (alleen `RateLimitFilter`). Andere `/api/admin/*`-routes (o.a. `AdminUserController`: Metro-gebruikers opzoeken en partners onboarden, `DatabaseController`) moeten worden **geverifieerd** | Hoog (te verifiëren) | `grep` vond geen `SecurityFilterChain`/interceptor; de autorisatie zit mogelijk alleen in de frontend of de infra |
| S4 | De frontend van het zorgdossier bewaart het metro-token in `localStorage` (gevoelig voor XSS) | Middel | `apps/web/src/lib/auth.ts` |
| S5 | De Anthropic-modelnamen staan hardcoded in services; een model-update vraagt een code-deploy | Laag (IP/lock-in) | `AiAdvisorService.java:29` |

Positief: geheimen in `application.yml` worden via env-placeholders (`${...}`) ingeladen, niet als letterlijke waarden.

**Advies:** los S1 t/m S3 op vóórdat Mira Dev `team_learnings` als kennisbron gebruikt. Ik heb dit niet aangepast:
het is productie en valt buiten Fase 0.

---

## 2. Voorgestelde architectuur

### 2.1 Overzicht

```
 iPad / iPhone / Mac (PWA)
        │  HTTPS (CloudFront)  — metro-auth magic-link + passkey/WebAuthn (2e factor)
        ▼
┌──────────────────────────────────────────────────────────────────────┐
│ [1] Mira Dev Web App  (React/TS/Vite PWA)                            │
│     chat · projecten · taken · agentstatus · goedkeuringen · diff    │
└───────────────┬──────────────────────────────────────────────────────┘
                │ REST + SSE (streaming)    — geen API-keys in de client
                ▼
┌──────────────────────────────────────────────────────────────────────┐
│ [2] API Gateway  (Node/Express/TS)   [10] Security & Audit Layer     │
│     authN (metro) · authZ per project · rate limit · audit-append    │
└───┬───────────────┬──────────────────┬───────────────────────────────┘
    │               │                  │
    ▼               ▼                  ▼
[6] Task & Job   [7] Project       [8] Knowledge & Learning Engine
    Mgmt (queue,     Memory            (kandidaat → review → gevalideerd)
    SQS/MySQL)       (MySQL)
    │
    ▼
┌──────────────────────────────────────────────────────────────────────┐
│ [3] Orchestration Engine   ← inplugbaar: eigen lichte engine, OF     │
│     adapter naar de bestaande Mira Dev-orchestrator (na Fase 0b)     │
│     plan → uitvoer → review → goedkeuring → resultaat                │
└───┬──────────────────────────────────────────────────────────────────┘
    ▼
[4] Model Router  (beleid: taaktype × gevoeligheid × kosten × beschikbaarheid)
    ▼
[5] Agent Adapter Layer  — één interface `AgentAdapter`
    ├── AnthropicApiAdapter     (Claude via API, EU-dataresidentie waar mogelijk)
    ├── ClaudeCodeAdapter       (Claude Code headless / Agent SDK in sandbox-runner)
    ├── OllamaAdapter           (Qwen e.a. op eigen hardware, ALLEEN via Tailscale)
    ├── OpenAICompatAdapter     (Codex / elke OpenAI-compatibele API)
    └── ContinueAdapter (optioneel, alleen config-export, geen runtime-afhankelijkheid)
    ▼
[9] Git & Repository Integration  — GitHub + Bitbucket via apps/tokens met minimale scope;
    agents werken alleen in geïsoleerde worktrees/containers en pushen alleen naar `mira/*`-branches
```

### 2.2 Componentcontracten (kern van het eigen IP)

```ts
// packages/core — provider-onafhankelijk
interface AgentAdapter {
  id: string;                         // "anthropic", "ollama:qwen2.5-coder", ...
  capabilities(): Capabilities;       // tools, contextlengte, kosten/1k tokens, lokaal ja/nee
  run(task: AgentTask, ctx: RunContext): AsyncIterable<AgentEvent>; // streaming
  cancel(runId: string): Promise<void>;
}

type AgentEvent =
  | { type: "token"; text: string }
  | { type: "tool_call"; name: string; input: unknown; risk: RiskLevel }
  | { type: "approval_required"; action: ProposedAction }
  | { type: "artifact"; kind: "diff" | "file" | "test_report"; ref: string }
  | { type: "usage"; inputTokens: number; outputTokens: number; costEur: number }
  | { type: "done"; status: "ok" | "failed" | "cancelled" };

interface ModelRouter {
  select(task: AgentTask, policy: RoutingPolicy): AdapterChoice; // + uitleg "waarom"
}
```

- **De router is regelgebaseerd** (YAML/DB-beleid) en dus uitlegbaar. Voorbeelden: geheime code en klant-/zorgdata →
  alleen lokaal (Ollama) of een EU-contract; architectuur/review → het sterkste model; triviale edits → het goedkoopste.
- **Vervangbaarheid:** een nieuwe provider is één adapterbestand, en niets in de app, router of geheugen hoeft te veranderen.

### 2.3 Orchestrator: hergebruik vóór nieuwbouw

De Orchestration Engine is een **interface** (`Orchestrator.start/resume/cancel`) met twee implementaties:
1. `ExternalOrchestratorBridge`: praat met de bestaande Mira Dev-orchestrator zodra Fase 0b die blootlegt.
2. `LiteOrchestrator`: een minimale eigen state machine (plan → execute → review → approve), alleen als
   (1) ontbreekt of ongeschikt is.

De keuze valt pas na Fase 0b (de Mac of Bitbucket inzien).

### 2.4 Achtergrondtaken die doorlopen als de iPad dicht is

- De taak leeft **server-side**: de jobstatus staat in MySQL, de queue in SQS en de workers draaien op ECS Fargate.
  Een eventlog per run (append-only) maakt **hervatbare SSE** mogelijk via `Last-Event-ID`: heropent de iPad, dan wordt
  de stream vanaf het laatste event opnieuw afgespeeld.
- Meldingen gaan via **Web Push** (iOS 16.4+ ondersteunt dit voor geïnstalleerde PWA's): "goedkeuring nodig" en
  "taak klaar".
- Lokale modellen (Ollama op de Mac of een GPU-box) bereikt een **worker** via Tailscale, nooit de browser.

---

## 3. Herbruikbare bestaande componenten

| Component | Bron | Gebruik in Mira Dev |
|---|---|---|
| metro-auth + magic-link (`resolveUser`, `requestMagicCode`, `verifyMagicCode`, `requireUser`) | `mentesme/apps/api/src/lib/auth.ts` | Gateway-authN, vrijwel 1-op-1 |
| Lidmaatschapscheck per resource (`isMember`/`canEdit`) | `mentesme/apps/api/src/lib/access.ts` | Projectrechten (owner/editor/viewer → owner/approver/operator/viewer) |
| Monorepo-opzet (npm workspaces, web+api, Dockerfile, Bitbucket-gates) | `mentesme` | Repo-skelet |
| PWA-manifest + Tailwind-opzet | `mentesme/apps/web` | Basis van de web-app |
| Append-only-principe ("bewijsstukken, alleen toevoegen") | zorgdossier `log_entries` | Audit trail |
| `team_learnings`-concept + categorieën | `leadhub` V16 | Seed en import voor de Learning Engine (**na** fix S1–S3) |
| `deploy_audit` + Prove First-gate | `leadhub` V80, `deploy.sh` | Audit-bron, gate-beslissingen |
| Prove First, 7 regels | `leadhub/documents` | Goedkeuringsflow en reviewbeleid |
| HealthController-patroon (provider-ping) | `leadhub` | Adapter-health in agentstatus |
| Bestaande orchestrator, Ollama, Continue-config | **onbekend (Fase 0b)** | Bridge of adapter |

## 4. Ontbrekende componenten

1. Agent Adapter Layer + Model Router (bestaan nergens).
2. Job-queue + workers + hervatbare streaming.
3. Sandbox-runner voor agents (container per taak, geen hostrechten, netwerk-allowlist).
4. Goedkeurings-engine (risicoclassificatie van acties en een UI om goed te keuren of af te wijzen).
5. Een geauthenticeerde, gelaagde Learning Engine met review-workflow (de huidige `team_learnings` is plat en open).
6. Kosten- en tokenadministratie per project, taak en provider.
7. Git-integratie met branch-beperking (`mira/*`) en PR-creatie.
8. Een centrale audit-log (append-only, hash-chain).
9. Tailscale-ontsluiting van Ollama en de lokale runners.
10. Prompt-injection-verdediging (zie §6).

## 5. Repositorystructuur (nieuwe repo `mira-dev`)

```
mira-dev/
├─ apps/
│  ├─ web/               Vite + React + TS PWA (cockpit)
│  ├─ gateway/           Express + TS: auth, authZ, REST, SSE, audit
│  └─ worker/            job-runner: orchestrator + adapters (ECS Fargate)
├─ packages/
│  ├─ core/              types, AgentAdapter, events, RiskLevel  ← eigen IP
│  ├─ router/            ModelRouter + policies (YAML)           ← eigen IP
│  ├─ orchestrator/      Orchestrator-interface, LiteOrchestrator, ExternalBridge
│  ├─ adapters/          anthropic/ claude-code/ ollama/ openai-compat/ continue-export/
│  ├─ memory/            project memory + learning engine        ← eigen IP
│  ├─ git/               GitHub/Bitbucket clients, worktree-beheer
│  └─ security/          policy engine, injection guards, audit hash-chain
├─ db/migrations/        MySQL (eu-west-1)
├─ infra/                IaC (CDK/Terraform): CloudFront, ECS, SQS, RDS, Secrets Manager
├─ docs/
│  ├─ adr/               architectuurbesluiten
│  ├─ IP-REGISTER.md     §8, per component bijgehouden
│  └─ THREAT-MODEL.md
├─ .vscode/              aanbevolen extensies, launch/debug-config, tasks
├─ CLAUDE.md             agentinstructies (zelf niet als kennisbron vertrouwd)
└─ bitbucket-pipelines.yml   (of GitHub Actions: kies na GO)
```

**VSCode-voorbereiding:** een `mira-dev.code-workspace` met `apps/*` en `packages/*` als roots, `launch.json`
voor gateway en worker (tsx), tasks voor `dev`/`typecheck`/`test`, en een dev-container met MySQL en een mock-adapter.
Lokaal draaien kan dan zonder echte API-keys.

## 6. Security-ontwerp

| Eis | Maatregel |
|---|---|
| Beveiligde login | metro magic-link + **verplichte passkey (WebAuthn)** als 2e factor voor Mira Dev (devtools zijn een hoger risico dan het zorgdossier). Sessie in een **httpOnly secure cookie**, niet in localStorage (lost S4-patroon op) |
| Geen API-keys in de frontend | Keys alleen in AWS Secrets Manager en alleen leesbaar door de worker-rol; de gateway ziet ze nooit |
| Ollama en terminals niet onbeveiligd | Ollama luistert alleen op het Tailscale-interface; ACL laat alleen worker-nodes toe (tag `tag:mira-worker`). Geen publieke poort. Geen "web-terminal" naar hosts: terminaloutput is **read-only streaming** uit de sandbox |
| Projectgebonden rechten | Tabel `project_members` (owner/approver/operator/viewer); elke route checkt dit, net als `access.ts`. Repo-tokens per project met minimale scope |
| Geïsoleerde agentprocessen | Eén container per taak (Fargate-task), read-only basis-image, tijdelijke worktree, egress-allowlist per adapter, CPU/tijd-limieten, geen AWS-credentials in de sandbox |
| Expliciete goedkeuring | `RiskLevel`: `read` → automatisch · `write-branch` → automatisch op `mira/*` · `push`/`PR`/`dependency-install`/`netwerk buiten allowlist`/`migratie` → **goedkeuring** · `deploy-prod`/`secret-wijziging`/`force-push` → **goedkeuring door 2e persoon of geblokkeerd** |
| Volledige audit trail | Append-only `audit_events` met hash-chain (elke rij bevat de hash van de vorige); export naar S3 met Object Lock. Logt wie, wat, welk model, welke prompt-hash, welke tool-call, welke goedkeuring |
| Geen automatische productie-deploys | De worker-rol heeft geen IAM-rechten op productie. Deploy gaat alleen via de bestaande Prove First-gate, na menselijke actie |
| Prompt injection | (a) Repo-inhoud, issues, webpagina's en learnings zijn **data**: ze worden gemarkeerd als untrusted en nooit als systeeminstructie geplaatst. (b) Tool-calls gaan altijd langs de policy-engine, ongeacht wat het model zegt. (c) Alleen **gevalideerde** learnings komen in prompts (§7 Fase 4). (d) Diff-review door een tweede, onafhankelijke agent + mens bij risicovolle wijzigingen. (e) Secrets-scanner op elke diff |
| AVG | Alles in eu-west-1. Zorgdossier-cliëntdata (BSN e.d.) wordt **nooit** naar Mira Dev of externe modellen gestuurd. Router-beleid: repo's met gevoelige data → alleen lokale modellen of een provider met EU-verwerking en DPA |

## 7. Gefaseerd implementatieplan

| Fase | Inhoud | Exitcriterium (Prove First: bewijs, niet "compileert") |
|---|---|---|
| **0b** | Mac en Bitbucket inzien: orchestrator, Ollama, Continue, `~/.mentesme`, `~/.claude`. Besluit: bridge of lite-orchestrator (ADR-001) | ADR-001 goedgekeurd |
| **0c** | Leadhub: auth op `/api/admin/*` (S1–S3) | `curl` zonder token → 401 op prod-test |
| **1** | Repo-skelet, `packages/core`-contracten, IP-register, threat model, VSCode-workspace | Typecheck groen; review-ADR's |
| **2a** | Gateway + login (metro + passkey) + projecten + audit-log | Inloggen op iPad, audit-rij zichtbaar |
| **2b** | Worker + queue + AnthropicAdapter + OllamaAdapter (via Tailscale) + router v1 | Dezelfde taak loopt via beide adapters; Ollama niet bereikbaar van buiten het tailnet (aantoonbaar) |
| **2c** | Chat + streaming + hervatten + taakhistorie + agentstatus | iPad dicht → taak loopt door → heropenen toont het volledige resultaat |
| **2d** | Goedkeuringen + Web Push + PWA-installatie | Push ontvangen, goedkeuren vanaf iPhone |
| **3** | Diff-viewer, branches, PR-review, testresultaten, kosten, reviewer-agent | Agent-PR met onafhankelijke review-agent op een testrepo |
| **4** | Learning Engine (zie hieronder) | Learning pas in prompt na menselijke validatie |

**Fase 4: kennislagen**

| Laag | Inhoud | Wie schrijft | Komt in prompts? |
|---|---|---|---|
| Operationeel geheugen | Run-context, tussenstappen | Agent | Alleen binnen dezelfde taak; verloopt |
| Projectkennis | Conventies, schema-quirks, ADR's per repo | Agent stelt voor → projectowner valideert | Ja, na validatie |
| Organisatiekennis | Prove First, security-beleid, portfoliokennis | Mens (beheerder) | Ja, read-only |
| Gevalideerde patronen | Geaccepteerde oplossingen, afgewezen oplossingen (met waarom), bugpatronen | Afgeleid uit PR-uitkomst + review → 2e validatie | Ja, als "voorbeeld", nooit als instructie |

Harde grenzen: kennis kan **nooit** zelf productiecode wijzigen, beveiligingsbeleid aanpassen of modelgewichten
trainen. Elke learning heeft bron, auteur, validator, versie en een intrekmogelijkheid. Bestaande `team_learnings`
worden geïmporteerd als **ongevalideerde kandidaten**.

## 8. IP- en licentieoverzicht

| Component | Type | Licentie | Leveranciersafhankelijkheid | Vervangbaar door |
|---|---|---|---|---|
| `packages/core`, `router`, `orchestrator`, `memory`, `security`, web-app, gateway, worker | **Eigen ontwikkeld** (MentesMe BV / Hekima, eigendom vast te leggen in een IP-overeenkomst tussen beide BV's) | Proprietary | — | — |
| Prove First-methode, routeringsbeleid, gevalideerde kennisbank | **Eigen IP / data** | Proprietary | — | — |
| React, Vite, Express, TypeScript, Tailwind, mysql2 | Extern OSS | MIT / Apache-2.0 | Laag | Gangbare alternatieven |
| Ollama | Extern OSS | MIT | Laag | llama.cpp, vLLM |
| Qwen-modellen | Extern, open weights | **Per model controleren** (veel Qwen 2.5-varianten Apache-2.0; sommige groottes een eigen Qwen-licentie) | Laag (lokaal) | Andere open-weight-modellen via dezelfde adapter |
| Claude API / Claude Code / Agent SDK | Extern commercieel | Anthropic Commercial Terms (output is van de klant; geen training op API-data volgens de standaardvoorwaarden: juridisch verifiëren) | Middel, afgeschermd door de adapter | Elke andere adapter |
| Codex / OpenAI API | Extern commercieel | OpenAI-voorwaarden | Middel, adapter | idem |
| Continue.dev | Extern OSS | Apache-2.0 | **Geen** (optioneel, alleen config-export) | Weglaten |
| Tailscale | Extern commercieel (client deels BSD-3) | Tailscale ToS | Middel | Headscale (OSS), WireGuard |
| AWS (ECS, SQS, RDS, CloudFront, Secrets Manager) | Extern commercieel | AWS-klantovereenkomst | Middel | Container + MySQL + queue zijn overdraagbaar |
| metro-auth | **Eigen** (MentesMe) | Proprietary | — | OIDC-adapter mogelijk |

Data-eigendom: prompts, outputs, auditlogs en learnings worden opgeslagen in de eigen AWS-account en zijn
eigendom van MentesMe/Hekima. Er wordt geen kennis in externe vector-SaaS opgeslagen.
**Actie:** het eigendom tussen MentesMe BV en Hekima Software BV schriftelijk vastleggen vóór Fase 1.

## 9. Voorstel voor de eerste werkende MVP (na GO)

**"Mira Dev MVP-1: één project, twee engines, goedkeuren vanaf de iPad"**

1. Login: metro magic-link + passkey; projectlijst uit `project_members`.
2. Een project koppelen aan één testrepo (níet zorgdossier of leadhub-productie).
3. Een chatopdracht → taak in de queue → worker in de sandbox.
4. Engine-keuze: `Automatisch` | `Claude` | `Lokaal (Qwen via Ollama)`. Bij Automatisch toont de router waarom.
5. Live streaming in de chat; de taak loopt door als de iPad dicht is; hervatten bij heropenen.
6. De agent mag alleen naar branch `mira/<taak-id>` schrijven. **Push en PR vereisen goedkeuring** (Web Push naar de iPhone).
7. Taakhistorie + agentstatus (actief/idle/fout, tokens, kosten in €).
8. Audit-log van alles; zichtbaar voor de owner.
9. Installeerbaar als PWA op iPad en iPhone.

Buiten MVP-1: diff-viewer (eenvoudige weergave wel), multi-agent-reviews, Learning Engine, Bitbucket.

**Geschatte omvang:** Fase 1 + 2a–2d ≈ 4–6 ontwikkelweken met AI-assistentie, afhankelijk van de uitkomst van Fase 0b.

---

## Benodigde besluiten voor GO

1. **Fase 0b:** mag ik de Mac (Remote Control) of de Bitbucket-repo's alleen-lezen inzien?
2. **Leadhub S1–S3:** apart en eerst oppakken (aanbevolen), of parkeren?
3. **Nieuwe repo `mira-dev`:** op GitHub of Bitbucket? En welke CI?
4. **Hosting van lokale modellen:** de Mac, een aparte GPU-machine, of beide?
5. **Tweede factor:** akkoord met verplichte passkey?
