# Mentes Hulp uitproberen op je eigen netwerk

Twee computers: **jouw** computer draait de app en speelt voor helper, de
**tweede** computer (de MacBook van je zoon) speelt voor de computer van oma en
opa. Werkt op **Windows én macOS** — alle commando's hieronder zijn voor beide
gelijk.

> **Waarom https, en niet gewoon een ip-adres?**
> Schermdelen, de microfoon en meldingen laat een browser alleen toe op een
> *beveiligde* pagina: https, of `localhost` op de computer waar je zelf achter
> zit. Test je de tweede computer via `http://192.168.1.20:5174`, dan blijven
> precies die drie dingen uit — en dat is nou net wat je wilt zien. Daarom maken
> we één keer een eigen certificaat.

## Wat je nodig hebt

| | |
| --- | --- |
| Node 20 of nieuwer | `node -v` |
| Docker Desktop | alleen voor de database — heb je al een MySQL, dan kan die ook |
| Een Anthropic API-sleutel | voor de assistent; zonder sleutel werkt de rest gewoon |
| Beide computers op **hetzelfde wifi** | anders vinden ze elkaar niet |

## 1. Klaarzetten (één keer)

```bash
npm install
```

**Database** (Docker):

```bash
cd db/hulp
docker compose up -d
cd ../..
```

Draai je liever je eigen MySQL, maak dan een database `mentes_hulp` en laad
`db/hulp/0001_init.sql`.

**Instellingen.** Kopieer de voorbeelden:

```bash
cp apps/hulp-api/.env.example apps/hulp-api/.env
cp apps/hulp-web/.env.example apps/hulp-web/.env
```

Windows (PowerShell): `copy apps\hulp-api\.env.example apps\hulp-api\.env`

Zet in `apps/hulp-api/.env`:

```
DATABASE_URL=mysql://hulp:hulp@127.0.0.1:3307/mentes_hulp
DB_SSL_DISABLE=true
ANTHROPIC_API_KEY=sk-ant-...
```

In `apps/hulp-web/.env` laat je `VITE_API_URL` **leeg**. De app zoekt de server
dan op hetzelfde adres als waar de pagina vandaan komt — precies wat je wilt als
de tweede computer meedoet.

**Certificaat** (één keer, een jaar geldig):

```bash
npm run dev:cert
```

Het script laat meteen zien op welke adressen je de app kunt openen.

## 2. Starten

```bash
npm run dev:hulp
```

Je ziet nu twee servers: de app op poort **5174**, de backend op **4100**, allebei
op https en allebei bereikbaar op je netwerkadres.

> **Windows** vraagt de eerste keer of Node via de firewall mag — kies
> **Toestaan** voor *privénetwerken*. Zonder dat kan de tweede computer er niet bij.

## 3. Jouw kant: een persoon aanmaken

1. Open `https://localhost:5174` op je eigen computer.
2. Klik de waarschuwing over het certificaat weg (*Geavanceerd → toch doorgaan*).
   Die hoort erbij: het certificaat is van jezelf, niet van een uitgever.
3. Log in met je e-mailadres; je krijgt een code per e-mail (metro).
4. Maak een persoon aan, bijvoorbeeld *Oma Riet*, en klik op **Koppelcode**.
   Je krijgt iets als `KRP-7QD` — een uur geldig.

## 4. De tweede computer: koppelen

Op de MacBook van je zoon, op hetzelfde wifi:

1. Ga naar **`https://<jouw-ip>:5174/koppelen`** (het adres uit stap 1).
2. Klik de certificaatwaarschuwing weg.
3. **Doe dit ook één keer op `https://<jouw-ip>:4100/health`.** Dat is de
   backend, met hetzelfde certificaat; accepteert de browser die niet apart, dan
   blijft het scherm leeg en lijkt er niets te werken. Je hoort `{"ok":true,...}`
   te zien.
4. Typ de koppelcode over. Daarna staat het hulpscherm er — en blijft het staan:
   deze computer hoeft nooit meer in te loggen.

## 5. Wat je kunt uitproberen

| Op de tweede computer | Op jouw kant |
| --- | --- |
| **Ik heb hulp nodig** | de persoon springt bovenaan met een rode stip |
| | **Bericht sturen** → komt groot op hun scherm |
| **Laat mijn scherm zien**, of jij klopt aan | **Meekijken** → je ziet hun scherm |
| **Vraag het aan de computerhulp** | **Gesprekken** teruglezen (als dat aanstaat) |

Probeer ook de dingen die mis kunnen gaan: twee keer op de hulpknop drukken
(hoort één hulpvraag te blijven), de **Stoppen**-knop tijdens het meekijken, en
de computer even offline halen (hoort vanzelf terug te komen).

### Per besturingssysteem

- **macOS** vraagt bij de eerste keer schermdelen om toestemming voor de
  *browser*: **Systeeminstellingen → Privacy en beveiliging → Schermopname**.
  Zet daar het vinkje aan en **start de browser opnieuw** — zonder herstart
  blijft het beeld zwart. Dit is een eenmalige instelling van de Mac zelf, geen
  fout in de app.
- **Windows** heeft die stap niet; wel dus de firewallmelding hierboven.
- Gebruik voor het hulpscherm **Chrome of Edge**. Safari kan meekijken ook, maar
  kent geen spraakherkenning en kan de app niet als eigen venster installeren
  (⋮ → *Installeren*), en juist dat is thuis prettig.

## Als iets niet werkt

| Wat je ziet | Wat het is |
| --- | --- |
| Tweede computer krijgt de pagina niet | ander wifi, of de firewall (Windows) blokkeert Node |
| Pagina laadt, maar blijft leeg draaien | certificaat van **:4100** nog niet geaccepteerd — zie stap 4.3 |
| "Meekijken kan op dit adres niet" | je zit op `http://` in plaats van `https://` |
| Geen microfoonknop bij de assistent | zelfde oorzaak: geen https |
| Zwart beeld bij meekijken op een Mac | schermopname-toestemming, daarna browser herstarten |
| Beeld komt niet door, wel verbinding | streng netwerk — dan is een TURN-server nodig (zie `HULP.md`) |
| `Let op: DATABASE_URL ontbreekt` | `.env` niet aangemaakt of database niet gestart |

## Opruimen

```bash
cd db/hulp && docker compose down -v
```

Het certificaat staat in `.dev-cert/` en blijft buiten git.
