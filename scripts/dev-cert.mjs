/**
 * Maakt een certificaat voor het testen op je eigen netwerk (Windows én macOS).
 *
 * Waarom dit nodig is: de browser staat schermdelen, de microfoon en meldingen
 * alleen toe op een "beveiligde herkomst" — https of localhost. Test je vanaf
 * een tweede computer via http://192.168.x.x, dan werken die dingen niet, en
 * dat is precies wat we willen uitproberen. Met dit certificaat draait de
 * testopstelling op https en werkt alles zoals thuis.
 *
 *   node scripts/dev-cert.mjs
 *
 * Het certificaat is zelfondertekend: de browser waarschuwt één keer per
 * computer ("niet privé" / "niet veilig"). Doorklikken is hier veilig — het
 * gaat om je eigen netwerk. Zie TESTEN.md.
 */
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const wortel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const map = path.join(wortel, ".dev-cert");

/** Alle IPv4-adressen van dit apparaat op het lokale netwerk. */
export function lanAdressen() {
  const adressen = [];
  for (const kaarten of Object.values(networkInterfaces())) {
    for (const kaart of kaarten ?? []) {
      if (kaart.family === "IPv4" && !kaart.internal) adressen.push(kaart.address);
    }
  }
  return adressen;
}

function maak() {
  let selfsigned;
  try {
    selfsigned = require("selfsigned");
  } catch {
    console.error(
      "Het pakket 'selfsigned' ontbreekt. Draai eerst:  npm install\n" +
        "(het staat als devDependency in de hoofd-package.json)"
    );
    process.exit(1);
  }

  const ips = lanAdressen();
  // subjectAltName: zonder het IP erin weigert de browser het certificaat
  // ook ná doorklikken, en dan blijft schermdelen alsnog geblokkeerd.
  const namen = [
    { type: 2, value: "localhost" },
    { type: 7, ip: "127.0.0.1" },
    ...ips.map((ip) => ({ type: 7, ip })),
  ];

  const pem = selfsigned.generate([{ name: "commonName", value: "localhost" }], {
    days: 365,
    keySize: 2048,
    algorithm: "sha256",
    extensions: [
      { name: "basicConstraints", cA: true },
      { name: "subjectAltName", altNames: namen },
    ],
  });

  mkdirSync(map, { recursive: true });
  writeFileSync(path.join(map, "key.pem"), pem.private);
  writeFileSync(path.join(map, "cert.pem"), pem.cert);

  console.log("Certificaat gemaakt in .dev-cert/ (een jaar geldig).\n");
  console.log("Open op de computer die je test:");
  console.log("   https://localhost:5174/thuis        (deze computer)");
  for (const ip of ips) {
    console.log(`   https://${ip}:5174/thuis        (andere computer op hetzelfde wifi)`);
  }
  if (!ips.length) {
    console.log("   (geen netwerkadres gevonden — zit je wel op wifi of aan de kabel?)");
  }
  console.log("\nLet op: accepteer de waarschuwing eerst óók op https://<adres>:4100/health,");
  console.log("anders komt de verbinding met de server niet tot stand. Zie TESTEN.md.");
}

/** Certificaat + sleutel, of null als ze er nog niet zijn. */
export function certificaat() {
  const key = path.join(map, "key.pem");
  const cert = path.join(map, "cert.pem");
  if (!existsSync(key) || !existsSync(cert)) return null;
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

// Alleen uitvoeren als dit bestand zelf gestart wordt (niet bij importeren).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  maak();
}
