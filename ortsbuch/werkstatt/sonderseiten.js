// Sonderseiten für live recherchierte Orte: Zeittafel, Straßennamen und Kuriositäten.
// Der Werkstatt-Server lässt Claude die Funde der Recherche zu Einträgen ordnen. Jeder Eintrag
// nennt seine Belege (Fundnummern); der Server verwirft Einträge, deren Zahlen nicht in den
// belegten Funden stehen. Hier werden daraus Funde mit Quelle und Link der Belege.
"use strict";

const Sonderseiten = (() => {
  const THEMA = {zeittafel: "Zeittafel", strassen: "Straßennamen und ihre Herkunft", kurioses: "Kuriositäten"};

  const jahrSort = j => { const m = String(j).match(/\d{3,4}/); return m ? +m[0] : /Mittelalter/i.test(j) ? 1200 : 9999; };

  async function ergaenzen(daten, server) {
    // Nur Funde mit Aussage: Karten und Luftbilder sind Bilder ohne Text
    const quellen = daten.funde.filter(f => f.typ !== "karte" && f.typ !== "luftbild" && (f.text || f.jahr)).slice(0, 120);
    if (quellen.length < 3) return daten;
    let antwort;
    try {
      const r = await fetch(server, {method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({sonderseiten: {ort: daten.ort, funde: quellen.map(f => ({typ: f.typ, titel: f.titel, jahr: f.jahr || "", text: f.text || ""}))}})});
      if (!r.ok) return daten;
      antwort = await r.json();
    } catch { return daten; } // ohne Sonderseiten geht die Werkstatt trotzdem auf
    for (const [art, thema] of Object.entries(THEMA)) {
      const eintraege = (antwort[art] || []).map(e => ({e, b: (e.belege || []).map(n => quellen[n - 1]).filter(Boolean)})).filter(x => x.b.length);
      if (art === "zeittafel") eintraege.sort((a, b) => jahrSort(a.e.titel) - jahrSort(b.e.titel));
      for (const {e, b} of eintraege) {
        const quelle = [...new Set(b.map(f => f.quelle).filter(Boolean))].join("; ") || "Funde der Recherche";
        const f = {typ: "geschichte", thema, etikett: thema === "Zeittafel" ? "Zeittafel" : "Geschichte", titel: e.titel, jahr: art === "zeittafel" ? e.titel : "",
          text: e.text, quelle: "Belege: " + b.map(x => x.titel).join(", ") + " (" + quelle + ")",
          lizenz: "Text: Unmapped (KI), Fakten aus den genannten Funden", link: b.find(x => x.link)?.link || "", belege: b.map(x => x.id)};
        f.id = Recherche.md5(["sonder", thema, f.titel, f.text].join("|")).slice(0, 10);
        daten.funde.push(f);
      }
    }
    return daten;
  }
  return {ergaenzen};
})();
