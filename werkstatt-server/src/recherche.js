// Live-Recherche: Der Browser fragt offene Quellen über diesen Server ab.
// So sehen die Archive nicht die IP des Nutzers, und Ergebnisse lassen sich je Ort
// zwischenspeichern (speicher.js).
// Nur feste Quellen sind erlaubt, damit niemand den Server als offenen Proxy benutzt.

import { speicher } from "./speicher.js";

const ERLAUBT = [
  /^https:\/\/query\.wikidata\.org\/sparql\?/,
  /^https:\/\/commons\.wikimedia\.org\/w\/api\.php\?action=query&/,
  /^https:\/\/www\.kuladig\.de\/api\/public\/Objekt\?/,
  /^https:\/\/api\.deutsche-digitale-bibliothek\.de\/2\/(search\/index\/search\/select\?|items\/[A-Z0-9]+\/view$)/,
  /^https:\/\/(overpass\.private\.coffee|overpass-api\.de)\/api\/interpreter\?data=/,
  /^https:\/\/de\.wikipedia\.org\/w\/api\.php\?action=query&/,
  /^https:\/\/www\.landesarchiv-nrw\.de\/digitalisate\/[\w~\/.-]+\/mets\.xml$/,
  /^https:\/\/search\.kartenforum\.slub-dresden\.de\/vk20\/_search\?source_content_type=application\/json&source=/,
  /^https:\/\/owsproxy\.lgl-bw\.de\/owsproxy\/ows\/WMS_LAD_Kulturdenkmale_Bau_Kunstdenkmalpflege\?SERVICE=WMS&VERSION=1\.1\.1&REQUEST=GetFeatureInfo&/,
  /^https:\/\/gis-bldam-brandenburg\.de\/ows\/baudenkmale\?SERVICE=WFS&VERSION=2\.0\.0&REQUEST=GetFeature&/,
];
const MAX_ANTWORT = 3_000_000;
const HALTBAR = 30 * 24 * 3600; // Sekunden im Zwischenspeicher
export const UA = { "User-Agent": "UnmappedOrtsbuch/0.1 (https://getunmapped.de)" };

async function schluessel(text) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Overpass meldet Störungen mit Status 200 und einer HTML-Seite oder "runtime error": nie als Ergebnis speichern
// KuLaDig zeigt bei einer Abschaltung ebenfalls eine HTML-Seite
const brauchbar = (url, text) => url.includes("kuladig.de") ? text.trimStart().startsWith("{") : !url.includes("overpass") || (text.trimStart().startsWith("{") && !/"remark":\s*"runtime error/.test(text));

export async function holen(url, env) {
  if (typeof url !== "string" || url.length > 8000 || !ERLAUBT.some((r) => r.test(url))) return { status: 400, text: "Quelle nicht erlaubt" };
  const k = "q:" + (await schluessel(url));
  const alt = await speicher(env).lesen(k);
  if (alt && brauchbar(url, alt)) return { status: 200, text: alt, typ: url.endsWith(".xml") ? "application/xml" : "application/json" };
  // KuLaDig wird manchmal tagelang abgeschaltet, dann läuft jede Abfrage 20 Sekunden ins Leere: 10 Minuten Pause für alle
  const kuladig = url.includes("kuladig.de"), pause = () => kuladig && speicher(env).merken("pause:kuladig", "1", 600);
  if (kuladig && (await speicher(env).lesen("pause:kuladig"))) return { status: 503, text: "Quelle macht Pause" };
  const r = await fetch(url, { headers: { ...UA, Accept: url.includes("sparql") ? "application/sparql-results+json" : "*/*" }, signal: AbortSignal.timeout(url.includes("overpass") ? 12000 : 60000) }).catch(() => null);
  if (!r || r.status >= 520) await pause();
  if (!r) return { status: 502, text: "Quelle antwortet nicht" };
  const text = await r.text();
  if (!r.ok) return { status: r.status === 429 ? 429 : 502, text: "Quelle antwortet " + r.status };
  if (!brauchbar(url, text)) {
    await pause();
    return { status: 502, text: "Quelle liefert keine Daten" };
  }
  if (text.length > MAX_ANTWORT) return { status: 413, text: "Antwort zu groß" };
  await speicher(env).merken(k, text, HALTBAR);
  return { status: 200, text, typ: r.headers.get("Content-Type") || "application/json" };
}

const UMSCHREIB_AUFTRAG = `Du formulierst Texte über Orte und Kulturdenkmäler für ein Heimatbuch neu. Die Vorlagen stammen aus KuLaDig oder der Wikipedia und dürfen nicht wörtlich übernommen werden.
Regeln:
- Nutze nur Fakten, die in der Vorlage stehen. Füge nichts hinzu, keine Jahreszahlen, Namen oder Wertungen, die dort fehlen.
- 2 bis 3 Sätze auf Deutsch (bei längeren Wikipedia-Abschnitten bis zu 5 Sätze, die wichtigsten Fakten), schlicht und warm, im Stil eines guten Heimatbuchs, ohne Superlative.
- Satzbau und Wortwahl müssen deutlich anders sein als in der Vorlage.
- Ist die Vorlage leer oder ohne Inhalt, gib für diese id einen leeren Text zurück.
Antworte nur mit einem JSON-Objekt der Form {"<id>": "<neuer Text>", ...}.`;

export async function umschreiben(liste, env, client, modell) {
  if (!Array.isArray(liste) || liste.length === 0 || liste.length > 12) return { status: 400, daten: { fehler: "Ungültige Liste" } };
  const texte = {}, offen = [];
  for (const e of liste) {
    if (!e || !/^[\w.:-]{1,80}$/.test(String(e.id)) || typeof e.text !== "string") return { status: 400, daten: { fehler: "Ungültiger Eintrag" } };
    const alt = await speicher(env).lesen("t:" + e.id);
    if (alt) texte[e.id] = alt; else offen.push({ id: String(e.id), titel: String(e.titel || "").slice(0, 200), text: e.text.slice(0, 1300) });
  }
  if (offen.length) {
    const antwort = await client.messages.create({
      model: modell, max_tokens: 6000, output_config: { effort: "low" },
      system: UMSCHREIB_AUFTRAG,
      messages: [{ role: "user", content: JSON.stringify(offen) }],
    });
    const roh = antwort.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    let neu = {};
    try { neu = JSON.parse(roh.slice(roh.indexOf("{"), roh.lastIndexOf("}") + 1)); } catch { /* dann bleiben sie offen */ }
    for (const e of offen) {
      const t = typeof neu[e.id] === "string" ? neu[e.id].trim() : "";
      if (t.length < 20 || t.length > 900) continue;
      texte[e.id] = t;
      await speicher(env).merken("t:" + e.id, t, 365 * 24 * 3600);
    }
  }
  return { status: 200, daten: { texte } };
}
