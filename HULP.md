# Mentes Hulp — oma en opa helpen met hun computer

Een tweede app in deze monorepo, naast het zorgdossier. Bedoeld voor één ding:
**jij helpt je (groot)ouders met de computer, ook als je er niet bent** — en de
AI-diensten die jij gebruikt, kunnen zij ook gebruiken.

Productie-URL (subdomein): **https://hulp.mentes.me**

## Twee kanten

| | Oma en opa (`/thuis`) | Jij als helper (`/mensen`) |
| --- | --- | --- |
| Inloggen | **nooit** — de computer is één keer gekoppeld | metro-auth, code per e-mail |
| Scherm | grote knoppen, hoog contrast, letters zelf groter te maken | compact overzicht op de telefoon |
| Kan | hulp vragen, scherm laten zien, iets vragen aan de assistent | zien wie online is, meekijken, berichtje sturen, de assistent instellen |

### De kant van oma en opa

- **“Ik heb hulp nodig”** — één grote rode knop. Jij krijgt meteen een melding
  (ook als browsermelding). Op hun scherm verschijnt: *“Lisa heeft je vraag
  gezien en komt eraan.”* Twee keer drukken maakt geen tweede hulpvraag aan.
- **“Laat mijn scherm zien”** — scherm delen zonder installatie. Jij klopt aan,
  zij klikken op **ja**; er verschijnt een rode balk met een **Stoppen**-knop die
  altijd zichtbaar blijft.
- **“Vraag het aan de computerhulp”** — de assistent. Grote tekst, je mag
  **praten in plaats van typen** (microfoonknop) en het antwoord kan **voorgelezen**
  worden. Komt er niets uit? Dan staat er een knop *“Ik snap het niet — vraag
  Lisa”* die alsnog een hulpvraag aanmaakt.
- **Berichten van jou** komen groot op hun scherm te staan.
- Geen menu's, geen instellingen die per ongeluk verkeerd kunnen: alleen de
  letters groter of kleiner.

### Jouw kant

- Overzicht van **je mensen**: staat de computer aan, wanneer waren ze voor het
  laatst online, en vraagt er iemand om hulp.
- **Koppelcode** maken voor een computer, apparaten beheren en weer ontkoppelen.
- **Meekijken** op hun scherm (na hun toestemming) en ondertussen een berichtje
  sturen.
- **De assistent instellen**: aan/uit, hoe hij heet op hun scherm, extra
  afspraken (“nooit iets laten installeren”), een dagelijkse limiet, en of jij de
  gesprekken mag teruglezen.

## Hoe “inloggen op hun computer” werkt

Jij maakt een **koppelcode** (bijvoorbeeld `KRP-7QD`, een uur geldig) en geeft die
door de telefoon. Zij typen hem één keer over op `hulp.mentes.me/koppelen`. De
computer bewaart daarna een apparaat-token (in de database staat alleen de
sha256-hash) en hoeft nooit meer in te loggen. Ontkoppelen kan jij, vanaf je
telefoon.

**Meekijken werkt zonder installatie; de muis overnemen niet.** Een webpagina mag
het scherm laten *zien*, maar mag geen toetsaanslagen of muisklikken op een
andere computer uitvoeren — dat staat de browser om goede redenen niet toe.
Daarom:

- **Meekijken + uitleggen** zit ingebouwd (WebRTC, beeld gaat rechtstreeks van
  computer naar computer; onze server ziet het niet en bewaart het niet).
- Wil je de muis écht overnemen, dan is daar een programma op hun computer voor
  nodig. Bij elk apparaat kun je daarom **RustDesk / AnyDesk / TeamViewer** en het
  bijbehorende nummer bewaren, zodat je het niet elke keer hoeft te zoeken.
  Wachtwoorden bewaren we bewust niet.

## De AI-diensten

De assistent draait op de Claude API, **server-side**: de sleutel staat alleen in
`apps/hulp-api` en komt nooit in de browser van oma of opa terecht.

Elk gesprek krijgt dezelfde huisregels mee (`apps/hulp-api/src/lib/ai.ts`):

- Nederlands, korte zinnen, één stap tegelijk, genummerd, geen jargon.
- Vertellen waar iets op het scherm staat, en daarna vragen of het gelukt is.
- **Nooit** vragen om wachtwoorden, pincodes, DigiD of bankgegevens.
- Gaat het over geld, een vreemde e-mail of telefoontje, iets installeren of een
  melding “uw computer is besmet”? → *niet klikken, niets betalen, eerst de
  familie bellen.*
- Geen medisch advies; bij spoed 112 of de huisarts.

Daarbovenop komt wat jij invult: de naam van de assistent, wat handig is om te
weten over deze persoon, en jullie eigen afspraken. Een **dagelijkse limiet**
(standaard 40 vragen) voorkomt verrassingen op de rekening.

## Lokaal draaien

> Wil je het met **twee computers** uitproberen (jij als helper, een andere
> computer als die van oma en opa), lees dan [`TESTEN.md`](TESTEN.md) — daar
> staat ook waarom dat over https moet, en wat Windows en macOS daarbij vragen.

```bash
npm install

cp apps/hulp-api/.env.example apps/hulp-api/.env
cp apps/hulp-web/.env.example apps/hulp-web/.env

mysql --host=... --user=... -p mentes_hulp < db/hulp/0001_init.sql

npm run dev:hulp     # frontend op :5174, backend op :4100
```

Het zorgdossier (`npm run dev`, poorten 5173/4000) kan er gewoon naast draaien.

### Env

`apps/hulp-api/.env`

| Variabele | Waarvoor |
| --- | --- |
| `DATABASE_URL` | MySQL (RDS/Aurora, eu-west-1) |
| `METRO_BASE_URL` | metro-backend waar de helper tegen inlogt |
| `ANTHROPIC_API_KEY` | de AI-dienst (blijft server-side) |
| `AI_MODEL` | standaard `claude-opus-5` |
| `WEB_ORIGIN` | toegestane frontend-origins (CORS) |

`apps/hulp-web/.env`

| Variabele | Waarvoor |
| --- | --- |
| `VITE_API_URL` | de backend |
| `VITE_WS_URL` | websocket (leeg = afgeleid van `VITE_API_URL`) |
| `VITE_STUN_URL` | STUN voor scherm delen |
| `VITE_TURN_URL` / `_USER` / `_PASS` | TURN, nodig achter een streng netwerk |

> **Over TURN:** thuis tegenover thuis werkt meestal met STUN alleen. Zit een van
> beide achter een strikte NAT of een zakelijk netwerk, dan komt het beeld niet
> door zonder TURN-server. Vul die dan in — de app hoeft er niet voor aangepast.

## De computer thuis klaarzetten

1. Maak een koppelcode aan en laat ze die overtypen op `hulp.mentes.me/koppelen`.
2. Zet `https://hulp.mentes.me/thuis` als **startpagina** van hun browser, en zet
   er een snelkoppeling van op het bureaublad (in Chrome/Edge: ⋮ → *Installeren* →
   dan start het als een eigen venster).
3. Klaar. Bij het aanzetten van de computer staat het hulpscherm er meteen.

## Deploy (AWS eu-west-1)

Zelfde patroon als het zorgdossier, zie [`DEPLOY.md`](DEPLOY.md):

```
apps/hulp-web  → S3 + CloudFront          → hulp.mentes.me
apps/hulp-api  → App Runner / ECS Fargate → api.hulp.mentes.me  (poort 4100)
Database       → RDS / Aurora MySQL, database `mentes_hulp`
```

Let op: de backend houdt **websocket-verbindingen** open. Zet sticky sessions /
websocket-ondersteuning aan (App Runner kan dit; achter een ALB: idle timeout
omhoog). Draait er meer dan één instantie, dan moeten die de aanwezigheid delen
(nu in-memory) — voor een familie is één instantie ruim voldoende.

```bash
# frontend
VITE_API_URL=https://api.hulp.mentes.me npm run build --workspace apps/hulp-web
aws s3 sync apps/hulp-web/dist s3://<bucket> --delete

# backend
docker build -f apps/hulp-api/Dockerfile -t mentes-hulp-api .
```

## Privacy

- Alles in de EU (AWS Ierland), net als het zorgdossier.
- Het schermbeeld gaat **rechtstreeks** tussen de twee computers en wordt nergens
  opgeslagen; alleen *wie wanneer heeft meegekeken* wordt vastgelegd
  (`watch_sessions`).
- Meekijken kan nooit stiekem: het start altijd met een expliciete “ja” op hun
  eigen scherm, en de rode balk met **Stoppen** blijft staan.
- Of jij de gesprekken met de assistent mag teruglezen is een knop — en op hun
  scherm staat altijd welke stand die heeft.
- Apparaat-tokens staan gehasht in de database; wachtwoorden voor
  afstandsbediening bewaren we niet.

## Wat er nog niet is

- Een tweede helper uitnodigen (broer, zus) kan nog niet vanuit de app — de
  tabel `senior_helpers` ondersteunt het al.
- Push-meldingen op de telefoon als de app dicht is (nu: browsermelding zolang
  het tabblad open staat).
- De muis overnemen zonder los programma (kan alleen met een eigen programma op
  hun computer).
