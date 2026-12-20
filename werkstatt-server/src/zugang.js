// Zugangscodes für die volle KI (Max 20.12.2026: Code nach dem Kauf statt Konto).
// Ein Code trägt sein Ablaufdatum und eine Signatur (HMAC-SHA256 mit dem Secret ZUGANG_SECRET).
// So braucht der Worker keine Datenbank: Er prüft nur die Signatur und das Datum.
// Aufbau: 10 Byte = 2 Byte Ablauftag (Tage seit 1.1.2026) + 3 Byte Zufall + 5 Byte Signatur,
// geschrieben in Crockford-Base32 als XXXX-XXXX-XXXX-XXXX.
// Dieselbe Rechnung steht in ortsbuch/werkstatt/codes.html, dort werden Codes erzeugt.

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const START = Date.UTC(2026, 0, 1);
const TAG = 86_400_000;

function base32(bytes) {
  let bits = 0, wert = 0, aus = "";
  for (const b of bytes) {
    wert = (wert << 8) | b; bits += 8;
    while (bits >= 5) { aus += ALPHABET[(wert >>> (bits - 5)) & 31]; bits -= 5; }
  }
  return aus;
}

function ausBase32(text) {
  let bits = 0, wert = 0; const aus = [];
  for (const z of text) {
    const i = ALPHABET.indexOf(z);
    if (i < 0) return null;
    wert = ((wert << 5) | i) & 0xffff; bits += 5;
    if (bits >= 8) { aus.push((wert >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(aus);
}

async function signatur(secret, nutzlast) {
  const schluessel = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", schluessel, nutzlast)).slice(0, 5);
}

// Schreibfehler verzeihen: Kleinbuchstaben, O statt 0, I/L statt 1, Leer- und Bindestriche.
export function normalisieren(code) {
  return String(code || "").toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
}

export async function codePruefen(code, secret, jetzt = Date.now()) {
  if (!secret) return { ok: false, grund: "nicht_eingerichtet" };
  const roh = normalisieren(code);
  if (roh.length !== 16) return { ok: false, grund: "ungueltig" };
  const bytes = ausBase32(roh);
  if (!bytes || bytes.length !== 10) return { ok: false, grund: "ungueltig" };
  const erwartet = await signatur(secret, bytes.slice(0, 5));
  let gleich = 0;
  for (let i = 0; i < 5; i++) gleich |= erwartet[i] ^ bytes[5 + i];
  if (gleich !== 0) return { ok: false, grund: "ungueltig" };
  const bis = START + ((bytes[0] << 8) | bytes[1]) * TAG;
  if (jetzt > bis + TAG) return { ok: false, grund: "abgelaufen", bis: new Date(bis).toISOString().slice(0, 10) };
  return { ok: true, bis: new Date(bis).toISOString().slice(0, 10), schluessel: roh };
}

export async function codeErzeugen(secret, bisDatum) {
  const tage = Math.round((Date.parse(bisDatum) - START) / TAG);
  const nutzlast = new Uint8Array(5);
  nutzlast[0] = tage >> 8; nutzlast[1] = tage & 255;
  crypto.getRandomValues(nutzlast.subarray(2));
  const alles = new Uint8Array(10);
  alles.set(nutzlast); alles.set(await signatur(secret, nutzlast), 5);
  return base32(alles).match(/.{4}/g).join("-");
}
