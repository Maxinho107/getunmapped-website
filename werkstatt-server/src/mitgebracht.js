// Karten, die der Browser des Käufers für seine PDF-Datei mitbringt.
//
// Einige Landesserver (NRW, Hamburg, Bremen, Sachsen-Anhalt, Schleswig-Holstein) antworten Besuchern, aber keinen
// Rechenzentren (gemessen am 24.12.2026, siehe pruefung.js). Der Browser, der das PDF baut, bekommt diese Karten
// nicht. Deshalb lädt sie der Käufer wie beim Ansehen selbst und gibt sie seiner Bestellung für eine Stunde mit.
//
//   POST /mitgebracht/<Bestellung>/<md5 der Bildadresse>   Bild als Inhalt, nur für bezahlte Bestellungen
//   GET  /mitgebracht/<Bestellung>/<md5 der Bildadresse>   Bild für die Druckseite

import { ID_FORM } from "./kasse.js";
import { speicher } from "./speicher.js";

const MAX_BILD = 12_000_000;
const TEIL = 1_800_000; // eine Zeile des Speichers fasst höchstens 2 MB
const DAUER = 3600;

const nein = (status, text) => ({ status, text });
const teile = (pfad) => {
  const [, , id, bild, mehr] = pfad.split("/");
  return ID_FORM.test(id || "") && /^[a-f0-9]{32}$/.test(bild || "") && mehr === undefined ? `mit:${id}:${bild}` : null;
};
const bildTyp = (b) => b[0] === 0xff && b[1] === 0xd8 ? "image/jpeg" : b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 ? "image/png" : null;

export async function mitbringen(pfad, request, env) {
  const k = teile(pfad);
  if (!k || !env.BESTELLUNGEN) return nein(400, "Bild ungültig.");
  if (+request.headers.get("Content-Length") > MAX_BILD) return nein(413, "Das Bild ist zu groß.");
  const roh = await env.BESTELLUNGEN.get("b:" + pfad.split("/")[2]);
  if (!roh || JSON.parse(roh).status !== "bezahlt") return nein(403, "Zu dieser Bestellung gibt es noch keine Zahlung.");
  const bild = await request.arrayBuffer();
  if (bild.byteLength > MAX_BILD) return nein(413, "Das Bild ist zu groß.");
  if (!bildTyp(new Uint8Array(bild))) return nein(400, "Bild ungültig.");
  const s = speicher(env), n = Math.ceil(bild.byteLength / TEIL);
  await Promise.all(Array.from({ length: n }, (_, i) => s.merken(`${k}:${i}`, bild.slice(i * TEIL, (i + 1) * TEIL), DAUER)));
  await s.merken(k, String(n), DAUER);
  return { status: 200, text: "{}" };
}

export async function mitgebracht(pfad, env) {
  const k = teile(pfad), s = speicher(env), n = k ? +(await s.lesen(k)) : 0;
  if (!n) return nein(404, "Bild nicht gefunden.");
  const stuecke = await Promise.all(Array.from({ length: n }, (_, i) => s.lesen(`${k}:${i}`, true)));
  if (stuecke.some((x) => !x)) return nein(404, "Bild nicht gefunden.");
  return { status: 200, bild: new Blob(stuecke), typ: bildTyp(new Uint8Array(stuecke[0])) };
}
