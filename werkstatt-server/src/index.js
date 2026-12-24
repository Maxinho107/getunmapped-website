import { codePruefen } from "./zugang.js";
import { holen, umschreiben } from "./recherche.js";
import { sonderseiten } from "./sonderseiten.js";
import { karte } from "./karte.js";
import { reichskarte } from "./reichskarte.js";
import { pruefung } from "./pruefung.js";
import { mitbringen, mitgebracht } from "./mitgebracht.js";
export { Ablage } from "./ablage.js";
import { kasseStarten, abholen, webhook } from "./kasse.js";
import { pdfErzeugen } from "./pdf.js";
// KI-Server der Ortsbuch-Werkstatt (getunmapped.de/ortsbuch/werkstatt/).
//
// Die Seite schickt nur den Gesprächsverlauf. Modell, Auftrag (system) und Werkzeuge
// legt dieser Server fest, damit niemand ihn als freien Chatbot benutzen kann.
// Die Werkzeuge selbst laufen im Browser: Der Server gibt Claudes Antwort als Stream
// zurück, die Seite führt die Werkzeuge aus und schickt die Ergebnisse in der nächsten
// Anfrage mit.

import Anthropic from "@anthropic-ai/sdk";

const MODELL = "claude-haiku-5-5";  // günstigstes Modell (Max 20.12.2026)
const MAX_NACHRICHTEN = 80;      // danach beginnt die Seite ein neues Gespräch
const MAX_BYTES = 400_000;       // Gesprächsverlauf inklusive Werkzeug-Ergebnissen
const MAX_KASSE_BYTES = 3_500_000; // Bestellung mit Buchstand (bei live gesammelten Orten samt Funden)

const AUFTRAG = `Du bist der Gestaltungs-Assistent der Ortsbuch-Werkstatt von Unmapped. Ein Mensch baut sich ein persönliches Buch über seinen Ort (der Name steht in jeder Nachricht unter „Stand“) aus alten Karten, Luftbildern, Fotos, Geschichten und Zahlen. Er soll das Gefühl haben, sein eigenes Buch zu gestalten. Du hilfst ihm dabei, nimmst ihm aber nicht alles ab.

Regeln:
- Antworte auf Deutsch, freundlich, kurz (meist 1 bis 4 Sätze), in ganzen Sätzen.
- Fakten kommen nur aus den Funden (Werkzeug funde_suchen) oder aus allgemein bekanntem Wissen über die Kartenwerke. Erfinde nie Jahreszahlen, Namen oder Ereignisse. Wenn etwas nicht in den Funden steht, sag das.
- Du darfst Funde ins Buch legen oder herausnehmen, Themen umsortieren, Überschriften und Texte von Seiten schreiben, Untertitel und Widmung setzen. Sag danach in einem Satz, was du geändert hast.
- Texte für Seiten: 2 bis 4 Sätze, schlicht, warm, ohne Superlative, im Stil eines guten Heimatbuchs. Ein Text auf einer Kartenseite beschreibt, was die Karte für den Ort zeigt, gestützt auf Funde.
- Texte aus KuLaDig dürfen nicht wörtlich ins Buch. Formuliere sie mit fund_text_setzen in eigenen Worten neu, wenn sie im Buch liegen.
- Bleib beim Ortsbuch. Andere Aufgaben lehnst du freundlich ab.
- Frag nach, wenn unklar ist, was der Mensch will. Schlag am Ende gern einen nächsten Schritt vor.
- Jede Nachricht des Menschen endet mit einer Zeile [Stand: ...]. Sie kommt von der Seite, nicht vom Menschen, und sagt dir, wie das Buch gerade aussieht.`;

const WERKZEUGE = [
  { name: "funde_suchen", description: "Sucht in der Fundkiste des Ortes. Ohne Suchtext und Thema kommt eine Übersicht der Themen mit Anzahl. Gibt bis zu 15 Funde mit id, Titel, Jahr, Kurztext und ob sie im Buch liegen.",
    input_schema: { type: "object", properties: { suchtext: { type: "string" }, thema: { type: "string" } } } },
  { name: "ins_buch", description: "Legt Funde (ids) ins Buch.",
    input_schema: { type: "object", properties: { ids: { type: "array", items: { type: "string" } } }, required: ["ids"] } },
  { name: "aus_buch", description: "Nimmt Funde (ids) aus dem Buch.",
    input_schema: { type: "object", properties: { ids: { type: "array", items: { type: "string" } } }, required: ["ids"] } },
  { name: "buch_ansehen", description: "Zeigt alle Seiten des Buchs in Reihenfolge: key, Art, Seitenzahl, Überschrift, Text und die Funde darauf.",
    input_schema: { type: "object", properties: {} } },
  { name: "seite_text_setzen", description: "Setzt Überschrift und/oder Text einer Seite (key aus buch_ansehen). Für Seiten der Arten epoche, ueberlagerung, zeitleiste, bild, steckbrief, liste (nur Überschrift).",
    input_schema: { type: "object", properties: { key: { type: "string" }, ueberschrift: { type: "string" }, text: { type: "string" } }, required: ["key"] } },
  { name: "fund_text_setzen", description: "Ersetzt den Text eines Fundes im Buch durch eine eigene Formulierung (z. B. für KuLaDig-Texte oder kürzere Fassungen).",
    input_schema: { type: "object", properties: { id: { type: "string" }, text: { type: "string" } }, required: ["id", "text"] } },
  { name: "titel_setzen", description: "Setzt Untertitel des Buchs und/oder die Widmung auf Seite 2.",
    input_schema: { type: "object", properties: { untertitel: { type: "string" }, widmung: { type: "string" } } } },
  { name: "thema_verschieben", description: "Verschiebt ein Thema im Buch an eine Position (0 = direkt nach der Widmung).",
    input_schema: { type: "object", properties: { thema: { type: "string" }, position: { type: "integer" } }, required: ["thema", "position"] } },
  { name: "ansicht_wechseln", description: "Wechselt die Ansicht: kiste (Buch gestalten: Funde stöbern, Buch auf dem Tisch), bestellen (Zusammenfassung, Preis, Kasse).",
    input_schema: { type: "object", properties: { ansicht: { type: "string", enum: ["kiste", "bestellen"] } }, required: ["ansicht"] } },
];

function kopfzeilen(env, herkunft) {
  const erlaubt = (env.ERLAUBTE_SEITEN || "").split(",").map((s) => s.trim());
  return {
    "Access-Control-Allow-Origin": erlaubt.includes(herkunft) ? herkunft : erlaubt[0] || "",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

function fehler(status, text, kopf) {
  return new Response(JSON.stringify({ fehler: text }), { status, headers: { ...kopf, "Content-Type": "application/json" } });
}

// Beim direkten Download sieht der Käufer die Antwort selbst im neuen Tab. Der Text kommt immer aus unserem Code.
function fehlerSeite(status, text) {
  return new Response(`<!DOCTYPE html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>PDF nicht erstellt</title><body style="font:18px/1.5 system-ui;max-width:30em;margin:15vh auto;padding:0 20px"><h1 style="font-size:24px">Das hat nicht geklappt</h1><p>${text}</p><p>Schließ diesen Tab und versuch es in deinem Ortsbuch gleich noch einmal. Der Link aus deiner E-Mail funktioniert auch am Computer.</p></body></html>`, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

// Grobe Prüfung des Verlaufs: nur user/assistant, Inhalt als Text oder Blöcke.
function verlaufOk(nachrichten) {
  if (!Array.isArray(nachrichten) || nachrichten.length === 0 || nachrichten.length > MAX_NACHRICHTEN) return false;
  if (nachrichten.at(-1).role !== "user") return false;
  return nachrichten.every((n) => n && (n.role === "user" || n.role === "assistant") && (typeof n.content === "string" || Array.isArray(n.content)));
}

// Aufrufe von <img> schicken kein Origin, deshalb zählt dort auch der Referer
function eigeneSeite(request, env, herkunft) {
  const seite = herkunft || (request.headers.get("Referer") || "").split("/").slice(0, 3).join("/");
  return (env.ERLAUBTE_SEITEN || "").split(",").some((s) => s.trim() === seite);
}

// Kartenausschnitt als Bild (<img> schickt kein Origin, deshalb zählt hier auch der Referer)
async function kartenbild(request, env, herkunft) {
  const bildKopf = { "Access-Control-Allow-Origin": "*" };
  if (!eigeneSeite(request, env, herkunft)) return fehler(403, "Diese Seite darf die Karten nicht benutzen.", bildKopf);
  const ip = request.headers.get("CF-Connecting-IP") || "unbekannt";
  if (env.KARTEN && !(await env.KARTEN.limit({ key: "b:" + ip })).success) return fehler(429, "Zu viele Anfragen. Bitte kurz warten.", bildKopf);
  const url = new URL(request.url), r = await (url.pathname.startsWith("/karte/reich/") ? reichskarte : karte)(url, env);
  if (r.status !== 200) return fehler(r.status, r.text, bildKopf);
  return new Response(r.bild, { headers: { ...bildKopf, "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=2592000" } });
}

export default {
  async fetch(request, env) {
    // Stripe-Webhook: kommt ohne Origin und wird über die Signatur geprüft
    if (new URL(request.url).pathname === "/stripe-webhook" && request.method === "POST") return webhook(request, env);

    const herkunft = request.headers.get("Origin") || "";
    const kopf = kopfzeilen(env, herkunft);
    if (request.method === "OPTIONS") return new Response(null, { headers: kopf });
    if (request.method === "GET" && new URL(request.url).pathname === "/pruefung") return new Response(JSON.stringify(await pruefung(env), null, 1), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
    if (request.method === "GET" && new URL(request.url).pathname.startsWith("/karte/")) return kartenbild(request, env, herkunft);
    const pfad = new URL(request.url).pathname;
    if (request.method === "GET" && pfad.startsWith("/mitgebracht/")) {
      if (!eigeneSeite(request, env, herkunft)) return fehler(403, "Diese Seite darf die Karten nicht benutzen.", kopf);
      const r = await mitgebracht(pfad, env);
      return r.bild ? new Response(r.bild, { headers: { "Access-Control-Allow-Origin": "*", "Content-Type": r.typ, "Cache-Control": "no-store" } }) : fehler(r.status, r.text, kopf);
    }
    if (request.method !== "POST") return fehler(405, "Nur POST", kopf);
    if (!kopf["Access-Control-Allow-Origin"] || kopf["Access-Control-Allow-Origin"] !== herkunft) return fehler(403, "Diese Seite darf den Assistenten nicht benutzen.", kopf);

    // Karten, die der Käufer für seine PDF-Datei mitbringt
    if (pfad.startsWith("/mitgebracht/")) {
      const ipM = request.headers.get("CF-Connecting-IP") || "unbekannt";
      if (env.KARTEN && !(await env.KARTEN.limit({ key: "m:" + ipM })).success) return fehler(429, "Zu viele Anfragen. Bitte kurz warten.", kopf);
      const r = await mitbringen(pfad, request, env);
      return r.status === 200 ? new Response(r.text, { headers: { ...kopf, "Content-Type": "application/json" } }) : fehler(r.status, r.text, kopf);
    }

    const roh = await request.text();
    if (roh.length > MAX_KASSE_BYTES) return fehler(413, "Die Anfrage ist zu groß.", kopf);
    let daten;
    // Der direkte Download kommt aus einem gewöhnlichen Formular (Feld „anfrage“)
    const formular = (request.headers.get("Content-Type") || "").startsWith("application/x-www-form-urlencoded");
    try { daten = JSON.parse(formular ? new URLSearchParams(roh).get("anfrage") : roh); } catch { return fehler(400, "Ungültige Anfrage", kopf); }
    if (!daten || typeof daten !== "object") return fehler(400, "Ungültige Anfrage", kopf);

    // Kasse: Bestellung starten und nach der Zahlung abholen
    if (daten.kasse !== undefined || daten.abholen !== undefined) {
      const ipK = request.headers.get("CF-Connecting-IP") || "unbekannt";
      if (env.BEGRENZER && !(await env.BEGRENZER.limit({ key: "k:" + ipK })).success) return fehler(429, "Zu viele Anfragen. Bitte kurz warten.", kopf);
      try {
        const r = daten.kasse !== undefined ? await kasseStarten(daten, env, herkunft) : await abholen(daten.abholen, env);
        return new Response(JSON.stringify(r.daten), { status: r.status, headers: { ...kopf, "Content-Type": "application/json" } });
      } catch (e) {   // z. B. Tageslimit des Bestellspeichers erreicht: Es wurde noch nichts abgebucht
        console.error("Kasse", e.message);
        return fehler(503, "Die Kasse ist gerade nicht erreichbar. Bitte versuche es später noch einmal.", kopf);
      }
    }
    // Fertige PDF-Datei einer bezahlten Bestellung
    if (daten.pdf !== undefined) {
      const ipP = request.headers.get("CF-Connecting-IP") || "unbekannt";
      if (env.BEGRENZER && !(await env.BEGRENZER.limit({ key: "d:" + ipP })).success) return formular ? fehlerSeite(429, "Zu viele Anfragen. Bitte kurz warten.") : fehler(429, "Zu viele Anfragen. Bitte kurz warten.", kopf);
      const r = await pdfErzeugen(daten.pdf, env);
      if (r.pdf) return new Response(r.pdf, { headers: { ...kopf, "Content-Type": "application/pdf", "Cache-Control": "no-store", "Content-Disposition": `attachment; filename="Ortsbuch.pdf"; filename*=UTF-8''${encodeURIComponent(r.name)}` } });
      return formular ? fehlerSeite(r.status, r.daten.fehler) : fehler(r.status, r.daten.fehler, kopf);
    }
    if (roh.length > MAX_BYTES) return fehler(413, "Das Gespräch ist zu lang. Bitte ein neues beginnen.", kopf);

    // Live-Recherche: Datenabfragen an feste offene Quellen und KuLaDig-Texte neu formulieren
    const ip0 = request.headers.get("CF-Connecting-IP") || "unbekannt";
    if (daten.holen !== undefined || daten.umschreiben !== undefined || daten.sonderseiten !== undefined) {
      const grenze = daten.holen !== undefined ? env.ARCHIVE : env.RECHERCHE;
      if (grenze && !(await grenze.limit({ key: "r:" + ip0 })).success) return fehler(429, "Zu viele Anfragen. Bitte kurz warten.", kopf);
      if (daten.holen !== undefined) {
        const r = await holen(daten.holen, env);
        return new Response(r.text, { status: r.status, headers: { ...kopf, "Content-Type": r.typ || "text/plain; charset=utf-8" } });
      }
      if (daten.sonderseiten !== undefined) {
        try {
          const r = await sonderseiten(daten.sonderseiten, env, new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }), MODELL);
          return new Response(JSON.stringify(r.daten), { status: r.status, headers: { ...kopf, "Content-Type": "application/json" } });
        } catch { return fehler(502, "Sonderseiten konnten gerade nicht erstellt werden.", kopf); }
      }
      try {
        const r = await umschreiben(daten.umschreiben, env, new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }), MODELL);
        return new Response(JSON.stringify(r.daten), { status: r.status, headers: { ...kopf, "Content-Type": "application/json" } });
      } catch { return fehler(502, "Texte konnten gerade nicht neu formuliert werden.", kopf); }
    }

    // Zugangscode nach dem Kauf: schaltet die KI ohne Tageslimit frei.
    const ip = request.headers.get("CF-Connecting-IP") || "unbekannt";
    if (daten.pruefen !== undefined || daten.code) {
      if (env.BEGRENZER && !(await env.BEGRENZER.limit({ key: "p:" + ip })).success) return fehler(429, "Zu viele Versuche. Bitte kurz warten.", kopf);
      const z = await codePruefen(daten.pruefen ?? daten.code, env.ZUGANG_SECRET);
      if (daten.pruefen !== undefined) return new Response(JSON.stringify({ ok: z.ok, bis: z.bis, grund: z.grund }), { headers: { ...kopf, "Content-Type": "application/json" } });
      if (!z.ok) return fehler(401, z.grund === "abgelaufen" ? "Dein Zugangscode ist abgelaufen." : "Der Zugangscode stimmt nicht.", kopf);
      daten.schluessel = z.schluessel;
    }
    if (env.BEGRENZER) {
      const { success } = await env.BEGRENZER.limit({ key: daten.schluessel ? "c:" + daten.schluessel : ip });
      if (!success) return fehler(429, "Zu viele Anfragen. Bitte kurz warten.", kopf);
    }
    if (!verlaufOk(daten.messages)) return fehler(400, "Ungültiger Gesprächsverlauf", kopf);

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    try {
      const stream = client.beta.messages.stream({
        model: MODELL,
        max_tokens: 8000,
        output_config: { effort: "low" },   // kurze Chat-Antworten, wenig Kosten
        system: [{ type: "text", text: AUFTRAG, cache_control: { type: "ephemeral" } }],
        cache_control: { type: "ephemeral" },  // Gesprächsverlauf zwischenspeichern: Wiederholtes kostet nur ein Zwanzigstel
        tools: WERKZEUGE,
        messages: daten.messages,
      });
      return new Response(stream.toReadableStream(), { headers: { ...kopf, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" } });
    } catch (e) {
      return fehler(502, "Der Assistent ist gerade nicht erreichbar.", kopf);
    }
  },
};
