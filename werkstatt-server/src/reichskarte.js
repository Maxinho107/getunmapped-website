// Ausschnitte aus der „Karte des Deutschen Reiches 1:100.000“ (gemeinfrei) von zwei Bibliotheken.
//
// Beide bieten ihre Scans über die offene Bildschnittstelle IIIF an und schneiden selbst zu. Welcher Ausschnitt zu
// einem Ort gehört, rechnet ortsbuch/werkstatt/recherche.js aus. Dieser Server holt das Bild ab und merkt es sich:
// So wird jeder Ausschnitt nur einmal abgerufen (Berkeley erlaubt 40 Anfragen je Minute), die Bibliotheken sehen
// keine IP-Adresse der Besucher, und auch die PDF-Erstellung bekommt die Karte.
import { UA } from "./recherche.js";
import { speicher } from "./speicher.js";

const QUELLEN = {
  B: { basis: "https://digicoll.lib.berkeley.edu/nanna/api/multimedia/image/v2/", bild: /^recid:(112508|105640)-[\w.-]+\.jpg$/ },
  R: { basis: "https://iiif.archive.org/image/iiif/2/", bild: /^rcin\.org\.pl\.[\w.-]+(%2F[\w.-]+)+\.jp2$/ },
};
const GROESSEN = { 640: "640,", 2400: "full" }; // Druck: volle Auflösung des Scans, das sind gut 1.000 Pixel
const HALTBAR = 365 * 24 * 3600;

// Aus /karte/reich/<Quelle>/<Bild>/<x,y,breite,höhe in Prozent>/<640|2400> wird die Adresse bei der Bibliothek
export function adresse(pfad) {
  const [, , , q, bild, region, px, mehr] = pfad.split("/");
  const quelle = QUELLEN[q], zahlen = (region || "").split(",");
  if (!quelle?.bild.test(bild) || !GROESSEN[px] || mehr !== undefined) return null;
  if (zahlen.length !== 4 || !zahlen.every((z) => /^\d{1,2}(\.\d{1,2})?$/.test(z)) || !zahlen.slice(2).every((z) => +z >= 2 && +z <= 45)) return null;
  return `${quelle.basis}${bild}/pct:${region}/${GROESSEN[px]}/0/default.jpg`;
}

async function abrufen(url) {
  for (let versuch = 1; ; versuch++) {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(45000) }).catch((e) => ({ status: e.message }));
    if (r.status === 200 && (r.headers.get("Content-Type") || "").startsWith("image/")) return r.arrayBuffer();
    await r.body?.cancel();
    if (versuch === 2 || r.status === 403 || r.status === 404) throw new Error("Bibliothek antwortet " + r.status);
    await new Promise((f) => setTimeout(f, 3000));
  }
}

export async function reichskarte(url, env) {
  const ziel = adresse(url.pathname);
  if (!ziel) return { status: 400, text: "Ungültiger Ausschnitt" };
  const k = "karte1:" + url.pathname.slice("/karte/".length), alt = await speicher(env).lesen(k, true);
  if (alt) return { status: 200, bild: alt };
  try {
    const bild = await abrufen(ziel);
    await speicher(env).merken(k, bild, HALTBAR);
    return { status: 200, bild };
  } catch (e) {
    console.warn("Reichskarte", k, e.message);
    return { status: 502, text: "Karte ist gerade nicht erreichbar: " + e.message };
  }
}
