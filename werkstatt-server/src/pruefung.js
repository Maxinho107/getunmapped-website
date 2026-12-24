// Prüfseite /pruefung: Welche Kartendienste erreicht der Browser, der die PDF-Dateien baut (Browser Run)?
// Manche Landesserver weisen Rechenzentren ab. Dann sieht ein Käufer die Karte auf dem Bildschirm, im PDF fehlt sie.
// Der Browser startet in der Nähe des Aufrufers: Aus Deutschland geöffnet zeigt die Seite, was deutsche Käufer bekommen,
// aus den USA etwas anderes (24.12.2026: dort fehlen fünf Länder, ein PDF aus Deutschland hatte alle NRW-Karten).
// Das Ergebnis gilt je Standort eine Stunde, damit Aufrufe von außen keine Browserzeit verbrauchen (kostenlos sind 10 Minuten am Tag).
import { speicher } from "./speicher.js";

const wms = (basis, ebene, box) => `${basis}?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=${ebene}&STYLES=&SRS=EPSG:4326&BBOX=${box}&WIDTH=640&HEIGHT=640&FORMAT=image/jpeg`;
export const DIENSTE = {
  "Nordrhein-Westfalen": wms("https://www.wms.nrw.de/geobasis/wms_nw_uraufnahme", "nw_uraufnahme_rw", "6.32,50.898,6.396,50.946"),
  "Hamburg": wms("https://geodienste.hamburg.de/HH_WMS_Historische_Karte_1_5000", "jahrgang_1925-1930", "9.95,53.53,10.03,53.57"),
  "Bremen": wms("https://geodienste.bremen.de/wms_dop_lb", "dop10_2025_HB", "8.79,53.07,8.82,53.09"),
  "Sachsen-Anhalt": wms("https://www.geodatenportal.sachsen-anhalt.de/wss/service/ST_LVermGeo_DOP_WMS_OpenData/guest", "lsa_lvermgeo_dop20_2", "11.61,52.12,11.65,52.14"),
  "Schleswig-Holstein": wms("https://dienste.gdi-sh.de/WMS_SH_DOP20col_OpenGBD", "sh_dop20_rgb", "10.67,53.86,10.70,53.88"),
  "Sachsen (Vergleich)": wms("https://geodienste.sachsen.de/wms_geosn_hist/guest", "messtischblatt_vor_1945", "12.90,50.82,12.94,50.84"),
  "Heute (Vergleich)": wms("https://sgx.geodatenzentrum.de/wms_topplus_open", "web", "6.32,50.898,6.396,50.946"),
};

const seite = () => `<!DOCTYPE html><meta charset="utf-8"><ul></ul><script>
Promise.all(Object.entries(${JSON.stringify(DIENSTE)}).map(([name, url]) => new Promise((f) => {
  const t = Date.now(), i = new Image(), ende = (s) => f("[" + name + "|" + s + "|" + Math.round((Date.now() - t) / 1000) + "]");
  i.onload = () => ende("ok"); i.onerror = () => ende("fehlt"); setTimeout(() => ende("keine Antwort"), 30000); i.src = url;
}))).then((z) => { document.querySelector("ul").textContent = z.join(""); document.documentElement.dataset.fertig = "ja"; });
</script>`;

export async function pruefung(env, ort = "") {
  const k = "pruefung:" + ort, alt = await speicher(env).lesen(k);
  if (alt) return JSON.parse(alt);
  if (!env.BROWSER) return { fehler: "Kein Browser" };
  let d;
  try {
    const r = await env.BROWSER.quickAction("content", { html: seite(), waitForSelector: { selector: "html[data-fertig]", timeout: 45_000 } });
    const text = await r.text();
    const dienste = Object.fromEntries([...text.matchAll(/\[([^|[\]]+)\|(ok|fehlt|keine Antwort)\|(\d+)\]/g)].map((m) => [m[1], `${m[2]} (${m[3]} s)`]));
    d = Object.keys(dienste).length ? { dienste } : { fehler: `Browser antwortet ${r.status}` };
  } catch (e) {
    d = { fehler: e.message };
  }
  if (ort) d.standort = ort;
  d.stand = new Date().toISOString();
  await speicher(env).merken(k, JSON.stringify(d), d.dienste ? 3600 : 300);
  return d;
}
