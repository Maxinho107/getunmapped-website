// Fertige PDF-Datei für Käufer. Der Druckdialog fehlt in manchen Handy-Browsern (z. B. Opera auf dem iPhone),
// deshalb öffnet ein Browser bei Cloudflare (Browser Run, Binding BROWSER) die Bestellseite im Druckmodus
// (?druck=buch|poster) und gibt die Seiten als PDF zurück. Gespeichert wird dabei nichts.
//
// Kostenlos sind 10 Minuten Browserzeit am Tag und eine Anfrage je 10 Sekunden. Ist das aufgebraucht, kommt 429
// oder 503, und die Seite bietet am Rechner weiter den Druckdialog an.
//
// Der aktuelle Buchstand steht hinter dem # der Adresse: So kommen Änderungen nach dem Kauf mit ins PDF.

import { ID_FORM, standPruefen } from "./kasse.js";

const MAX_STAND_BYTES = 300_000;

const base64url = text => {
  const bytes = new TextEncoder().encode(text);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const nein = (status, fehler) => ({ status, daten: { fehler } });

export async function pdfErzeugen(anfrage, env) {
  if (!env.BROWSER || !env.BESTELLUNGEN) return nein(503, "Die PDF-Datei kann gerade nicht erstellt werden.");
  const id = String(anfrage?.id || ""), art = anfrage?.art === "poster" ? "poster" : "buch";
  const stand = standPruefen(anfrage?.stand);
  if (!ID_FORM.test(id) || !stand) return nein(400, "Bestellung ungültig.");
  const roh = await env.BESTELLUNGEN.get("b:" + id);
  const b = roh && JSON.parse(roh);
  if (!b || b.status !== "bezahlt") return nein(403, "Zu dieser Bestellung gibt es noch keine Zahlung.");
  if (art === "poster" && !b.poster) return nein(403, "Das Poster gehört nicht zu dieser Bestellung.");
  const text = JSON.stringify(stand);
  if (text.length > MAX_STAND_BYTES) return nein(413, "Das Buch ist zu groß.");

  // Karten, die der Browser des Käufers mitgebracht hat (mitgebracht.js)
  const bilder = (Array.isArray(anfrage.bilder) ? anfrage.bilder : []).filter(x => /^[a-f0-9]{32}$/.test(x)).slice(0, 60);
  const seite = env.SEITE || "https://getunmapped.de";
  const url = `${seite}/ortsbuch/werkstatt/?ort=${encodeURIComponent(b.slug)}&bestellung=${id}&druck=${art}${anfrage.luecken ? "&luecken=1" : ""}#stand=${base64url(text)}${bilder.length ? "&bilder=" + bilder.join(".") : ""}`;
  let r;
  try {
    r = await env.BROWSER.quickAction("pdf", {
      url,
      viewport: { width: 1280, height: 900 },
      gotoOptions: { waitUntil: "domcontentloaded", timeout: 30_000 },
      waitForSelector: { selector: "html[data-druck]", timeout: 90_000 },
      actionTimeout: 120_000,
      pdfOptions: { printBackground: true, preferCSSPageSize: true, timeout: 90_000 },
    });
  } catch (e) {
    console.error("PDF", e.message);
    return nein(503, "Die PDF-Datei kann gerade nicht erstellt werden.");
  }
  if (!r.ok || !(r.headers.get("Content-Type") || "").includes("pdf")) {
    console.error("PDF", r.status, (await r.text()).slice(0, 300));
    return nein(r.status === 429 ? 429 : 503, r.status === 429 ? "Gerade werden viele Bücher erstellt. Bitte versuch es in einer Minute noch einmal." : "Die PDF-Datei kann gerade nicht erstellt werden.");
  }
  return { status: 200, pdf: r.body, name: `${art === "poster" ? "Poster" : "Ortsbuch"} ${b.ortName || b.slug}.pdf`.replace(/[\\/:*?"<>|\r\n]/g, "-") };
}
